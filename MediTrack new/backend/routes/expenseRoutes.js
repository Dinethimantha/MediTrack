
const express = require("express");
const router = express.Router();

const {
    getExpenses,
    getExpenseById,
    createExpense,
    updateExpense,
    deleteExpense
} = require("../controllers/expenseController");

const {
    protect,
    authorize,
    requirePermission
} = require("../middleware/authMiddleware");

router.use(protect);
router.use(authorize("admin", "branch_manager"));

router.get("/", requirePermission("expenses", "view"), getExpenses);
router.get("/:id", requirePermission("expenses", "view"), getExpenseById);
router.post("/", requirePermission("expenses", "add"), createExpense);
router.put("/:id", requirePermission("expenses", "edit"), updateExpense);
router.delete("/:id", requirePermission("expenses", "delete"), deleteExpense);

module.exports = router;
