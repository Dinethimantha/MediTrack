
const TRANSFER_API_URL = "http://localhost:5000/api/stock-transfers";
const TRANSFER_BRANCH_API_URL = "http://localhost:5000/api/branches";
const TRANSFER_MEDICINE_API_URL = "http://localhost:5000/api/medicines";
const TRANSFER_BATCH_API_URL = "http://localhost:5000/api/stock-ledger/adjustment-batches";

let transferRecords = [];
let transferBranches = [];
let transferMedicines = [];
let transferCurrentPage = 1;
let transferPageSize = 10;

let transferModalInstance;
let transferDetailsModalInstance;
let receiveTransferModalInstance;

document.addEventListener("DOMContentLoaded", () => {
    transferModalInstance = new bootstrap.Modal(
        document.getElementById("transferModal")
    );

    transferDetailsModalInstance = new bootstrap.Modal(
        document.getElementById("transferDetailsModal")
    );

    receiveTransferModalInstance = new bootstrap.Modal(
        document.getElementById("receiveTransferModal")
    );

    initializeTransferPage();
});

async function initializeTransferPage() {
    try {
        await loadTransferDropdownData();
        await loadTransfers();
        bindTransferEvents();
    } catch (error) {
        console.error("Transfer initialization error:", error);
        transferToast("error", error.message);
    }
}

function getTransferToken() {
    return localStorage.getItem("meditrackToken");
}

async function transferApiRequest(url, options = {}) {
    const token = getTransferToken();

    if (!token) {
        throw new Error("Please login again.");
    }

    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...(options.headers || {})
        }
    });

    let data;

    try {
        data = await response.json();
    } catch {
        throw new Error("Invalid server response");
    }

    if (!response.ok || data.success === false) {
        throw new Error(data.message || "Request failed");
    }

    return data;
}

/* Searchable Select */

function initializeTransferSearchableSelect(
    element,
    placeholder,
    searchFields = ["text"]
) {
    if (!element) return null;

    if (typeof TomSelect === "undefined") {
        console.error("Tom Select library is not loaded.");
        return null;
    }

    if (element.tomselect) {
        return element.tomselect;
    }

    return new TomSelect(element, {
        create: false,
        allowEmptyOption: true,
        placeholder,
        searchField: searchFields,
        maxOptions: 200,
        closeAfterSelect: true,
        highlight: true,
        hideSelected: false,
        controlInput: "<input type='text' autocomplete='off'>"
    });
}

function transferToast(icon, title) {
    Swal.fire({
        toast: true,
        position: "top-end",
        icon,
        title,
        showConfirmButton: false,
        timer: 2800,
        timerProgressBar: true
    });
}

function transferConfirm(title, text, confirmText = "Yes, continue") {
    return Swal.fire({
        title,
        text,
        icon: "question",
        showCancelButton: true,
        confirmButtonColor: "#16B8A6",
        cancelButtonColor: "#8493A4",
        confirmButtonText: confirmText,
        cancelButtonText: "Cancel"
    });
}

function transferEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function transferGetArray(data, keys) {
    for (const key of keys) {
        if (Array.isArray(data?.[key])) {
            return data[key];
        }
    }

    return [];
}

function transferGetBranchName(branch) {
    if (!branch) return "Unknown Branch";

    if (typeof branch === "string") {
        const found = transferBranches.find(
            item => item._id === branch
        );

        return found?.branchName || branch;
    }

    return branch.branchName || "Unknown Branch";
}

function transferGetMedicineName(medicine) {
    if (!medicine) return "Unknown Medicine";

    if (typeof medicine === "string") {
        const found = transferMedicines.find(
            item => item._id === medicine
        );

        return found?.medicineName || medicine;
    }

    return medicine.medicineName || "Unknown Medicine";
}

