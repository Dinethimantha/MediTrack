
const mongoose = require("mongoose");
const Sale = require("../models/Sale");
const Medicine = require("../models/Medicine");
const StockBatch = require("../models/StockBatch");
const StockLedger = require("../models/StockLedger");
const Branch = require("../models/Branch");
const Customer = require("../models/Customer");

const {
    sendPurchaseReceiptEmail
} = require("../services/emailService");

const validPaymentMethods = [
    "cash",
    "card",
    "bank_transfer",
    "other"
];

const getToday = () => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    return date;
};

const roundMoney = (amount) =>
    Math.round((amount + Number.EPSILON) * 100) / 100;

const getMembershipLevel = (totalSpent) => {
    if (totalSpent >= 100000) return "Platinum";
    if (totalSpent >= 50000) return "Gold";
    if (totalSpent >= 10000) return "Silver";
    return "Regular";
};

const getEarnedLoyaltyPoints = (amount) => {
    return Math.floor(Number(amount || 0) / 100);
};

const updateCustomerAfterSale = async (
    customer,
    saleAmount,
    session
) => {
    if (!customer) return;

    customer.totalPurchases += 1;
    customer.totalSpent = roundMoney(
        customer.totalSpent + saleAmount
    );

    customer.loyaltyPoints += getEarnedLoyaltyPoints(saleAmount);
    customer.membershipLevel = getMembershipLevel(customer.totalSpent);
    customer.lastPurchaseAt = new Date();

    await customer.save({ session });
};

const reverseCustomerSale = async (
    customer,
    sale,
    refundAmount,
    fullReversal,
    previousRefundedAmount,
    session
) => {
    if (!customer) return;

    const amountToReverse = fullReversal
        ? Math.max(0, sale.totalAmount - previousRefundedAmount)
        : refundAmount;

    customer.totalSpent = roundMoney(
        Math.max(0, customer.totalSpent - amountToReverse)
    );

    const earnedPoints = getEarnedLoyaltyPoints(sale.totalAmount);

    const pointsBeforeRefund = Math.floor(
        earnedPoints *
        Math.max(
            0,
            sale.totalAmount - previousRefundedAmount
        ) /
        Math.max(sale.totalAmount, 1)
    );

    const pointsAfterRefund = fullReversal
        ? 0
        : Math.floor(
            earnedPoints *
            Math.max(
                0,
                sale.totalAmount - (previousRefundedAmount + refundAmount)
            ) /
            Math.max(sale.totalAmount, 1)
        );

    const pointsToReverse = Math.max(
        0,
        pointsBeforeRefund - pointsAfterRefund
    );

    customer.loyaltyPoints = Math.max(
        0,
        customer.loyaltyPoints - pointsToReverse
    );

    if (fullReversal) {
        customer.totalPurchases = Math.max(
            0,
            customer.totalPurchases - 1
        );
    }

    customer.membershipLevel = getMembershipLevel(customer.totalSpent);

    await customer.save({ session });
};

const generateNumber = async (prefix, model, field, session) => {
    const date = new Date();

    const datePart = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
    ].join("");

    const numberPrefix = `${prefix}-${datePart}`;

    const lastRecord = await model.findOne({
        [field]: new RegExp(`^${numberPrefix}-`)
    })
        .sort({ [field]: -1 })
        .session(session);

    let nextNumber = 1;

    if (lastRecord) {
        nextNumber = Number(lastRecord[field].split("-").pop()) + 1;
    }

    return `${numberPrefix}-${String(nextNumber).padStart(4, "0")}`;
};

const generateInvoiceNumber = (session) =>
    generateNumber("INV", Sale, "invoiceNumber", session);

const generateReturnNumber = async (session) => {
    const date = new Date();

    const datePart = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
    ].join("");

    const prefix = `RET-${datePart}`;

    const result = await Sale.aggregate([
        { $unwind: "$saleReturns" },
        {
            $match: {
                "saleReturns.returnNumber": {
                    $regex: `^${prefix}-`
                }
            }
        },
        { $sort: { "saleReturns.returnNumber": -1 } },
        { $limit: 1 }
    ]).session(session);

    let nextNumber = 1;

    if (result.length > 0) {
        nextNumber =
            Number(result[0].saleReturns.returnNumber.split("-").pop()) + 1;
    }

    return `${prefix}-${String(nextNumber).padStart(4, "0")}`;
};

