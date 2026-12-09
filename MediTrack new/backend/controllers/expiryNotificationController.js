const {
    generateExpiryNotifications
} = require("../services/expiryNotificationService");

const runExpiryNotificationGeneration = async (req, res) => {
    try {
        const result = await generateExpiryNotifications();

        return res.status(200).json({
            success: true,
            message: "Expiry notifications generated successfully",
            result
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = { runExpiryNotificationGeneration };