function transferFormatDate(date) {
    if (!date) return "-";

    return new Date(date).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function transferFormatStatus(status) {
    const labels = {
        pending: "Pending",
        approved: "Approved",
        in_transit: "In Transit",
        completed: "Completed",
        rejected: "Rejected",
        cancelled: "Cancelled"
    };

    return labels[status] || status;
}

function transferStatusBadge(status) {
    return `
        <span class="transfer-status status-${transferEscape(status)}">
            ${transferEscape(transferFormatStatus(status))}
        </span>
    `;
}

function transferGetUserRole() {
    try {
        const user = JSON.parse(
            localStorage.getItem("meditrackUser") || "{}"
        );

        return user.role || "";
    } catch {
        return "";
    }
}

function transferGetUserBranch() {
    try {
        const user = JSON.parse(
            localStorage.getItem("meditrackUser") || "{}"
        );

        const branch = user.branch;

        if (typeof branch === "string") return branch;

        return branch?._id || "";
    } catch {
        return "";
    }
}

function transferIsAdmin() {
    return transferGetUserRole() === "admin";
}

/* Load Dropdown Data */

async function loadTransferDropdownData() {
    const [branchResponse, medicineResponse] = await Promise.all([
        transferApiRequest(TRANSFER_BRANCH_API_URL),
        transferApiRequest(TRANSFER_MEDICINE_API_URL)
    ]);

    transferBranches = transferGetArray(
        branchResponse,
        ["branches", "data"]
    ).filter(branch => branch.isActive !== false);

    transferMedicines = transferGetArray(
        medicineResponse,
        ["medicines", "data"]
    ).filter(medicine => medicine.isActive !== false);

    populateTransferBranchDropdowns();
    populateTransferBranchFilter();
}

function populateTransferBranchDropdowns() {
    const fromSelect = document.getElementById("transferFromBranch");
    const toSelect = document.getElementById("transferToBranch");

    if (fromSelect.tomselect) {
        fromSelect.tomselect.destroy();
    }

    if (toSelect.tomselect) {
        toSelect.tomselect.destroy();
    }

    const role = transferGetUserRole();
    const userBranch = transferGetUserBranch();

    fromSelect.innerHTML =
        '<option value="">Select source branch</option>';

    toSelect.innerHTML =
        '<option value="">Select destination branch</option>';

    transferBranches.forEach(branch => {
        const optionText =
            `${branch.branchName} (${branch.branchCode || ""})`;

        fromSelect.appendChild(
            new Option(optionText, branch._id)
        );

        toSelect.appendChild(
            new Option(optionText, branch._id)
        );
    });

    if (role === "branch_manager" && userBranch) {
        fromSelect.value = userBranch;
        fromSelect.disabled = true;
    } else {
        fromSelect.disabled = false;
    }

    initializeTransferSearchableSelect(
        fromSelect,
        "Search source branch..."
    );

    initializeTransferSearchableSelect(
        toSelect,
        "Search destination branch..."
    );

    if (role === "branch_manager" && userBranch) {
        fromSelect.tomselect?.setValue(userBranch, true);
        fromSelect.tomselect?.disable();
    }

    updateTransferDestinationOptions();
}

function updateTransferDestinationOptions() {
    const fromSelect = document.getElementById("transferFromBranch");
    const toSelect = document.getElementById("transferToBranch");

    const sourceBranch = fromSelect.value;
    const toControl = toSelect.tomselect;

    [...toSelect.options].forEach(option => {
        if (!option.value) return;

        const isDisabled = option.value === sourceBranch;

        option.disabled = isDisabled;

        if (toControl) {
            toControl.updateOption(option.value, {
                value: option.value,
                text: option.textContent,
                disabled: isDisabled
            });
        }
    });

    if (toSelect.value === sourceBranch) {
        if (toControl) {
            toControl.clear(true);
        } else {
            toSelect.value = "";
        }
    }

    toControl?.refreshOptions(false);
}

function populateTransferBranchFilter() {
    const select = document.getElementById("transferBranchFilter");

    select.innerHTML = '<option value="">All Branches</option>';

    transferBranches.forEach(branch => {
        select.appendChild(
            new Option(branch.branchName, branch._id)
        );
    });
}

/* Transfer List */

async function loadTransfers() {
    const tbody = document.getElementById("transfersTableBody");

    tbody.innerHTML = `
        <tr>
            <td colspan="7" class="text-center py-5">
                <i class="fa-solid fa-spinner fa-spin me-2"></i>
                Loading transfers...
            </td>
        </tr>
    `;

    try {
        const firstResponse = await transferApiRequest(
            `${TRANSFER_API_URL}?page=1&limit=100`
        );

        let allTransfers = transferGetArray(
            firstResponse,
            ["transfers"]
        );

        const totalPages = Number(firstResponse.pages || 1);

        for (let page = 2; page <= totalPages; page++) {
            const response = await transferApiRequest(
                `${TRANSFER_API_URL}?page=${page}&limit=100`
            );

            allTransfers = allTransfers.concat(
                transferGetArray(response, ["transfers"])
            );
        }

        transferRecords = allTransfers;

        updateTransferStatistics();
        renderTransferTable();

    } catch (error) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="transfer-empty">
                    ${transferEscape(error.message)}
                </td>
            </tr>
        `;

        throw error;
    }
}

function updateTransferStatistics() {
    document.getElementById("totalTransfers").textContent =
        transferRecords.length;

    document.getElementById("pendingTransfers").textContent =
        transferRecords.filter(item => item.status === "pending").length;

    document.getElementById("inTransitTransfers").textContent =
        transferRecords.filter(item => item.status === "in_transit").length;

    document.getElementById("completedTransfers").textContent =
        transferRecords.filter(item => item.status === "completed").length;
}

function getFilteredTransfers() {
    const search = document
        .getElementById("transferSearch")
        .value.trim()
        .toLowerCase();

    const status = document.getElementById("transferStatusFilter").value;
    const branch = document.getElementById("transferBranchFilter").value;

    return transferRecords.filter(transfer => {
        const matchesSearch = !search ||
            String(transfer.transferNumber || "")
                .toLowerCase()
                .includes(search);

        const matchesStatus = !status || transfer.status === status;

        const fromId =
            transfer.fromBranch?._id || transfer.fromBranch;

        const toId =
            transfer.toBranch?._id || transfer.toBranch;

        const matchesBranch = !branch ||
            String(fromId) === String(branch) ||
            String(toId) === String(branch);

        return matchesSearch && matchesStatus && matchesBranch;
    });
}

function renderTransferTable() {
    const tbody = document.getElementById("transfersTableBody");
    const filtered = getFilteredTransfers();

    const totalPages = Math.max(
        1,
        Math.ceil(filtered.length / transferPageSize)
    );

    if (transferCurrentPage > totalPages) {
        transferCurrentPage = totalPages;
    }

    const start = (transferCurrentPage - 1) * transferPageSize;

    const pageItems = filtered.slice(
        start,
        start + transferPageSize
    );

    if (pageItems.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="transfer-empty">
                    <i class="fa-solid fa-box-open fa-2x mb-3 d-block"></i>
                    No stock transfers found
                </td>
            </tr>
        `;
    } else {
        tbody.innerHTML = pageItems.map(transfer => {
            const fromName = transferGetBranchName(transfer.fromBranch);
            const toName = transferGetBranchName(transfer.toBranch);
            const itemCount = transfer.items?.length || 0;

            return `
                <tr>
                    <td>
                        <span class="transfer-number">
                            ${transferEscape(transfer.transferNumber)}
                        </span>
                    </td>

                    <td>
                        <span class="transfer-branch">
                            ${transferEscape(fromName)}
                        </span>
                    </td>

                    <td>
                        <span class="transfer-branch">
                            ${transferEscape(toName)}
                        </span>
                    </td>

                    <td>${itemCount} item(s)</td>

                    <td>
                        ${transferFormatDate(
                            transfer.transferDate || transfer.createdAt
                        )}
                    </td>

                    <td>${transferStatusBadge(transfer.status)}</td>

                    <td class="text-end">
                        <button class="transfer-action-btn"
                            data-action="view"
                            data-id="${transfer._id}"
                            title="View Details">
                            <i class="fa-solid fa-eye"></i>
                        </button>

                        ${renderTransferActionButtons(transfer)}
                    </td>
                </tr>
            `;
        }).join("");
    }

    const showingStart =
        filtered.length === 0 ? 0 : start + 1;

    const showingEnd = Math.min(
        start + transferPageSize,
        filtered.length
    );

    document.getElementById("transferCount").textContent =
        `Showing ${showingStart}-${showingEnd} of ${filtered.length} transfers`;

    renderTransferPagination(totalPages);
}

