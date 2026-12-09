
const mongoose = require("mongoose");

const grnItemSchema = new mongoose.Schema(
    {
        medicine: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Medicine",
            required: true
        },

        batchNumber: {
            type: String,
            required: true,
            trim: true
        },

        orderedQuantity: {
            type: Number,
            default: 0,
            min: 0
        },

        receivedQuantity: {
            type: Number,
            required: true,
            min: 1
        },

        freeQuantity: {
            type: Number,
            default: 0,
            min: 0
        },

        manufacturingDate: {
            type: Date,
            default: null
        },

        expiryDate: {
            type: Date,
            required: true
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

        totalCost: {
            type: Number,
            required: true,
            min: 0
        }
    }
);

const grnSchema = new mongoose.Schema(
    {
        grnNumber: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },

        purchaseOrder: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "PurchaseOrder",
            default: null
        },

        supplier: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Supplier",
            required: true
        },

        branch: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Branch",
            required: true
        },

        receivedDate: {
            type: Date,
            default: Date.now
        },

        items: {
            type: [grnItemSchema],
            validate: {
                validator: function (items) {
                    return items.length > 0;
                },
                message: "GRN must contain at least one item"
            }
        },

        totalAmount: {
            type: Number,
            required: true,
            min: 0
        },

        notes: {
            type: String,
            trim: true,
            default: ""
        },

        receivedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        status: {
            type: String,
            enum: ["draft", "completed", "cancelled"],
            default: "draft"
        }
    },
    {
        timestamps: true
    }
);

module.exports = mongoose.model("GRN", grnSchema);
