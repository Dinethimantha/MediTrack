
const mongoose = require("mongoose");

const saleItemBatchSchema = new mongoose.Schema(
    {
        batch: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "StockBatch",
            required: true
        },
        batchNumber: {
            type: String,
            required: true
        },
        quantity: {
            type: Number,
            required: true,
            min: 1
        },
        returnedQuantity: {
            type: Number,
            default: 0,
            min: 0
        },
        unitCost: {
            type: Number,
            required: true,
            min: 0
        }
    },
    { _id: false }
);

const saleItemSchema = new mongoose.Schema(
    {
        medicine: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Medicine",
            required: true
        },
        batches: {
            type: [saleItemBatchSchema],
            required: true
        },
        quantity: {
            type: Number,
            required: true,
            min: 1
        },
        returnedQuantity: {
            type: Number,
            default: 0,
            min: 0
        },
        unitPrice: {
            type: Number,
            required: true,
            min: 0
        },
        unitCost: {
            type: Number,
            required: true,
            min: 0
        },
        discount: {
            type: Number,
            default: 0,
            min: 0
        },
        totalPrice: {
            type: Number,
            required: true,
            min: 0
        }
    },
    { _id: true }
);

const saleReturnItemSchema = new mongoose.Schema(
    {
        saleItem: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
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
            required: true
        },
        quantity: {
            type: Number,
            required: true,
            min: 1
        },
        unitPrice: {
            type: Number,
            required: true,
            min: 0
        },
        refundAmount: {
            type: Number,
            required: true,
            min: 0
        },
        condition: {
            type: String,
            enum: ["resalable", "damaged"],
            default: "resalable"
        }
    },
    { _id: false }
);

const saleReturnSchema = new mongoose.Schema(
    {
        returnNumber: {
            type: String,
            required: true
        },
        items: {
            type: [saleReturnItemSchema],
            required: true
        },
        totalRefund: {
            type: Number,
            required: true,
            min: 0
        },
        refundMethod: {
            type: String,
            enum: ["cash", "card", "bank_transfer", "store_credit", "other"],
            default: "cash"
        },
        reason: {
            type: String,
            trim: true,
            required: true
        },
        processedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        returnedAt: {
            type: Date,
            default: Date.now
        }
    }
);

const saleSchema = new mongoose.Schema(
    {
        invoiceNumber: {
            type: String,
            required: true,
            unique: true
        },
        branch: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Branch",
            required: true
        },
        items: {
            type: [saleItemSchema],
            required: true
        },
        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Customer",
            default: null
        },

        customerName: {
            type: String,
            default: "Walk-in Customer",
            trim: true
        },

        customerPhone: {
            type: String,
            default: "",
            trim: true
        },
        subtotal: {
            type: Number,
            required: true,
            min: 0
        },
        discount: {
            type: Number,
            default: 0,
            min: 0
        },
        tax: {
            type: Number,
            default: 0,
            min: 0
        },
        totalAmount: {
            type: Number,
            required: true,
            min: 0
        },
        paymentMethod: {
            type: String,
            enum: ["cash", "card", "bank_transfer", "other"],
            default: "cash"
        },
        paymentStatus: {
            type: String,
            enum: [
                "paid",
                "pending",
                "partially_paid",
                "refunded",
                "partially_refunded"
            ],
            default: "paid"
        },
        amountPaid: {
            type: Number,
            default: 0,
            min: 0
        },
        refundedAmount: {
            type: Number,
            default: 0,
            min: 0
        },
        changeAmount: {
            type: Number,
            default: 0,
            min: 0
        },
        soldBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        saleReturns: {
            type: [saleReturnSchema],
            default: []
        },
        saleDate: {
            type: Date,
            default: Date.now
        },
        status: {
            type: String,
            enum: [
                "completed",
                "partially_returned",
                "returned",
                "cancelled"
            ],
            default: "completed"
        },
        cancelledAt: {
            type: Date,
            default: null
        },
        cancelledBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },
        cancellationReason: {
            type: String,
            trim: true,
            default: ""
        }
    },
    { timestamps: true }
);

saleSchema.index({ branch: 1, saleDate: -1 });
saleSchema.index({ "items.medicine": 1 });
saleSchema.index({ "saleReturns.returnNumber": 1 });

module.exports = mongoose.model("Sale", saleSchema);
