
const DASHBOARD_API = "http://localhost:5000/api";

let salesChartInstance = null;

document.addEventListener("DOMContentLoaded", () => {
    setCurrentDate();
    loadDashboard();
});

function setCurrentDate() {
    const dateElement = document.getElementById("currentDate");

    if (dateElement) {
        dateElement.textContent = new Intl.DateTimeFormat("en-LK", {
            day: "2-digit",
            month: "short",
            year: "numeric"
        }).format(new Date());
    }
}

function getAuthHeaders() {
    const token = localStorage.getItem("meditrackToken");

    return {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
    };
}

async function apiRequest(endpoint) {
    const response = await fetch(`${DASHBOARD_API}${endpoint}`, {
        method: "GET",
        headers: getAuthHeaders()
    });

    const data = await response.json();

    if (!response.ok || data.success === false) {
        throw new Error(data.message || "Unable to load dashboard data.");
    }

    return data;
}

async function getAllNotifications() {
    const firstPage = await apiRequest("/notifications?page=1");

    let notifications = firstPage.notifications || [];
    const totalPages = Number(firstPage.pages || 1);

    for (let page = 2; page <= totalPages; page++) {
        const result = await apiRequest(`/notifications?page=${page}`);
        notifications = notifications.concat(result.notifications || []);
    }

    return notifications;
}

