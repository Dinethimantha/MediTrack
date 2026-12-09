
const mongoose = require("mongoose");

const transferItemSchema = new mongoose.Schema(
    {
        medicine: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Medicine",
            required: true
        },

        batch: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "StockBatch",
            required: true
        },

        batchNumber: {
            type: String,
            required: true,
            trim: true
        },

        quantity: {
            type: Number,
            required: true,
            min: 1
        },

        receivedQuantity: {
            type: Number,
            default: 0,
            min: 0
        }
    }
);

const stockTransferSchema = new mongoose.Schema(
    {
        transferNumber: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },

        fromBranch: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Branch",
            required: true
        },

        toBranch: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Branch",
            required: true
        },

        items: {
            type: [transferItemSchema],
            validate: {
                validator: function (items) {
                    return items.length > 0;
                },
                message: "Transfer must contain at least one item"
            }
        },

        requestedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        approvedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        receivedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        transferDate: {
            type: Date,
            default: Date.now
        },

        receivedDate: {
            type: Date,
            default: null
        },

        status: {
            type: String,
            enum: [
                "pending",
                "approved",
                "in_transit",
                "completed",
                "rejected",
                "cancelled"
            ],
            default: "pending"
        },

        notes: {
            type: String,
            trim: true,
            default: ""
        }
    },
    {
        timestamps: true
    }
);

stockTransferSchema.index({
    fromBranch: 1,
    toBranch: 1,
    transferDate: -1
});

module.exports = mongoose.model("StockTransfer", stockTransferSchema);