function renderTransferActionButtons(transfer) {
    const id = transferEscape(transfer._id);
    const isAdmin = transferIsAdmin();

    let buttons = "";

    if (transfer.status === "pending") {
        if (isAdmin) {
            buttons += `
                <button class="transfer-action-btn"
                    data-action="approve"
                    data-id="${id}"
                    title="Approve">
                    <i class="fa-solid fa-check"></i>
                </button>

                <button class="transfer-action-btn"
                    data-action="reject"
                    data-id="${id}"
                    title="Reject">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            `;
        }

        buttons += `
            <button class="transfer-action-btn"
                data-action="cancel"
                data-id="${id}"
                title="Cancel">
                <i class="fa-solid fa-ban"></i>
            </button>
        `;
    }

    if (transfer.status === "approved") {
        buttons += `
            <button class="transfer-action-btn"
                data-action="dispatch"
                data-id="${id}"
                title="Dispatch Stock">
                <i class="fa-solid fa-truck-fast"></i>
            </button>

            <button class="transfer-action-btn"
                data-action="cancel"
                data-id="${id}"
                title="Cancel">
                <i class="fa-solid fa-ban"></i>
            </button>
        `;
    }

    if (transfer.status === "in_transit") {
        buttons += `
            <button class="transfer-action-btn"
                data-action="receive"
                data-id="${id}"
                title="Receive Stock">
                <i class="fa-solid fa-box-open"></i>
            </button>
        `;
    }

    return buttons;
}

