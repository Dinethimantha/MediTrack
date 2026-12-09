const express = require("express");
const router = express.Router();

const {
    getAllNotifications,
    getNotificationById,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    getNotificationSummary,
    deleteNotification
} = require("../controllers/notificationController");

const {
    runExpiryNotificationGeneration
} = require("../controllers/expiryNotificationController");

const {
    protect,
    authorize
} = require("../middleware/authMiddleware");

router.use(protect);

router.post(
    "/generate",
    authorize("admin", "branch_manager"),
    runExpiryNotificationGeneration
);

router.get("/summary", getNotificationSummary);
router.get("/", getAllNotifications);

router.patch("/read-all", markAllNotificationsAsRead);

router.get("/:id", getNotificationById);
router.patch("/:id/read", markNotificationAsRead);
router.delete("/:id", deleteNotification);

module.exports = router;