const StockBatch = require("../models/StockBatch");
const Notification = require("../models/Notification");
const Branch = require("../models/Branch");

const generateExpiryNotifications = async () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const warningLimit = new Date(today);
    warningLimit.setDate(warningLimit.getDate() + 7);
    warningLimit.setHours(23, 59, 59, 999);

    const branches = await Branch.find({ isActive: true })
        .select("_id branchName");

    let createdCount = 0;

    for (const branch of branches) {
        const batches = await StockBatch.find({
            branch: branch._id,
            availableQuantity: { $gt: 0 },
            expiryDate: { $lte: warningLimit },
            status: { $in: ["available", "expired"] }
        })
            .populate("medicine", "medicineName medicineCode")
            .select("medicine branch batchNumber expiryDate availableQuantity status");

        for (const batch of batches) {
            if (!batch.medicine) continue;

            const expiryDate = new Date(batch.expiryDate);
            expiryDate.setHours(0, 0, 0, 0);

            const isExpired = expiryDate < today;
            const type = isExpired ? "expired_medicine" : "expiry_warning";

            const dateText = expiryDate.toLocaleDateString("en-GB");

            const title = isExpired
                ? "Expired Medicine Alert"
                : "Medicine Expiry Warning";

            const message = isExpired
                ? `${batch.medicine.medicineName} (Batch: ${batch.batchNumber}) has expired. Available quantity: ${batch.availableQuantity}. Branch: ${branch.branchName}. Expiry date: ${dateText}.`
                : `${batch.medicine.medicineName} (Batch: ${batch.batchNumber}) will expire within 7 days. Available quantity: ${batch.availableQuantity}. Branch: ${branch.branchName}. Expiry date: ${dateText}.`;

            const existingNotification = await Notification.findOne({
                type,
                branch: branch._id,
                referenceId: batch._id,
                recipient: null
            });

            if (existingNotification) continue;

            await Notification.create({
                title,
                message,
                type,
                branch: branch._id,
                recipient: null,
                referenceId: batch._id,
                referenceModel: "StockBatch"
            });

            createdCount++;
        }
    }

    return {
        checkedBranches: branches.length,
        createdNotifications: createdCount
    };
};

module.exports = { generateExpiryNotifications };