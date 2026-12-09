
const STOCK_API_URL = "http://localhost:5000/api/stock-batches";
const BRANCH_API_URL = "http://localhost:5000/api/branches";

let stockBatches = [];
let stockBranches = [];
let stockUser = null;
let stockSelectedBranch = "";
let stockTotalRecords = 0;
let stockCurrentPage = 1;
let stockTotalPages = 1;

const stockPageLimit = 100;

let branchSelectChoices = null;

document.addEventListener("DOMContentLoaded", async () => {
    const token = localStorage.getItem("meditrackToken");

    if (!token) {
        window.location.href = "login.html";
        return;
    }

    try {
        const storedUser = localStorage.getItem("meditrackUser");
        stockUser = storedUser ? JSON.parse(storedUser) : null;
    } catch (error) {
        console.error("Unable to read logged-in user:", error);
        stockUser = null;
    }

    if (!stockUser || !stockUser.role) {
        showStockError("Unable to identify your account. Please log in again.");
        return;
    }

    bindStockEvents();

    if (stockUser.role === "admin") {
        await loadStockBranches();
    } else if (
        stockUser.role === "branch_manager" ||
        stockUser.role === "cashier"
    ) {
        stockSelectedBranch = getStockUserBranchId();

        if (!stockSelectedBranch) {
            showStockError(
                "Your account does not have an assigned branch. Please contact the administrator."
            );
            return;
        }

        updateStockPanelDescription();
    } else {
        showStockError("You are not authorized to view branch stock.");
        return;
    }

    await loadBranchStock();
});

function bindStockEvents() {
    document.getElementById("refreshStockBtn")?.addEventListener("click", () => {
        loadBranchStock();
    });

    document.getElementById("stockStatusFilter")?.addEventListener("change", () => {
        stockCurrentPage = 1;
        loadBranchStock();
    });

    document.getElementById("expiryFilter")?.addEventListener("change", () => {
        stockCurrentPage = 1;
        loadBranchStock();
    });

    document.getElementById("stockSearch")?.addEventListener("input", () => {
        renderStockTable();
    });

    document.getElementById("resetStockFilters")?.addEventListener("click", () => {
        document.getElementById("stockSearch").value = "";
        document.getElementById("stockStatusFilter").value = "";
        document.getElementById("expiryFilter").value = "";

        stockCurrentPage = 1;

        loadBranchStock();
    });

    document.getElementById("previousStockPage")?.addEventListener("click", () => {
        if (stockCurrentPage > 1) {
            stockCurrentPage--;
            loadBranchStock();
        }
    });

    document.getElementById("nextStockPage")?.addEventListener("click", () => {
        if (stockCurrentPage < stockTotalPages) {
            stockCurrentPage++;
            loadBranchStock();
        }
    });

    const branchSelect = document.getElementById("stockBranchFilter");

    branchSelect?.addEventListener("change", () => {
        if (stockUser?.role !== "admin") return;

        stockSelectedBranch = branchSelect.value || "";
        stockCurrentPage = 1;

        updateStockPanelDescription();
        loadBranchStock();
    });
}

function getStockUserBranchId() {
    const branch = stockUser?.branch;

    if (!branch) return "";

    if (typeof branch === "string") {
        return branch;
    }

    return branch._id || branch.id || "";
}

function escapeStockHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function formatStockDate(date) {
    if (!date) return "N/A";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
        return "N/A";
    }

    return parsedDate.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function formatStockPrice(price) {
    return `Rs. ${Number(price || 0).toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;
}

function getEffectiveBatchStatus(batch) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (batch.expiryDate) {
        const expiryDate = new Date(batch.expiryDate);
        expiryDate.setHours(0, 0, 0, 0);

        if (expiryDate < today) {
            return "expired";
        }
    }

    if (Number(batch.availableQuantity || 0) <= 0) {
        return "depleted";
    }

    return batch.status || "available";
}

function isExpiringSoon(batch) {
    if (!batch.expiryDate || Number(batch.availableQuantity || 0) <= 0) {
        return false;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const expiry = new Date(batch.expiryDate);
    expiry.setHours(0, 0, 0, 0);

    const days = Math.ceil((expiry - today) / 86400000);

    return days >= 0 && days <= 30;
}

async function stockApiRequest(url) {
    const token = localStorage.getItem("meditrackToken");

    const response = await fetch(url, {
        method: "GET",
        headers: {
            Authorization: `Bearer ${token}`
        }
    });

    let data;

    try {
        data = await response.json();
    } catch (error) {
        throw new Error("Invalid server response.");
    }

    if (!response.ok || !data.success) {
        throw new Error(data.message || "Request failed.");
    }

    return data;
}

async function loadStockBranches() {
    const container = document.getElementById("stockBranchFilterContainer");
    const select = document.getElementById("stockBranchFilter");

    if (!container || !select) return;

    container.style.display = "flex";

    try {
        const data = await stockApiRequest(BRANCH_API_URL);

        stockBranches = Array.isArray(data.branches)
            ? data.branches
            : Array.isArray(data.data)
                ? data.data
                : [];

        stockBranches = stockBranches.filter(branch => {
            return branch.isActive !== false;
        });

        if (branchSelectChoices) {
            branchSelectChoices.destroy();
            branchSelectChoices = null;
        }

        select.innerHTML = `
            <option value="">All Branches</option>

            ${stockBranches.map(branch => {
                const branchName = branch.branchName || "Unnamed Branch";
                const branchCode = branch.branchCode || "";

                const label = branchCode
                    ? `${branchName} (${branchCode})`
                    : branchName;

                return `
                    <option value="${escapeStockHTML(branch._id)}">
                        ${escapeStockHTML(label)}
                    </option>
                `;
            }).join("")}
        `;

        select.value = "";
        stockSelectedBranch = "";

        if (typeof Choices !== "undefined") {
            branchSelectChoices = new Choices(select, {
                searchEnabled: true,
                searchChoices: true,
                searchFields: ["label", "value"],
                searchPlaceholderValue: "Search branch name or code...",
                noResultsText: "No matching branches found",
                noChoicesText: "No branches available",
                itemSelectText: "",
                shouldSort: false,
                shouldSortItems: false,
                allowHTML: false,
                position: "bottom",
                removeItemButton: false,
                fuseOptions: {
                    threshold: 0.3
                }
            });
        } else {
            console.error("Choices.js library is not loaded.");
        }

        updateStockPanelDescription();

    } catch (error) {
        console.error("Branch dropdown loading error:", error);

        select.innerHTML = `
            <option value="">Unable to load branches</option>
        `;

        showStockError("Unable to load branches. " + error.message);
    }
}

function updateStockPanelDescription() {
    const description = document.getElementById("stockPanelDescription");

    if (!description) return;

    if (stockUser?.role === "admin") {
        if (!stockSelectedBranch) {
            description.textContent = "Stock batches across all branches";
            return;
        }

        const selectedBranch = stockBranches.find(branch => {
            return String(branch._id) === String(stockSelectedBranch);
        });

        description.textContent = selectedBranch
            ? `Stock batches available in ${selectedBranch.branchName}`
            : "Stock batches available in selected branch";

        return;
    }

    description.textContent = "Stock batches available in your assigned branch";
}

async function loadBranchStock() {
    const tableBody = document.getElementById("stockTableBody");

    if (!tableBody) return;

    tableBody.innerHTML = `
        <tr>
            <td colspan="7" class="stock-loading">
                <i class="fa-solid fa-spinner fa-spin"></i>
                Loading stock batches...
            </td>
        </tr>
    `;

    document.getElementById("stockResultsText").textContent =
        "Loading stock batches...";

    const status = document.getElementById("stockStatusFilter").value;
    const expiryStatus = document.getElementById("expiryFilter").value;

    const params = new URLSearchParams({
        page: stockCurrentPage,
        limit: stockPageLimit
    });

    if (stockSelectedBranch) {
        params.append("branch", stockSelectedBranch);
    }

    if (status) {
        params.append("status", status);
    }

    if (expiryStatus) {
        params.append("expiryStatus", expiryStatus);
    }

    try {
        const data = await stockApiRequest(
            `${STOCK_API_URL}?${params.toString()}`
        );

        stockBatches = Array.isArray(data.batches) ? data.batches : [];

        stockTotalPages = Math.max(1, Number(data.pages || 1));
        stockTotalRecords = Number(data.total || 0);

        updateStockSummary(data.summary || {});
        renderStockTable();
        updateStockPagination();

        updateStockPanelDescription();

    } catch (error) {
        console.error("Branch stock loading error:", error);

        stockBatches = [];
        stockTotalRecords = 0;
        stockTotalPages = 1;

        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center text-danger py-4">
                    ${escapeStockHTML(error.message)}
                </td>
            </tr>
        `;

        document.getElementById("stockResultsText").textContent =
            "Unable to load stock batches.";

        updateStockSummary({});
        updateStockPagination();

        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: "error",
                title: "Stock Loading Failed",
                text: error.message
            });
        }
    }
}