const getSaleFilter = (req) => {
    const filter = {
        _id: req.params.id
    };

    if (req.user.role !== "admin") {
        filter.branch = req.user.branch;
    }

    return filter;
};

const validateSaleItems = async (items, session) => {
    if (!Array.isArray(items) || items.length === 0) {
        throw new Error("At least one medicine is required");
    }

    const medicineIds = new Set();
    const validatedItems = [];

    for (const item of items) {
        if (!mongoose.Types.ObjectId.isValid(item.medicine)) {
            throw new Error("Invalid medicine ID");
        }

        const medicineId = item.medicine.toString();

        if (medicineIds.has(medicineId)) {
            throw new Error("Duplicate medicines are not allowed");
        }

        medicineIds.add(medicineId);

        const medicine = await Medicine.findById(item.medicine)
            .session(session);

        if (!medicine || !medicine.isActive) {
            throw new Error("Medicine not found or inactive");
        }

        const quantity = Number(item.quantity);
        const unitPrice = Number(item.unitPrice ?? medicine.sellingPrice);
        const discount = Number(item.discount || 0);

        if (!Number.isInteger(quantity) || quantity <= 0) {
            throw new Error(`Invalid quantity for ${medicine.medicineName}`);
        }

        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
            throw new Error(`Invalid price for ${medicine.medicineName}`);
        }

        if (
            !Number.isFinite(discount) ||
            discount < 0 ||
            discount > unitPrice * quantity
        ) {
            throw new Error(`Invalid discount for ${medicine.medicineName}`);
        }

        validatedItems.push({
            medicine,
            quantity,
            unitPrice,
            discount
        });
    }

    return validatedItems;
};

const allocateFefoBatches = async (
    medicineId,
    branchId,
    requestedQuantity,
    session
) => {
    const batches = await StockBatch.find({
        medicine: medicineId,
        branch: branchId,
        availableQuantity: { $gt: 0 },
        expiryDate: { $gte: getToday() },
        status: "available"
    })
        .sort({ expiryDate: 1, createdAt: 1 })
        .session(session);

    const totalAvailable = batches.reduce(
        (total, batch) => total + batch.availableQuantity,
        0
    );

    if (totalAvailable < requestedQuantity) {
        throw new Error(
            `Insufficient stock. Available: ${totalAvailable}, Requested: ${requestedQuantity}`
        );
    }

    let remaining = requestedQuantity;
    const allocations = [];

    for (const batch of batches) {
        if (remaining <= 0) break;

        const quantity = Math.min(batch.availableQuantity, remaining);

        allocations.push({ batch, quantity });
        remaining -= quantity;
    }

    return allocations;
};

const calculateRefundableItemTotals = (sale) => {
    const items = sale.items;

    const itemDiscountTotal = items.reduce(
        (total, item) => total + Number(item.discount || 0),
        0
    );

    const orderDiscount = Math.max(
        0,
        Number(sale.discount || 0) - itemDiscountTotal
    );

    const itemBaseAmounts = items.map((item) =>
        Math.max(
            0,
            item.unitPrice * item.quantity - Number(item.discount || 0)
        )
    );

    const totalBaseAmount = itemBaseAmounts.reduce(
        (total, amount) => total + amount,
        0
    );

    const orderDiscountAllocations = itemBaseAmounts.map((amount) =>
        totalBaseAmount > 0
            ? orderDiscount * (amount / totalBaseAmount)
            : 0
    );

    const amountsAfterDiscount = itemBaseAmounts.map(
        (amount, index) =>
            Math.max(0, amount - orderDiscountAllocations[index])
    );

    const totalAfterDiscount = amountsAfterDiscount.reduce(
        (total, amount) => total + amount,
        0
    );

    const tax = Number(sale.tax || 0);

    const taxAllocations = amountsAfterDiscount.map((amount) =>
        totalAfterDiscount > 0
            ? tax * (amount / totalAfterDiscount)
            : 0
    );

    const refundableTotals = new Map();
    let allocatedTotal = 0;

    items.forEach((item, index) => {
        const itemId = item._id.toString();

        const amount = roundMoney(
            amountsAfterDiscount[index] + taxAllocations[index]
        );

        refundableTotals.set(itemId, amount);
        allocatedTotal += amount;
    });

    if (items.length > 0) {
        const difference = roundMoney(
            Number(sale.totalAmount || 0) - allocatedTotal
        );

        const lastItemId = items[items.length - 1]._id.toString();

        refundableTotals.set(
            lastItemId,
            roundMoney(refundableTotals.get(lastItemId) + difference)
        );
    }

    return refundableTotals;
};