function renderTransferPagination(totalPages) {
    const container = document.getElementById("transferPagination");

    if (totalPages <= 1) {
        container.innerHTML = "";
        return;
    }

    let html = `
        <button data-page="${transferCurrentPage - 1}"
            ${transferCurrentPage === 1 ? "disabled" : ""}>
            <i class="fa-solid fa-chevron-left"></i>
        </button>
    `;

    for (let page = 1; page <= totalPages; page++) {
        html += `
            <button data-page="${page}"
                class="${page === transferCurrentPage ? "active" : ""}">
                ${page}
            </button>
        `;
    }

    html += `
        <button data-page="${transferCurrentPage + 1}"
            ${transferCurrentPage === totalPages ? "disabled" : ""}>
            <i class="fa-solid fa-chevron-right"></i>
        </button>
    `;

    container.innerHTML = html;
}

/* Events */

function bindTransferEvents() {
    document.getElementById("addTransferBtn").addEventListener(
        "click",
        openNewTransferModal
    );

    document.getElementById("refreshTransfers").addEventListener(
        "click",
        async () => {
            try {
                await loadTransfers();
                transferToast("success", "Transfers refreshed");
            } catch (error) {
                transferToast("error", error.message);
            }
        }
    );

    document.getElementById("transferSearch").addEventListener(
        "input",
        () => {
            transferCurrentPage = 1;
            renderTransferTable();
        }
    );

    document.getElementById("transferStatusFilter").addEventListener(
        "change",
        () => {
            transferCurrentPage = 1;
            renderTransferTable();
        }
    );

    document.getElementById("transferBranchFilter").addEventListener(
        "change",
        () => {
            transferCurrentPage = 1;
            renderTransferTable();
        }
    );

    document.getElementById("addTransferItemBtn").addEventListener(
        "click",
        () => addTransferItemRow()
    );

    document.getElementById("transferFromBranch").addEventListener(
        "change",
        () => {
            updateTransferDestinationOptions();
            resetTransferItemRows();
        }
    );

    document.getElementById("transferForm").addEventListener(
        "submit",
        submitStockTransfer
    );

    document.getElementById("receiveTransferForm").addEventListener(
        "submit",
        submitReceiveTransfer
    );

    document.getElementById("transferItemsBody").addEventListener(
        "change",
        handleTransferItemChange
    );

    document.getElementById("transferItemsBody").addEventListener(
        "click",
        event => {
            const removeButton = event.target.closest(
                "[data-remove-transfer-item]"
            );

            if (!removeButton) return;

            const row = removeButton.closest("tr");

            row.querySelectorAll("select").forEach(select => {
                if (select.tomselect) {
                    select.tomselect.destroy();
                }
            });

            row.remove();

            if (
                document.querySelectorAll(
                    "#transferItemsBody tr"
                ).length === 0
            ) {
                addTransferItemRow();
            }
        }
    );

    document.getElementById("transfersTableBody").addEventListener(
        "click",
        handleTransferTableAction
    );

    document.getElementById("transferPagination").addEventListener(
        "click",
        event => {
            const button = event.target.closest("[data-page]");

            if (!button || button.disabled) return;

            transferCurrentPage = Number(button.dataset.page);
            renderTransferTable();
        }
    );
}

/* Transfer Modal */

function destroyTransferItemRows() {
    const tbody = document.getElementById("transferItemsBody");

    tbody.querySelectorAll("select").forEach(select => {
        if (select.tomselect) {
            select.tomselect.destroy();
        }
    });

    tbody.innerHTML = "";
}

