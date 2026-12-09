
const mongoose = require("mongoose");
const GRN = require("../models/GRN");
const Branch = require("../models/Branch");
const Supplier = require("../models/Supplier");
const Medicine = require("../models/Medicine");
const PurchaseOrder = require("../models/PurchaseOrder");
const StockBatch = require("../models/StockBatch");
const StockLedger = require("../models/StockLedger");

const RECEIVABLE_PO_STATUSES = [
    "ordered",
    "partially_received",
    "received"
];

const generateGRNNumber = async () => {
    const now = new Date();

    const datePart = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0"),
        String(now.getDate()).padStart(2, "0")
    ].join("");

    const prefix = `GRN-${datePart}`;

    const lastGRN = await GRN.findOne({
        grnNumber: new RegExp(`^${prefix}-`)
    }).sort({ grnNumber: -1 });

    const nextNumber = lastGRN
        ? Number(lastGRN.grnNumber.split("-").pop()) + 1
        : 1;

    return `${prefix}-${String(nextNumber).padStart(4, "0")}`;
};

const getCompletedGRNQuantities = async (
    purchaseOrderId,
    session = null
) => {
    const pipeline = [
        {
            $match: {
                purchaseOrder: new mongoose.Types.ObjectId(purchaseOrderId),
                status: "completed"
            }
        },
        {
            $unwind: "$items"
        },
        {
            $group: {
                _id: "$items.medicine",
                totalReceived: {
                    $sum: "$items.receivedQuantity"
                }
            }
        }
    ];

    let query = GRN.aggregate(pipeline);

    if (session) {
        query = query.session(session);
    }

    const results = await query;
    const quantities = {};

    results.forEach(item => {
        quantities[item._id.toString()] = Number(
            item.totalReceived || 0
        );
    });

    return quantities;
};

const getRemainingPOQuantity = (
    order,
    orderItem,
    completedQuantities
) => {
    const medicineId = orderItem.medicine.toString();

    if (order.status === "received") {
        const recordedQuantity = Number(
            orderItem.receivedQuantity || orderItem.quantity || 0
        );

        const alreadyRecorded = Number(
            completedQuantities[medicineId] || 0
        );

        return Math.max(
            0,
            recordedQuantity - alreadyRecorded
        );
    }

    return Math.max(
        0,
        Number(orderItem.quantity || 0) -
        Number(orderItem.receivedQuantity || 0)
    );
};

const getLocalDateOnly = value => {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return null;
    }

    return new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate()
    );
};

const getTodayDateOnly = () => {
    const today = new Date();

    return new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate()
    );
};

const validateGRNReceivedDate = receivedDate => {
    const date = new Date(receivedDate);

    if (Number.isNaN(date.getTime())) {
        return {
            valid: false,
            message: "Invalid received date"
        };
    }

    const receivedDay = getLocalDateOnly(date);

    if (receivedDay > getTodayDateOnly()) {
        return {
            valid: false,
            message: "Received date cannot be a future date"
        };
    }

    return {
        valid: true,
        date
    };
};

