
const mongoose = require("mongoose");
const StockLedger = require("../models/StockLedger");
const StockBatch = require("../models/StockBatch");
const Branch = require("../models/Branch");
const Medicine = require("../models/Medicine");

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const getBranchScope = (user) => {
    if (user.role === "branch_manager") {
        return user.branch?._id || user.branch;
    }

    return null;
};

const buildLedgerFilter = (query, user) => {
    const filter = {};
    const branchScope = getBranchScope(user);

    if (branchScope) {
        filter.branch = branchScope;
    } else if (query.branch) {
        filter.branch = query.branch;
    }

    if (query.medicine) filter.medicine = query.medicine;
    if (query.batch) filter.batch = query.batch;
    if (query.transactionType) filter.transactionType = query.transactionType;

    if (query.referenceNumber) {
        filter.referenceNumber = {
            $regex: query.referenceNumber,
            $options: "i"
        };
    }

    if (query.startDate || query.endDate) {
        filter.transactionDate = {};

        if (query.startDate) {
            const startDate = new Date(query.startDate);

            if (Number.isNaN(startDate.getTime())) {
                throw new Error("Invalid start date");
            }

            filter.transactionDate.$gte = startDate;
        }

        if (query.endDate) {
            const endDate = new Date(query.endDate);

            if (Number.isNaN(endDate.getTime())) {
                throw new Error("Invalid end date");
            }

            endDate.setHours(23, 59, 59, 999);
            filter.transactionDate.$lte = endDate;
        }

        if (
            filter.transactionDate.$gte &&
            filter.transactionDate.$lte &&
            filter.transactionDate.$gte > filter.transactionDate.$lte
        ) {
            throw new Error("Start date cannot be after end date");
        }
    }

    return filter;
};

const populateLedger = (query) => {
    return query
        .populate("branch", "branchName branchCode")
        .populate("medicine", "medicineName medicineCode")
        .populate("batch", "batchNumber expiryDate")
        .populate("performedBy", "fullName email");
};

