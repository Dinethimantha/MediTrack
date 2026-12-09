
const mongoose = require("mongoose");
const Notification = require("../models/Notification");
const StockBatch = require("../models/StockBatch");
const Medicine = require("../models/Medicine");
const Branch = require("../models/Branch");

const getBranchFilter = (req) => {
    if (req.user.role === "admin") {
        return {};
    }

    return { branch: req.user.branch };
};

const getNotificationAccess = (req) => {
    if (req.user.role === "admin") {
        return {};
    }

    return {
        $or: [
            { recipient: req.user._id },
            {
                recipient: null,
                branch: req.user.branch
            }
        ]
    };
};

const createNotificationIfMissing = async (data) => {
    const existing = await Notification.findOne({
        type: data.type,
        branch: data.branch,
        referenceId: data.referenceId,
        recipient: data.recipient || null
    });

    if (existing) {
        return null;
    }

    return Notification.create(data);
};

const generateStockNotifications = async (req, res) => {
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const expiryLimit = new Date(today);
        expiryLimit.setDate(expiryLimit.getDate() + 30);

        const branchFilter = getBranchFilter(req);

        const batches = await StockBatch.find({
            ...branchFilter,
            availableQuantity: { $gt: 0 },
            status: { $in: ["available", "expired"] }
        })
            .populate("medicine", "medicineName medicineCode isActive")
            .populate("branch", "branchName");

        const activeBranches = await Branch.find({
            ...(req.user.role === "admin"
                ? {}
                : { _id: req.user.branch }),
            isActive: true
        }).select("_id");

        const notifications = [];

        for (const batch of batches) {
            if (!batch.medicine || !batch.medicine.isActive) {
                continue;
            }

            const expiryDate = new Date(batch.expiryDate);
            expiryDate.setHours(0, 0, 0, 0);

            let notificationData = null;

            if (expiryDate < today) {
                notificationData = {
                    title: "Expired Medicine",
                    message: `${batch.medicine.medicineName} (${batch.batchNumber}) has expired.`,
                    type: "expired_medicine"
                };
            } else if (expiryDate <= expiryLimit) {
                notificationData = {
                    title: "Medicine Expiry Warning",
                    message: `${batch.medicine.medicineName} (${batch.batchNumber}) will expire on ${expiryDate.toISOString().split("T")[0]}.`,
                    type: "expiry_warning"
                };
            }

            if (!notificationData) {
                continue;
            }

            const notification = await createNotificationIfMissing({
                ...notificationData,
                branch: batch.branch._id,
                recipient: null,
                referenceId: batch._id,
                referenceModel: "StockBatch",
                createdBy: req.user._id
            });

            if (notification) {
                notifications.push(notification);
            }
        }

        const medicineIds = await StockBatch.distinct("medicine", {
            ...branchFilter
        });

        const medicines = await Medicine.find({
            _id: { $in: medicineIds },
            isActive: true
        });

        for (const medicine of medicines) {
            for (const branch of activeBranches) {
                const stockResult = await StockBatch.aggregate([
                    {
                        $match: {
                            medicine: medicine._id,
                            branch: branch._id,
                            status: "available",
                            expiryDate: { $gte: today },
                            availableQuantity: { $gt: 0 }
                        }
                    },
                    {
                        $group: {
                            _id: null,
                            totalStock: { $sum: "$availableQuantity" }
                        }
                    }
                ]);

                const totalStock = stockResult[0]?.totalStock || 0;

                let notificationData = null;

                if (totalStock === 0) {
                    notificationData = {
                        title: "Out of Stock",
                        message: `${medicine.medicineName} is out of stock.`,
                        type: "out_of_stock"
                    };
                } else if (totalStock <= medicine.reorderLevel) {
                    notificationData = {
                        title: "Low Stock Warning",
                        message: `${medicine.medicineName} stock is low. Available quantity: ${totalStock}.`,
                        type: "low_stock"
                    };
                }

                if (!notificationData) {
                    continue;
                }

                const notification = await createNotificationIfMissing({
                    ...notificationData,
                    branch: branch._id,
                    recipient: null,
                    referenceId: medicine._id,
                    referenceModel: "Medicine",
                    createdBy: req.user._id
                });

                if (notification) {
                    notifications.push(notification);
                }
            }
        }

        res.status(200).json({
            success: true,
            message: "Stock notifications generated successfully",
            generatedCount: notifications.length,
            notifications
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getAllNotifications = async (req, res) => {
    try {
        const {
            type,
            isRead,
            branch,
            recipient,
            page = 1,
            limit = 20
        } = req.query;

        const filter = {
            ...getNotificationAccess(req)
        };

        if (req.user.role !== "admin") {
            filter.branch = req.user.branch;
        } else if (branch) {
            if (!mongoose.Types.ObjectId.isValid(branch)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid branch ID"
                });
            }

            filter.branch = new mongoose.Types.ObjectId(branch);
        }

        if (type) {
            filter.type = type;
        }

        if (isRead !== undefined) {
            if (!["true", "false"].includes(isRead)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid isRead value. Use true or false."
                });
            }

            filter.isRead = isRead === "true";
        }

        if (recipient && req.user.role === "admin") {
            if (!mongoose.Types.ObjectId.isValid(recipient)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid recipient ID"
                });
            }

            filter.recipient = new mongoose.Types.ObjectId(recipient);
        }

        const currentPage = Math.max(Number(page) || 1, 1);
        const perPage = Math.min(Math.max(Number(limit) || 20, 1), 100);

        const [notifications, total] = await Promise.all([
            Notification.find(filter)
                .populate("branch", "branchName branchCode")
                .populate("recipient", "fullName email")
                .populate("createdBy", "fullName email")
                .sort({ createdAt: -1 })
                .skip((currentPage - 1) * perPage)
                .limit(perPage),
            Notification.countDocuments(filter)
        ]);

        res.status(200).json({
            success: true,
            total,
            page: currentPage,
            pages: Math.ceil(total / perPage),
            count: notifications.length,
            notifications
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getNotificationById = async (req, res) => {
    try {
        const filter = {
            _id: req.params.id,
            ...getNotificationAccess(req)
        };

        if (req.user.role !== "admin") {
            filter.branch = req.user.branch;
        }

        const notification = await Notification.findOne(filter)
            .populate("branch", "branchName branchCode")
            .populate("recipient", "fullName email")
            .populate("createdBy", "fullName email");

        if (!notification) {
            return res.status(404).json({
                success: false,
                message: "Notification not found"
            });
        }

        res.status(200).json({
            success: true,
            notification
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const markNotificationAsRead = async (req, res) => {
    try {
        const filter = {
            _id: req.params.id,
            ...getNotificationAccess(req)
        };

        if (req.user.role !== "admin") {
            filter.branch = req.user.branch;
        }

        const notification = await Notification.findOneAndUpdate(
            filter,
            { isRead: true },
            { new: true, runValidators: true }
        );

        if (!notification) {
            return res.status(404).json({
                success: false,
                message: "Notification not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Notification marked as read",
            notification
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const markAllNotificationsAsRead = async (req, res) => {
    try {
        const filter = {
            ...getNotificationAccess(req)
        };

        if (req.user.role !== "admin") {
            filter.branch = req.user.branch;
        }

        const result = await Notification.updateMany(
            filter,
            { isRead: true }
        );

        res.status(200).json({
            success: true,
            message: "All notifications marked as read",
            modifiedCount: result.modifiedCount
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getNotificationSummary = async (req, res) => {
    try {
        const filter = {
            ...getNotificationAccess(req)
        };

        if (req.user.role !== "admin") {
            filter.branch = req.user.branch;
        }

        const [total, unread, read] = await Promise.all([
            Notification.countDocuments(filter),
            Notification.countDocuments({
                ...filter,
                isRead: false
            }),
            Notification.countDocuments({
                ...filter,
                isRead: true
            })
        ]);

        const typeSummary = await Notification.aggregate([
            { $match: filter },
            {
                $group: {
                    _id: "$type",
                    count: { $sum: 1 }
                }
            }
        ]);

        res.status(200).json({
            success: true,
            summary: {
                total,
                unread,
                read,
                byType: typeSummary
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const deleteNotification = async (req, res) => {
    try {
        const filter = {
            _id: req.params.id,
            ...getNotificationAccess(req)
        };

        if (req.user.role !== "admin") {
            filter.branch = req.user.branch;
        }

        const notification = await Notification.findOneAndDelete(filter);

        if (!notification) {
            return res.status(404).json({
                success: false,
                message: "Notification not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Notification deleted successfully"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = {
    generateStockNotifications,
    getAllNotifications,
    getNotificationById,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    getNotificationSummary,
    deleteNotification
};