const validateGRNItems = async (items, receivedDate) => {
    if (!Array.isArray(items) || items.length === 0) {
        return {
            valid: false,
            message: "GRN must contain at least one item"
        };
    }

    const today = getTodayDateOnly();
    const receivedDay = getLocalDateOnly(receivedDate);

    if (!receivedDay) {
        return {
            valid: false,
            message: "Invalid received date"
        };
    }

    const processedItems = [];
    const batchNumbers = new Set();
    let totalAmount = 0;

    for (const item of items) {
        if (
            !mongoose.isValidObjectId(item.medicine) ||
            !item.batchNumber ||
            !Number.isInteger(Number(item.receivedQuantity)) ||
            Number(item.receivedQuantity) < 1 ||
            !Number.isInteger(Number(item.freeQuantity || 0)) ||
            Number(item.freeQuantity || 0) < 0 ||
            !Number.isFinite(Number(item.purchasePrice)) ||
            Number(item.purchasePrice) < 0 ||
            !Number.isFinite(Number(item.sellingPrice)) ||
            Number(item.sellingPrice) < 0 ||
            !item.expiryDate
        ) {
            return {
                valid: false,
                message: "Invalid medicine, batch or quantity details"
            };
        }

        const batchNumber = String(item.batchNumber).trim();

        if (!batchNumber) {
            return {
                valid: false,
                message: "Batch number is required"
            };
        }

        const batchKey = `${item.medicine.toString()}_${batchNumber.toLowerCase()}`;

        if (batchNumbers.has(batchKey)) {
            return {
                valid: false,
                message: `Duplicate batch number ${batchNumber} for the same medicine`
            };
        }

        batchNumbers.add(batchKey);

        const medicine = await Medicine.findOne({
            _id: item.medicine,
            isActive: true
        });

        if (!medicine) {
            return {
                valid: false,
                message: `Active medicine not found: ${item.medicine}`
            };
        }

        const expiryDate = new Date(item.expiryDate);

        if (Number.isNaN(expiryDate.getTime())) {
            return {
                valid: false,
                message: `Invalid expiry date for batch ${batchNumber}`
            };
        }

        const expiryDay = getLocalDateOnly(expiryDate);

        if (expiryDay < today) {
            return {
                valid: false,
                message: `Expiry date cannot be in the past for batch ${batchNumber}`
            };
        }

        if (expiryDay <= receivedDay) {
            return {
                valid: false,
                message: `Expiry date must be after the received date for batch ${batchNumber}`
            };
        }

        let manufacturingDate = null;

        if (item.manufacturingDate) {
            manufacturingDate = new Date(item.manufacturingDate);

            if (Number.isNaN(manufacturingDate.getTime())) {
                return {
                    valid: false,
                    message: `Invalid manufacturing date for batch ${batchNumber}`
                };
            }

            const manufacturingDay =
                getLocalDateOnly(manufacturingDate);

            if (manufacturingDay > today) {
                return {
                    valid: false,
                    message: `Manufacturing date cannot be in the future for batch ${batchNumber}`
                };
            }

            if (manufacturingDay > receivedDay) {
                return {
                    valid: false,
                    message: `Manufacturing date cannot be after the received date for batch ${batchNumber}`
                };
            }

            if (manufacturingDay >= expiryDay) {
                return {
                    valid: false,
                    message: `Manufacturing date must be before the expiry date for batch ${batchNumber}`
                };
            }
        }

        const receivedQuantity = Number(item.receivedQuantity);
        const freeQuantity = Number(item.freeQuantity || 0);
        const purchasePrice = Number(item.purchasePrice);
        const sellingPrice = Number(item.sellingPrice);

        const totalCost = receivedQuantity * purchasePrice;

        totalAmount += totalCost;

        processedItems.push({
            medicine: medicine._id,
            batchNumber,
            orderedQuantity: Number(item.orderedQuantity || 0),
            receivedQuantity,
            freeQuantity,
            manufacturingDate,
            expiryDate,
            purchasePrice,
            sellingPrice,
            totalCost
        });
    }

    return {
        valid: true,
        items: processedItems,
        totalAmount
    };
};

const populateGRN = query => {
    return query
        .populate("purchaseOrder", "poNumber status")
        .populate("supplier", "supplierName supplierCode")
        .populate("branch", "branchName branchCode")
        .populate("items.medicine", "medicineName medicineCode")
        .populate("receivedBy", "fullName email");
};

