const express = require("express");
const multer = require("multer");
const router = express.Router();

const {
    createBranch,
    bulkImportBranches,
    getAllBranches,
    getBranchById,
    updateBranch,
    deactivateBranch,
    reactivateBranch
} = require("../controllers/branchController");

const { protect, authorize } = require("../middleware/authMiddleware");

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowedExtensions = [".xlsx", ".xls"];
        const extension = require("path")
            .extname(file.originalname)
            .toLowerCase();

        if (allowedExtensions.includes(extension)) {
            return cb(null, true);
        }

        cb(new Error("Only Excel files (.xlsx, .xls) are allowed"));
    }
});

router.post("/", protect, authorize("admin"), createBranch);
router.post(
    "/bulk-import",
    protect,
    authorize("admin"),
    upload.single("file"),
    bulkImportBranches
);

router.get("/", protect, getAllBranches);

router.get("/:id", protect, getBranchById);

router.put("/:id", protect, authorize("admin"), updateBranch);

router.patch("/:id/deactivate", protect, authorize("admin"), deactivateBranch);

router.patch("/:id/reactivate", protect, authorize("admin"), reactivateBranch);

module.exports = router;