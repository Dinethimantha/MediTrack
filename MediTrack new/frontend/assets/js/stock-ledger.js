
const STOCK_LEDGER_API_URL = "http://localhost:5000/api/stock-ledger";
const STOCK_LEDGER_MEDICINES_URL = "http://localhost:5000/api/medicines";
const STOCK_LEDGER_BRANCHES_URL = "http://localhost:5000/api/branches";

let stockLedgerEntries = [];
let stockLedgerSummary = null;
let stockLedgerPage = 1;
let stockLedgerTotalPages = 1;
let stockLedgerMedicines = [];
let stockLedgerBranches = [];

function getStockLedgerToken() {
    return localStorage.getItem("meditrackToken");
}

async function stockLedgerRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            Authorization: `Bearer ${getStockLedgerToken()}`,
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Request failed");
    }

    return data;
}

function stockLedgerEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function stockLedgerDate(value) {
    if (!value) return "-";

    return new Date(value).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function stockLedgerToast(message, icon = "success") {
    Swal.fire({
        toast: true,
        position: "top-end",
        icon,
        title: message,
        showConfirmButton: false,
        timer: 2500
    });
}

function stockLedgerTypeLabel(type) {
    const labels = {
        opening_stock: "Opening Stock",
        grn_received: "GRN Received",
        sale: "Sale",
        sale_return: "Sale Return",
        sale_cancel: "Sale Cancellation",
        transfer_in: "Transfer In",
        transfer_out: "Transfer Out",
        purchase_return: "Purchase Return",
        damaged: "Damaged",
        expired: "Expired",
        stock_adjustment: "Stock Adjustment"
    };

    return labels[type] || type || "Unknown";
}

function stockLedgerDirection(entry) {
    if (Number(entry.quantityIn) > 0) return "in";
    if (Number(entry.quantityOut) > 0) return "out";
    return "other";
}

function stockLedgerBuildQuery() {
    const params = new URLSearchParams();

    params.set("page", stockLedgerPage);
    params.set("limit", "100");

    const type = document.getElementById("ledgerTypeFilter").value;

    if (type) {
        params.set("transactionType", type);
    }

    return params;
}

async function loadStockLedger() {
    const tbody = document.getElementById("stockLedgerTableBody");

    tbody.innerHTML = `
        <tr>
            <td colspan="9" class="text-center py-4">
                <i class="fa-solid fa-spinner fa-spin me-2"></i>
                Loading stock transactions...
            </td>
        </tr>
    `;

    try {
        const params = stockLedgerBuildQuery();

        const data = await stockLedgerRequest(
            `${STOCK_LEDGER_API_URL}?${params.toString()}`
        );

        stockLedgerEntries = data.entries || [];
        stockLedgerPage = data.page || 1;
        stockLedgerTotalPages = data.pages || 1;

        renderStockLedger();
        await loadStockLedgerSummary();

    } catch (error) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" class="text-center text-danger py-4">
                    ${stockLedgerEscape(error.message)}
                </td>
            </tr>
        `;

        stockLedgerToast(error.message, "error");
    }
}

async function loadStockLedgerSummary() {
    try {
        const data = await stockLedgerRequest(
            `${STOCK_LEDGER_API_URL}/summary`
        );

        stockLedgerSummary = data;

        const summary = data.movementSummary || [];

        const totalTransactions = summary.reduce(
            (total, item) => total + Number(item.transactionCount || 0),
            0
        );

        const stockIn = summary.reduce(
            (total, item) => total + Number(item.totalIn || 0),
            0
        );

        const stockOut = summary.reduce(
            (total, item) => total + Number(item.totalOut || 0),
            0
        );

        const adjustments = summary
            .filter(item => item._id === "stock_adjustment")
            .reduce(
                (total, item) => total + Number(item.transactionCount || 0),
                0
            );

        document.getElementById("totalTransactions").textContent =
            totalTransactions;

        document.getElementById("stockInTransactions").textContent =
            stockIn;

        document.getElementById("stockOutTransactions").textContent =
            stockOut;

        document.getElementById("stockAdjustments").textContent =
            adjustments;

    } catch (error) {
        console.error("Stock summary error:", error.message);
    }
}

function renderStockLedger() {
    const tbody = document.getElementById("stockLedgerTableBody");

    const searchValue = document.getElementById("ledgerSearch")
        .value.trim().toLowerCase();

    const direction = document.getElementById("ledgerDirectionFilter").value;

    let entries = [...stockLedgerEntries];

    if (searchValue) {
        entries = entries.filter(entry => {
            const medicineName = entry.medicine?.medicineName || "";
            const medicineCode = entry.medicine?.medicineCode || "";
            const batchNumber = entry.batch?.batchNumber || "";
            const referenceNumber = entry.referenceNumber || "";
            const branchName = entry.branch?.branchName || "";

            return (
                medicineName.toLowerCase().includes(searchValue) ||
                medicineCode.toLowerCase().includes(searchValue) ||
                batchNumber.toLowerCase().includes(searchValue) ||
                referenceNumber.toLowerCase().includes(searchValue) ||
                branchName.toLowerCase().includes(searchValue)
            );
        });
    }

    if (direction) {
        entries = entries.filter(
            entry => stockLedgerDirection(entry) === direction
        );
    }

    if (!entries.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" class="text-center py-4">
                    No stock transactions found
                </td>
            </tr>
        `;
    } else {
        tbody.innerHTML = entries.map(entry => {
            const movement = stockLedgerDirection(entry);

            return `
                <tr>
                    <td>${stockLedgerDate(entry.transactionDate)}</td>

                    <td>
                        <strong>
                            ${stockLedgerEscape(entry.medicine?.medicineName || "-")}
                        </strong>
                        <div class="text-muted small">
                            ${stockLedgerEscape(entry.medicine?.medicineCode || "")}
                        </div>
                    </td>

                    <td>
                        ${stockLedgerEscape(entry.branch?.branchName || "-")}
                    </td>

                    <td>
                        ${stockLedgerEscape(entry.batch?.batchNumber || "-")}
                    </td>

                    <td>
                        <span class="ledger-type ${movement}">
                            ${stockLedgerEscape(stockLedgerTypeLabel(entry.transactionType))}
                        </span>
                    </td>

                    <td>
                        ${stockLedgerEscape(entry.referenceNumber || "-")}
                    </td>

                    <td class="ledger-quantity-in">
                        ${Number(entry.quantityIn || 0) > 0
                            ? `+${Number(entry.quantityIn)}`
                            : "-"}
                    </td>

                    <td class="ledger-quantity-out">
                        ${Number(entry.quantityOut || 0) > 0
                            ? `-${Number(entry.quantityOut)}`
                            : "-"}
                    </td>

                    <td class="ledger-balance">
                        ${Number(entry.balanceAfter || 0)}
                    </td>
                </tr>
            `;
        }).join("");
    }

    document.getElementById("ledgerCount").textContent =
        `${entries.length} transactions shown`;
}