const validatePurchaseOrderItems = async (
    order,
    items,
    session = null
) => {
    const completedQuantities = await getCompletedGRNQuantities(
        order._id,
        session
    );

    const receivedByMedicine = {};

    for (const grnItem of items) {
        const medicineId = grnItem.medicine.toString();

        const orderItem = order.items.find(
            item => item.medicine.toString() === medicineId
        );

        if (!orderItem) {
            throw new Error(
                "A GRN medicine is not included in the purchase order"
            );
        }

        receivedByMedicine[medicineId] =
            (receivedByMedicine[medicineId] || 0) +
            Number(grnItem.receivedQuantity);
    }

    for (const [medicineId, totalReceived] of Object.entries(
        receivedByMedicine
    )) {
        const orderItem = order.items.find(
            item => item.medicine.toString() === medicineId
        );

        const remaining = getRemainingPOQuantity(
            order,
            orderItem,
            completedQuantities
        );

        if (totalReceived > remaining) {
            throw new Error(
                `Received quantity exceeds the remaining quantity for medicine ${medicineId}. Remaining quantity: ${remaining}`
            );
        }

        items.forEach(item => {
            if (item.medicine.toString() === medicineId) {
                item.orderedQuantity = Number(orderItem.quantity || 0);
            }
        });
    }
};

const createGRN = async (req, res) => {
    try {
        const {
            purchaseOrder,
            supplier,
            branch,
            items,
            receivedDate,
            notes
        } = req.body;

        if (!supplier || !branch || !receivedDate) {
            return res.status(400).json({
                success: false,
                message: "Please provide supplier, branch and received date"
            });
        }

        if (
            !mongoose.isValidObjectId(supplier) ||
            !mongoose.isValidObjectId(branch)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid supplier or branch ID"
            });
        }

        if (
            purchaseOrder &&
            !mongoose.isValidObjectId(purchaseOrder)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid purchase order ID"
            });
        }

        const receivedDateValidation =
            validateGRNReceivedDate(receivedDate);

        if (!receivedDateValidation.valid) {
            return res.status(400).json({
                success: false,
                message: receivedDateValidation.message
            });
        }

        const date = receivedDateValidation.date;

        const branchExists = await Branch.findOne({
            _id: branch,
            isActive: true
        });

        if (!branchExists) {
            return res.status(404).json({
                success: false,
                message: "Active branch not found"
            });
        }

        if (
            req.user.role === "branch_manager" &&
            req.user.branch?.toString() !== branch.toString()
        ) {
            return res.status(403).json({
                success: false,
                message: "You can only create GRNs for your assigned branch"
            });
        }

        const supplierExists = await Supplier.findOne({
            _id: supplier,
            isActive: true
        });

        if (!supplierExists) {
            return res.status(404).json({
                success: false,
                message: "Active supplier not found"
            });
        }

        let order = null;

        if (purchaseOrder) {
            order = await PurchaseOrder.findById(purchaseOrder);

            if (!order) {
                return res.status(404).json({
                    success: false,
                    message: "Purchase order not found"
                });
            }

            if (
                order.branch.toString() !== branch.toString() ||
                order.supplier.toString() !== supplier.toString()
            ) {
                return res.status(400).json({
                    success: false,
                    message: "GRN branch and supplier must match the purchase order"
                });
            }

            if (!RECEIVABLE_PO_STATUSES.includes(order.status)) {
                return res.status(400).json({
                    success: false,
                    message: "Purchase order is not available for GRN creation"
                });
            }
        }

        const validated = await validateGRNItems(items, date);

        if (!validated.valid) {
            return res.status(400).json({
                success: false,
                message: validated.message
            });
        }

        if (order) {
            try {
                await validatePurchaseOrderItems(
                    order,
                    validated.items
                );
            } catch (error) {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }
        }

        const grnNumber = await generateGRNNumber();

        const [grn] = await GRN.create([{
            grnNumber,
            purchaseOrder: purchaseOrder || null,
            supplier,
            branch,
            receivedDate: date,
            items: validated.items,
            totalAmount: validated.totalAmount,
            notes,
            receivedBy: req.user._id,
            status: "draft"
        }]);

        const populatedGRN = await populateGRN(
            GRN.findById(grn._id)
        );

        res.status(201).json({
            success: true,
            message: "GRN draft created successfully",
            grn: populatedGRN
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to create GRN",
            error: error.message
        });
    }
};

