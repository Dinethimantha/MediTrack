
const mongoose = require("mongoose");

const stockLedgerSchema = new mongoose.Schema(
    {
        branch: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Branch",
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

        transactionType: {
            type: String,
            enum: [
                "opening_stock",
                "grn_received",
                "sale",
                "sale_return",
                "sale_cancel",
                "transfer_in",
                "transfer_out",
                "purchase_return",
                "damaged",
                "expired",
                "stock_adjustment"
            ],
            required: true
        },

        referenceNumber: {
            type: String,
            trim: true,
            default: ""
        },

        referenceId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null
        },

        quantityIn: {
            type: Number,
            default: 0,
            min: 0
        },

        quantityOut: {
            type: Number,
            default: 0,
            min: 0
        },

        balanceAfter: {
            type: Number,
            required: true,
            min: 0
        },

        unitCost: {
            type: Number,
            default: 0,
            min: 0
        },

        notes: {
            type: String,
            trim: true,
            default: ""
        },

        performedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        transactionDate: {
            type: Date,
            default: Date.now
        }
    },
    {
        timestamps: true
    }
);

stockLedgerSchema.index({
    branch: 1,
    medicine: 1,
    transactionDate: -1
});

stockLedgerSchema.index({
    batch: 1,
    transactionDate: -1
});

module.exports = mongoose.model("StockLedger", stockLedgerSchema);
