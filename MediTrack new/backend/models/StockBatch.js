
const mongoose = require("mongoose");

const stockBatchSchema = new mongoose.Schema(
    {
        medicine: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Medicine",
            required: true
        },

        branch: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Branch",
            required: true
        },

        supplier: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Supplier",
            required: true
        },

        grn: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "GRN",
            required: true
        },

        batchNumber: {
            type: String,
            required: true,
            trim: true
        },

        manufacturingDate: {
            type: Date,
            default: null
        },

        expiryDate: {
            type: Date,
            required: true
        },

        receivedQuantity: {
            type: Number,
            required: true,
            min: 1
        },

        availableQuantity: {
            type: Number,
            required: true,
            min: 0
        },

        freeQuantity: {
            type: Number,
            default: 0,
            min: 0
        },

        purchasePrice: {
            type: Number,
            required: true,
            min: 0
        },

        sellingPrice: {
            type: Number,
            required: true,
            min: 0
        },

        status: {
            type: String,
            enum: ["available", "expired", "depleted", "blocked"],
            default: "available"
        }
    },
    {
        timestamps: true
    }
);

stockBatchSchema.index({
    branch: 1,
    medicine: 1,
    expiryDate: 1
});

stockBatchSchema.index(
    {
        branch: 1,
        medicine: 1,
        batchNumber: 1
    },
    {
        unique: true
    }
);

module.exports = mongoose.model("StockBatch", stockBatchSchema);