const getPreviouslyRefundedForItem = (sale, saleItemId, currentItems) => {
    const previousRefunds = sale.saleReturns.reduce(
        (total, saleReturn) => {
            const returnAmount = saleReturn.items.reduce(
                (itemTotal, returnedItem) => {
                    if (returnedItem.saleItem?.toString() === saleItemId) {
                        return itemTotal + Number(returnedItem.refundAmount || 0);
                    }

                    return itemTotal;
                },
                0
            );

            return total + returnAmount;
        },
        0
    );

    const currentRefunds = currentItems.reduce(
        (total, returnedItem) => {
            if (returnedItem.saleItem.toString() === saleItemId) {
                return total + returnedItem.refundAmount;
            }

            return total;
        },
        0
    );

    return roundMoney(previousRefunds + currentRefunds);
};

const createSale = async (req, res) => {
    const session = await mongoose.startSession();

    try {
        session.startTransaction();

        const branchId = req.user.role === "admin"
            ? req.body.branch
            : req.user.branch;

        if (!branchId || !mongoose.Types.ObjectId.isValid(branchId)) {
            throw new Error("Valid branch is required");
        }

        const branch = await Branch.findOne({
            _id: branchId,
            isActive: true
        }).session(session);

        if (!branch) {
            throw new Error("Branch not found or inactive");
        }

        let customer = null;

        const customerId = req.body.customer || req.body.customerId;
        const customerPhone = String(req.body.customerPhone || "").trim();

        if (customerId) {
            if (!mongoose.Types.ObjectId.isValid(customerId)) {
                throw new Error("Invalid customer ID");
            }

            customer = await Customer.findOne({
                _id: customerId,
                isActive: true
            }).session(session);

            if (!customer) {
                throw new Error("Customer not found or inactive");
            }
        } else if (customerPhone) {
            customer = await Customer.findOne({
                phone: customerPhone,
                isActive: true
            }).session(session);

            if (!customer) {
                throw new Error(
                    "Customer not found. Please register the customer first."
                );
            }
        }

        const validatedItems = await validateSaleItems(req.body.items, session);

        const saleItems = [];
        const ledgerEntries = [];

        let subtotal = 0;
        let totalItemDiscount = 0;

        for (const item of validatedItems) {
            const allocations = await allocateFefoBatches(
                item.medicine._id,
                branchId,
                item.quantity,
                session
            );

            const batchDetails = [];
            let totalCost = 0;

            for (const allocation of allocations) {
                const batch = allocation.batch;
                const quantity = allocation.quantity;

                const updatedBatch = await StockBatch.findOneAndUpdate(
                    {
                        _id: batch._id,
                        availableQuantity: { $gte: quantity },
                        status: "available"
                    },
                    {
                        $inc: { availableQuantity: -quantity }
                    },
                    {
                        new: true,
                        session
                    }
                );

                if (!updatedBatch) {
                    throw new Error(
                        "Stock changed during sale. Please try again"
                    );
                }

                if (updatedBatch.availableQuantity === 0) {
                    updatedBatch.status = "depleted";
                    await updatedBatch.save({ session });
                }

                const unitCost = batch.purchasePrice;
                totalCost += unitCost * quantity;

                batchDetails.push({
                    batch: batch._id,
                    batchNumber: batch.batchNumber,
                    quantity,
                    returnedQuantity: 0,
                    unitCost
                });

                ledgerEntries.push({
                    branch: branchId,
                    medicine: item.medicine._id,
                    batch: batch._id,
                    transactionType: "sale",
                    quantityIn: 0,
                    quantityOut: quantity,
                    balanceAfter: updatedBatch.availableQuantity,
                    unitCost,
                    notes: "Stock deducted through POS sale",
                    performedBy: req.user._id
                });
            }

            const itemSubtotal = item.unitPrice * item.quantity;
            const itemTotal = itemSubtotal - item.discount;

            subtotal += itemSubtotal;
            totalItemDiscount += item.discount;

            saleItems.push({
                medicine: item.medicine._id,
                batches: batchDetails,
                quantity: item.quantity,
                returnedQuantity: 0,
                unitPrice: item.unitPrice,
                unitCost: totalCost / item.quantity,
                discount: item.discount,
                totalPrice: itemTotal
            });
        }

        const orderDiscount = Number(req.body.discount || 0);
        const tax = Number(req.body.tax || 0);

        if (
            !Number.isFinite(orderDiscount) ||
            !Number.isFinite(tax) ||
            orderDiscount < 0 ||
            tax < 0
        ) {
            throw new Error("Invalid discount or tax amount");
        }

        const availableForOrderDiscount = subtotal - totalItemDiscount;

        if (orderDiscount > availableForOrderDiscount) {
            throw new Error("Discount exceeds the sale subtotal");
        }

        const totalDiscount = totalItemDiscount + orderDiscount;
        const totalAmount = roundMoney(subtotal - totalDiscount + tax);

        const paymentMethod = req.body.paymentMethod || "cash";

        if (!validPaymentMethods.includes(paymentMethod)) {
            throw new Error("Invalid payment method");
        }

        const receivedAmount = Number(req.body.amountPaid ?? totalAmount);

        if (!Number.isFinite(receivedAmount) || receivedAmount < 0) {
            throw new Error("Invalid payment amount");
        }

        let amountPaid = receivedAmount;
        let changeAmount = 0;

        if (paymentMethod === "cash") {
            amountPaid = Math.min(receivedAmount, totalAmount);

            changeAmount = roundMoney(
                Math.max(0, receivedAmount - totalAmount)
            );
        } else if (receivedAmount > totalAmount) {
            throw new Error("Payment cannot exceed sale total");
        }

        const paymentStatus = amountPaid === totalAmount
            ? "paid"
            : amountPaid === 0
                ? "pending"
                : "partially_paid";

        const invoiceNumber = await generateInvoiceNumber(session);

        const [sale] = await Sale.create(
            [{
                invoiceNumber,
                branch: branchId,
                items: saleItems,

                customer: customer ? customer._id : null,
                customerName: customer
                    ? customer.customerName
                    : req.body.customerName || "Walk-in Customer",
                customerPhone: customer
                    ? customer.phone
                    : "",

                subtotal,
                discount: totalDiscount,
                tax,
                totalAmount,
                paymentMethod,
                paymentStatus,
                amountPaid,
                refundedAmount: 0,
                changeAmount,
                soldBy: req.user._id,
                status: "completed"
            }],
            { session }
        );

        if (customer) {
            await updateCustomerAfterSale(
                customer,
                totalAmount,
                session
            );
        }

        const ledgerRecords = ledgerEntries.map((entry) => ({
            ...entry,
            referenceNumber: invoiceNumber,
            referenceId: sale._id
        }));

        if (ledgerRecords.length > 0) {
            await StockLedger.insertMany(ledgerRecords, { session });
        }

        await session.commitTransaction();

        let emailNotification = {
            sent: false,
            message: "No customer email available."
        };

        if (customer && customer.email) {
            try {
                const updatedCustomer = await Customer.findById(customer._id);

                const saleForEmail = await Sale.findById(sale._id)
                    .populate("items.medicine", "medicineName medicineCode");

                const emailResult = await sendPurchaseReceiptEmail(
                    saleForEmail,
                    updatedCustomer
                );

                emailNotification = {
                    sent: emailResult.success,
                    message: emailResult.success
                        ? "Purchase receipt email sent successfully."
                        : "Sale completed, but purchase receipt email could not be sent."
                };
            } catch (emailError) {
                console.error(
                    "Purchase receipt email error:",
                    emailError.message
                );

                emailNotification = {
                    sent: false,
                    message: "Sale completed, but email could not be sent."
                };
            }
        }

        res.status(201).json({
            success: true,
            message: "Sale completed successfully",
            sale,
            emailNotification
        });
    } catch (error) {
        if (session.inTransaction()) {
            await session.abortTransaction();
        }

        res.status(400).json({
            success: false,
            message: error.message
        });
    } finally {
        await session.endSession();
    }
};

