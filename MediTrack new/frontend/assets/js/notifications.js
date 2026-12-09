
const NOTIFICATION_API = `${API_URL}/notifications`;

let notificationPage = 1;
const notificationLimit = 10;
let totalNotificationPages = 1;
let notificationData = [];

document.addEventListener("DOMContentLoaded", () => {
    loadNotificationPage();

    document.getElementById("notificationSearch")
        .addEventListener("input", renderNotifications);

    document.getElementById("notificationTypeFilter")
        .addEventListener("change", () => {
            notificationPage = 1;
            loadNotificationPage();
        });

    document.getElementById("notificationStatusFilter")
        .addEventListener("change", () => {
            notificationPage = 1;
            loadNotificationPage();
        });

    document.getElementById("generateNotificationsBtn")
        .addEventListener("click", generateNotifications);

    document.getElementById("markAllReadBtn")
        .addEventListener("click", markAllNotificationsRead);

    document.getElementById("previousPageBtn")
        .addEventListener("click", () => {
            if (notificationPage > 1) {
                notificationPage--;
                loadNotificationPage();
            }
        });

    document.getElementById("nextPageBtn")
        .addEventListener("click", () => {
            if (notificationPage < totalNotificationPages) {
                notificationPage++;
                loadNotificationPage();
            }
        });
});

function getNotificationHeaders() {
    return {
        "Authorization": `Bearer ${localStorage.getItem("meditrackToken")}`,
        "Content-Type": "application/json"
    };
}

async function notificationRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            ...getNotificationHeaders(),
            ...(options.headers || {})
        }
    });

    const data = await response.json();

    if (response.status === 401) {
        localStorage.removeItem("meditrackToken");
        localStorage.removeItem("meditrackUser");
        window.location.href = "login.html";
        throw new Error("Session expired. Please login again.");
    }

    if (!response.ok || data.success === false) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

