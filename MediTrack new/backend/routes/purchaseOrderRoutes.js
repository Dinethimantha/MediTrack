
const express = require("express");
const router = express.Router();

const {
    createPurchaseOrder,
    getAllPurchaseOrders,
    getPurchaseOrderById,
    updatePurchaseOrder,
    approvePurchaseOrder,
    placePurchaseOrder,
    updateReceivedQuantities,
    cancelPurchaseOrder
} = require("../controllers/purchaseOrderController");

const {
    protect,
    authorize
} = require("../middleware/authMiddleware");

router.post(
    "/",
    protect,
    authorize("admin", "branch_manager"),
    createPurchaseOrder
);

router.get(
    "/",
    protect,
    authorize("admin", "branch_manager"),
    getAllPurchaseOrders
);

router.get(
    "/:id",
    protect,
    authorize("admin", "branch_manager"),
    getPurchaseOrderById
);

router.put(
    "/:id",
    protect,
    authorize("admin", "branch_manager"),
    updatePurchaseOrder
);

router.patch(
    "/:id/approve",
    protect,
    authorize("admin"),
    approvePurchaseOrder
);

router.patch(
    "/:id/order",
    protect,
    authorize("admin", "branch_manager"),
    placePurchaseOrder
);

router.patch(
    "/:id/received",
    protect,
    authorize("admin", "branch_manager"),
    updateReceivedQuantities
);

router.patch(
    "/:id/cancel",
    protect,
    authorize("admin", "branch_manager"),
    cancelPurchaseOrder
);

module.exports = router;