async function loadStockLedgerFormData() {
    const [medicineData, branchData] = await Promise.all([
        stockLedgerRequest(STOCK_LEDGER_MEDICINES_URL),
        stockLedgerRequest(STOCK_LEDGER_BRANCHES_URL)
    ]);

    stockLedgerMedicines = medicineData.medicines || [];
    stockLedgerBranches = branchData.branches || [];
}

async function openStockAdjustmentModal() {
    try {
        if (!stockLedgerMedicines.length || !stockLedgerBranches.length) {
            await loadStockLedgerFormData();
        }

        const medicineOptions = stockLedgerMedicines
            .filter(medicine => medicine.isActive)
            .map(medicine => `
                <option value="${medicine._id}">
                    ${stockLedgerEscape(medicine.medicineName)}
                    (${stockLedgerEscape(medicine.medicineCode)})
                </option>
            `).join("");

        const branchOptions = stockLedgerBranches
            .filter(branch => branch.isActive)
            .map(branch => `
                <option value="${branch._id}">
                    ${stockLedgerEscape(branch.branchName)}
                </option>
            `).join("");

        const result = await Swal.fire({
            title: "Create Stock Adjustment",
            width: 600,
            html: `
                <div class="text-start">

                    <div class="mb-3">
                        <label class="form-label">Branch *</label>
                        <select id="adjustmentBranch" class="form-select">
                            <option value="">Select Branch</option>
                            ${branchOptions}
                        </select>
                    </div>

                    <div class="mb-3">
                        <label class="form-label">Medicine *</label>
                        <select id="adjustmentMedicine" class="form-select">
                            <option value="">Select Medicine</option>
                            ${medicineOptions}
                        </select>
                    </div>

                    <div class="mb-3">
                        <label class="form-label">Stock Batch *</label>
                        <select id="adjustmentBatch" class="form-select">
                            <option value="">Select Branch and Medicine First</option>
                        </select>
                    </div>

                    <div class="mb-3">
                        <label class="form-label">Adjustment Type *</label>
                        <select id="adjustmentType" class="form-select">
                            <option value="">Select Type</option>
                            <option value="increase">Increase Stock</option>
                            <option value="decrease">Decrease Stock</option>
                        </select>
                    </div>

                    <div class="mb-3">
                        <label class="form-label">Quantity *</label>
                        <input
                            type="number"
                            min="1"
                            step="1"
                            id="adjustmentQuantity"
                            class="form-control"
                            placeholder="Enter quantity"
                        >
                    </div>

                    <div class="mb-2">
                        <label class="form-label">Reason *</label>
                        <textarea
                            id="adjustmentReason"
                            class="form-control"
                            rows="3"
                            placeholder="Enter reason for adjustment"
                        ></textarea>
                    </div>

                </div>
            `,
            showCancelButton: true,
            confirmButtonText: "Save Adjustment",
            cancelButtonText: "Cancel",
            confirmButtonColor: "#142B46",

            didOpen: () => {
                document.getElementById("adjustmentMedicine")
                    .addEventListener("change", loadAdjustmentBatches);

                document.getElementById("adjustmentBranch")
                    .addEventListener("change", loadAdjustmentBatches);
            },

            preConfirm: () => {
                const branchId =
                    document.getElementById("adjustmentBranch").value;

                const medicineId =
                    document.getElementById("adjustmentMedicine").value;

                const batchId =
                    document.getElementById("adjustmentBatch").value;

                const adjustmentType =
                    document.getElementById("adjustmentType").value;

                const quantity =
                    Number(document.getElementById("adjustmentQuantity").value);

                const reason =
                    document.getElementById("adjustmentReason").value.trim();

                if (
                    !branchId ||
                    !medicineId ||
                    !batchId ||
                    !adjustmentType ||
                    !Number.isInteger(quantity) ||
                    quantity <= 0 ||
                    !reason
                ) {
                    Swal.showValidationMessage(
                        "Please complete all required fields with valid values"
                    );
                    return false;
                }

                return {
                    branchId,
                    medicineId,
                    batchId,
                    adjustmentType,
                    quantity,
                    reason
                };
            }
        });

        if (!result.isConfirmed) return;

        const response = await stockLedgerRequest(
            `${STOCK_LEDGER_API_URL}/adjustment`,
            {
                method: "POST",
                body: JSON.stringify(result.value)
            }
        );

        stockLedgerToast(
            response.message || "Stock adjustment completed"
        );

        stockLedgerPage = 1;
        await loadStockLedger();

    } catch (error) {
        stockLedgerToast(error.message, "error");
    }
}

