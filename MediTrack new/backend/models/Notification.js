
const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true,
            trim: true
        },

        message: {
            type: String,
            required: true,
            trim: true
        },

        type: {
            type: String,
            enum: [
                "low_stock",
                "out_of_stock",
                "expiry_warning",
                "expired_medicine",
                "transfer",
                "purchase_order",
                "system"
            ],
            required: true
        },

        branch: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Branch",
            default: null
        },

        recipient: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        referenceId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null
        },

        referenceModel: {
            type: String,
            enum: [
                "Medicine",
                "StockBatch",
                "StockTransfer",
                "PurchaseOrder",
                "GRN"
            ],
            default: null
        },

        isRead: {
            type: Boolean,
            default: false
        },

        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        }
    },
    {
        timestamps: true
    }
);

notificationSchema.index({
    recipient: 1,
    isRead: 1,
    createdAt: -1
});

notificationSchema.index({
    branch: 1,
    type: 1,
    createdAt: -1
});

module.exports = mongoose.model("Notification", notificationSchema);
