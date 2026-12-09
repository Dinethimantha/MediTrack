
const express = require("express");
const router = express.Router();

const {
    getAllStockLedger,
    getStockLedgerById,
    getMedicineStockHistory,
    getStockMovementSummary,
    getStockAdjustmentBatches,
    createStockAdjustment
} = require("../controllers/stockLedgerController");

const {
    protect,
    authorize
} = require("../middleware/authMiddleware");

router.use(protect);
router.use(authorize("admin", "branch_manager"));

router.get("/", getAllStockLedger);

router.get("/summary", getStockMovementSummary);

router.get("/medicine/:medicineId", getMedicineStockHistory);

router.get("/adjustment-batches", getStockAdjustmentBatches);

router.get("/:id", getStockLedgerById);

router.post("/adjustment", createStockAdjustment);

module.exports = router;