function openNewTransferModal() {
    const form = document.getElementById("transferForm");
    const fromSelect = document.getElementById("transferFromBranch");
    const toSelect = document.getElementById("transferToBranch");

    destroyTransferItemRows();

    form.reset();

    const role = transferGetUserRole();
    const userBranch = transferGetUserBranch();

    if (role === "branch_manager" && userBranch) {
        fromSelect.tomselect?.setValue(userBranch, true);
        fromSelect.tomselect?.disable();
    } else {
        fromSelect.tomselect?.enable();
        fromSelect.tomselect?.clear(true);
    }

    toSelect.tomselect?.clear(true);

    updateTransferDestinationOptions();

    addTransferItemRow();

    transferModalInstance.show();
}

function resetTransferItemRows() {
    destroyTransferItemRows();
    addTransferItemRow();
}

function addTransferItemRow() {
    const tbody = document.getElementById("transferItemsBody");
    const row = document.createElement("tr");

    const medicineOptions = transferMedicines.map(medicine => `
        <option value="${transferEscape(medicine._id)}">
            ${transferEscape(medicine.medicineName)}
            ${medicine.medicineCode
                ? `(${transferEscape(medicine.medicineCode)})`
                : ""}
        </option>
    `).join("");

    row.innerHTML = `
        <td>
            <select class="form-select transfer-item-medicine" required>
                <option value="">Select medicine</option>
                ${medicineOptions}
            </select>
        </td>

        <td>
            <select class="form-select transfer-item-batch" required disabled>
                <option value="">Select source branch and medicine</option>
            </select>
        </td>

        <td>
            <input type="number"
                class="form-control transfer-item-quantity"
                min="1"
                step="1"
                placeholder="Quantity"
                required
                disabled>
        </td>

        <td>
            <span class="transfer-item-available text-muted">-</span>
        </td>

        <td>
            <button type="button"
                class="transfer-action-btn"
                data-remove-transfer-item
                title="Remove item">
                <i class="fa-solid fa-trash"></i>
            </button>
        </td>
    `;

    tbody.appendChild(row);

    initializeTransferSearchableSelect(
        row.querySelector(".transfer-item-medicine"),
        "Search medicine by name or code..."
    );
}

/* Medicine and Batch Selection */

async function handleTransferItemChange(event) {
    const row = event.target.closest("tr");

    if (!row) return;

    if (event.target.classList.contains("transfer-item-medicine")) {
        const selectedMedicine = event.target.value;

        if (selectedMedicine) {
            const rows = [
                ...document.querySelectorAll("#transferItemsBody tr")
            ];

            const duplicate = rows.some(otherRow =>
                otherRow !== row &&
                otherRow.querySelector(".transfer-item-medicine").value ===
                    selectedMedicine
            );

            if (duplicate) {
                if (event.target.tomselect) {
                    event.target.tomselect.clear(true);
                } else {
                    event.target.value = "";
                }

                await loadTransferBatches(row);

                Swal.fire({
                    icon: "warning",
                    title: "Duplicate Medicine",
                    text: "This medicine has already been added to the transfer. Please select a different medicine.",
                    confirmButtonColor: "#16B8A6"
                });

                return;
            }
        }

        await loadTransferBatches(row);
    }

    if (event.target.classList.contains("transfer-item-batch")) {
        updateTransferAvailableQuantity(row);
    }
}

async function loadTransferBatches(row) {
    const branchId =
        document.getElementById("transferFromBranch").value;

    const medicineId =
        row.querySelector(".transfer-item-medicine").value;

    const batchSelect =
        row.querySelector(".transfer-item-batch");

    const quantityInput =
        row.querySelector(".transfer-item-quantity");

    const availableLabel =
        row.querySelector(".transfer-item-available");

    batchSelect.innerHTML =
        '<option value="">Loading batches...</option>';

    batchSelect.disabled = true;
    quantityInput.disabled = true;
    quantityInput.value = "";
    availableLabel.textContent = "-";

    if (!branchId || !medicineId) {
        batchSelect.innerHTML =
            '<option value="">Select source branch and medicine</option>';
        return;
    }

    try {
        const url = new URL(TRANSFER_BATCH_API_URL);

        url.searchParams.set("branch", branchId);
        url.searchParams.set("medicine", medicineId);

        const response = await transferApiRequest(url.toString());

        const batches = transferGetArray(
            response,
            ["batches", "stockBatches", "data"]
        );

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const availableBatches = batches.filter(batch =>
            batch.status === "available" &&
            Number(batch.availableQuantity) > 0 &&
            new Date(batch.expiryDate) >= today
        );

        if (availableBatches.length === 0) {
            batchSelect.innerHTML =
                '<option value="">No available batches</option>';
            return;
        }

        batchSelect.innerHTML =
            '<option value="">Select batch</option>';

        availableBatches.forEach(batch => {
            const option = document.createElement("option");

            option.value = batch._id;

            option.textContent =
                `${batch.batchNumber} | Available: ${batch.availableQuantity} | Exp: ${transferFormatDate(batch.expiryDate)}`;

            option.dataset.available = batch.availableQuantity;

            batchSelect.appendChild(option);
        });

        batchSelect.disabled = false;

    } catch (error) {
        batchSelect.innerHTML =
            '<option value="">Unable to load batches</option>';

        transferToast("error", error.message);
    }
}

