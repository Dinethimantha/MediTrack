
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const connectDB = require("./config/db");

const authRoutes = require("./routes/authRoutes");
const branchRoutes = require("./routes/branchRoutes");
const userRoutes = require("./routes/userRoutes");
const medicineRoutes = require("./routes/medicineRoutes");
const supplierRoutes = require("./routes/supplierRoutes");
const purchaseOrderRoutes = require("./routes/purchaseOrderRoutes");
const grnRoutes = require("./routes/grnRoutes");
const stockBatchRoutes = require("./routes/stockBatchRoutes");
const stockLedgerRoutes = require("./routes/stockLedgerRoutes");
const saleRoutes = require("./routes/saleRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const stockTransferRoutes = require("./routes/stockTransferRoutes");
const reportRoutes = require("./routes/reportRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const customerRoutes = require("./routes/customerRoutes");
const expenseRoutes = require("./routes/expenseRoutes");



const {
    generateExpiryNotifications
} = require("./services/expiryNotificationService");

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "MediTrack API is running successfully!"
    });
});

app.use("/api/auth", authRoutes);
app.use("/api/branches", branchRoutes);
app.use("/api/users", userRoutes);
app.use("/api/medicines", medicineRoutes);
app.use("/api/suppliers", supplierRoutes);
app.use("/api/purchase-orders", purchaseOrderRoutes);
app.use("/api/grns", grnRoutes);
app.use("/api/stock-batches", stockBatchRoutes);
app.use("/api/stock-ledger", stockLedgerRoutes);
app.use("/api/sales", saleRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/stock-transfers", stockTransferRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/expenses", expenseRoutes);


const PORT = process.env.PORT || 5000;

const startExpiryNotificationScheduler = () => {
    const runScheduler = async () => {
        try {
            const result = await generateExpiryNotifications();

            console.log(
                "Expiry notification check completed:",
                result
            );
        } catch (error) {
            console.error(
                "Expiry notification scheduler error:",
                error.message
            );
        }
    };

    runScheduler();

    const scheduleNextRun = () => {
        const now = new Date();
        const nextRun = new Date(now);

        nextRun.setDate(nextRun.getDate() + 1);
        nextRun.setHours(0, 5, 0, 0);

        const delay = nextRun.getTime() - now.getTime();

        setTimeout(async () => {
            await runScheduler();
            scheduleNextRun();
        }, delay);
    };

    scheduleNextRun();
};

const startServer = async () => {
    try {
        await connectDB();

        startExpiryNotificationScheduler();

        app.listen(PORT, () => {
            console.log(`MediTrack server running on port ${PORT}`);
        });
    } catch (error) {
        console.error("Server startup failed:", error.message);
        process.exit(1);
    }
};

startServer();
