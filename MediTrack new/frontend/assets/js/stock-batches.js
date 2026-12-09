
const API_BASE_URL = "http://localhost:5000/api";
const BATCH_LIMIT = 20;

let currentBatchPage = 1;
let totalBatchPages = 1;
let batchSearchTimeout;

let allBatches = [];

const batchTableBody = document.getElementById("stockBatchesTableBody");
const batchSearch = document.getElementById("batchSearch");

const batchDetailsModal = new bootstrap.Modal(
    document.getElementById("batchDetailsModal")
);

function getBatchToken() {
    return localStorage.getItem("meditrackToken");
}

function escapeBatchHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function formatBatchDate(date) {
    if (!date) return "N/A";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "N/A";

    return parsedDate.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function formatBatchPrice(price) {
    const value = Number(price);

    if (!Number.isFinite(value)) return "N/A";

    return `Rs. ${value.toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;
}

function getBatchStatusClass(status) {
    const allowedStatuses = [
        "available",
        "expired",
        "depleted",
        "blocked"
    ];

    return allowedStatuses.includes(status) ? status : "depleted";
}

function getBatchExpiryInfo(expiryDate) {
    if (!expiryDate) {
        return {
            text: "N/A",
            className: ""
        };
    }

    const expiry = new Date(expiryDate);

    if (Number.isNaN(expiry.getTime())) {
        return {
            text: "N/A",
            className: ""
        };
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const expiryDay = new Date(expiry);
    expiryDay.setHours(0, 0, 0, 0);

    const difference = Math.ceil(
        (expiryDay - today) / (1000 * 60 * 60 * 24)
    );

    if (difference < 0) {
        return {
            text: formatBatchDate(expiryDate),
            className: "expired"
        };
    }

    if (difference <= 30) {
        return {
            text: formatBatchDate(expiryDate),
            className: "expiring"
        };
    }

    return {
        text: formatBatchDate(expiryDate),
        className: ""
    };
}

async function batchApiRequest(endpoint) {
    const token = getBatchToken();

    if (!token) {
        throw new Error("Please login to access stock batches.");
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${token}`,
            "Content-Type": "application/json"
        }
    });

    const data = await response.json();

    if (!response.ok || data.success === false) {
        throw new Error(data.message || "Request failed.");
    }

    return data;
}

function updateBatchStats(batches, total) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const expiryLimit = new Date(today);
    expiryLimit.setDate(expiryLimit.getDate() + 30);

    const available = batches.filter(batch =>
        batch.status === "available"
    ).length;

    const expiring = batches.filter(batch => {
        const expiry = new Date(batch.expiryDate);

        return (
            !Number.isNaN(expiry.getTime()) &&
            expiry >= today &&
            expiry <= expiryLimit
        );
    }).length;

    const expired = batches.filter(batch => {
        const expiry = new Date(batch.expiryDate);

        return (
            !Number.isNaN(expiry.getTime()) &&
            expiry < today
        );
    }).length;

    document.getElementById("totalBatches").textContent = total;
    document.getElementById("availableBatches").textContent = available;
    document.getElementById("expiringBatches").textContent = expiring;
    document.getElementById("expiredBatches").textContent = expired;
}

