
const express = require("express");
const router = express.Router();
const multer = require("multer");
const path = require("path");

const {
    createSupplier,
    bulkImportSuppliers,
    deleteAllSuppliers,
    getAllSuppliers,
    getSupplierById,
    updateSupplier,
    deactivateSupplier,
    reactivateSupplier
} = require("../controllers/supplierController");

const {
    protect,
    authorize
} = require("../middleware/authMiddleware");

const storage = multer.memoryStorage();

const upload = multer({
    storage,
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowedExtensions = [".xlsx", ".xls", ".csv"];
        const extension = path.extname(file.originalname).toLowerCase();

        if (allowedExtensions.includes(extension)) {
            return cb(null, true);
        }

        cb(new Error("Only Excel and CSV files are allowed"));
    }
});

// Bulk import suppliers
router.post(
    "/bulk-import",
    protect,
    authorize("admin", "branch_manager"),
    upload.single("file"),
    bulkImportSuppliers
);

router.post(
    "/",
    protect,
    authorize("admin", "branch_manager"),
    createSupplier
);

router.get(
    "/",
    protect,
    authorize("admin", "branch_manager"),
    getAllSuppliers
);

router.get(
    "/:id",
    protect,
    authorize("admin", "branch_manager"),
    getSupplierById
);

router.put(
    "/:id",
    protect,
    authorize("admin", "branch_manager"),
    updateSupplier
);

router.patch(
    "/:id/deactivate",
    protect,
    authorize("admin", "branch_manager"),
    deactivateSupplier
);

router.patch(
    "/:id/reactivate",
    protect,
    authorize("admin", "branch_manager"),
    reactivateSupplier
);

router.delete(
    "/delete-all",
    protect,
    authorize("admin"),
    deleteAllSuppliers
);

module.exports = router;