function updateTransferAvailableQuantity(row) {
    const batchSelect =
        row.querySelector(".transfer-item-batch");

    const quantityInput =
        row.querySelector(".transfer-item-quantity");

    const availableLabel =
        row.querySelector(".transfer-item-available");

    const selectedOption = batchSelect.selectedOptions[0];

    if (!selectedOption || !selectedOption.value) {
        quantityInput.disabled = true;
        quantityInput.value = "";
        availableLabel.textContent = "-";
        return;
    }

    const available = Number(
        selectedOption.dataset.available || 0
    );

    availableLabel.textContent = available;
    quantityInput.max = available;
    quantityInput.disabled = false;
    quantityInput.value = "";
}

/* Create Transfer */

async function submitStockTransfer(event) {
    event.preventDefault();

    const fromBranch =
        document.getElementById("transferFromBranch").value;

    const toBranch =
        document.getElementById("transferToBranch").value;

    const notes =
        document.getElementById("transferNotes").value.trim();

    if (!fromBranch || !toBranch) {
        transferToast("warning", "Please select both branches");
        return;
    }

    if (fromBranch === toBranch) {
        transferToast(
            "warning",
            "Source and destination branches must be different"
        );
        return;
    }

    const rows = [
        ...document.querySelectorAll("#transferItemsBody tr")
    ];

    if (rows.length === 0) {
        transferToast("warning", "Add at least one transfer item");
        return;
    }

    const items = [];
    const selectedMedicines = new Set();

    for (const row of rows) {
        const medicine =
            row.querySelector(".transfer-item-medicine").value;

        const batchSelect =
            row.querySelector(".transfer-item-batch");

        const batch = batchSelect.value;

        const quantity = Number(
            row.querySelector(".transfer-item-quantity").value
        );

        const available = Number(
            batchSelect.selectedOptions[0]?.dataset.available || 0
        );

        if (!medicine || !batch) {
            transferToast(
                "warning",
                "Select a medicine and batch for every item"
            );
            return;
        }

        if (selectedMedicines.has(medicine)) {
            Swal.fire({
                icon: "warning",
                title: "Duplicate Medicine",
                text: "The same medicine cannot be added more than once to a transfer.",
                confirmButtonColor: "#16B8A6"
            });
            return;
        }

        selectedMedicines.add(medicine);

        if (!Number.isInteger(quantity) || quantity <= 0) {
            transferToast(
                "warning",
                "Enter a valid whole-number quantity"
            );
            return;
        }

        if (quantity > available) {
            transferToast(
                "warning",
                `Quantity cannot exceed available stock (${available})`
            );
            return;
        }

        items.push({
            medicine,
            batch,
            quantity
        });
    }

    const duplicateBatches = items.map(item => item.batch);

    if (
        new Set(duplicateBatches).size !== duplicateBatches.length
    ) {
        transferToast("warning", "Duplicate batches are not allowed");
        return;
    }

    const saveButton =
        document.getElementById("saveTransferBtn");

    saveButton.disabled = true;

    saveButton.innerHTML =
        '<i class="fa-solid fa-spinner fa-spin me-2"></i>Creating...';

    try {
        await transferApiRequest(TRANSFER_API_URL, {
            method: "POST",
            body: JSON.stringify({
                fromBranch,
                toBranch,
                items,
                notes
            })
        });

        transferModalInstance.hide();

        transferToast(
            "success",
            "Stock transfer request created"
        );

        transferCurrentPage = 1;

        await loadTransfers();

    } catch (error) {
        transferToast("error", error.message);
    } finally {
        saveButton.disabled = false;

        saveButton.innerHTML =
            '<i class="fa-solid fa-paper-plane me-2"></i>Create Request';
    }
}

/* Transfer Actions */