const getAllCompletedGRNQuantities = async (req, res) => {
    try {
        const match = {
            status: "completed",
            purchaseOrder: { $ne: null }
        };

        if (req.user.role === "branch_manager") {
            if (!req.user.branch) {
                return res.status(403).json({
                    success: false,
                    message: "No branch assigned to this account"
                });
            }

            match.branch = new mongoose.Types.ObjectId(
                req.user.branch.toString()
            );
        }

        const results = await GRN.aggregate([
            { $match: match },
            { $unwind: "$items" },
            {
                $group: {
                    _id: {
                        purchaseOrder: "$purchaseOrder",
                        medicine: "$items.medicine"
                    },
                    totalReceived: {
                        $sum: "$items.receivedQuantity"
                    }
                }
            }
        ]);

        const quantities = {};

        results.forEach(item => {
            const purchaseOrderId =
                item._id.purchaseOrder.toString();

            const medicineId =
                item._id.medicine.toString();

            if (!quantities[purchaseOrderId]) {
                quantities[purchaseOrderId] = {};
            }

            quantities[purchaseOrderId][medicineId] =
                Number(item.totalReceived || 0);
        });

        res.status(200).json({
            success: true,
            quantities
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve completed GRN quantities",
            error: error.message
        });
    }
};

const getAllGRNs = async (req, res) => {
    try {
        const {
            search,
            status,
            branch,
            supplier,
            purchaseOrder,
            startDate,
            endDate
        } = req.query;

        const filter = {};

        if (req.user.role === "branch_manager") {
            if (!req.user.branch) {
                return res.status(403).json({
                    success: false,
                    message: "No branch assigned to this account"
                });
            }

            filter.branch = req.user.branch;
        } else if (branch) {
            if (!mongoose.isValidObjectId(branch)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid branch ID"
                });
            }

            filter.branch = branch;
        }

        if (purchaseOrder) {
            if (!mongoose.isValidObjectId(purchaseOrder)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid purchase order ID"
                });
            }

            filter.purchaseOrder = purchaseOrder;
        }

        if (search) {
            const regex = new RegExp(
                search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                "i"
            );

            filter.grnNumber = regex;
        }

        if (status) {
            if (!["draft", "completed", "cancelled"].includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid GRN status"
                });
            }

            filter.status = status;
        }

        if (supplier) {
            if (!mongoose.isValidObjectId(supplier)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid supplier ID"
                });
            }

            filter.supplier = supplier;
        }

        if (startDate || endDate) {
            filter.receivedDate = {};

            if (startDate) {
                const start = new Date(startDate);

                if (Number.isNaN(start.getTime())) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid start date"
                    });
                }

                start.setHours(0, 0, 0, 0);
                filter.receivedDate.$gte = start;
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
                filter.receivedDate.$lte = end;
            }
        }

        const grns = await populateGRN(
            GRN.find(filter).sort({ createdAt: -1 })
        );

        res.status(200).json({
            success: true,
            count: grns.length,
            grns
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve GRNs",
            error: error.message
        });
    }
};

const getGRNById = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid GRN ID"
            });
        }

        const grn = await populateGRN(
            GRN.findById(req.params.id)
        );

        if (!grn) {
            return res.status(404).json({
                success: false,
                message: "GRN not found"
            });
        }

        if (
            req.user.role === "branch_manager" &&
            grn.branch._id.toString() !== req.user.branch?.toString()
        ) {
            return res.status(403).json({
                success: false,
                message: "You cannot access another branch's GRN"
            });
        }

        res.status(200).json({
            success: true,
            grn
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve GRN",
            error: error.message
        });
    }
};

