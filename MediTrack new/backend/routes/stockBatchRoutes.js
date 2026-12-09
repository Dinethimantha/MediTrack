
const express = require("express");
const router = express.Router();

const {
    getAllStockBatches,
    getStockBatchById
} = require("../controllers/stockBatchController");

const {
    protect,
    authorize
} = require("../middleware/authMiddleware");

router.use(protect);
router.use(authorize("admin", "branch_manager", "cashier"));

router.get("/", getAllStockBatches);
router.get("/:id", getStockBatchById);

module.exports = router;
