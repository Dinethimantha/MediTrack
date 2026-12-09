
const mongoose = require("mongoose");

const Sale = require("../models/Sale");
const PurchaseOrder = require("../models/PurchaseOrder");
const Branch = require("../models/Branch");
const Expense = require("../models/Expense");

const getBranchFilter = (req, requestedBranch) => {
    if (req.user.role === "admin") {
        return requestedBranch || null;
    }

    if (!req.user.branch) {
        throw new Error("Your account is not assigned to a branch");
    }

    if (
        requestedBranch &&
        requestedBranch.toString() !== req.user.branch.toString()
    ) {
        throw new Error("You are not authorized to access this branch");
    }

    return req.user.branch;
};

const validateBranchId = (branchId) => {
    if (branchId && !mongoose.isValidObjectId(branchId)) {
        throw new Error("Invalid branch ID");
    }
};

const getDateFilter = (startDate, endDate, field = "createdAt") => {
    const filter = {};

    if (!startDate && !endDate) {
        return filter;
    }

    filter[field] = {};

    if (startDate) {
        const start = new Date(startDate);

        if (Number.isNaN(start.getTime())) {
            throw new Error("Invalid start date");
        }

        if (!(startDate instanceof Date)) {
            start.setHours(0, 0, 0, 0);
        }

        filter[field].$gte = start;
    }

    if (endDate) {
        const end = new Date(endDate);

        if (Number.isNaN(end.getTime())) {
            throw new Error("Invalid end date");
        }

        if (!(endDate instanceof Date)) {
            end.setHours(23, 59, 59, 999);
        }

        filter[field].$lte = end;
    }

    if (
        filter[field].$gte &&
        filter[field].$lte &&
        filter[field].$gte > filter[field].$lte
    ) {
        throw new Error("Start date cannot be after end date");
    }

    return filter;
};

const getLocalDateRange = (dateValue) => {
    let selectedDate;

    if (
        typeof dateValue === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(dateValue)
    ) {
        const [year, month, day] = dateValue.split("-").map(Number);

        selectedDate = new Date(year, month - 1, day);

        if (
            selectedDate.getFullYear() !== year ||
            selectedDate.getMonth() !== month - 1 ||
            selectedDate.getDate() !== day
        ) {
            throw new Error("Invalid date");
        }
    } else {
        selectedDate = dateValue ? new Date(dateValue) : new Date();

        if (Number.isNaN(selectedDate.getTime())) {
            throw new Error("Invalid date");
        }
    }

    const start = new Date(selectedDate);
    start.setHours(0, 0, 0, 0);

    const end = new Date(selectedDate);
    end.setHours(23, 59, 59, 999);

    return { start, end };
};

const buildSalesFilter = (req, startDate, endDate, branch) => {
    const branchId = getBranchFilter(req, branch);

    validateBranchId(branchId);

    const filter = {
        status: { $ne: "cancelled" },
        ...getDateFilter(startDate, endDate, "saleDate")
    };

    if (branchId) {
        filter.branch = new mongoose.Types.ObjectId(
            branchId.toString()
        );
    }

    return filter;
};

const getEmptySalesSummary = () => ({
    totalSales: 0,
    totalDiscount: 0,
    totalTax: 0,
    totalRefunds: 0,
    totalCollected: 0,
    netSales: 0,
    netCollected: 0,
    totalInvoices: 0
});

const getSalesSummary = (sales) => {
    const summary = sales.reduce(
        (result, sale) => {
            result.totalSales += sale.totalAmount || 0;
            result.totalDiscount += sale.discount || 0;
            result.totalTax += sale.tax || 0;
            result.totalRefunds += sale.refundedAmount || 0;
            result.totalCollected += sale.amountPaid || 0;
            result.totalInvoices += 1;

            return result;
        },
        getEmptySalesSummary()
    );

    summary.netSales = summary.totalSales - summary.totalRefunds;
    summary.netCollected = summary.totalCollected - summary.totalRefunds;

    return summary;
};

