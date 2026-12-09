const mongoose = require("mongoose");
const Branch = require("../models/Branch");
const StockBatch = require("../models/StockBatch");
const Sale = require("../models/Sale");

const getDashboardOverview = async (req, res) => {
    try {
        let branchId;

        if (req.user.role === "admin") {
            branchId = req.query.branch || null;

            if (branchId && !mongoose.Types.ObjectId.isValid(branchId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid branch ID"
                });
            }
        } else {
            if (!req.user.branch) {
                return res.status(403).json({
                    success: false,
                    message: "Your account is not assigned to a branch"
                });
            }

            branchId = req.user.branch.toString();
        }

        const branchFilter = branchId
            ? { branch: branchId }
            : {};

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const sevenDaysLater = new Date(today);
        sevenDaysLater.setDate(sevenDaysLater.getDate() + 7);
        sevenDaysLater.setHours(23, 59, 59, 999);

        const expiredFilter = {
            ...branchFilter,
            availableQuantity: { $gt: 0 },
            expiryDate: { $lt: today },
            status: { $in: ["available", "expired"] }
        };

        const expiringFilter = {
            ...branchFilter,
            availableQuantity: { $gt: 0 },
            expiryDate: {
                $gte: today,
                $lte: sevenDaysLater
            },
            status: "available"
        };

        const availableFilter = {
            ...branchFilter,
            availableQuantity: { $gt: 0 },
            expiryDate: { $gte: today },
            status: "available"
        };

        const [
            branches,
            selectedBranch,
            availableBatches,
            expiredBatches,
            expiringBatches
        ] = await Promise.all([
            req.user.role === "admin"
                ? Branch.find({ isActive: true })
                    .select("branchName branchCode")
                    .sort({ branchName: 1 })
                : Promise.resolve([]),

            branchId
                ? Branch.findById(branchId)
                    .select("branchName branchCode")
                : Promise.resolve(null),

            StockBatch.find(availableFilter)
                .populate("medicine", "medicineName medicineCode category unit reorderLevel")
                .populate("branch", "branchName")
                .sort({ expiryDate: 1 }),

            StockBatch.find(expiredFilter)
                .populate("medicine", "medicineName medicineCode category unit")
                .populate("branch", "branchName")
                .sort({ expiryDate: 1 }),

            StockBatch.find(expiringFilter)
                .populate("medicine", "medicineName medicineCode category unit")
                .populate("branch", "branchName")
                .sort({ expiryDate: 1 })
        ]);

        const medicineStockMap = new Map();

        for (const batch of availableBatches) {
            if (!batch.medicine) continue;

            const medicineId = batch.medicine._id.toString();

            if (!medicineStockMap.has(medicineId)) {
                medicineStockMap.set(medicineId, {
                    medicineId,
                    medicineName: batch.medicine.medicineName,
                    medicineCode: batch.medicine.medicineCode,
                    category: batch.medicine.category,
                    unit: batch.medicine.unit,
                    reorderLevel: batch.medicine.reorderLevel || 0,
                    availableQuantity: 0
                });
            }

            medicineStockMap.get(medicineId).availableQuantity +=
                batch.availableQuantity;
        }

        const availableMedicines = Array.from(
            medicineStockMap.values()
        ).map(item => ({
            ...item,
            stockStatus: item.availableQuantity <= item.reorderLevel
                ? "Low Stock"
                : "Available"
        }));

        const lowStockCount = availableMedicines.filter(
            item => item.availableQuantity <= item.reorderLevel
        ).length;

        const totalAvailableUnits = availableMedicines.reduce(
            (total, item) => total + item.availableQuantity,
            0
        );

        return res.status(200).json({
            success: true,
            selectedBranch,
            branches,
            summary: {
                totalMedicines: availableMedicines.length,
                totalAvailableUnits,
                lowStockCount,
                expiredBatchCount: expiredBatches.length,
                expiringBatchCount: expiringBatches.length
            },
            availableMedicines,
            expiredBatches,
            expiringBatches
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = { getDashboardOverview };