async function loadNotificationPage() {
    const list = document.getElementById("notificationList");

    list.innerHTML = `
        <div class="notification-loading">
            <i class="fa-solid fa-spinner fa-spin"></i>
            <span>Loading notifications...</span>
        </div>
    `;

    try {
        await Promise.all([
            loadNotificationSummary(),
            loadNotifications()
        ]);
    } catch (error) {
        console.error("Notification loading error:", error);

        list.innerHTML = `
            <div class="notification-empty">
                <i class="fa-solid fa-circle-exclamation"></i>
                Unable to load notifications.
                <p>${escapeNotificationText(error.message)}</p>
            </div>
        `;

        Swal.fire({
            icon: "error",
            title: "Loading Failed",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

async function loadNotificationSummary() {
    const data = await notificationRequest(`${NOTIFICATION_API}/summary`);

    const summary = data.summary || {};
    const byType = summary.byType || [];

    document.getElementById("totalNotifications").textContent = summary.total || 0;
    document.getElementById("unreadNotifications").textContent = summary.unread || 0;
    document.getElementById("readNotifications").textContent = summary.read || 0;

    const counts = {};

    byType.forEach(item => {
        counts[item._id] = item.count;
    });

    document.getElementById("lowStockCount").textContent = counts.low_stock || 0;
    document.getElementById("outOfStockCount").textContent = counts.out_of_stock || 0;
    document.getElementById("expiryWarningCount").textContent = counts.expiry_warning || 0;
    document.getElementById("expiredCount").textContent = counts.expired_medicine || 0;
}

async function loadNotifications() {
    const type = document.getElementById("notificationTypeFilter").value;
    const isRead = document.getElementById("notificationStatusFilter").value;

    const params = new URLSearchParams({
        page: notificationPage,
        limit: notificationLimit
    });

    if (type) params.append("type", type);
    if (isRead !== "") params.append("isRead", isRead);

    const data = await notificationRequest(
        `${NOTIFICATION_API}?${params.toString()}`
    );

    notificationData = data.notifications || [];
    totalNotificationPages = Math.max(data.pages || 1, 1);

    renderNotifications();
    updateNotificationPagination(data.total || 0);
}

function renderNotifications() {
    const list = document.getElementById("notificationList");
    const searchValue = document.getElementById("notificationSearch")
        .value.trim().toLowerCase();

    const filtered = notificationData.filter(notification => {
        const searchableText = [
            notification.title,
            notification.message,
            notification.type,
            notification.branch?.branchName
        ].join(" ").toLowerCase();

        return searchableText.includes(searchValue);
    });

    if (filtered.length === 0) {
        list.innerHTML = `
            <div class="notification-empty">
                <i class="fa-regular fa-bell-slash"></i>
                <strong>No notifications found</strong>
                <p>There are no notifications matching your search.</p>
            </div>
        `;
        return;
    }

    list.innerHTML = filtered.map(notification => {
        const style = getNotificationStyle(notification.type);
        const date = new Date(notification.createdAt);
        const formattedDate = Number.isNaN(date.getTime())
            ? "Unknown date"
            : date.toLocaleString();

        return `
            <div class="notification-item ${notification.isRead ? "" : "unread"}">
                <div class="notification-item-icon" style="background:${style.background};color:${style.color}">
                    <i class="${style.icon}"></i>
                </div>

                <div class="notification-item-content">
                    <div class="d-flex align-items-center flex-wrap gap-2">
                        <h6>${escapeNotificationText(notification.title)}</h6>
                        ${notification.isRead
                            ? ""
                            : '<span class="notification-badge" style="background:#E5F8F5;color:#119B8C">Unread</span>'
                        }
                    </div>

                    <p>${escapeNotificationText(notification.message)}</p>

                    <div class="notification-meta">
                        <span>
                            <i class="fa-regular fa-clock me-1"></i>
                            ${escapeNotificationText(formattedDate)}
                        </span>
                        <span>
                            <i class="fa-solid fa-tag me-1"></i>
                            ${escapeNotificationText(style.label)}
                        </span>
                        ${notification.branch?.branchName
                            ? `<span><i class="fa-solid fa-building me-1"></i>${escapeNotificationText(notification.branch.branchName)}</span>`
                            : ""
                        }
                    </div>
                </div>

                <div class="notification-item-actions">
                    ${notification.isRead
                        ? ""
                        : `<button class="notification-action-btn"
                            title="Mark as read"
                            onclick="markNotificationRead('${notification._id}')">
                            <i class="fa-solid fa-check"></i>
                        </button>`
                    }

                    <button class="notification-action-btn delete"
                        title="Delete notification"
                        onclick="deleteNotification('${notification._id}')">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
    }).join("");
}

function getNotificationStyle(type) {
    const styles = {
        low_stock: {
            label: "Low Stock",
            icon: "fa-solid fa-box-open",
            color: "#D28B27",
            background: "#FFF3E5"
        },
        out_of_stock: {
            label: "Out of Stock",
            icon: "fa-solid fa-box",
            color: "#D9534F",
            background: "#FDECEC"
        },
        expiry_warning: {
            label: "Expiry Warning",
            icon: "fa-solid fa-calendar-days",
            color: "#4778AD",
            background: "#EAF1FA"
        },
        expired_medicine: {
            label: "Expired Medicine",
            icon: "fa-solid fa-calendar-xmark",
            color: "#C94D4D",
            background: "#FCE9E9"
        },
        transfer: {
            label: "Stock Transfer",
            icon: "fa-solid fa-truck",
            color: "#4778AD",
            background: "#EAF1FA"
        },
        purchase_order: {
            label: "Purchase Order",
            icon: "fa-solid fa-file-invoice",
            color: "#119B8C",
            background: "#E5F8F5"
        },
        system: {
            label: "System",
            icon: "fa-solid fa-gear",
            color: "#64748B",
            background: "#EEF2F6"
        }
    };

    return styles[type] || {
        label: type || "Notification",
        icon: "fa-solid fa-bell",
        color: "#64748B",
        background: "#EEF2F6"
    };
}

async function markNotificationRead(id) {
    try {
        await notificationRequest(`${NOTIFICATION_API}/${id}/read`, {
            method: "PATCH"
        });

        await loadNotificationPage();

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Update Failed",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

async function markAllNotificationsRead() {
    const result = await Swal.fire({
        icon: "question",
        title: "Mark All as Read?",
        text: "Do you want to mark all notifications as read?",
        showCancelButton: true,
        confirmButtonText: "Yes, Mark All",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#16B8A6",
        cancelButtonColor: "#8493A4"
    });

    if (!result.isConfirmed) return;

    try {
        const data = await notificationRequest(`${NOTIFICATION_API}/read-all`, {
            method: "PATCH"
        });

        await loadNotificationPage();

        Swal.fire({
            icon: "success",
            title: "Updated",
            text: data.message,
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Update Failed",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

async function deleteNotification(id) {
    const result = await Swal.fire({
        icon: "warning",
        title: "Delete Notification?",
        text: "This notification will be permanently deleted.",
        showCancelButton: true,
        confirmButtonText: "Yes, Delete",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#D9534F",
        cancelButtonColor: "#8493A4"
    });

    if (!result.isConfirmed) return;

    try {
        const data = await notificationRequest(`${NOTIFICATION_API}/${id}`, {
            method: "DELETE"
        });

        await loadNotificationPage();

        Swal.fire({
            icon: "success",
            title: "Deleted",
            text: data.message,
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Delete Failed",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

async function generateNotifications() {
    const result = await Swal.fire({
        icon: "question",
        title: "Generate Stock Alerts?",
        text: "The system will check medicine stock levels and expiry dates.",
        showCancelButton: true,
        confirmButtonText: "Generate",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#16B8A6",
        cancelButtonColor: "#8493A4"
    });

    if (!result.isConfirmed) return;

    const button = document.getElementById("generateNotificationsBtn");
    button.disabled = true;

    try {
        const data = await notificationRequest(`${NOTIFICATION_API}/generate`, {
            method: "POST"
        });

        await loadNotificationPage();

        Swal.fire({
            icon: "success",
            title: "Alerts Generated",
            text: `${data.generatedCount || 0} new notifications generated.`,
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Generation Failed",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    } finally {
        button.disabled = false;
    }
}

function updateNotificationPagination(total) {
    const previousButton = document.getElementById("previousPageBtn");
    const nextButton = document.getElementById("nextPageBtn");

    previousButton.disabled = notificationPage <= 1;
    nextButton.disabled = notificationPage >= totalNotificationPages;

    document.getElementById("currentPageNumber").textContent = notificationPage;

    const start = total === 0
        ? 0
        : (notificationPage - 1) * notificationLimit + 1;

    const end = Math.min(notificationPage * notificationLimit, total);

    document.getElementById("notificationPageInfo").textContent =
        `Showing ${start}-${end} of ${total} notifications`;
}

function escapeNotificationText(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}