async function loadAdjustmentBatches() {
    const branchId =
        document.getElementById("adjustmentBranch").value;

    const medicineId =
        document.getElementById("adjustmentMedicine").value;

    const batchSelect =
        document.getElementById("adjustmentBatch");

    if (!branchId || !medicineId) {
        batchSelect.innerHTML = `
            <option value="">Select Branch and Medicine First</option>
        `;
        return;
    }

    batchSelect.innerHTML = `
        <option value="">Loading batches...</option>
    `;

    try {
        const params = new URLSearchParams({
            branch: branchId,
            medicine: medicineId
        });

        const response = await stockLedgerRequest(
            `${STOCK_LEDGER_API_URL}/adjustment-batches?${params.toString()}`
        );

        const batches = response.batches || [];

        const availableBatches = batches.filter(batch =>
            !["blocked", "expired", "depleted"].includes(batch.status) &&
            new Date(batch.expiryDate) > new Date()
        );

        if (!availableBatches.length) {
            batchSelect.innerHTML = `
                <option value="">No eligible batches found</option>
            `;
            return;
        }

        batchSelect.innerHTML = `
            <option value="">Select Batch</option>
            ${availableBatches.map(batch => `
                <option value="${batch._id}">
                    ${stockLedgerEscape(batch.batchNumber)}
                    - Available: ${Number(batch.availableQuantity || 0)}
                    - Expiry: ${new Date(batch.expiryDate).toLocaleDateString("en-GB")}
                </option>
            `).join("")}
        `;

    } catch (error) {
        batchSelect.innerHTML = `
            <option value="">Unable to load batches</option>
        `;

        console.error("Batch loading error:", error);
    }
}

document.addEventListener("DOMContentLoaded", () => {
    loadStockLedger();

    document.getElementById("refreshStockLedger")
        .addEventListener("click", () => {
            stockLedgerPage = 1;
            loadStockLedger();
        });

    document.getElementById("ledgerSearch")
        .addEventListener("input", renderStockLedger);

    document.getElementById("ledgerTypeFilter")
        .addEventListener("change", () => {
            stockLedgerPage = 1;
            loadStockLedger();
        });

    document.getElementById("ledgerDirectionFilter")
        .addEventListener("change", renderStockLedger);

    const adjustmentButton =
        document.getElementById("addStockAdjustmentBtn");

    if (adjustmentButton) {
        adjustmentButton.addEventListener(
            "click",
            openStockAdjustmentModal
        );
    }
});
