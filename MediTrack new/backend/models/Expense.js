
const mongoose = require("mongoose");

const expenseSchema = new mongoose.Schema(
    {
        branch: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Branch",
            required: true
        },

        category: {
            type: String,
            required: true,
            enum: [
                "Rent",
                "Electricity",
                "Water",
                "Salaries",
                "Utilities",
                "Maintenance",
                "Transport",
                "Stationery",
                "Cleaning",
                "Other"
            ]
        },

        description: {
            type: String,
            required: true,
            trim: true,
            maxlength: 300
        },

        amount: {
            type: Number,
            required: true,
            min: [0.01, "Expense amount must be greater than zero"]
        },

        paymentMethod: {
            type: String,
            enum: ["Cash", "Card", "Bank Transfer", "Cheque", "Other"],
            default: "Cash"
        },

        referenceNumber: {
            type: String,
            trim: true,
            default: ""
        },

        expenseDate: {
            type: Date,
            required: true,
            default: Date.now
        },

        notes: {
            type: String,
            trim: true,
            default: "",
            maxlength: 1000
        },

        recordedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        }
    },
    {
        timestamps: true
    }
);

expenseSchema.index({ branch: 1, expenseDate: -1 });
expenseSchema.index({ category: 1, expenseDate: -1 });

module.exports = mongoose.model("Expense", expenseSchema);
