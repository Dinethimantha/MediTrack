
const mongoose = require("mongoose");

const customerSchema = new mongoose.Schema(
    {
        customerName: {
            type: String,
            required: true,
            trim: true
        },

        phone: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            index: true
        },

        email: {
            type: String,
            lowercase: true,
            trim: true,
            default: ""
        },

        address: {
            type: String,
            trim: true,
            default: ""
        },

        city: {
            type: String,
            trim: true,
            default: ""
        },

        totalPurchases: {
            type: Number,
            default: 0,
            min: 0
        },

        totalSpent: {
            type: Number,
            default: 0,
            min: 0
        },

        loyaltyPoints: {
            type: Number,
            default: 0,
            min: 0
        },

        membershipLevel: {
            type: String,
            enum: ["Regular", "Silver", "Gold", "Platinum"],
            default: "Regular"
        },

        lastPurchaseAt: {
            type: Date,
            default: null
        },

        isActive: {
            type: Boolean,
            default: true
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

customerSchema.index({ customerName: 1 });
customerSchema.index({ totalSpent: -1 });
customerSchema.index({ loyaltyPoints: -1 });
customerSchema.index({ membershipLevel: 1, isActive: 1 });

module.exports = mongoose.model("Customer", customerSchema);
