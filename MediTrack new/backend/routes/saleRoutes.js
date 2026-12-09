
const express = require("express");
const router = express.Router();

const {
    createSale,
    getAllSales,
    getSaleById,
    processSaleReturn,
    cancelSale,
    recordPayment,
    getSalesSummary
} = require("../controllers/saleController");

const {
    protect,
    authorize
} = require("../middleware/authMiddleware");

router.use(protect);
router.use(authorize("admin", "branch_manager", "cashier"));

router.get("/summary", getSalesSummary);
router.get("/", getAllSales);
router.get("/:id", getSaleById);

router.post("/", createSale);

router.post("/:id/returns", authorize("admin", "branch_manager"), processSaleReturn);
router.post("/:id/cancel", authorize("admin", "branch_manager"), cancelSale);
router.post("/:id/payments", authorize("admin", "branch_manager"), recordPayment);

module.exports = router;
