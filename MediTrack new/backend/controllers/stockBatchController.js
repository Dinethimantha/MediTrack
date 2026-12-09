
const mongoose = require("mongoose");
const StockBatch = require("../models/StockBatch");

const getUserBranch = (user) => {
    if (!user || !user.branch) return "";

    const branch = user.branch;

    if (typeof branch === "object" && branch._id) {
        return branch._id;
    }

    if (typeof branch === "object" && branch.id) {
        return branch.id;
    }

    return branch;
};

const isValidObjectId = (id) => {
    return Boolean(id) && mongoose.Types.ObjectId.isValid(String(id));
};

const toObjectId = (id) => {
    return new mongoose.Types.ObjectId(String(id));
};

const getRestrictedBranchFilter = (user, requestedBranch) => {
    const role = user?.role;

    // Admin can view all branches or select a specific branch.
    if (role === "admin") {
        if (!requestedBranch) {
            return {
                success: true,
                filter: {}
            };
        }

        if (!isValidObjectId(requestedBranch)) {
            return {
                success: false,
                status: 400,
                message: "Invalid branch ID"
            };
        }

        return {
            success: true,
            filter: {
                branch: toObjectId(requestedBranch)
            }
        };
    }

    // Branch managers and cashiers can only access their assigned branch.
    if (role === "branch_manager" || role === "cashier") {
        const assignedBranch = getUserBranch(user);

        if (!isValidObjectId(assignedBranch)) {
            return {
                success: false,
                status: 403,
                message: "Your account is not assigned to a valid branch"
            };
        }

        if (
            requestedBranch &&
            String(requestedBranch) !== String(assignedBranch)
        ) {
            return {
                success: false,
                status: 403,
                message: "You are not allowed to view stock from another branch"
            };
        }

        return {
            success: true,
            filter: {
                branch: toObjectId(assignedBranch)
            }
        };
    }

    return {
        success: false,
        status: 403,
        message: "You are not authorized to view stock batches"
    };
};

