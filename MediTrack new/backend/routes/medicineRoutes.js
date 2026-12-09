
const express = require("express");
const router = express.Router();
const multer = require("multer");

const {
    createMedicine,
    bulkImportMedicines,
    getAllMedicines,
    getMedicineById,
    updateMedicine,
    deleteAllMedicines,
    deactivateMedicine,
    reactivateMedicine
} = require("../controllers/medicineController");

const {
    protect,
    requirePermission
} = require("../middleware/authMiddleware");

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowedExtensions = [".xlsx", ".xls", ".csv"];
        const path = require("path");
        const extension = path.extname(file.originalname).toLowerCase();

        if (allowedExtensions.includes(extension)) {
            return cb(null, true);
        }

        cb(new Error("Only Excel and CSV files are allowed"));
    }
});

// Bulk Import - Excel / CSV
router.post(
    "/bulk-import",
    protect,
    requirePermission("medicines", "add"),
    upload.single("file"),
    bulkImportMedicines
);

// Bulk Delete - All Medicines
router.delete(
    "/bulk-delete",
    protect,
    requirePermission("medicines", "delete"),
    deleteAllMedicines
);

// Get All Medicines
router.get(
    "/",
    protect,
    requirePermission("medicines", "view"),
    getAllMedicines
);

// Create Medicine
router.post(
    "/",
    protect,
    requirePermission("medicines", "add"),
    createMedicine
);

// Get Medicine By ID
router.get(
    "/:id",
    protect,
    requirePermission("medicines", "view"),
    getMedicineById
);

// Update Medicine
router.put(
    "/:id",
    protect,
    requirePermission("medicines", "edit"),
    updateMedicine
);

// Deactivate Medicine
router.patch(
    "/:id/deactivate",
    protect,
    requirePermission("medicines", "delete"),
    deactivateMedicine
);

// Reactivate Medicine
router.patch(
    "/:id/reactivate",
    protect,
    requirePermission("medicines", "edit"),
    reactivateMedicine
);

module.exports = router;