const updateGRN = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid GRN ID"
            });
        }

        const grn = await GRN.findById(req.params.id);

        if (!grn) {
            return res.status(404).json({
                success: false,
                message: "GRN not found"
            });
        }

        if (grn.status !== "draft") {
            return res.status(400).json({
                success: false,
                message: "Only draft GRNs can be updated"
            });
        }

        if (
            req.user.role === "branch_manager" &&
            grn.branch.toString() !== req.user.branch?.toString()
        ) {
            return res.status(403).json({
                success: false,
                message: "You cannot update another branch's GRN"
            });
        }

        const {
            items,
            receivedDate,
            notes
        } = req.body;

        const date = receivedDate
            ? new Date(receivedDate)
            : grn.receivedDate;

        const receivedDateValidation =
            validateGRNReceivedDate(date);

        if (!receivedDateValidation.valid) {
            return res.status(400).json({
                success: false,
                message: receivedDateValidation.message
            });
        }

        if (items !== undefined) {
            const validated = await validateGRNItems(
                items,
                receivedDateValidation.date
            );

            if (!validated.valid) {
                return res.status(400).json({
                    success: false,
                    message: validated.message
                });
            }

            if (grn.purchaseOrder) {
                const order = await PurchaseOrder.findById(
                    grn.purchaseOrder
                );

                if (!order) {
                    return res.status(404).json({
                        success: false,
                        message: "Linked purchase order not found"
                    });
                }

                if (!RECEIVABLE_PO_STATUSES.includes(order.status)) {
                    return res.status(400).json({
                        success: false,
                        message: "Purchase order is not available for GRN"
                    });
                }

                try {
                    await validatePurchaseOrderItems(
                        order,
                        validated.items
                    );
                } catch (error) {
                    return res.status(400).json({
                        success: false,
                        message: error.message
                    });
                }
            }

            grn.items = validated.items;
            grn.totalAmount = validated.totalAmount;
        }

        grn.receivedDate = receivedDateValidation.date;

        if (notes !== undefined) {
            grn.notes = notes;
        }

        await grn.save();

        const updatedGRN = await populateGRN(
            GRN.findById(grn._id)
        );

        res.status(200).json({
            success: true,
            message: "GRN updated successfully",
            grn: updatedGRN
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to update GRN",
            error: error.message
        });
    }
};

