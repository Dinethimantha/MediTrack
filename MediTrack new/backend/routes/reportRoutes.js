
const express = require("express");
const router = express.Router();

const {
    getSalesReport,
    getPurchaseReport,
    getProfitReport,
    getPaymentMethodReport,
    getBranchFinancialReport,
    getDailySalesReport,
    getMonthlySalesReport,
    getExpensesReport,
    getFastMovingItemsReport,
    getLoyaltyCustomerIncomeReport
} = require("../controllers/reportController");

const {
    protect,
    authorize
} = require("../middleware/authMiddleware");

router.use(protect);
router.use(authorize("admin", "branch_manager"));

router.get("/sales/daily", getDailySalesReport);
router.get("/sales/monthly", getMonthlySalesReport);
router.get("/sales", getSalesReport);
router.get("/purchases", getPurchaseReport);
router.get("/profit", getProfitReport);
router.get("/payment-methods", getPaymentMethodReport);

router.get("/expenses", getExpensesReport);
router.get("/fast-moving-items", getFastMovingItemsReport);
router.get("/loyalty-customer-income", getLoyaltyCustomerIncomeReport);

router.get(
    "/branches",
    authorize("admin"),
    getBranchFinancialReport
);

router.get(
    "/branch-financial/:branchId",
    authorize("admin"),
    getBranchFinancialReport
);

module.exports = router;