async function handleTransferTableAction(event) {
    const button = event.target.closest("[data-action]");

    if (!button) return;

    const action = button.dataset.action;
    const id = button.dataset.id;

    if (
        ["approve", "reject"].includes(action) &&
        !transferIsAdmin()
    ) {
        transferToast(
            "error",
            "Only administrators can approve or reject transfers"
        );
        return;
    }

    try {
        if (action === "view") {
            await viewStockTransfer(id);
            return;
        }

        if (action === "receive") {
            await openReceiveTransferModal(id);
            return;
        }

        const actionDetails = {
            approve: {
                title: "Approve Transfer?",
                text: "Do you want to approve this stock transfer?",
                endpoint: "approve",
                confirm: "Approve"
            },
            reject: {
                title: "Reject Transfer?",
                text: "Do you want to reject this stock transfer?",
                endpoint: "reject",
                confirm: "Reject"
            },
            dispatch: {
                title: "Dispatch Stock?",
                text: "This will deduct stock from the source branch and move the transfer into transit.",
                endpoint: "dispatch",
                confirm: "Dispatch"
            },
            cancel: {
                title: "Cancel Transfer?",
                text: "Do you want to cancel this transfer request?",
                endpoint: "cancel",
                confirm: "Cancel Transfer"
            }
        };

        const details = actionDetails[action];

        if (!details) return;

        const confirmation = await transferConfirm(
            details.title,
            details.text,
            details.confirm
        );

        if (!confirmation.isConfirmed) return;

        await transferApiRequest(
            `${TRANSFER_API_URL}/${id}/${details.endpoint}`,
            { method: "PATCH" }
        );

        transferToast(
            "success",
            `Transfer ${details.endpoint} successful`
        );

        await loadTransfers();

    } catch (error) {
        transferToast("error", error.message);
    }
}

/* Transfer Details */