const completeGRN = async (req, res) => {
    const session = await mongoose.startSession();

    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid GRN ID"
            });
        }

        let completedGRN;

        await session.withTransaction(async () => {
            const grn = await GRN.findById(
                req.params.id
            ).session(session);

            if (!grn) {
                throw new Error("GRN not found");
            }

            if (grn.status !== "draft") {
                throw new Error("Only draft GRNs can be completed");
            }

            if (
                req.user.role === "branch_manager" &&
                grn.branch.toString() !== req.user.branch?.toString()
            ) {
                throw new Error(
                    "You cannot complete another branch's GRN"
                );
            }

            const branchExists = await Branch.findOne({
                _id: grn.branch,
                isActive: true
            }).session(session);

            const supplierExists = await Supplier.findOne({
                _id: grn.supplier,
                isActive: true
            }).session(session);

            if (!branchExists || !supplierExists) {
                throw new Error(
                    "The GRN branch or supplier is inactive"
                );
            }

            const today = getTodayDateOnly();
            const receivedDay = getLocalDateOnly(grn.receivedDate);

            if (!receivedDay || receivedDay > today) {
                throw new Error(
                    "Received date cannot be a future date"
                );
            }

            for (const item of grn.items) {
                const expiryDay = getLocalDateOnly(item.expiryDate);

                if (!expiryDay) {
                    throw new Error(
                        `Invalid expiry date for batch ${item.batchNumber}`
                    );
                }

                if (expiryDay < today) {
                    throw new Error(
                        `Batch ${item.batchNumber} has expired`
                    );
                }

                if (expiryDay <= receivedDay) {
                    throw new Error(
                        `Expiry date must be after the received date for batch ${item.batchNumber}`
                    );
                }

                if (item.manufacturingDate) {
                    const manufacturingDay =
                        getLocalDateOnly(item.manufacturingDate);

                    if (
                        !manufacturingDay ||
                        manufacturingDay > today ||
                        manufacturingDay > receivedDay ||
                        manufacturingDay >= expiryDay
                    ) {
                        throw new Error(
                            `Invalid manufacturing date for batch ${item.batchNumber}`
                        );
                    }
                }

                const medicine = await Medicine.findOne({
                    _id: item.medicine,
                    isActive: true
                }).session(session);

                if (!medicine) {
                    throw new Error(
                        "An included medicine is inactive or missing"
                    );
                }

                const existingBatch = await StockBatch.findOne({
                    branch: grn.branch,
                    medicine: item.medicine,
                    batchNumber: item.batchNumber
                }).session(session);

                if (existingBatch) {
                    throw new Error(
                        `Batch ${item.batchNumber} already exists for this medicine at this branch`
                    );
                }
            }

            let purchaseOrder = null;

            if (grn.purchaseOrder) {
                purchaseOrder = await PurchaseOrder.findById(
                    grn.purchaseOrder
                ).session(session);

                if (!purchaseOrder) {
                    throw new Error("Linked purchase order not found");
                }

                if (
                    purchaseOrder.branch.toString() !== grn.branch.toString() ||
                    purchaseOrder.supplier.toString() !== grn.supplier.toString()
                ) {
                    throw new Error(
                        "GRN details do not match the purchase order"
                    );
                }

                if (!RECEIVABLE_PO_STATUSES.includes(purchaseOrder.status)) {
                    throw new Error(
                        "Purchase order is not available for receiving"
                    );
                }

                await validatePurchaseOrderItems(
                    purchaseOrder,
                    grn.items,
                    session
                );
            }

            for (const item of grn.items) {
                const totalQuantity =
                    Number(item.receivedQuantity) +
                    Number(item.freeQuantity || 0);

                const [batch] = await StockBatch.create(
                    [{
                        medicine: item.medicine,
                        branch: grn.branch,
                        supplier: grn.supplier,
                        grn: grn._id,
                        batchNumber: item.batchNumber,
                        manufacturingDate: item.manufacturingDate,
                        expiryDate: item.expiryDate,
                        receivedQuantity: totalQuantity,
                        availableQuantity: totalQuantity,
                        freeQuantity: item.freeQuantity,
                        purchasePrice: item.purchasePrice,
                        sellingPrice: item.sellingPrice,
                        status: "available"
                    }],
                    { session }
                );

                await StockLedger.create(
                    [{
                        branch: grn.branch,
                        medicine: item.medicine,
                        batch: batch._id,
                        transactionType: "grn_received",
                        referenceNumber: grn.grnNumber,
                        referenceId: grn._id,
                        quantityIn: totalQuantity,
                        quantityOut: 0,
                        balanceAfter: totalQuantity,
                        unitCost: item.purchasePrice,
                        notes: `Stock received from GRN ${grn.grnNumber}`,
                        performedBy: req.user._id,
                        transactionDate: grn.receivedDate
                    }],
                    { session }
                );

                if (purchaseOrder && purchaseOrder.status !== "received") {
                    const orderItem = purchaseOrder.items.find(
                        orderItem =>
                            orderItem.medicine.toString() ===
                            item.medicine.toString()
                    );

                    orderItem.receivedQuantity =
                        Number(orderItem.receivedQuantity || 0) +
                        Number(item.receivedQuantity);
                }
            }

            if (purchaseOrder && purchaseOrder.status !== "received") {
                const allReceived = purchaseOrder.items.every(
                    item =>
                        Number(item.receivedQuantity || 0) >=
                        Number(item.quantity || 0)
                );

                const anyReceived = purchaseOrder.items.some(
                    item => Number(item.receivedQuantity || 0) > 0
                );

                purchaseOrder.status = allReceived
                    ? "received"
                    : anyReceived
                        ? "partially_received"
                        : "ordered";

                await purchaseOrder.save({ session });
            }

            grn.status = "completed";

            await grn.save({ session });

            completedGRN = grn._id;
        });

        const result = await populateGRN(
            GRN.findById(completedGRN)
        );

        res.status(200).json({
            success: true,
            message: "GRN completed and stock updated successfully",
            grn: result
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: "Failed to complete GRN",
            error: error.message
        });

    } finally {
        await session.endSession();
    }
};