const getAllSales = async (req, res) => {
    try {
        const {
            branch,
            paymentStatus,
            paymentMethod,
            status,
            startDate,
            endDate,
            search,
            page = 1,
            limit = 10
        } = req.query;

        const filter = {};

        if (req.user.role !== "admin") {
            if (!req.user.branch) {
                return res.status(400).json({
                    success: false,
                    message: "Your account is not assigned to a branch"
                });
            }

            filter.branch = req.user.branch;
        } else if (branch) {
            if (!mongoose.Types.ObjectId.isValid(branch)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid branch ID"
                });
            }

            filter.branch = branch;
        }

        if (paymentStatus) filter.paymentStatus = paymentStatus;
        if (paymentMethod) filter.paymentMethod = paymentMethod;
        if (status) filter.status = status;

        if (startDate || endDate) {
            filter.saleDate = {};

            if (startDate) {
                const start = new Date(startDate);

                if (Number.isNaN(start.getTime())) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid start date"
                    });
                }

                start.setHours(0, 0, 0, 0);
                filter.saleDate.$gte = start;
            }

            if (endDate) {
                const end = new Date(endDate);

                if (Number.isNaN(end.getTime())) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid end date"
                    });
                }

                end.setHours(23, 59, 59, 999);
                filter.saleDate.$lte = end;
            }

            if (
                filter.saleDate.$gte &&
                filter.saleDate.$lte &&
                filter.saleDate.$gte > filter.saleDate.$lte
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Start date cannot be after end date"
                });
            }
        }

        if (search && search.trim()) {
            const safeSearch = search.trim().replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            filter.$or = [
                { invoiceNumber: { $regex: safeSearch, $options: "i" } },
                { customerName: { $regex: safeSearch, $options: "i" } },
                { customerPhone: { $regex: safeSearch, $options: "i" } }
            ];
        }

        const currentPage = Math.max(1, Number(page) || 1);
        const perPage = Math.min(100, Math.max(1, Number(limit) || 10));

        const [sales, total] = await Promise.all([
            Sale.find(filter)
                .populate("branch", "branchName branchCode")
                .populate("soldBy", "fullName email")
                .populate("customer", "customerName phone email membershipLevel loyaltyPoints")
                .populate("items.medicine", "medicineName medicineCode")
                .populate("items.batches.batch", "batchNumber expiryDate")
                .populate("saleReturns.processedBy", "fullName email")
                .sort({ saleDate: -1 })
                .skip((currentPage - 1) * perPage)
                .limit(perPage),

            Sale.countDocuments(filter)
        ]);

        res.status(200).json({
            success: true,
            total,
            page: currentPage,
            pages: Math.ceil(total / perPage),
            count: sales.length,
            sales
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getSalesSummary = async (req, res) => {
    try {
        const filter = {};

        if (req.user.role !== "admin") {
            if (!req.user.branch) {
                return res.status(400).json({
                    success: false,
                    message: "Your account is not assigned to a branch"
                });
            }

            filter.branch = req.user.branch;
        } else if (req.query.branch) {
            if (!mongoose.Types.ObjectId.isValid(req.query.branch)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid branch ID"
                });
            }

            filter.branch = new mongoose.Types.ObjectId(req.query.branch);
        }

        const today = getToday();
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const [summary] = await Sale.aggregate([
            { $match: filter },
            {
                $group: {
                    _id: null,

                    totalTransactions: {
                        $sum: {
                            $cond: [
                                { $ne: ["$status", "cancelled"] },
                                1,
                                0
                            ]
                        }
                    },

                    totalRevenue: {
                        $sum: {
                            $cond: [
                                { $ne: ["$status", "cancelled"] },
                                "$totalAmount",
                                0
                            ]
                        }
                    },

                    todayTransactions: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $gte: ["$saleDate", today] },
                                        { $lt: ["$saleDate", tomorrow] },
                                        { $ne: ["$status", "cancelled"] }
                                    ]
                                },
                                1,
                                0
                            ]
                        }
                    },

                    todayRevenue: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $gte: ["$saleDate", today] },
                                        { $lt: ["$saleDate", tomorrow] },
                                        { $ne: ["$status", "cancelled"] }
                                    ]
                                },
                                "$totalAmount",
                                0
                            ]
                        }
                    },

                    pendingPayments: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        {
                                            $in: [
                                                "$paymentStatus",
                                                ["pending", "partially_paid"]
                                            ]
                                        },
                                        { $ne: ["$status", "cancelled"] }
                                    ]
                                },
                                {
                                    $max: [
                                        0,
                                        {
                                            $subtract: [
                                                "$totalAmount",
                                                "$amountPaid"
                                            ]
                                        }
                                    ]
                                },
                                0
                            ]
                        }
                    }
                }
            }
        ]);

        res.status(200).json({
            success: true,
            summary: {
                todayTransactions: summary?.todayTransactions || 0,
                todayRevenue: roundMoney(summary?.todayRevenue || 0),
                totalTransactions: summary?.totalTransactions || 0,
                totalRevenue: roundMoney(summary?.totalRevenue || 0),
                pendingPayments: roundMoney(summary?.pendingPayments || 0)
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getSaleById = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid sale ID"
            });
        }

        const sale = await Sale.findOne(getSaleFilter(req))
            .populate("branch", "branchName branchCode")
            .populate("soldBy", "fullName email")
            .populate("cancelledBy", "fullName email")
            .populate("items.medicine", "medicineName medicineCode genericName")
            .populate("items.batches.batch", "batchNumber expiryDate")
            .populate("saleReturns.processedBy", "fullName email")
            .populate("saleReturns.items.medicine", "medicineName medicineCode")
            .populate("saleReturns.items.batch", "batchNumber expiryDate");

        if (!sale) {
            return res.status(404).json({
                success: false,
                message: "Sale not found"
            });
        }

        res.status(200).json({
            success: true,
            sale
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const processSaleReturn = async (req, res) => {
    const session = await mongoose.startSession();

    try {
        session.startTransaction();

        const sale = await Sale.findOne(getSaleFilter(req)).session(session);

        if (!sale) throw new Error("Sale not found");
        if (sale.status === "cancelled") {
            throw new Error("Cancelled sales cannot be returned");
        }
        if (sale.status === "returned") {
            throw new Error("This sale has already been fully returned");
        }

        if (!Array.isArray(req.body.items) || req.body.items.length === 0) {
            throw new Error("Return items are required");
        }

        const reason = String(req.body.reason || "").trim();
        if (!reason) throw new Error("Return reason is required");

        const refundMethod = req.body.refundMethod || "cash";

        if (
            !["cash", "card", "bank_transfer", "store_credit", "other"]
                .includes(refundMethod)
        ) {
            throw new Error("Invalid refund method");
        }

        const refundableItemTotals = calculateRefundableItemTotals(sale);
        const processedItems = [];
        const ledgerEntries = [];
        const processedKeys = new Set();

        let totalRefund = 0;

        for (const returnItem of req.body.items) {
            const { saleItemId, batchId } = returnItem;
            const quantity = Number(returnItem.quantity);
            const condition = returnItem.condition || "resalable";

            if (
                !mongoose.Types.ObjectId.isValid(saleItemId) ||
                !mongoose.Types.ObjectId.isValid(batchId)
            ) {
                throw new Error("Invalid sale item or batch ID");
            }

            if (!Number.isInteger(quantity) || quantity <= 0) {
                throw new Error("Return quantity must be a positive integer");
            }

            if (!["resalable", "damaged"].includes(condition)) {
                throw new Error("Invalid returned item condition");
            }

            const key = `${saleItemId}-${batchId}`;

            if (processedKeys.has(key)) {
                throw new Error("Duplicate return item detected");
            }

            processedKeys.add(key);

            const saleItem = sale.items.id(saleItemId);
            if (!saleItem) throw new Error("Sale item not found");

            const saleBatch = saleItem.batches.find(
                (item) => item.batch.toString() === batchId
            );

            if (!saleBatch) {
                throw new Error("Batch does not belong to this sale item");
            }

            const batchRemaining = saleBatch.quantity -
                (saleBatch.returnedQuantity || 0);

            const itemRemaining = saleItem.quantity -
                (saleItem.returnedQuantity || 0);

            if (quantity > batchRemaining || quantity > itemRemaining) {
                throw new Error("Return quantity exceeds sold quantity");
            }

            const batch = await StockBatch.findOne({
                _id: batchId,
                branch: sale.branch,
                medicine: saleItem.medicine
            }).session(session);

            if (!batch) throw new Error("Original stock batch not found");

            if (
                condition === "resalable" &&
                (
                    batch.expiryDate < getToday() ||
                    batch.status === "blocked" ||
                    batch.status === "expired"
                )
            ) {
                throw new Error(
                    "Expired or blocked batch cannot be returned to sellable stock"
                );
            }

            const itemId = saleItem._id.toString();
            const itemRefundableTotal = refundableItemTotals.get(itemId) || 0;

            const previouslyRefunded = getPreviouslyRefundedForItem(
                sale,
                itemId,
                processedItems
            );

            const remainingRefundable = Math.max(
                0,
                roundMoney(itemRefundableTotal - previouslyRefunded)
            );

            const refundAmount = quantity === itemRemaining
                ? remainingRefundable
                : Math.min(
                    remainingRefundable,
                    roundMoney(
                        (itemRefundableTotal / saleItem.quantity) * quantity
                    )
                );

            saleBatch.returnedQuantity =
                (saleBatch.returnedQuantity || 0) + quantity;

            saleItem.returnedQuantity =
                (saleItem.returnedQuantity || 0) + quantity;

            if (condition === "resalable") {
                const updatedBatch = await StockBatch.findOneAndUpdate(
                    {
                        _id: batch._id,
                        status: { $nin: ["blocked", "expired"] }
                    },
                    {
                        $inc: { availableQuantity: quantity },
                        $set: { status: "available" }
                    },
                    {
                        new: true,
                        session
                    }
                );

                if (!updatedBatch) {
                    throw new Error(
                        "Batch status changed. Please review the returned stock"
                    );
                }

                ledgerEntries.push({
                    branch: sale.branch,
                    medicine: saleItem.medicine,
                    batch: batch._id,
                    transactionType: "sale_return",
                    quantityIn: quantity,
                    quantityOut: 0,
                    balanceAfter: updatedBatch.availableQuantity,
                    unitCost: saleBatch.unitCost,
                    notes: "Resalable stock restored through customer return",
                    performedBy: req.user._id
                });
            }

            processedItems.push({
                saleItem: saleItem._id,
                medicine: saleItem.medicine,
                batch: batch._id,
                batchNumber: saleBatch.batchNumber,
                quantity,
                unitPrice: saleItem.unitPrice,
                refundAmount,
                condition
            });

            totalRefund += refundAmount;
        }

        totalRefund = roundMoney(totalRefund);

        const refundableBalance = roundMoney(
            sale.amountPaid - (sale.refundedAmount || 0)
        );

        if (totalRefund > refundableBalance) {
            throw new Error(
                `Refund exceeds paid balance. Refundable amount: ${refundableBalance}`
            );
        }

        const returnNumber = await generateReturnNumber(session);

        sale.saleReturns.push({
            returnNumber,
            items: processedItems,
            totalRefund,
            refundMethod,
            reason,
            processedBy: req.user._id,
            returnedAt: new Date()
        });

        const previousRefundedAmount = Number(
            sale.refundedAmount || 0
        );

        sale.refundedAmount = roundMoney(
            previousRefundedAmount + totalRefund
        );

        const allItemsReturned = sale.items.every(
            (item) => item.returnedQuantity >= item.quantity
        );

        sale.status = allItemsReturned ? "returned" : "partially_returned";

        sale.paymentStatus =
            sale.refundedAmount >= sale.amountPaid
                ? "refunded"
                : "partially_refunded";

        await sale.save({ session });

        if (sale.customer) {
            const customer = await Customer.findById(sale.customer)
                .session(session);

            if (customer) {
                await reverseCustomerSale(
                    customer,
                    sale,
                    totalRefund,
                    allItemsReturned,
                    previousRefundedAmount,
                    session
                );
            }
        }

        const ledgerRecords = ledgerEntries.map((entry) => ({
            ...entry,
            referenceNumber: returnNumber,
            referenceId: sale._id
        }));

        if (ledgerRecords.length > 0) {
            await StockLedger.insertMany(ledgerRecords, { session });
        }

        await session.commitTransaction();

        res.status(200).json({
            success: true,
            message: "Sale return processed successfully",
            returnNumber,
            totalRefund,
            sale
        });
    } catch (error) {
        if (session.inTransaction()) {
            await session.abortTransaction();
        }

        res.status(400).json({
            success: false,
            message: error.message
        });
    } finally {
        await session.endSession();
    }
};

const cancelSale = async (req, res) => {
    const session = await mongoose.startSession();

    try {
        session.startTransaction();

        const sale = await Sale.findOne(getSaleFilter(req)).session(session);

        if (!sale) throw new Error("Sale not found");
        if (sale.status === "cancelled") {
            throw new Error("Sale is already cancelled");
        }
        if (sale.saleReturns.length > 0) {
            throw new Error("A sale with processed returns cannot be cancelled");
        }

        const reason = String(req.body.reason || "").trim();
        if (!reason) throw new Error("Cancellation reason is required");

        const ledgerEntries = [];

        for (const item of sale.items) {
            for (const soldBatch of item.batches) {
                const quantity = soldBatch.quantity -
                    (soldBatch.returnedQuantity || 0);

                if (quantity <= 0) continue;

                const batch = await StockBatch.findOne({
                    _id: soldBatch.batch,
                    branch: sale.branch,
                    medicine: item.medicine
                }).session(session);

                if (!batch) {
                    throw new Error(
                        `Original batch ${soldBatch.batchNumber} not found`
                    );
                }

                const isExpired =
                    batch.expiryDate < getToday() ||
                    batch.status === "expired";

                let restoredStatus = "available";

                if (isExpired) {
                    restoredStatus = "expired";
                } else if (batch.status === "blocked") {
                    restoredStatus = "blocked";
                }

                const updatedBatch = await StockBatch.findOneAndUpdate(
                    { _id: batch._id },
                    {
                        $inc: { availableQuantity: quantity },
                        $set: { status: restoredStatus }
                    },
                    {
                        new: true,
                        session
                    }
                );

                if (!updatedBatch) {
                    throw new Error(
                        `Unable to restore stock for batch ${soldBatch.batchNumber}`
                    );
                }

                ledgerEntries.push({
                    branch: sale.branch,
                    medicine: item.medicine,
                    batch: batch._id,
                    transactionType: "sale_cancel",
                    quantityIn: quantity,
                    quantityOut: 0,
                    balanceAfter: updatedBatch.availableQuantity,
                    unitCost: soldBatch.unitCost,
                    notes: "Stock restored after sale cancellation",
                    performedBy: req.user._id,
                    referenceNumber: sale.invoiceNumber,
                    referenceId: sale._id
                });
            }
        }

        sale.status = "cancelled";
        sale.cancelledAt = new Date();
        sale.cancelledBy = req.user._id;
        sale.cancellationReason = reason;

        if (sale.amountPaid > 0) {
            sale.refundedAmount = sale.amountPaid;
            sale.paymentStatus = "refunded";
        }

        await sale.save({ session });

        if (sale.customer) {
            const customer = await Customer.findById(sale.customer)
                .session(session);

            if (customer) {
                await reverseCustomerSale(
                    customer,
                    sale,
                    0,
                    true,
                    0,
                    session
                );
            }
        }

        if (ledgerEntries.length > 0) {
            await StockLedger.insertMany(ledgerEntries, { session });
        }

        await session.commitTransaction();

        res.status(200).json({
            success: true,
            message: "Sale cancelled and stock restored successfully",
            sale
        });
    } catch (error) {
        if (session.inTransaction()) {
            await session.abortTransaction();
        }

        res.status(400).json({
            success: false,
            message: error.message
        });
    } finally {
        await session.endSession();
    }
};

const recordPayment = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid sale ID"
            });
        }

        const sale = await Sale.findOne(getSaleFilter(req));

        if (!sale) {
            return res.status(404).json({
                success: false,
                message: "Sale not found"
            });
        }

        if (sale.status === "cancelled" || sale.status === "returned") {
            return res.status(400).json({
                success: false,
                message: "Payment cannot be added to this sale"
            });
        }

        const amount = Number(req.body.amount);
        const paymentMethod = req.body.paymentMethod || "cash";

        if (!Number.isFinite(amount) || amount <= 0) {
            return res.status(400).json({
                success: false,
                message: "Valid payment amount is required"
            });
        }

        if (!validPaymentMethods.includes(paymentMethod)) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment method"
            });
        }

        const outstandingAmount = roundMoney(
            sale.totalAmount - sale.amountPaid
        );

        if (amount > outstandingAmount) {
            return res.status(400).json({
                success: false,
                message: `Payment exceeds outstanding amount: ${outstandingAmount}`
            });
        }

        sale.amountPaid = roundMoney(sale.amountPaid + amount);
        sale.paymentMethod = paymentMethod;

        sale.paymentStatus =
            sale.amountPaid >= sale.totalAmount
                ? "paid"
                : "partially_paid";

        await sale.save();

        res.status(200).json({
            success: true,
            message: "Payment recorded successfully",
            outstandingAmount: roundMoney(
                sale.totalAmount - sale.amountPaid
            ),
            sale
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = {
    createSale,
    getAllSales,
    getSalesSummary,
    getSaleById,
    processSaleReturn,
    cancelSale,
    recordPayment
};
