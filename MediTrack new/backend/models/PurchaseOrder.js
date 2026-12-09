
const mongoose = require("mongoose");

const purchaseOrderItemSchema = new mongoose.Schema(
    {
        medicine: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Medicine",
            required: true
        },

        quantity: {
            type: Number,
            required: true,
            min: 1
        },

        unitCost: {
            type: Number,
            required: true,
            min: 0
        },

        receivedQuantity: {
            type: Number,
            default: 0,
            min: 0
        },

        totalCost: {
            type: Number,
            required: true,
            min: 0
        }
    }
);

const purchaseOrderSchema = new mongoose.Schema(
    {
        poNumber: {
            type: String,
            required: true,
            unique: true,
            trim: true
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

        items: {
            type: [purchaseOrderItemSchema],
            validate: {
                validator: function (items) {
                    return items.length > 0;
                },
                message: "Purchase order must contain at least one item"
            }
        },

        orderDate: {
            type: Date,
            default: Date.now
        },

        expectedDeliveryDate: {
            type: Date,
            required: true
        },

        totalAmount: {
            type: Number,
            required: true,
            min: 0
        },

        status: {
            type: String,
            enum: [
                "draft",
                "pending",
                "approved",
                "ordered",
                "partially_received",
                "received",
                "cancelled"
            ],
            default: "draft"
        },

        notes: {
            type: String,
            trim: true,
            default: ""
        },

        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        }
    },
    {
        timestamps: true
    }
);

module.exports = mongoose.model("PurchaseOrder", purchaseOrderSchema);