function renderStockBatches(batches) {
    if (!batches.length) {
        batchTableBody.innerHTML = `
            <tr>
                <td colspan="9" class="text-center py-5">
                    <i class="fa-solid fa-box-open mb-2 d-block fs-4 text-muted"></i>
                    No stock batches found.
                </td>
            </tr>
        `;
        return;
    }

    batchTableBody.innerHTML = batches.map(batch => {
        const medicineName = batch.medicine?.medicineName || "Unknown Medicine";
        const medicineCode = batch.medicine?.medicineCode || "N/A";
        const branchName = batch.branch?.branchName || "Unknown Branch";
        const supplierName = batch.supplier?.supplierName || "Unknown Supplier";

        const status = getBatchStatusClass(batch.status);
        const expiry = getBatchExpiryInfo(batch.expiryDate);

        return `
            <tr>
                <td>
                    <span class="batch-number">
                        ${escapeBatchHTML(batch.batchNumber)}
                    </span>
                </td>

                <td>
                    <span class="batch-medicine-name">
                        ${escapeBatchHTML(medicineName)}
                    </span>
                    <span class="batch-sub-text">
                        ${escapeBatchHTML(medicineCode)}
                    </span>
                </td>

                <td>${escapeBatchHTML(branchName)}</td>

                <td>${escapeBatchHTML(supplierName)}</td>

                <td>
                    <span class="batch-expiry ${expiry.className}">
                        ${escapeBatchHTML(expiry.text)}
                    </span>
                </td>

                <td>
                    <span class="batch-quantity">
                        ${Number(batch.receivedQuantity || 0).toLocaleString()}
                    </span>
                </td>

                <td>
                    <span class="batch-quantity">
                        ${Number(batch.availableQuantity || 0).toLocaleString()}
                    </span>
                </td>

                <td>
                    <span class="batch-status ${status}">
                        ${escapeBatchHTML(status)}
                    </span>
                </td>

                <td>
                    <button
                        class="batch-view-btn"
                        title="View Details"
                        data-batch-id="${escapeBatchHTML(batch._id)}"
                    >
                        <i class="fa-solid fa-eye"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join("");
}

function renderBatchPagination() {
    const container = document.getElementById("batchPagination");

    if (totalBatchPages <= 1) {
        container.innerHTML = "";
        return;
    }

    let buttons = `
        <button
            ${currentBatchPage === 1 ? "disabled" : ""}
            data-page="${currentBatchPage - 1}"
            title="Previous"
        >
            <i class="fa-solid fa-chevron-left"></i>
        </button>
    `;

    let start = Math.max(1, currentBatchPage - 2);
    let end = Math.min(totalBatchPages, currentBatchPage + 2);

    for (let page = start; page <= end; page++) {
        buttons += `
            <button
                class="${page === currentBatchPage ? "active" : ""}"
                data-page="${page}"
            >
                ${page}
            </button>
        `;
    }

    buttons += `
        <button
            ${currentBatchPage === totalBatchPages ? "disabled" : ""}
            data-page="${currentBatchPage + 1}"
            title="Next"
        >
            <i class="fa-solid fa-chevron-right"></i>
        </button>
    `;

    container.innerHTML = buttons;
}

async function loadStockBatches() {
    batchTableBody.innerHTML = `
        <tr>
            <td colspan="9" class="text-center py-5">
                <i class="fa-solid fa-spinner fa-spin me-2"></i>
                Loading stock batches...
            </td>
        </tr>
    `;

    const params = new URLSearchParams();

    params.set("page", currentBatchPage);
    params.set("limit", BATCH_LIMIT);

    const search = document.getElementById("batchSearch").value.trim();
    const branch = document.getElementById("branchFilter").value;
    const medicine = document.getElementById("medicineFilter").value;
    const supplier = document.getElementById("supplierFilter").value;
    const status = document.getElementById("batchStatusFilter").value;
    const expiryStatus = document.getElementById("expiryStatusFilter").value;

    if (search) params.set("search", search);
    if (branch) params.set("branch", branch);
    if (medicine) params.set("medicine", medicine);
    if (supplier) params.set("supplier", supplier);
    if (status) params.set("status", status);
    if (expiryStatus) params.set("expiryStatus", expiryStatus);

    try {
        const data = await batchApiRequest(
            `/stock-batches?${params.toString()}`
        );

        allBatches = data.batches || [];
        totalBatchPages = Math.max(data.pages || 1, 1);

        renderStockBatches(allBatches);
        renderBatchPagination();

        document.getElementById("batchCount").textContent =
            `${data.total || 0} batches found`;

        await loadBatchStats();

    } catch (error) {
        batchTableBody.innerHTML = `
            <tr>
                <td colspan="9" class="text-center py-5 text-danger">
                    <i class="fa-solid fa-circle-exclamation me-2"></i>
                    ${escapeBatchHTML(error.message)}
                </td>
            </tr>
        `;

        document.getElementById("batchCount").textContent =
            "Unable to load batches";

        Swal.fire({
            icon: "error",
            title: "Unable to Load Stock Batches",
            text: error.message
        });
    }
}

async function loadBatchStats() {
    try {
        const data = await batchApiRequest(
            "/stock-batches?page=1&limit=100"
        );

        const batches = data.batches || [];
        updateBatchStats(batches, data.total || 0);

    } catch (error) {
        console.error("Failed to load batch statistics:", error);
    }
}

async function loadBatchFilterOptions() {
    try {
        const [branchData, medicineData, supplierData] = await Promise.all([
            batchApiRequest("/branches?limit=100"),
            batchApiRequest("/medicines?limit=100"),
            batchApiRequest("/suppliers?limit=100")
        ]);

        const branches = branchData.branches || [];
        const medicines = medicineData.medicines || [];
        const suppliers = supplierData.suppliers || [];

        document.getElementById("branchFilter").innerHTML =
            `<option value="">All Branches</option>` +
            branches.map(branch => `
                <option value="${escapeBatchHTML(branch._id)}">
                    ${escapeBatchHTML(branch.branchName)}
                </option>
            `).join("");

        document.getElementById("medicineFilter").innerHTML =
            `<option value="">All Medicines</option>` +
            medicines.map(medicine => `
                <option value="${escapeBatchHTML(medicine._id)}">
                    ${escapeBatchHTML(medicine.medicineName)}
                </option>
            `).join("");

        document.getElementById("supplierFilter").innerHTML =
            `<option value="">All Suppliers</option>` +
            suppliers.map(supplier => `
                <option value="${escapeBatchHTML(supplier._id)}">
                    ${escapeBatchHTML(supplier.supplierName)}
                </option>
            `).join("");

    } catch (error) {
        console.error("Failed to load batch filters:", error);
    }
}

async function viewBatchDetails(batchId) {
    const content = document.getElementById("batchDetailsContent");

    content.innerHTML = `
        <div class="text-center py-5">
            <i class="fa-solid fa-spinner fa-spin me-2"></i>
            Loading batch details...
        </div>
    `;

    batchDetailsModal.show();

    try {
        const data = await batchApiRequest(
            `/stock-batches/${encodeURIComponent(batchId)}`
        );

        const batch = data.batch;

        if (!batch) {
            throw new Error("Stock batch not found.");
        }

        const details = [
            ["Batch Number", batch.batchNumber],
            ["Medicine", batch.medicine?.medicineName],
            ["Medicine Code", batch.medicine?.medicineCode],
            ["Branch", batch.branch?.branchName],
            ["Branch Code", batch.branch?.branchCode],
            ["Supplier", batch.supplier?.supplierName],
            ["Supplier Code", batch.supplier?.supplierCode],
            ["GRN Number", batch.grn?.grnNumber],
            ["Manufacturing Date", formatBatchDate(batch.manufacturingDate)],
            ["Expiry Date", formatBatchDate(batch.expiryDate)],
            ["Received Quantity", batch.receivedQuantity],
            ["Available Quantity", batch.availableQuantity],
            ["Free Quantity", batch.freeQuantity],
            ["Purchase Price", formatBatchPrice(batch.purchasePrice)],
            ["Selling Price", formatBatchPrice(batch.sellingPrice)],
            ["Status", batch.status],
            ["Created Date", formatBatchDate(batch.createdAt)],
            ["Last Updated", formatBatchDate(batch.updatedAt)]
        ];

        content.innerHTML = `
            <div class="batch-details-grid">
                ${details.map(([label, value]) => `
                    <div class="batch-detail-item">
                        <span>${escapeBatchHTML(label)}</span>
                        <strong>${escapeBatchHTML(value ?? "N/A")}</strong>
                    </div>
                `).join("")}
            </div>
        `;

    } catch (error) {
        content.innerHTML = `
            <div class="text-center text-danger py-4">
                ${escapeBatchHTML(error.message)}
            </div>
        `;
    }
}

batchTableBody.addEventListener("click", event => {
    const button = event.target.closest("[data-batch-id]");

    if (!button) return;

    viewBatchDetails(button.dataset.batchId);
});

document.getElementById("batchPagination").addEventListener("click", event => {
    const button = event.target.closest("[data-page]");

    if (!button || button.disabled) return;

    const page = Number(button.dataset.page);

    if (!Number.isInteger(page) || page < 1 || page > totalBatchPages) {
        return;
    }

    currentBatchPage = page;
    loadStockBatches();
});

batchSearch.addEventListener("input", () => {
    clearTimeout(batchSearchTimeout);

    batchSearchTimeout = setTimeout(() => {
        currentBatchPage = 1;
        loadStockBatches();
    }, 400);
});

[
    "branchFilter",
    "medicineFilter",
    "supplierFilter",
    "batchStatusFilter",
    "expiryStatusFilter"
].forEach(id => {
    document.getElementById(id).addEventListener("change", () => {
        currentBatchPage = 1;
        loadStockBatches();
    });
});

document.getElementById("refreshStockBatches").addEventListener("click", async () => {
    currentBatchPage = 1;

    await loadBatchFilterOptions();
    await loadStockBatches();

    Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Stock batches refreshed",
        showConfirmButton: false,
        timer: 1800
    });
});

async function initializeStockBatches() {
    await loadBatchFilterOptions();
    await loadStockBatches();
}

initializeStockBatches();
