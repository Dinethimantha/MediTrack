
const express = require("express");
const router = express.Router();

const multer = require("multer");
const path = require("path");

const {
    createUser,
    getAllUsers,
    getUserById,
    updateUser,
    deactivateUser,
    getMyProfile,
    updateMyProfile,
    changeMyPassword,
    getUserPermissions,
    updateUserPermissions,
    getMyBranchCashiers,
    bulkImportUsers,
    bulkAssignPermissionsByRole
} = require("../controllers/userController");

const {
    protect,
    authorize,
    requirePermission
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

// Profile management
router.get("/me/profile", protect, getMyProfile);
router.put("/me/profile", protect, updateMyProfile);
router.put("/me/change-password", protect, changeMyPassword);

// Branch cashier management
router.get(
    "/my-branch/cashiers",
    protect,
    requirePermission("branch-cashiers", "view"),
    getMyBranchCashiers
);

// Bulk user import
router.post(
    "/bulk-import",
    protect,
    authorize("admin"),
    upload.single("file"),
    bulkImportUsers
);

// Bulk permission assignment - Admin only
router.post(
    "/permissions/bulk-assign",
    protect,
    authorize("admin"),
    bulkAssignPermissionsByRole
);

// User management
router.post(
    "/",
    protect,
    requirePermission("users", "add"),
    createUser
);

router.get(
    "/",
    protect,
    requirePermission("users", "view"),
    getAllUsers
);

router.get(
    "/:id/permissions",
    protect,
    authorize("admin"),
    getUserPermissions
);

router.put(
    "/:id/permissions",
    protect,
    authorize("admin"),
    updateUserPermissions
);

router.get(
    "/:id",
    protect,
    requirePermission("users", "view"),
    getUserById
);

router.put(
    "/:id",
    protect,
    requirePermission("users", "edit"),
    updateUser
);

router.patch(
    "/:id/deactivate",
    protect,
    requirePermission("users", "delete"),
    deactivateUser
);

module.exports = router;
