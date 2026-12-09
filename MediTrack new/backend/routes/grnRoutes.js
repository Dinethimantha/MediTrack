
const express = require("express");
const router = express.Router();

const {
    createGRN,
    getAllGRNs,
    getGRNById,
    updateGRN,
    completeGRN,
    cancelGRN,
    getNextBatchNumber
} = require("../controllers/grnController");

const {
    protect,
    authorize
} = require("../middleware/authMiddleware");

router.post(
    "/",
    protect,
    authorize("admin", "branch_manager"),
    createGRN
);

router.get(
    "/",
    protect,
    authorize("admin", "branch_manager"),
    getAllGRNs
);

router.get(
    "/next-batch-number",
    protect,
    authorize("admin", "branch_manager"),
    getNextBatchNumber
);

router.get(
    "/:id",
    protect,
    authorize("admin", "branch_manager"),
    getGRNById
);

router.put(
    "/:id",
    protect,
    authorize("admin", "branch_manager"),
    updateGRN
);

router.patch(
    "/:id/complete",
    protect,
    authorize("admin", "branch_manager"),
    completeGRN
);

router.patch(
    "/:id/cancel",
    protect,
    authorize("admin", "branch_manager"),
    cancelGRN
);



module.exports = router;
