
const express = require("express");
const router = express.Router();

const {
    createStockTransfer,
    getAllStockTransfers,
    getStockTransferById,
    approveStockTransfer,
    rejectStockTransfer,
    dispatchStockTransfer,
    receiveStockTransfer,
    cancelStockTransfer
} = require("../controllers/stockTransferController");

const {
    protect,
    authorize
} = require("../middleware/authMiddleware");

router.use(protect);
router.use(authorize("admin", "branch_manager"));

router.post("/", createStockTransfer);
router.get("/", getAllStockTransfers);
router.get("/:id", getStockTransferById);

router.patch(
    "/:id/approve",
    authorize("admin"),
    approveStockTransfer
);

router.patch(
    "/:id/reject",
    authorize("admin"),
    rejectStockTransfer
);

router.patch("/:id/dispatch", dispatchStockTransfer);
router.patch("/:id/receive", receiveStockTransfer);
router.patch("/:id/cancel", cancelStockTransfer);

module.exports = router;