function updateStockSummary(summary) {
    document.getElementById("totalBatches").textContent =
        Number(summary.totalBatches || 0).toLocaleString();

    document.getElementById("availableUnits").textContent =
        Number(summary.availableUnits || 0).toLocaleString();

    document.getElementById("expiringBatches").textContent =
        Number(summary.expiringBatches || 0).toLocaleString();

    document.getElementById("expiredBatches").textContent =
        Number(summary.expiredBatches || 0).toLocaleString();
}

function renderStockTable() {
    const search = document.getElementById("stockSearch").value
        .trim()
        .toLowerCase();

    const tableBody = document.getElementById("stockTableBody");

    const filteredBatches = stockBatches.filter(batch => {
        const medicine = batch.medicine || {};

        const medicineName = String(
            medicine.medicineName || medicine.name || ""
        ).toLowerCase();

        const medicineCode = String(
            medicine.medicineCode || medicine.code || ""
        ).toLowerCase();

        const batchNumber = String(batch.batchNumber || "").toLowerCase();

        return (
            medicineName.includes(search) ||
            medicineCode.includes(search) ||
            batchNumber.includes(search)
        );
    });

    if (filteredBatches.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="stock-empty">
                    No stock batches found.
                </td>
            </tr>
        `;

        document.getElementById("stockResultsText").textContent =
            "No matching stock batches.";

        return;
    }

    tableBody.innerHTML = filteredBatches.map(batch => {
        const medicine = batch.medicine || {};
        const status = getEffectiveBatchStatus(batch);

        const medicineName =
            medicine.medicineName || medicine.name || "Unknown Medicine";

        const medicineCode =
            medicine.medicineCode || medicine.code || "N/A";

        const statusClass = [
            "available",
            "expired",
            "depleted",
            "blocked"
        ].includes(status) ? status : "available";

        const expiryDate = batch.expiryDate
            ? new Date(batch.expiryDate)
            : null;

        let expiryClass = "";

        if (status === "expired") {
            expiryClass = "stock-expired-date";
        } else if (isExpiringSoon(batch)) {
            expiryClass = "stock-expiry-soon";
        }

        return `
            <tr>
                <td>
                    <div class="stock-medicine-name">
                        ${escapeStockHTML(medicineName)}
                    </div>
                    <small class="stock-medicine-code">
                        ${escapeStockHTML(medicineCode)}
                    </small>
                </td>

                <td>
                    <span class="stock-batch-number">
                        ${escapeStockHTML(batch.batchNumber || "N/A")}
                    </span>
                </td>

                <td>
                    <span class="stock-quantity">
                        ${Number(batch.availableQuantity || 0).toLocaleString()}
                    </span>
                </td>

                <td>
                    ${Number(batch.freeQuantity || 0).toLocaleString()}
                </td>

                <td>${formatStockPrice(batch.sellingPrice)}</td>

                <td class="${expiryClass}">
                    ${formatStockDate(batch.expiryDate)}
                </td>

                <td>
                    <span class="stock-status stock-status-${statusClass}">
                        ${escapeStockHTML(status.replace("_", " "))}
                    </span>
                </td>
            </tr>
        `;
    }).join("");

    document.getElementById("stockResultsText").textContent =
        `Showing ${filteredBatches.length} of ${stockTotalRecords.toLocaleString()} stock batches on this page`;
}

function updateStockPagination() {
    document.getElementById("stockPageInfo").textContent =
        `Page ${stockCurrentPage} of ${stockTotalPages}`;

    document.getElementById("previousStockPage").disabled =
        stockCurrentPage <= 1;

    document.getElementById("nextStockPage").disabled =
        stockCurrentPage >= stockTotalPages;

    if (stockTotalRecords === 0) {
        document.getElementById("stockResultsText").textContent =
            "No stock batches available.";
    }
}

function showStockError(message) {
    const tableBody = document.getElementById("stockTableBody");

    if (tableBody) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center text-danger py-4">
                    ${escapeStockHTML(message)}
                </td>
            </tr>
        `;
    }

    const resultsText = document.getElementById("stockResultsText");

    if (resultsText) {
        resultsText.textContent = "Unable to load stock batches.";
    }

    updateStockSummary({});
}