const getAllStockLedger = async (req, res) => {
    try {
        const filter = buildLedgerFilter(req.query, req.user);

        const page = Math.max(parseInt(req.query.page) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
        const skip = (page - 1) * limit;

        const [entries, total] = await Promise.all([
            populateLedger(
                StockLedger.find(filter)
                    .sort({ transactionDate: -1, createdAt: -1 })
                    .skip(skip)
                    .limit(limit)
            ),
            StockLedger.countDocuments(filter)
        ]);

        res.status(200).json({
            success: true,
            total,
            page,
            pages: Math.ceil(total / limit),
            count: entries.length,
            entries
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

const getStockLedgerById = async (req, res) => {
    try {
        if (!isValidId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid ledger entry ID"
            });
        }

        const entry = await populateLedger(
            StockLedger.findById(req.params.id)
        );

        if (!entry) {
            return res.status(404).json({
                success: false,
                message: "Stock ledger entry not found"
            });
        }

        const branchScope = getBranchScope(req.user);

        if (
            branchScope &&
            entry.branch._id.toString() !== branchScope.toString()
        ) {
            return res.status(403).json({
                success: false,
                message: "You are not allowed to view this ledger entry"
            });
        }

        res.status(200).json({
            success: true,
            entry
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getMedicineStockHistory = async (req, res) => {
    try {
        const { medicineId } = req.params;

        if (!isValidId(medicineId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid medicine ID"
            });
        }

        const medicine = await Medicine.findById(medicineId);

        if (!medicine) {
            return res.status(404).json({
                success: false,
                message: "Medicine not found"
            });
        }

        const filter = buildLedgerFilter(req.query, req.user);
        filter.medicine = medicineId;

        const entries = await populateLedger(
            StockLedger.find(filter).sort({
                transactionDate: -1,
                createdAt: -1
            })
        );

        res.status(200).json({
            success: true,
            medicine: {
                id: medicine._id,
                medicineName: medicine.medicineName,
                medicineCode: medicine.medicineCode
            },
            count: entries.length,
            entries
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

const getStockMovementSummary = async (req, res) => {
    try {
        const filter = buildLedgerFilter(req.query, req.user);

        ["branch", "medicine", "batch"].forEach((field) => {
            if (filter[field]) {
                if (!isValidId(filter[field])) {
                    throw new Error(`Invalid ${field} ID`);
                }

                filter[field] = new mongoose.Types.ObjectId(
                    filter[field].toString()
                );
            }
        });

        const stockBatchFilter = {};

        if (filter.branch) {
            stockBatchFilter.branch = filter.branch;
        }

        if (filter.medicine) {
            stockBatchFilter.medicine = filter.medicine;
        }

        if (filter.batch) {
            stockBatchFilter._id = filter.batch;
        }

        const [movementSummary, stockSummary] = await Promise.all([
            StockLedger.aggregate([
                { $match: filter },
                {
                    $group: {
                        _id: "$transactionType",
                        totalIn: { $sum: "$quantityIn" },
                        totalOut: { $sum: "$quantityOut" },
                        transactionCount: { $sum: 1 }
                    }
                },
                { $sort: { _id: 1 } }
            ]),

            StockBatch.aggregate([
                { $match: stockBatchFilter },
                {
                    $group: {
                        _id: null,
                        totalAvailableStock: {
                            $sum: "$availableQuantity"
                        },
                        totalBatches: { $sum: 1 }
                    }
                }
            ])
        ]);

        res.status(200).json({
            success: true,
            movementSummary,
            currentStock: stockSummary[0] || {
                totalAvailableStock: 0,
                totalBatches: 0
            }
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

const getStockAdjustmentBatches = async (req, res) => {
    try {
        const { branch, medicine } = req.query;

        if (!branch || !medicine) {
            return res.status(400).json({
                success: false,
                message: "Branch and medicine are required"
            });
        }

        if (!isValidId(branch) || !isValidId(medicine)) {
            return res.status(400).json({
                success: false,
                message: "Invalid branch or medicine ID"
            });
        }

        const branchScope = getBranchScope(req.user);

        if (
            branchScope &&
            branchScope.toString() !== branch.toString()
        ) {
            return res.status(403).json({
                success: false,
                message: "You cannot view batches from another branch"
            });
        }

        const selectedBranch = await Branch.findOne({
            _id: branch,
            isActive: true
        });

        if (!selectedBranch) {
            return res.status(404).json({
                success: false,
                message: "Active branch not found"
            });
        }

        const selectedMedicine = await Medicine.findById(medicine);

        if (!selectedMedicine) {
            return res.status(404).json({
                success: false,
                message: "Medicine not found"
            });
        }

        const batches = await StockBatch.find({
            branch,
            medicine
        })
            .select("batchNumber expiryDate availableQuantity status")
            .sort({ expiryDate: 1 });

        res.status(200).json({
            success: true,
            count: batches.length,
            batches
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

const createStockAdjustment = async (req, res) => {
    const session = await mongoose.startSession();

    try {
        const {
            branchId,
            medicineId,
            batchId,
            adjustmentType,
            quantity,
            reason
        } = req.body;

        if (
            !medicineId ||
            !batchId ||
            !adjustmentType ||
            quantity === undefined ||
            !reason?.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Medicine, batch, adjustment type, quantity and reason are required"
            });
        }

        if (
            !isValidId(medicineId) ||
            !isValidId(batchId) ||
            (branchId && !isValidId(branchId))
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid branch, medicine or batch ID"
            });
        }

        if (
            !Number.isInteger(Number(quantity)) ||
            Number(quantity) <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Adjustment quantity must be a positive whole number"
            });
        }

        if (!["increase", "decrease"].includes(adjustmentType)) {
            return res.status(400).json({
                success: false,
                message: "Adjustment type must be increase or decrease"
            });
        }

        let selectedBranch;

        if (req.user.role === "branch_manager") {
            selectedBranch = req.user.branch?._id || req.user.branch;

            if (!selectedBranch) {
                return res.status(400).json({
                    success: false,
                    message: "Your account is not assigned to a branch"
                });
            }

            if (
                branchId &&
                branchId.toString() !== selectedBranch.toString()
            ) {
                return res.status(403).json({
                    success: false,
                    message: "You cannot adjust stock in another branch"
                });
            }
        } else {
            if (!branchId) {
                return res.status(400).json({
                    success: false,
                    message: "Branch ID is required"
                });
            }

            selectedBranch = branchId;
        }

        const branch = await Branch.findOne({
            _id: selectedBranch,
            isActive: true
        });

        if (!branch) {
            return res.status(404).json({
                success: false,
                message: "Active branch not found"
            });
        }

        let createdEntry;

        await session.withTransaction(async () => {
            const batch = await StockBatch.findOne({
                _id: batchId,
                branch: selectedBranch,
                medicine: medicineId
            }).session(session);

            if (!batch) {
                throw new Error("Stock batch not found in the selected branch");
            }

            if (["blocked", "expired"].includes(batch.status)) {
                throw new Error("Blocked or expired batches cannot be adjusted");
            }

            if (new Date(batch.expiryDate) <= new Date()) {
                throw new Error("Expired batches cannot be adjusted");
            }

            const adjustmentQuantity = Number(quantity);
            let quantityIn = 0;
            let quantityOut = 0;

            if (adjustmentType === "increase") {
                quantityIn = adjustmentQuantity;
                batch.availableQuantity += adjustmentQuantity;
                batch.status = "available";
            } else {
                if (batch.availableQuantity < adjustmentQuantity) {
                    throw new Error("Adjustment quantity exceeds available stock");
                }

                quantityOut = adjustmentQuantity;
                batch.availableQuantity -= adjustmentQuantity;

                if (batch.availableQuantity === 0) {
                    batch.status = "depleted";
                }
            }

            await batch.save({ session });

            const ledgerEntry = new StockLedger({
                branch: selectedBranch,
                medicine: medicineId,
                batch: batch._id,
                transactionType: "stock_adjustment",
                referenceNumber: `ADJ-${Date.now()}`,
                quantityIn,
                quantityOut,
                balanceAfter: batch.availableQuantity,
                unitCost: batch.purchasePrice,
                notes: reason.trim(),
                performedBy: req.user._id
            });

            await ledgerEntry.save({ session });

            createdEntry = ledgerEntry;
        });

        const populatedEntry = await populateLedger(
            StockLedger.findById(createdEntry._id)
        );

        res.status(201).json({
            success: true,
            message: "Stock adjustment completed successfully",
            entry: populatedEntry
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message
        });

    } finally {
        await session.endSession();
    }
};

module.exports = {
    getAllStockLedger,
    getStockLedgerById,
    getMedicineStockHistory,
    getStockMovementSummary,
    getStockAdjustmentBatches,
    createStockAdjustment
};