const getNextBatchNumber = async (req, res) => {
    try {
        const { medicine, branch } = req.query;

        if (
            !mongoose.isValidObjectId(medicine) ||
            !mongoose.isValidObjectId(branch)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid medicine or branch ID"
            });
        }

        if (
            req.user.role === "branch_manager" &&
            req.user.branch?.toString() !== branch.toString()
        ) {
            return res.status(403).json({
                success: false,
                message: "You can only access your assigned branch"
            });
        }

        const medicineExists = await Medicine.findOne({
            _id: medicine,
            isActive: true
        }).select("medicineCode");

        if (!medicineExists) {
            return res.status(404).json({
                success: false,
                message: "Active medicine not found"
            });
        }

        const branchExists = await Branch.findOne({
            _id: branch,
            isActive: true
        });

        if (!branchExists) {
            return res.status(404).json({
                success: false,
                message: "Active branch not found"
            });
        }

        const year = new Date().getFullYear();
        const prefix = `${medicineExists.medicineCode}-${year}-B`;

        const escapedPrefix = prefix.replace(
            /[.*+?^${}()|[\]\\]/g,
            "\\$&"
        );

        const batchRegex = new RegExp(`^${escapedPrefix}\\d+$`);

        const [stockBatches, existingGRNs] = await Promise.all([
            StockBatch.find({
                medicine,
                branch,
                batchNumber: batchRegex
            }).select("batchNumber"),

            GRN.find({
                branch,
                status: { $ne: "cancelled" },
                items: {
                    $elemMatch: {
                        medicine,
                        batchNumber: batchRegex
                    }
                }
            }).select("items")
        ]);

        let highestNumber = 0;

        const checkBatch = batchNumber => {
            const match = batchNumber.match(
                new RegExp(`^${escapedPrefix}(\\d+)$`)
            );

            if (match) {
                highestNumber = Math.max(
                    highestNumber,
                    Number(match[1])
                );
            }
        };

        stockBatches.forEach(batch => {
            checkBatch(batch.batchNumber);
        });

        existingGRNs.forEach(grn => {
            grn.items.forEach(item => {
                if (
                    item.medicine.toString() === medicine &&
                    item.batchNumber
                ) {
                    checkBatch(item.batchNumber);
                }
            });
        });

        const nextNumber = String(highestNumber + 1).padStart(3, "0");

        res.status(200).json({
            success: true,
            batchNumber: `${prefix}${nextNumber}`
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to generate batch number",
            error: error.message
        });
    }
};

const cancelGRN = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid GRN ID"
            });
        }

        const grn = await GRN.findById(req.params.id);

        if (!grn) {
            return res.status(404).json({
                success: false,
                message: "GRN not found"
            });
        }

        if (grn.status !== "draft") {
            return res.status(400).json({
                success: false,
                message: "Only draft GRNs can be cancelled"
            });
        }

        if (
            req.user.role === "branch_manager" &&
            grn.branch.toString() !== req.user.branch?.toString()
        ) {
            return res.status(403).json({
                success: false,
                message: "You cannot cancel another branch's GRN"
            });
        }

        grn.status = "cancelled";

        await grn.save();

        res.status(200).json({
            success: true,
            message: "GRN cancelled successfully",
            grn
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to cancel GRN",
            error: error.message
        });
    }
};

module.exports = {
    createGRN,
    getAllGRNs,
    getGRNById,
    updateGRN,
    completeGRN,
    cancelGRN,
    getNextBatchNumber
};