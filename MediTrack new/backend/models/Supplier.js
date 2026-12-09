
const mongoose = require("mongoose");

const supplierSchema = new mongoose.Schema(
    {
        supplierName: {
            type: String,
            required: true,
            trim: true
        },

        supplierCode: {
            type: String,
            required: true,
            unique: true,
            uppercase: true,
            trim: true
        },

        contactPerson: {
            type: String,
            required: true,
            trim: true
        },

        email: {
            type: String,
            lowercase: true,
            trim: true,
            default: ""
        },

        phone: {
            type: String,
            required: true,
            trim: true
        },

        alternatePhone: {
            type: String,
            trim: true,
            default: ""
        },

        address: {
            type: String,
            required: true,
            trim: true
        },

        city: {
            type: String,
            required: true,
            trim: true
        },

        businessRegistrationNumber: {
            type: String,
            trim: true,
            default: ""
        },

        branches: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Branch",
                required: true
            }
        ],

        notes: {
            type: String,
            trim: true,
            default: ""
        },

        isActive: {
            type: Boolean,
            default: true
        }
    },
    {
        timestamps: true
    }
);

supplierSchema.index({ branches: 1, isActive: 1 });

module.exports = mongoose.model("Supplier", supplierSchema);