async function viewStockTransfer(id) {
    const content =
        document.getElementById("transferDetailsContent");

    content.innerHTML = "Loading transfer details...";

    transferDetailsModalInstance.show();

    try {
        const response = await transferApiRequest(
            `${TRANSFER_API_URL}/${id}`
        );

        const transfer = response.transfer;

        if (!transfer) {
            throw new Error("Transfer details not found");
        }

        const items = transfer.items || [];

        content.innerHTML = `
            <div class="row g-3 mb-4">
                <div class="col-md-6">
                    <small class="text-muted">Transfer Number</small>
                    <h6 class="mt-1">
                        ${transferEscape(transfer.transferNumber)}
                    </h6>
                </div>

                <div class="col-md-6">
                    <small class="text-muted">Status</small>
                    <div class="mt-1">
                        ${transferStatusBadge(transfer.status)}
                    </div>
                </div>

                <div class="col-md-6">
                    <small class="text-muted">Source Branch</small>
                    <h6 class="mt-1">
                        ${transferEscape(
                            transferGetBranchName(transfer.fromBranch)
                        )}
                    </h6>
                </div>

                <div class="col-md-6">
                    <small class="text-muted">Destination Branch</small>
                    <h6 class="mt-1">
                        ${transferEscape(
                            transferGetBranchName(transfer.toBranch)
                        )}
                    </h6>
                </div>

                <div class="col-md-6">
                    <small class="text-muted">Transfer Date</small>
                    <h6 class="mt-1">
                        ${transferFormatDate(transfer.transferDate)}
                    </h6>
                </div>

                <div class="col-md-6">
                    <small class="text-muted">Received Date</small>
                    <h6 class="mt-1">
                        ${transferFormatDate(transfer.receivedDate)}
                    </h6>
                </div>
            </div>

            <h6 class="mb-3">Transfer Items</h6>

            <div class="table-responsive">
                <table class="table table-bordered align-middle">
                    <thead>
                        <tr>
                            <th>Medicine</th>
                            <th>Batch</th>
                            <th>Requested</th>
                            <th>Received</th>
                            <th>Remaining</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${items.map(item => `
                            <tr>
                                <td>
                                    ${transferEscape(
                                        transferGetMedicineName(item.medicine)
                                    )}
                                </td>
                                <td>
                                    ${transferEscape(item.batchNumber)}
                                </td>
                                <td>${item.quantity}</td>
                                <td>${item.receivedQuantity || 0}</td>
                                <td>
                                    ${Math.max(
                                        0,
                                        item.quantity -
                                        (item.receivedQuantity || 0)
                                    )}
                                </td>
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            </div>

            <div class="mt-3">
                <small class="text-muted">Notes</small>
                <p class="mb-0 mt-1">
                    ${transferEscape(transfer.notes || "No notes added")}
                </p>
            </div>
        `;

    } catch (error) {
        content.innerHTML = `
            <div class="alert alert-danger mb-0">
                ${transferEscape(error.message)}
            </div>
        `;
    }
}

/* Receive Transfer */

async function openReceiveTransferModal(id) {
    const container =
        document.getElementById("receiveTransferItems");

    container.innerHTML = "Loading transfer items...";

    try {
        const response = await transferApiRequest(
            `${TRANSFER_API_URL}/${id}`
        );

        const transfer = response.transfer;

        if (!transfer || transfer.status !== "in_transit") {
            throw new Error(
                "This transfer is not available for receiving"
            );
        }

        const outstandingItems = (transfer.items || []).filter(
            item =>
                Number(item.quantity) >
                Number(item.receivedQuantity || 0)
        );

        if (outstandingItems.length === 0) {
            throw new Error(
                "All transfer items have already been received"
            );
        }

        document.getElementById("receiveTransferId").value = id;

        container.innerHTML = `
            <div class="mb-3">
                <strong>
                    ${transferEscape(transfer.transferNumber)}
                </strong>

                <span class="text-muted ms-2">
                    ${transferEscape(
                        transferGetBranchName(transfer.fromBranch)
                    )}

                    <i class="fa-solid fa-arrow-right mx-1"></i>

                    ${transferEscape(
                        transferGetBranchName(transfer.toBranch)
                    )}
                </span>
            </div>

            <div class="table-responsive">
                <table class="table align-middle">
                    <thead>
                        <tr>
                            <th>Medicine</th>
                            <th>Batch</th>
                            <th>Requested</th>
                            <th>Received</th>
                            <th>Remaining</th>
                            <th>Receive Now</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${outstandingItems.map(item => {
                            const remaining =
                                Number(item.quantity) -
                                Number(item.receivedQuantity || 0);

                            return `
                                <tr>
                                    <td>
                                        ${transferEscape(
                                            transferGetMedicineName(item.medicine)
                                        )}
                                    </td>

                                    <td>
                                        ${transferEscape(item.batchNumber)}
                                    </td>

                                    <td>${item.quantity}</td>
                                    <td>${item.receivedQuantity || 0}</td>
                                    <td>${remaining}</td>

                                    <td>
                                        <input type="number"
                                            class="form-control receive-item-quantity"
                                            data-item-id="${item._id}"
                                            min="1"
                                            max="${remaining}"
                                            value="${remaining}"
                                            required>
                                    </td>
                                </tr>
                            `;
                        }).join("")}
                    </tbody>
                </table>
            </div>

            <small class="text-muted">
                Enter the actual quantity received. You can receive
                the remaining stock in multiple steps.
            </small>
        `;

        receiveTransferModalInstance.show();

    } catch (error) {
        transferToast("error", error.message);
    }
}

async function submitReceiveTransfer(event) {
    event.preventDefault();

    const id =
        document.getElementById("receiveTransferId").value;

    const inputs = [
        ...document.querySelectorAll(".receive-item-quantity")
    ];

    const items = [];

    for (const input of inputs) {
        const quantity = Number(input.value);
        const maximum = Number(input.max);

        if (
            !Number.isInteger(quantity) ||
            quantity <= 0 ||
            quantity > maximum
        ) {
            transferToast(
                "warning",
                `Enter a valid received quantity (maximum ${maximum})`
            );
            return;
        }

        items.push({
            itemId: input.dataset.itemId,
            quantity
        });
    }

    if (items.length === 0) {
        transferToast("warning", "No items available to receive");
        return;
    }

    const confirmation = await transferConfirm(
        "Confirm Received Stock?",
        "The entered quantities will be added to the destination branch stock.",
        "Confirm Receive"
    );

    if (!confirmation.isConfirmed) return;

    const submitButton = document.querySelector(
        "#receiveTransferForm button[type='submit']"
    );

    submitButton.disabled = true;

    try {
        await transferApiRequest(
            `${TRANSFER_API_URL}/${id}/receive`,
            {
                method: "PATCH",
                body: JSON.stringify({ items })
            }
        );

        receiveTransferModalInstance.hide();

        transferToast(
            "success",
            "Received quantities saved successfully"
        );

        await loadTransfers();

    } catch (error) {
        transferToast("error", error.message);
    } finally {
        submitButton.disabled = false;
    }
}