// Sales Report
const getSalesReport = async (req, res) => {
    try {
        const { startDate, endDate, branch } = req.query;

        const filter = buildSalesFilter(
            req,
            startDate,
            endDate,
            branch
        );

        const sales = await Sale.find(filter)
            .populate("branch", "branchName branchCode")
            .populate("customer", "customerName phone email membershipLevel loyaltyPoints")
            .populate("soldBy", "fullName")
            .sort({ saleDate: -1 });

        return res.status(200).json({
            success: true,
            summary: getSalesSummary(sales),
            sales
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Purchase Report
const getPurchaseReport = async (req, res) => {
    try {
        const { startDate, endDate, branch } = req.query;

        const branchId = getBranchFilter(req, branch);

        validateBranchId(branchId);

        const filter = {
            status: { $nin: ["draft", "cancelled"] },
            ...getDateFilter(startDate, endDate, "createdAt")
        };

        if (branchId) {
            filter.branch = branchId;
        }

        const purchases = await PurchaseOrder.find(filter)
            .populate("branch", "branchName branchCode")
            .populate("supplier", "supplierName supplierCode")
            .populate("createdBy", "fullName")
            .sort({ createdAt: -1 });

        const summary = purchases.reduce(
            (result, purchase) => {
                result.totalPurchaseOrders += 1;
                result.orderedAmount += purchase.totalAmount || 0;

                for (const item of purchase.items || []) {
                    const orderedQuantity = item.quantity || 0;
                    const receivedQuantity = item.receivedQuantity || 0;
                    const unitCost = item.unitCost || 0;

                    result.totalOrderedUnits += orderedQuantity;
                    result.totalReceivedUnits += receivedQuantity;
                    result.receivedAmount += receivedQuantity * unitCost;
                }

                return result;
            },
            {
                totalPurchaseOrders: 0,
                orderedAmount: 0,
                receivedAmount: 0,
                pendingAmount: 0,
                totalOrderedUnits: 0,
                totalReceivedUnits: 0
            }
        );

        summary.pendingAmount = Math.max(
            0,
            summary.orderedAmount - summary.receivedAmount
        );

        return res.status(200).json({
            success: true,
            summary,
            purchases
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Profit Report
const getProfitReport = async (req, res) => {
    try {
        const { startDate, endDate, branch } = req.query;

        const filter = buildSalesFilter(
            req,
            startDate,
            endDate,
            branch
        );

        const sales = await Sale.find(filter);

        let grossRevenue = 0;
        let totalTax = 0;
        let totalRefunds = 0;
        let costOfGoodsSold = 0;
        let resalableReturnedCost = 0;
        let refundRevenueBeforeTax = 0;

        for (const sale of sales) {
            const saleTotal = sale.totalAmount || 0;
            const saleTax = sale.tax || 0;
            const saleRefunds = sale.refundedAmount || 0;

            const revenueBeforeTax = Math.max(
                0,
                saleTotal - saleTax
            );

            grossRevenue += revenueBeforeTax;
            totalTax += saleTax;
            totalRefunds += saleRefunds;

            if (saleTotal > 0) {
                refundRevenueBeforeTax +=
                    saleRefunds * (revenueBeforeTax / saleTotal);
            }

            const saleItems = sale.items || [];

            for (const item of saleItems) {
                const batches = item.batches || [];

                if (batches.length > 0) {
                    for (const batch of batches) {
                        costOfGoodsSold +=
                            (batch.unitCost || 0) *
                            (batch.quantity || 0);
                    }
                } else {
                    costOfGoodsSold +=
                        (item.unitCost || 0) *
                        (item.quantity || 0);
                }
            }

            for (const saleReturn of sale.saleReturns || []) {
                for (const returnedItem of saleReturn.items || []) {
                    if (returnedItem.condition !== "resalable") {
                        continue;
                    }

                    const originalItem = saleItems.find(
                        item =>
                            item._id.toString() ===
                            returnedItem.saleItem.toString()
                    );

                    if (!originalItem) {
                        continue;
                    }

                    const originalBatch = (originalItem.batches || []).find(
                        batch =>
                            batch.batch.toString() ===
                            returnedItem.batch.toString()
                    );

                    const returnedQuantity = returnedItem.quantity || 0;

                    const returnedCost = originalBatch
                        ? (originalBatch.unitCost || 0) * returnedQuantity
                        : (originalItem.unitCost || 0) * returnedQuantity;

                    resalableReturnedCost += returnedCost;
                }
            }
        }

        costOfGoodsSold = Math.max(
            0,
            costOfGoodsSold - resalableReturnedCost
        );

        const netRevenue = grossRevenue - refundRevenueBeforeTax;

        const refundedTax = Math.max(
            0,
            totalRefunds - refundRevenueBeforeTax
        );

        const netTaxCollected = Math.max(
            0,
            totalTax - refundedTax
        );

        const grossProfit = netRevenue - costOfGoodsSold;

        const profitMargin = netRevenue > 0
            ? Number(
                ((grossProfit / netRevenue) * 100).toFixed(2)
            )
            : 0;

        return res.status(200).json({
            success: true,
            report: {
                grossRevenue,
                totalRefunds,
                refundRevenueBeforeTax,
                netRevenue,
                totalTax,
                netTaxCollected,
                costOfGoodsSold,
                resalableReturnedCost,
                grossProfit,
                profitMargin,
                totalSales: sales.length
            }
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Payment Method Report
const getPaymentMethodReport = async (req, res) => {
    try {
        const { startDate, endDate, branch } = req.query;

        const filter = buildSalesFilter(
            req,
            startDate,
            endDate,
            branch
        );

        const summary = await Sale.aggregate([
            { $match: filter },
            {
                $group: {
                    _id: "$paymentMethod",
                    totalTransactions: { $sum: 1 },
                    totalSales: { $sum: "$totalAmount" },
                    totalCollected: { $sum: "$amountPaid" },
                    totalRefunds: { $sum: "$refundedAmount" }
                }
            },
            {
                $project: {
                    _id: 1,
                    totalTransactions: 1,
                    totalSales: 1,
                    totalCollected: 1,
                    totalRefunds: 1,
                    netSales: {
                        $subtract: ["$totalSales", "$totalRefunds"]
                    },
                    netCollected: {
                        $subtract: ["$totalCollected", "$totalRefunds"]
                    }
                }
            },
            { $sort: { totalSales: -1 } }
        ]);

        return res.status(200).json({
            success: true,
            summary
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Branch Financial Report
const getBranchFinancialReport = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        const requestedBranchId = req.params.branchId || null;

        validateBranchId(requestedBranchId);

        let branches;

        if (req.user.role === "admin") {
            if (requestedBranchId) {
                const branch = await Branch.findById(requestedBranchId)
                    .select("branchName branchCode");

                if (!branch) {
                    return res.status(404).json({
                        success: false,
                        message: "Branch not found"
                    });
                }

                branches = [branch];
            } else {
                branches = await Branch.find({ isActive: true })
                    .select("branchName branchCode");
            }
        } else {
            if (!req.user.branch) {
                return res.status(403).json({
                    success: false,
                    message: "Your account is not assigned to a branch"
                });
            }

            const userBranchId = req.user.branch.toString();

            if (
                requestedBranchId &&
                requestedBranchId !== userBranchId
            ) {
                return res.status(403).json({
                    success: false,
                    message: "You are not authorized to access this branch"
                });
            }

            const branch = await Branch.findById(userBranchId)
                .select("branchName branchCode");

            if (!branch) {
                return res.status(404).json({
                    success: false,
                    message: "Branch not found"
                });
            }

            branches = [branch];
        }

        const dateFilter = getDateFilter(
            startDate,
            endDate,
            "saleDate"
        );

        const branchIds = branches.map(
            branch => new mongoose.Types.ObjectId(
                branch._id.toString()
            )
        );

        const salesReport = await Sale.aggregate([
            {
                $match: {
                    branch: { $in: branchIds },
                    status: { $ne: "cancelled" },
                    ...dateFilter
                }
            },
            {
                $group: {
                    _id: "$branch",
                    totalSales: { $sum: "$totalAmount" },
                    totalCollected: { $sum: "$amountPaid" },
                    totalRefunds: { $sum: "$refundedAmount" },
                    totalInvoices: { $sum: 1 }
                }
            }
        ]);

        const reportMap = new Map(
            salesReport.map(item => [
                item._id.toString(),
                item
            ])
        );

        const report = branches.map(branch => {
            const data = reportMap.get(branch._id.toString()) || {};

            const totalSales = data.totalSales || 0;
            const totalCollected = data.totalCollected || 0;
            const totalRefunds = data.totalRefunds || 0;

            return {
                branchId: branch._id,
                branchName: branch.branchName,
                branchCode: branch.branchCode,
                totalSales,
                totalCollected,
                totalRefunds,
                netSales: totalSales - totalRefunds,
                netCollected: totalCollected - totalRefunds,
                totalInvoices: data.totalInvoices || 0
            };
        });

        return res.status(200).json({
            success: true,
            count: report.length,
            report
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Daily Sales Report
const getDailySalesReport = async (req, res) => {
    try {
        const { date, branch } = req.query;

        const { start, end } = getLocalDateRange(date);

        const filter = buildSalesFilter(
            req,
            start,
            end,
            branch
        );

        const summary = await Sale.aggregate([
            { $match: filter },
            {
                $group: {
                    _id: null,
                    totalSales: { $sum: "$totalAmount" },
                    totalCollected: { $sum: "$amountPaid" },
                    totalRefunds: { $sum: "$refundedAmount" },
                    totalInvoices: { $sum: 1 }
                }
            }
        ]);

        const result = summary[0] || {
            totalSales: 0,
            totalCollected: 0,
            totalRefunds: 0,
            totalInvoices: 0
        };

        result.netSales = result.totalSales - result.totalRefunds;
        result.netCollected = result.totalCollected - result.totalRefunds;

        return res.status(200).json({
            success: true,
            date: start,
            summary: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Monthly Sales Report
const getMonthlySalesReport = async (req, res) => {
    try {
        const { year, month, branch } = req.query;

        const selectedYear = year === undefined
            ? new Date().getFullYear()
            : Number(year);

        const selectedMonth = month === undefined
            ? new Date().getMonth() + 1
            : Number(month);

        if (
            !Number.isInteger(selectedYear) ||
            selectedYear < 2000 ||
            selectedYear > 2100 ||
            !Number.isInteger(selectedMonth) ||
            selectedMonth < 1 ||
            selectedMonth > 12
        ) {
            return res.status(400).json({
                success: false,
                message: "Valid year and month are required"
            });
        }

        const start = new Date(
            selectedYear,
            selectedMonth - 1,
            1
        );

        start.setHours(0, 0, 0, 0);

        const end = new Date(
            selectedYear,
            selectedMonth,
            0,
            23,
            59,
            59,
            999
        );

        const filter = buildSalesFilter(
            req,
            start,
            end,
            branch
        );

        const summary = await Sale.aggregate([
            { $match: filter },
            {
                $group: {
                    _id: null,
                    totalSales: { $sum: "$totalAmount" },
                    totalCollected: { $sum: "$amountPaid" },
                    totalRefunds: { $sum: "$refundedAmount" },
                    totalInvoices: { $sum: 1 }
                }
            }
        ]);

        const result = summary[0] || {
            totalSales: 0,
            totalCollected: 0,
            totalRefunds: 0,
            totalInvoices: 0
        };

        result.netSales = result.totalSales - result.totalRefunds;
        result.netCollected = result.totalCollected - result.totalRefunds;

        return res.status(200).json({
            success: true,
            year: selectedYear,
            month: selectedMonth,
            summary: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Expenses Report
const getExpensesReport = async (req, res) => {
    try {
        const { startDate, endDate, branch, category, paymentMethod } = req.query;

        const branchId = getBranchFilter(req, branch);
        validateBranchId(branchId);

        const filter = {
            ...getDateFilter(startDate, endDate, "expenseDate")
        };

        if (branchId) {
            filter.branch = branchId;
        }

        if (category) {
            filter.category = category;
        }

        if (paymentMethod) {
            filter.paymentMethod = paymentMethod;
        }

        const expenses = await Expense.find(filter)
            .populate("branch", "branchName branchCode")
            .populate("recordedBy", "fullName")
            .sort({ expenseDate: -1 });

        const summary = {
            totalExpenses: 0,
            totalRecords: expenses.length,
            categoryBreakdown: [],
            paymentMethodBreakdown: [],
            branchBreakdown: []
        };

        const categoryMap = new Map();
        const paymentMap = new Map();
        const branchMap = new Map();

        for (const expense of expenses) {
            const amount = expense.amount || 0;

            summary.totalExpenses += amount;

            categoryMap.set(
                expense.category,
                (categoryMap.get(expense.category) || 0) + amount
            );

            paymentMap.set(
                expense.paymentMethod,
                (paymentMap.get(expense.paymentMethod) || 0) + amount
            );

            const currentBranch = expense.branch;
            const branchKey = currentBranch?._id?.toString() || "unknown";

            if (!branchMap.has(branchKey)) {
                branchMap.set(branchKey, {
                    branchId: currentBranch?._id || null,
                    branchName: currentBranch?.branchName || "Unknown Branch",
                    branchCode: currentBranch?.branchCode || "",
                    totalExpenses: 0,
                    totalRecords: 0
                });
            }

            const branchData = branchMap.get(branchKey);
            branchData.totalExpenses += amount;
            branchData.totalRecords += 1;
        }

        summary.categoryBreakdown = Array.from(categoryMap, ([categoryName, amount]) => ({
            category: categoryName,
            amount
        })).sort((a, b) => b.amount - a.amount);

        summary.paymentMethodBreakdown = Array.from(paymentMap, ([method, amount]) => ({
            paymentMethod: method,
            amount
        })).sort((a, b) => b.amount - a.amount);

        summary.branchBreakdown = Array.from(branchMap.values())
            .sort((a, b) => b.totalExpenses - a.totalExpenses);

        return res.status(200).json({
            success: true,
            summary,
            expenses
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Fast Moving Items Report
const getFastMovingItemsReport = async (req, res) => {
    try {
        const { startDate, endDate, branch, limit } = req.query;

        const filter = buildSalesFilter(
            req,
            startDate,
            endDate,
            branch
        );

        const parsedLimit = limit === undefined ? 20 : Number(limit);

        if (
            !Number.isInteger(parsedLimit) ||
            parsedLimit < 1 ||
            parsedLimit > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "Limit must be between 1 and 100"
            });
        }

        const items = await Sale.aggregate([
            { $match: filter },
            { $unwind: "$items" },
            {
                $addFields: {
                    netQuantity: {
                        $max: [
                            0,
                            {
                                $subtract: [
                                    "$items.quantity",
                                    { $ifNull: ["$items.returnedQuantity", 0] }
                                ]
                            }
                        ]
                    },
                    itemSalesValue: {
                        $cond: [
                            { $gt: ["$items.quantity", 0] },
                            {
                                $multiply: [
                                    { $ifNull: ["$items.totalPrice", 0] },
                                    {
                                        $divide: [
                                            {
                                                $max: [
                                                    0,
                                                    {
                                                        $subtract: [
                                                            "$items.quantity",
                                                            { $ifNull: ["$items.returnedQuantity", 0] }
                                                        ]
                                                    }
                                                ]
                                            },
                                            "$items.quantity"
                                        ]
                                    }
                                ]
                            },
                            0
                        ]
                    }
                }
            },
            {
                $group: {
                    _id: "$items.medicine",
                    totalQuantitySold: { $sum: "$items.quantity" },
                    totalReturnedQuantity: {
                        $sum: { $ifNull: ["$items.returnedQuantity", 0] }
                    },
                    netQuantitySold: { $sum: "$netQuantity" },
                    totalSalesValue: { $sum: "$itemSalesValue" },
                    invoiceCount: { $sum: 1 }
                }
            },
            {
                $lookup: {
                    from: "medicines",
                    localField: "_id",
                    foreignField: "_id",
                    as: "medicine"
                }
            },
            { $unwind: { path: "$medicine", preserveNullAndEmptyArrays: true } },
            {
                $project: {
                    _id: 0,
                    medicineId: "$_id",
                    medicineName: "$medicine.medicineName",
                    medicineCode: "$medicine.medicineCode",
                    category: "$medicine.category",
                    dosage: "$medicine.dosage",
                    unit: "$medicine.unit",
                    totalQuantitySold: 1,
                    totalReturnedQuantity: 1,
                    netQuantitySold: 1,
                    totalSalesValue: 1,
                    invoiceCount: 1
                }
            },
            { $match: { netQuantitySold: { $gt: 0 } } },
            { $sort: { netQuantitySold: -1, totalSalesValue: -1 } },
            { $limit: parsedLimit }
        ]);

        const summary = items.reduce(
            (result, item) => {
                result.totalItems += 1;
                result.totalQuantitySold += item.totalQuantitySold || 0;
                result.totalReturnedQuantity += item.totalReturnedQuantity || 0;
                result.netQuantitySold += item.netQuantitySold || 0;
                result.totalSalesValue += item.totalSalesValue || 0;
                return result;
            },
            {
                totalItems: 0,
                totalQuantitySold: 0,
                totalReturnedQuantity: 0,
                netQuantitySold: 0,
                totalSalesValue: 0
            }
        );

        const rankedItems = items.map((item, index) => ({
            rank: index + 1,
            ...item
        }));

        return res.status(200).json({
            success: true,
            summary,
            items: rankedItems
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Loyalty Customer Income Report
const getLoyaltyCustomerIncomeReport = async (req, res) => {
    try {
        const { startDate, endDate, branch, membershipLevel } = req.query;

        const filter = buildSalesFilter(
            req,
            startDate,
            endDate,
            branch
        );

        filter.customer = { $ne: null };

        const sales = await Sale.find(filter)
            .populate(
                "customer",
                "customerName phone email membershipLevel loyaltyPoints"
            )
            .populate("branch", "branchName branchCode")
            .sort({ saleDate: -1 });

        const customerMap = new Map();

        let totalIncome = 0;
        let totalRefunds = 0;
        let totalInvoices = 0;

        for (const sale of sales) {
            const customer = sale.customer;

            if (!customer) {
                continue;
            }

            if (
                membershipLevel &&
                customer.membershipLevel !== membershipLevel
            ) {
                continue;
            }

            const saleAmount = sale.totalAmount || 0;
            const refundAmount = sale.refundedAmount || 0;
            const netIncome = Math.max(0, saleAmount - refundAmount);

            const customerId = customer._id.toString();

            if (!customerMap.has(customerId)) {
                customerMap.set(customerId, {
                    customerId: customer._id,
                    customerName: customer.customerName,
                    phone: customer.phone,
                    email: customer.email,
                    membershipLevel: customer.membershipLevel,
                    loyaltyPoints: customer.loyaltyPoints,
                    totalInvoices: 0,
                    totalPurchases: 0,
                    totalRefunds: 0,
                    netIncome: 0,
                    branches: []
                });
            }

            const customerData = customerMap.get(customerId);

            customerData.totalInvoices += 1;
            customerData.totalPurchases += saleAmount;
            customerData.totalRefunds += refundAmount;
            customerData.netIncome += netIncome;

            const branchName = sale.branch?.branchName || "Unknown Branch";

            if (!customerData.branches.includes(branchName)) {
                customerData.branches.push(branchName);
            }

            totalIncome += netIncome;
            totalRefunds += refundAmount;
            totalInvoices += 1;
        }

        const customers = Array.from(customerMap.values())
            .sort((a, b) => b.netIncome - a.netIncome);

        const summary = {
            totalCustomers: customers.length,
            totalInvoices,
            totalPurchases: customers.reduce(
                (total, customer) => total + customer.totalPurchases,
                0
            ),
            totalRefunds,
            totalIncome
        };

        return res.status(200).json({
            success: true,
            summary,
            customers
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = {
    getSalesReport,
    getPurchaseReport,
    getProfitReport,
    getPaymentMethodReport,
    getBranchFinancialReport,
    getDailySalesReport,
    getMonthlySalesReport,
    getExpensesReport,
    getFastMovingItemsReport,
    getLoyaltyCustomerIncomeReport
};