const getAllStockBatches = async (req, res) => {
    try {
        const {
            branch,
            medicine,
            supplier,
            status,
            expiryStatus,
            search,
            page = 1,
            limit = 20
        } = req.query;

        // Validate user's branch access.
        const branchAccess = getRestrictedBranchFilter(
            req.user,
            branch
        );

        if (!branchAccess.success) {
            return res.status(branchAccess.status).json({
                success: false,
                message: branchAccess.message
            });
        }

        // Main filter used for table records and pagination.
        const filter = {
            ...branchAccess.filter
        };

        // Validate medicine filter.
        if (medicine) {
            if (!isValidObjectId(medicine)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid medicine ID"
                });
            }

            filter.medicine = toObjectId(medicine);
        }

        // Validate supplier filter.
        if (supplier) {
            if (!isValidObjectId(supplier)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid supplier ID"
                });
            }

            filter.supplier = toObjectId(supplier);
        }

        // Validate stock status.
        if (status) {
            const allowedStatuses = [
                "available",
                "expired",
                "depleted",
                "blocked"
            ];

            if (!allowedStatuses.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid stock batch status"
                });
            }

            filter.status = status;
        }

        // Expiry date filters.
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const expiryLimit = new Date(today);
        expiryLimit.setDate(expiryLimit.getDate() + 30);
        expiryLimit.setHours(23, 59, 59, 999);

        if (expiryStatus === "expired") {
            filter.expiryDate = {
                $lt: today
            };
        } else if (expiryStatus === "expiring_soon") {
            filter.expiryDate = {
                $gte: today,
                $lte: expiryLimit
            };
        } else if (expiryStatus === "not_expired") {
            filter.expiryDate = {
                $gte: today
            };
        } else if (expiryStatus) {
            return res.status(400).json({
                success: false,
                message: "Invalid expiry status"
            });
        }

        // Batch number search.
        if (search) {
            const escapedSearch = String(search).replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            filter.batchNumber = {
                $regex: escapedSearch,
                $options: "i"
            };
        }

        // Pagination.
        const currentPage = Math.max(
            parseInt(page, 10) || 1,
            1
        );

        const perPage = Math.min(
            Math.max(parseInt(limit, 10) || 20, 1),
            100
        );

        const skip = (currentPage - 1) * perPage;

        // Summary filter is intentionally independent of
        // status, expiry, search and pagination filters.
        // It calculates the complete stock summary for the selected branch.
        const summaryFilter = {
            ...branchAccess.filter
        };

        if (medicine) {
            summaryFilter.medicine = toObjectId(medicine);
        }

        if (supplier) {
            summaryFilter.supplier = toObjectId(supplier);
        }

        // Fetch table records, total count and summary together.
        const [batches, total, summaryResult] = await Promise.all([
            StockBatch.find(filter)
                .populate("medicine", "medicineName medicineCode")
                .populate("branch", "branchName branchCode")
                .populate("supplier", "supplierName supplierCode")
                .populate("grn", "grnNumber status")
                .sort({
                    expiryDate: 1,
                    createdAt: -1
                })
                .skip(skip)
                .limit(perPage)
                .lean(),

            StockBatch.countDocuments(filter),

            StockBatch.aggregate([
                {
                    $match: summaryFilter
                },
                {
                    $group: {
                        _id: null,

                        totalBatches: {
                            $sum: 1
                        },

                        availableUnits: {
                            $sum: {
                                $max: [
                                    0,
                                    {
                                        $ifNull: [
                                            "$availableQuantity",
                                            0
                                        ]
                                    }
                                ]
                            }
                        },

                        expiringBatches: {
                            $sum: {
                                $cond: [
                                    {
                                        $and: [
                                            {
                                                $gte: [
                                                    "$expiryDate",
                                                    today
                                                ]
                                            },
                                            {
                                                $lte: [
                                                    "$expiryDate",
                                                    expiryLimit
                                                ]
                                            },
                                            {
                                                $gt: [
                                                    "$availableQuantity",
                                                    0
                                                ]
                                            }
                                        ]
                                    },
                                    1,
                                    0
                                ]
                            }
                        },

                        expiredBatches: {
                            $sum: {
                                $cond: [
                                    {
                                        $lt: [
                                            "$expiryDate",
                                            today
                                        ]
                                    },
                                    1,
                                    0
                                ]
                            }
                        }
                    }
                }
            ])
        ]);

        const summary = summaryResult[0] || {
            totalBatches: 0,
            availableUnits: 0,
            expiringBatches: 0,
            expiredBatches: 0
        };

        return res.status(200).json({
            success: true,
            total,
            page: currentPage,
            pages: Math.ceil(total / perPage),
            count: batches.length,

            summary: {
                totalBatches: summary.totalBatches,
                availableUnits: summary.availableUnits,
                expiringBatches: summary.expiringBatches,
                expiredBatches: summary.expiredBatches
            },

            batches
        });

    } catch (error) {
        console.error("Get all stock batches error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve stock batches",
            error: error.message
        });
    }
};

const getStockBatchById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid stock batch ID"
            });
        }

        // Apply the same branch restrictions to individual batch access.
        const branchAccess = getRestrictedBranchFilter(
            req.user,
            req.query.branch
        );

        if (!branchAccess.success) {
            return res.status(branchAccess.status).json({
                success: false,
                message: branchAccess.message
            });
        }

        const filter = {
            _id: toObjectId(id),
            ...branchAccess.filter
        };

        const batch = await StockBatch.findOne(filter)
            .populate("medicine", "medicineName medicineCode")
            .populate("branch", "branchName branchCode")
            .populate("supplier", "supplierName supplierCode")
            .populate("grn", "grnNumber status");

        if (!batch) {
            return res.status(404).json({
                success: false,
                message: "Stock batch not found"
            });
        }

        return res.status(200).json({
            success: true,
            batch
        });

    } catch (error) {
        console.error("Get stock batch by ID error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve stock batch",
            error: error.message
        });
    }
};

module.exports = {
    getAllStockBatches,
    getStockBatchById
};