async function loadDashboard() {
    try {
        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth() + 1;

        const [
            salesResult,
            medicineResult,
            notificationResult,
            recentSalesResult
        ] = await Promise.allSettled([
            apiRequest(`/reports/sales/monthly?year=${year}&month=${month}`),
            apiRequest("/medicines"),
            getAllNotifications(),
            apiRequest("/sales")
        ]);

        if (salesResult.status === "fulfilled") {
            updateSalesStatistics(salesResult.value);
        }

        if (medicineResult.status === "fulfilled") {
            updateMedicineStatistics(medicineResult.value);
        }

        if (notificationResult.status === "fulfilled") {
            updateNotifications(notificationResult.value);
        }

        if (recentSalesResult.status === "fulfilled") {
            updateRecentSales(recentSalesResult.value);
            updateSalesChart(recentSalesResult.value);
        }

        const failedRequests = [
            salesResult,
            medicineResult,
            notificationResult,
            recentSalesResult
        ].filter(result => result.status === "rejected");

        if (failedRequests.length === 4) {
            throw new Error("Unable to connect to the dashboard APIs.");
        }

        if (failedRequests.length > 0) {
            console.warn("Some dashboard data could not be loaded:", failedRequests);
        }

    } catch (error) {
        console.error("Dashboard loading error:", error);

        Swal.fire({
            icon: "error",
            title: "Dashboard Error",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

function updateSalesStatistics(data) {
    const summary = data.summary || data;

    const totalSales =
        summary.netSales ??
        summary.totalSales ??
        summary.totalAmount ??
        0;

    document.getElementById("totalSales").textContent =
        formatCurrency(totalSales);
}

function updateMedicineStatistics(data) {
    const medicines = extractArray(data, [
        "medicines",
        "data",
        "results"
    ]);

    const activeMedicines = medicines.filter(medicine =>
        medicine.isActive !== false
    );

    document.getElementById("totalMedicines").textContent =
        formatNumber(activeMedicines.length);
}

function updateNotifications(notifications) {
    const expiredCount = notifications.filter(notification =>
        notification.type === "expired_medicine"
    ).length;

    const lowStockCount = notifications.filter(notification =>
        notification.type === "low_stock" ||
        notification.type === "out_of_stock"
    ).length;

    document.getElementById("expiredMedicines").textContent =
        formatNumber(expiredCount);

    document.getElementById("lowStockItems").textContent =
        formatNumber(lowStockCount);

    renderStockAlerts(notifications);
}

function updateRecentSales(data) {
    const sales = extractArray(data, [
        "sales",
        "data",
        "results"
    ]);

    const tbody = document.getElementById("recentSalesBody");

    if (!tbody) return;

    if (sales.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-state">
                    No sales transactions found.
                </td>
            </tr>
        `;
        return;
    }

    const sortedSales = [...sales].sort((a, b) =>
        new Date(b.createdAt || b.saleDate || b.date || 0) -
        new Date(a.createdAt || a.saleDate || a.date || 0)
    );

    tbody.innerHTML = sortedSales.slice(0, 5).map(sale => {
        const invoice = sale.invoiceNumber || "N/A";
        const date = sale.createdAt || sale.saleDate || sale.date;
        const payment = sale.paymentMethod || "N/A";
        const amount = sale.totalAmount ?? sale.total ?? 0;
        const status = String(sale.status || sale.paymentStatus || "completed")
            .toLowerCase();

        let statusClass = "status-paid";
        let statusText = "Completed";

        if (status.includes("pending") || status.includes("partial")) {
            statusClass = "status-pending";
            statusText = "Pending";
        } else if (status.includes("cancel") || status.includes("refund")) {
            statusClass = "status-refunded";
            statusText = status.includes("cancel") ? "Cancelled" : "Refunded";
        } else if (status.includes("paid") || status.includes("completed")) {
            statusText = "Paid";
        } else {
            statusText = escapeHTML(status);
        }

        return `
            <tr>
                <td><span class="invoice-number">${escapeHTML(invoice)}</span></td>
                <td>${formatDate(date)}</td>
                <td><span class="payment-badge">${escapeHTML(payment)}</span></td>
                <td>${formatCurrency(amount)}</td>
                <td><span class="status-badge ${statusClass}">${statusText}</span></td>
            </tr>
        `;
    }).join("");
}

function renderStockAlerts(notifications) {
    const container = document.getElementById("stockAlertsList");

    if (!container) return;

    if (notifications.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                No inventory notifications available.
            </div>
        `;
        return;
    }

    const sortedNotifications = [...notifications].sort((a, b) =>
        new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
    );

    container.innerHTML = sortedNotifications.slice(0, 5).map(notification => {
        const type = String(notification.type || "").toLowerCase();

        let iconClass = "alert-default";
        let icon = "fa-circle-info";

        if (type === "expired_medicine") {
            iconClass = "alert-expired";
            icon = "fa-calendar-xmark";
        } else if (type === "low_stock") {
            iconClass = "alert-low";
            icon = "fa-box-open";
        } else if (type === "out_of_stock") {
            iconClass = "alert-out";
            icon = "fa-triangle-exclamation";
        } else if (type === "transfer") {
            iconClass = "alert-transfer";
            icon = "fa-right-left";
        }

        return `
            <div class="alert-item">
                <div class="alert-icon ${iconClass}">
                    <i class="fa-solid ${icon}"></i>
                </div>
                <div class="alert-content">
                    <strong>${escapeHTML(notification.title || "Notification")}</strong>
                    <p>${escapeHTML(notification.message || "")}</p>
                    <small>${formatDate(notification.createdAt)}</small>
                </div>
            </div>
        `;
    }).join("");
}

function updateSalesChart(data) {
    const sales = extractArray(data, [
        "sales",
        "data",
        "results"
    ]);

    const canvas = document.getElementById("salesChart");

    if (!canvas || typeof Chart === "undefined") return;

    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();

    const dailyTotals = {};

    sales.forEach(sale => {
        const saleDate = new Date(
            sale.createdAt || sale.saleDate || sale.date
        );

        if (
            Number.isNaN(saleDate.getTime()) ||
            saleDate.getFullYear() !== year ||
            saleDate.getMonth() !== month
        ) {
            return;
        }

        if (String(sale.status || "").toLowerCase().includes("cancel")) {
            return;
        }

        const day = saleDate.getDate();

        dailyTotals[day] =
            (dailyTotals[day] || 0) +
            Number(sale.totalAmount ?? sale.total ?? 0);
    });

    const labels = [];
    const values = [];

    for (let day = 1; day <= now.getDate(); day++) {
        labels.push(String(day));
        values.push(dailyTotals[day] || 0);
    }

    if (salesChartInstance) {
        salesChartInstance.destroy();
    }

    salesChartInstance = new Chart(canvas, {
        type: "line",
        data: {
            labels,
            datasets: [{
                label: "Daily Sales",
                data: values,
                borderColor: "#16B8A6",
                backgroundColor: "rgba(22,184,166,0.10)",
                borderWidth: 2.5,
                fill: true,
                tension: 0.4,
                pointRadius: 3,
                pointHoverRadius: 5,
                pointBackgroundColor: "#16B8A6"
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                intersect: false,
                mode: "index"
            },
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: context =>
                            `Sales: ${formatCurrency(context.parsed.y)}`
                    }
                }
            },
            scales: {
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: "#91A0AE",
                        font: {
                            size: 9
                        }
                    }
                },
                y: {
                    beginAtZero: true,
                    grid: {
                        color: "#EDF1F4"
                    },
                    ticks: {
                        color: "#91A0AE",
                        font: {
                            size: 9
                        },
                        callback: value =>
                            "Rs. " + Number(value).toLocaleString("en-LK")
                    }
                }
            }
        }
    });
}

function extractArray(data, possibleKeys) {
    if (Array.isArray(data)) {
        return data;
    }

    for (const key of possibleKeys) {
        if (Array.isArray(data?.[key])) {
            return data[key];
        }
    }

    return [];
}

function formatCurrency(value) {
    return "Rs. " + Number(value || 0).toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function formatNumber(value) {
    return Number(value || 0).toLocaleString("en-LK");
}

function formatDate(value) {
    if (!value) return "N/A";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "N/A";

    return new Intl.DateTimeFormat("en-LK", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    }).format(date);
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}
