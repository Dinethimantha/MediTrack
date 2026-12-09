
const mongoose = require("mongoose");
const Expense = require("../models/Expense");
const Branch = require("../models/Branch");

function getExpenseBranchFilter(req, requestedBranch) {
    if (req.user.role === "admin") {
        return requestedBranch
            ? { branch: requestedBranch }
            : {};
    }

    if (!req.user.branch) {
        throw new Error("Your account is not assigned to a branch.");
    }

    if (
        requestedBranch &&
        requestedBranch.toString() !== req.user.branch.toString()
    ) {
        throw new Error("You are not allowed to access another branch.");
    }

    return { branch: req.user.branch };
}

function getExpenseDateFilter(startDate, endDate) {
    const filter = {};

    if (startDate || endDate) {
        filter.expenseDate = {};

        if (startDate) {
            const start = new Date(startDate);

            if (Number.isNaN(start.getTime())) {
                throw new Error("Invalid start date.");
            }

            start.setHours(0, 0, 0, 0);
            filter.expenseDate.$gte = start;
        }

        if (endDate) {
            const end = new Date(endDate);

            if (Number.isNaN(end.getTime())) {
                throw new Error("Invalid end date.");
            }

            end.setHours(23, 59, 59, 999);
            filter.expenseDate.$lte = end;
        }

        if (
            filter.expenseDate.$gte &&
            filter.expenseDate.$lte &&
            filter.expenseDate.$gte > filter.expenseDate.$lte
        ) {
            throw new Error("Start date cannot be after end date.");
        }
    }

    return filter;
}

async function validateExpenseBranch(branchId) {
    if (!mongoose.Types.ObjectId.isValid(branchId)) {
        throw new Error("Please select a valid branch.");
    }

    const branch = await Branch.findById(branchId);

    if (!branch || branch.isActive === false) {
        throw new Error("Selected branch was not found or is inactive.");
    }

    return branch;
}

// Get all expenses
const getExpenses = async (req, res) => {
    try {
        const { startDate, endDate, branch, category, paymentMethod } = req.query;

        const branchFilter = getExpenseBranchFilter(req, branch);
        const dateFilter = getExpenseDateFilter(startDate, endDate);

        const filter = {
            ...branchFilter,
            ...dateFilter
        };

        if (category) {
            filter.category = category;
        }

        if (paymentMethod) {
            filter.paymentMethod = paymentMethod;
        }

        const expenses = await Expense.find(filter)
            .populate("branch", "branchName branchCode")
            .populate("recordedBy", "fullName email")
            .sort({ expenseDate: -1, createdAt: -1 });

        const totalExpenses = expenses.reduce(
            (total, expense) => total + expense.amount,
            0
        );

        const categorySummary = {};

        expenses.forEach(expense => {
            categorySummary[expense.category] =
                (categorySummary[expense.category] || 0) + expense.amount;
        });

        res.status(200).json({
            success: true,
            count: expenses.length,
            totalExpenses,
            categorySummary,
            expenses
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Get one expense
const getExpenseById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid expense ID."
            });
        }

        const expense = await Expense.findById(id)
            .populate("branch", "branchName branchCode")
            .populate("recordedBy", "fullName email");

        if (!expense) {
            return res.status(404).json({
                success: false,
                message: "Expense not found."
            });
        }

        getExpenseBranchFilter(req, expense.branch._id);

        res.status(200).json({
            success: true,
            expense
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Add expense
const createExpense = async (req, res) => {
    try {
        const {
            branch,
            category,
            description,
            amount,
            paymentMethod,
            referenceNumber,
            expenseDate,
            notes
        } = req.body;

        if (!category || !description || amount === undefined || !expenseDate) {
            return res.status(400).json({
                success: false,
                message: "Please provide category, description, amount and expense date."
            });
        }

        const expenseAmount = Number(amount);

        if (!Number.isFinite(expenseAmount) || expenseAmount <= 0) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid expense amount."
            });
        }

        let selectedBranch;

        if (req.user.role === "admin") {
            if (!branch) {
                return res.status(400).json({
                    success: false,
                    message: "Please select a branch."
                });
            }

            selectedBranch = branch;
        } else {
            selectedBranch = req.user.branch;

            if (!selectedBranch) {
                return res.status(400).json({
                    success: false,
                    message: "Your account is not assigned to a branch."
                });
            }
        }

        await validateExpenseBranch(selectedBranch);

        const parsedDate = new Date(expenseDate);

        if (Number.isNaN(parsedDate.getTime())) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid expense date."
            });
        }

        const expense = await Expense.create({
            branch: selectedBranch,
            category,
            description,
            amount: expenseAmount,
            paymentMethod: paymentMethod || "Cash",
            referenceNumber: referenceNumber || "",
            expenseDate: parsedDate,
            notes: notes || "",
            recordedBy: req.user._id
        });

        const savedExpense = await Expense.findById(expense._id)
            .populate("branch", "branchName branchCode")
            .populate("recordedBy", "fullName email");

        res.status(201).json({
            success: true,
            message: "Expense recorded successfully.",
            expense: savedExpense
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Update expense
const updateExpense = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid expense ID."
            });
        }

        const expense = await Expense.findById(id);

        if (!expense) {
            return res.status(404).json({
                success: false,
                message: "Expense not found."
            });
        }

        getExpenseBranchFilter(req, expense.branch);

        const {
            branch,
            category,
            description,
            amount,
            paymentMethod,
            referenceNumber,
            expenseDate,
            notes
        } = req.body;

        let updatedBranch = expense.branch;

        if (req.user.role === "admin" && branch) {
            await validateExpenseBranch(branch);
            updatedBranch = branch;
        }

        if (amount !== undefined) {
            const parsedAmount = Number(amount);

            if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Please enter a valid expense amount."
                });
            }

            expense.amount = parsedAmount;
        }

        if (expenseDate !== undefined) {
            const parsedDate = new Date(expenseDate);

            if (Number.isNaN(parsedDate.getTime())) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid expense date."
                });
            }

            expense.expenseDate = parsedDate;
        }

        if (category !== undefined) expense.category = category;
        if (description !== undefined) expense.description = description;
        if (paymentMethod !== undefined) expense.paymentMethod = paymentMethod;
        if (referenceNumber !== undefined) expense.referenceNumber = referenceNumber;
        if (notes !== undefined) expense.notes = notes;

        expense.branch = updatedBranch;

        await expense.save();

        const updatedExpense = await Expense.findById(expense._id)
            .populate("branch", "branchName branchCode")
            .populate("recordedBy", "fullName email");

        res.status(200).json({
            success: true,
            message: "Expense updated successfully.",
            expense: updatedExpense
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// Delete expense
const deleteExpense = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid expense ID."
            });
        }

        const expense = await Expense.findById(id);

        if (!expense) {
            return res.status(404).json({
                success: false,
                message: "Expense not found."
            });
        }

        getExpenseBranchFilter(req, expense.branch);

        await Expense.findByIdAndDelete(id);

        res.status(200).json({
            success: true,
            message: "Expense deleted successfully."
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = {
    getExpenses,
    getExpenseById,
    createExpense,
    updateExpense,
    deleteExpense
};
