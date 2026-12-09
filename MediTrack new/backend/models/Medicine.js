
const mongoose = require("mongoose");

const medicineSchema = new mongoose.Schema(
    {
        medicineName: {
            type: String,
            required: true,
            trim: true
        },

        genericName: {
            type: String,
            trim: true,
            default: ""
        },

        brandName: {
            type: String,
            trim: true,
            default: ""
        },

        medicineCode: {
            type: String,
            required: true,
            unique: true,
            uppercase: true,
            trim: true
        },

        barcode: {
            type: String,
            trim: true,
            default: ""
        },

        category: {
            type: String,
            required: true,
            trim: true
        },

        dosage: {
            type: String,
            required: true,
            trim: true
        },

        dosageForm: {
            type: String,
            required: true,
            trim: true,
            default: "Other"
        },

        unit: {
            type: String,
            required: true,
            trim: true
        },

        description: {
            type: String,
            trim: true,
            default: ""
        },
        imageUrl: {
            type: String,
            trim: true,
            default: ""
        },

        sellingPrice: {
            type: Number,
            required: true,
            min: 0
        },

        unitCost: {
            type: Number,
            required: true,
            default: 0,
            min: 0
        },

        reorderLevel: {
            type: Number,
            default: 10,
            min: 0
        },

        prescriptionRequired: {
            type: Boolean,
            default: false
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

module.exports = mongoose.model("Medicine", medicineSchema);
