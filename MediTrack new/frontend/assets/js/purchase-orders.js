
const PURCHASE_ORDERS_API_URL = "http://localhost:5000/api/purchase-orders";
const PO_SUPPLIERS_API_URL = "http://localhost:5000/api/suppliers";
const PO_BRANCHES_API_URL = "http://localhost:5000/api/branches";
const PO_MEDICINES_API_URL = "http://localhost:5000/api/medicines";

let purchaseOrders = [];
let poSuppliers = [];
let poBranches = [];
let poMedicines = [];
let poModal = null;
let editingPurchaseOrderId = null;
let poBranchChoices = null;
let poSupplierChoices = null;

function getPurchaseOrderToken() {
    return localStorage.getItem("meditrackToken");
}

function getPurchaseOrderUser() {
    try {
        return JSON.parse(localStorage.getItem("meditrackUser") || "{}");
    } catch {
        return {};
    }
}

function getPurchaseOrderUserRole() {
    return getPurchaseOrderUser().role || "";
}

function isPurchaseOrderAdmin() {
    return getPurchaseOrderUserRole() === "admin";
}

function isPurchaseOrderBranchUser() {
    return ["branch_manager", "cashier"].includes(getPurchaseOrderUserRole());
}

function getPurchaseOrderAssignedBranchId() {
    const user = getPurchaseOrderUser();

    const branch =
        user.branch ||
        user.assignedBranch ||
        user.branchId ||
        user.assignedBranchId ||
        "";

    if (typeof branch === "string") {
        return branch;
    }

    if (branch && typeof branch === "object") {
        return branch._id || branch.id || "";
    }

    return "";
}

function getPurchaseOrderBranchId(value) {
    if (!value) return "";

    if (typeof value === "object") {
        return String(value._id || value.id || "");
    }

    return String(value);
}

function getSupplierBranchIds(supplier) {
    const branchFields = [
        supplier.branch,
        supplier.branches,
        supplier.branchId,
        supplier.branchIds,
        supplier.assignedBranch,
        supplier.assignedBranches
    ];

    const branchIds = [];

    function addBranch(value) {
        if (!value) return;

        if (Array.isArray(value)) {
            value.forEach(addBranch);
            return;
        }

        if (typeof value === "object") {
            const id = value._id || value.id;

            if (id) {
                branchIds.push(String(id));
            }

            return;
        }

        branchIds.push(String(value));
    }

    branchFields.forEach(addBranch);

    return [...new Set(branchIds)];
}

function filterPurchaseOrderSuppliers(selectedSupplierId = "") {
    const supplierSelect = document.getElementById("poSupplier");
    const branchSelect = document.getElementById("poBranch");

    if (!supplierSelect || !branchSelect) return;

    if (poSupplierChoices) {
        poSupplierChoices.destroy();
        poSupplierChoices = null;
    }

    const selectedBranchId = branchSelect.value;

    if (!selectedBranchId) {
        supplierSelect.innerHTML = `
            <option value="">Select a branch first</option>
        `;

        supplierSelect.disabled = true;

        initializePurchaseOrderChoices(supplierSelect, "supplier");
        return;
    }

    const filteredSuppliers = poSuppliers.filter(supplier => {
        const supplierBranchIds = getSupplierBranchIds(supplier);

        return supplierBranchIds.includes(String(selectedBranchId));
    });

    supplierSelect.innerHTML = `
        <option value="">Select Supplier</option>

        ${filteredSuppliers.map(supplier => `
            <option value="${escapePurchaseOrderHTML(supplier._id)}">
                ${escapePurchaseOrderHTML(supplier.supplierName)}
            </option>
        `).join("")}
    `;

    supplierSelect.disabled = filteredSuppliers.length === 0;

    if (filteredSuppliers.length === 0) {
        supplierSelect.innerHTML = `
            <option value="">No suppliers available for this branch</option>
        `;

        initializePurchaseOrderChoices(supplierSelect, "supplier");
        return;
    }

    if (
        selectedSupplierId &&
        filteredSuppliers.some(
            supplier => String(supplier._id) === String(selectedSupplierId)
        )
    ) {
        supplierSelect.value = String(selectedSupplierId);
    }

    initializePurchaseOrderChoices(supplierSelect, "supplier");
}

function applyPurchaseOrderBranchAccess(preferredBranchId = "") {
    const branchSelect = document.getElementById("poBranch");

    if (!branchSelect) return false;

    if (isPurchaseOrderAdmin()) {
        branchSelect.disabled = false;

        if (preferredBranchId) {
            branchSelect.value = preferredBranchId;
        }

        return true;
    }

    if (isPurchaseOrderBranchUser()) {
        const assignedBranchId = getPurchaseOrderAssignedBranchId();

        branchSelect.disabled = true;

        if (!assignedBranchId) {
            branchSelect.value = "";

            Swal.fire({
                icon: "error",
                title: "Branch Not Assigned",
                text: "Your account does not have an assigned branch. Please contact the administrator."
            });

            return false;
        }

        const branchExists = poBranches.some(
            branch => String(branch._id) === String(assignedBranchId)
        );

        if (!branchExists) {
            branchSelect.value = "";

            Swal.fire({
                icon: "error",
                title: "Assigned Branch Not Available",
                text: "Your assigned branch could not be found. Please contact the administrator."
            });

            return false;
        }

        branchSelect.value = assignedBranchId;

        return true;
    }

    branchSelect.disabled = false;

    if (preferredBranchId) {
        branchSelect.value = preferredBranchId;
    }

    return true;
}

async function purchaseOrderApiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${getPurchaseOrderToken()}`,
            ...options.headers
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || data.error || "Request failed");
    }

    return data;
}

function escapePurchaseOrderHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function initializePurchaseOrderChoices(select, type) {
    if (!select || typeof Choices === "undefined") {
        console.error("Choices.js library is not loaded.");
        return null;
    }

    if (type === "branch" && poBranchChoices) {
        poBranchChoices.destroy();
        poBranchChoices = null;
    }

    if (type === "supplier" && poSupplierChoices) {
        poSupplierChoices.destroy();
        poSupplierChoices = null;
    }

    const instance = new Choices(select, {
        searchEnabled: true,
        searchChoices: true,
        searchFields: ["label", "value"],
        searchPlaceholderValue: type === "branch"
            ? "Search branch name..."
            : "Search supplier name...",
        noResultsText: type === "branch"
            ? "No matching branches found"
            : "No matching suppliers found",
        noChoicesText: type === "branch"
            ? "No branches available"
            : "No suppliers available",
        itemSelectText: "",
        shouldSort: false,
        shouldSortItems: false,
        allowHTML: false,
        position: "bottom",
        fuseOptions: {
            threshold: 0.3
        }
    });

    if (type === "branch") {
        poBranchChoices = instance;
    } else {
        poSupplierChoices = instance;
    }

    return instance;
}

function formatPurchaseOrderDate(date) {
    if (!date) return "-";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "-";

    return parsedDate.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function formatPurchaseOrderAmount(amount) {
    return `LKR ${Number(amount || 0).toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;
}

function getPurchaseOrderStatus(status) {
    const statusNames = {
        draft: "Draft",
        pending: "Pending",
        approved: "Approved",
        ordered: "Ordered",
        partially_received: "Partially Received",
        received: "Received",
        cancelled: "Cancelled"
    };

    return statusNames[status] || status || "Unknown";
}

function getPurchaseOrderStatusClass(status) {
    const statusClasses = {
        draft: "draft",
        pending: "pending",
        approved: "approved",
        ordered: "ordered",
        partially_received: "partial",
        received: "received",
        cancelled: "cancelled"
    };

    return statusClasses[status] || "draft";
}

function updatePurchaseOrderStatistics() {
    document.getElementById("totalPurchaseOrders").textContent =
        purchaseOrders.length;

    document.getElementById("pendingPurchaseOrders").textContent =
        purchaseOrders.filter(order =>
            ["pending", "draft"].includes(order.status)
        ).length;

    document.getElementById("approvedPurchaseOrders").textContent =
        purchaseOrders.filter(order =>
            ["approved", "ordered", "partially_received"].includes(order.status)
        ).length;

    document.getElementById("receivedPurchaseOrders").textContent =
        purchaseOrders.filter(order => order.status === "received").length;
}

function renderPurchaseOrders() {
    const tableBody = document.getElementById("purchaseOrdersTableBody");

    const searchValue = document.getElementById("purchaseOrderSearch")
        .value.trim().toLowerCase();

    const selectedStatus =
        document.getElementById("purchaseOrderStatusFilter").value;

    const filteredOrders = purchaseOrders.filter(order => {
        const supplierName =
            order.supplier?.supplierName ||
            order.supplier?.name ||
            "";

        const poNumber = order.poNumber || "";

        const matchesSearch =
            poNumber.toLowerCase().includes(searchValue) ||
            supplierName.toLowerCase().includes(searchValue);

        const matchesStatus =
            !selectedStatus || order.status === selectedStatus;

        return matchesSearch && matchesStatus;
    });

    document.getElementById("purchaseOrderCount").textContent =
        `${filteredOrders.length} purchase orders`;

    if (filteredOrders.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center py-5">
                    <i class="fa-solid fa-folder-open mb-2"
                       style="font-size:25px;color:#AAB6C2;"></i>
                    <p class="mb-0">No purchase orders found</p>
                </td>
            </tr>
        `;
        return;
    }

    tableBody.innerHTML = filteredOrders.map(order => {
        const supplierName =
            order.supplier?.supplierName ||
            order.supplier?.name ||
            "-";

        const branchName =
            order.branch?.branchName ||
            order.branch?.name ||
            "-";

        return `
            <tr>
                <td>
                    <strong>${escapePurchaseOrderHTML(order.poNumber || "-")}</strong>
                </td>
                <td>${escapePurchaseOrderHTML(supplierName)}</td>
                <td>${escapePurchaseOrderHTML(branchName)}</td>
                <td>${formatPurchaseOrderDate(order.orderDate || order.createdAt)}</td>
                <td>${formatPurchaseOrderDate(order.expectedDeliveryDate)}</td>
                <td>
                    <strong>${formatPurchaseOrderAmount(order.totalAmount)}</strong>
                </td>
                <td>
                    <span class="purchase-status ${getPurchaseOrderStatusClass(order.status)}">
                        ${escapePurchaseOrderHTML(getPurchaseOrderStatus(order.status))}
                    </span>
                </td>
                <td>
                    <button class="purchase-action-btn view"
                        onclick="viewPurchaseOrder('${order._id}')"
                        title="View">
                        <i class="fa-solid fa-eye"></i>
                    </button>

                    ${order.status === "draft" ? `
                        <button class="purchase-action-btn edit"
                            onclick="editPurchaseOrder('${order._id}')"
                            title="Edit Draft">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                    ` : ""}

                    ${isPurchaseOrderAdmin() && ["draft", "pending"].includes(order.status) ? `
                        <button class="purchase-action-btn approve"
                            onclick="approvePurchaseOrder('${order._id}')"
                            title="Approve Purchase Order">
                            <i class="fa-solid fa-check"></i>
                        </button>
                    ` : ""}

                    ${order.status === "approved" ? `
                        <button class="purchase-action-btn order"
                            onclick="placePurchaseOrder('${order._id}')"
                            title="Place Order">
                            <i class="fa-solid fa-paper-plane"></i>
                        </button>
                    ` : ""}

                    ${["ordered", "partially_received"].includes(order.status) ? `
                        <button class="purchase-action-btn receive"
                            onclick="receivePurchaseOrder('${order._id}')"
                            title="Receive Items">
                            <i class="fa-solid fa-box-open"></i>
                        </button>
                    ` : ""}

                    ${["draft", "pending", "approved", "ordered"].includes(order.status) ? `
                        <button class="purchase-action-btn cancel"
                            onclick="cancelPurchaseOrder('${order._id}')"
                            title="Cancel Purchase Order">
                            <i class="fa-solid fa-ban"></i>
                        </button>
                    ` : ""}
                </td>
            </tr>
        `;
    }).join("");
}

async function loadPurchaseOrders() {
    const tableBody = document.getElementById("purchaseOrdersTableBody");

    try {
        tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center py-5">
                    <i class="fa-solid fa-spinner fa-spin me-2"></i>
                    Loading purchase orders...
                </td>
            </tr>
        `;

        const data = await purchaseOrderApiRequest(
            PURCHASE_ORDERS_API_URL
        );

        purchaseOrders = Array.isArray(data)
            ? data
            : data.purchaseOrders || data.orders || data.data || [];

        updatePurchaseOrderStatistics();
        renderPurchaseOrders();

    } catch (error) {
        console.error("Purchase Orders Error:", error);

        tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center text-danger py-5">
                    ${escapePurchaseOrderHTML(error.message)}
                </td>
            </tr>
        `;

        Swal.fire({
            icon: "error",
            title: "Unable to Load Purchase Orders",
            text: error.message
        });
    }
}

async function loadPurchaseOrderFormData() {
    try {
        const [supplierData, branchData, medicineData] = await Promise.all([
            purchaseOrderApiRequest(PO_SUPPLIERS_API_URL),
            purchaseOrderApiRequest(PO_BRANCHES_API_URL),
            purchaseOrderApiRequest(PO_MEDICINES_API_URL)
        ]);

        poSuppliers = Array.isArray(supplierData)
            ? supplierData
            : supplierData.suppliers || supplierData.data || [];

        poBranches = Array.isArray(branchData)
            ? branchData
            : branchData.branches || branchData.data || [];

        poMedicines = Array.isArray(medicineData)
            ? medicineData
            : medicineData.medicines || medicineData.data || [];

        poSuppliers = poSuppliers.filter(supplier => supplier.isActive !== false);
        poBranches = poBranches.filter(branch => branch.isActive !== false);
        poMedicines = poMedicines.filter(medicine => medicine.isActive !== false);

        populatePurchaseOrderDropdowns();

    } catch (error) {
        console.error("Purchase Order Form Data Error:", error);

        Swal.fire({
            icon: "error",
            title: "Unable to Load Form Data",
            text: error.message
        });

        throw error;
    }
}

function populatePurchaseOrderDropdowns() {
    const branchSelect = document.getElementById("poBranch");

    if (!branchSelect) return;

    if (poBranchChoices) {
        poBranchChoices.destroy();
        poBranchChoices = null;
    }

    branchSelect.innerHTML = `
        <option value="">Select Branch</option>

        ${poBranches.map(branch => `
            <option value="${escapePurchaseOrderHTML(branch._id)}">
                ${escapePurchaseOrderHTML(branch.branchName)}
            </option>
        `).join("")}
    `;

    applyPurchaseOrderBranchAccess();

    initializePurchaseOrderChoices(branchSelect, "branch");

    filterPurchaseOrderSuppliers();
}

function createPurchaseOrderItemRow(item = null) {
    const tableBody = document.getElementById("purchaseOrderItemsBody");

    const medicineId = String(
        item?.medicine?._id ||
        item?.medicine ||
        ""
    );

    if (medicineId) {
        const alreadyExists = [...tableBody.querySelectorAll(".po-medicine")]
            .some(input => input.value === medicineId);

        if (alreadyExists) {
            Swal.fire({
                icon: "warning",
                title: "Medicine Already Added",
                text: "This medicine has already been added to this purchase order.",
                confirmButtonColor: "#142B46"
            });
            return;
        }
    }

    const selectedMedicine = poMedicines.find(
        medicine => String(medicine._id) === medicineId
    );

    const initialUnitCost = item
        ? Number(item.unitCost || 0)
        : Number(selectedMedicine?.unitCost || 0);

    const row = document.createElement("tr");

    row.innerHTML = `
        <td>
            <div class="po-medicine-search-wrapper">
                <input
                    type="text"
                    class="form-control po-medicine-search"
                    placeholder="Search medicine name or code..."
                    autocomplete="off"
                    value="${escapePurchaseOrderHTML(
                        selectedMedicine
                            ? `${selectedMedicine.medicineName} (${selectedMedicine.medicineCode || ""})`
                            : ""
                    )}"
                    required
                >

                <input
                    type="hidden"
                    class="po-medicine"
                    value="${escapePurchaseOrderHTML(medicineId)}"
                >

                <div class="po-medicine-dropdown"></div>
            </div>
        </td>

        <td>
            <input type="number"
                   class="form-control po-quantity"
                   min="1"
                   step="1"
                   value="${item?.quantity ?? 1}"
                   required>
        </td>

        <td>
            <input type="number"
                   class="form-control po-unit-cost"
                   min="0"
                   step="0.01"
                   value="${initialUnitCost.toFixed(2)}"
                   readonly
                   required>
        </td>

        <td>
            <strong class="po-item-total">LKR 0.00</strong>
        </td>

        <td>
            <button type="button"
                    class="btn btn-sm btn-outline-danger po-remove-item"
                    title="Remove item">
                <i class="fa-solid fa-trash"></i>
            </button>
        </td>
    `;

    tableBody.appendChild(row);

    const searchInput = row.querySelector(".po-medicine-search");
    const medicineInput = row.querySelector(".po-medicine");
    const dropdown = row.querySelector(".po-medicine-dropdown");
    const unitCostInput = row.querySelector(".po-unit-cost");

    function renderMedicineResults(searchTerm = "") {
        const query = searchTerm.trim().toLowerCase();

        const filteredMedicines = poMedicines.filter(medicine => {
            const name = String(medicine.medicineName || "").toLowerCase();
            const code = String(medicine.medicineCode || "").toLowerCase();

            return name.includes(query) || code.includes(query);
        }).filter(medicine => {
            return ![...tableBody.querySelectorAll(".po-medicine")]
                .some(input =>
                    input !== medicineInput &&
                    input.value === String(medicine._id)
                );
        });

        if (filteredMedicines.length === 0) {
            dropdown.innerHTML = `
                <div class="po-medicine-no-results">
                    <i class="fa-solid fa-magnifying-glass me-2"></i>
                    No medicines found
                </div>
            `;
            dropdown.classList.add("show");
            return;
        }

        dropdown.innerHTML = filteredMedicines.slice(0, 50).map(medicine => `
            <button type="button"
                    class="po-medicine-option"
                    data-medicine-id="${escapePurchaseOrderHTML(medicine._id)}">

                <span class="po-medicine-option-info">
                    <strong>${escapePurchaseOrderHTML(medicine.medicineName)}</strong>
                    <small>${escapePurchaseOrderHTML(medicine.medicineCode || "No code")}</small>
                </span>

                <i class="fa-solid fa-plus"></i>
            </button>
        `).join("");

        dropdown.classList.add("show");
    }

    searchInput.addEventListener("focus", () => {
        renderMedicineResults(searchInput.value);
    });

    searchInput.addEventListener("input", () => {
        medicineInput.value = "";
        unitCostInput.value = "0.00";

        calculatePurchaseOrderTotal();
        renderMedicineResults(searchInput.value);
    });

   dropdown.addEventListener("click", event => {
    const option = event.target.closest(".po-medicine-option");

    if (!option) return;

    const selectedId = option.dataset.medicineId;

    const medicine = poMedicines.find(
        medicine => String(medicine._id) === String(selectedId)
    );

    if (!medicine) return;

    medicineInput.value = selectedId;

    searchInput.value =
        `${medicine.medicineName} (${medicine.medicineCode || ""})`;

    unitCostInput.value = Number(medicine.unitCost || 0).toFixed(2);

    dropdown.classList.remove("show");

    calculatePurchaseOrderTotal();
});


    searchInput.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            dropdown.classList.remove("show");
        }
    });

    document.addEventListener("click", event => {
        if (!row.contains(event.target)) {
            dropdown.classList.remove("show");
        }
    });

    row.querySelector(".po-quantity")
        .addEventListener("input", calculatePurchaseOrderTotal);

    row.querySelector(".po-remove-item").addEventListener("click", () => {
        row.remove();
        calculatePurchaseOrderTotal();
    });

    calculatePurchaseOrderTotal();
}


function calculatePurchaseOrderTotal() {
    const rows = document.querySelectorAll("#purchaseOrderItemsBody tr");

    let grandTotal = 0;

    rows.forEach(row => {
        const quantity = Number(
            row.querySelector(".po-quantity").value
        ) || 0;

        const unitCost = Number(
            row.querySelector(".po-unit-cost").value
        ) || 0;

        const itemTotal = quantity * unitCost;

        grandTotal += itemTotal;

        row.querySelector(".po-item-total").textContent =
            formatPurchaseOrderAmount(itemTotal);
    });

    document.getElementById("purchaseOrderGrandTotal").textContent =
        formatPurchaseOrderAmount(grandTotal);
}

function resetPurchaseOrderForm() {
    editingPurchaseOrderId = null;

    document.getElementById("purchaseOrderForm").reset();
    document.getElementById("purchaseOrderId").value = "";
    document.getElementById("purchaseOrderItemsBody").innerHTML = "";

    document.getElementById("purchaseOrderGrandTotal").textContent =
        "LKR 0.00";

    const modalTitle = document.querySelector("#purchaseOrderModal .modal-title");
    const submitButton = document.querySelector(
        "#purchaseOrderForm button[type='submit']"
    );

    if (modalTitle) {
        modalTitle.textContent = "Create Purchase Order";
    }

    if (submitButton) {
        submitButton.innerHTML = `
            <i class="fa-solid fa-floppy-disk me-2"></i>
            Save as Draft
        `;
    }

    applyPurchaseOrderBranchAccess();

if (poBranchChoices) {
    poBranchChoices.destroy();
    poBranchChoices = null;
}

initializePurchaseOrderChoices(
    document.getElementById("poBranch"),
    "branch"
);

filterPurchaseOrderSuppliers();

createPurchaseOrderItemRow();
}

async function openCreatePurchaseOrderModal() {
    try {
        await loadPurchaseOrderFormData();

        resetPurchaseOrderForm();

        const today = new Date();
        const minimumDate = new Date(
            today.getTime() - today.getTimezoneOffset() * 60000
        ).toISOString().split("T")[0];

        document.getElementById("poExpectedDelivery").min = minimumDate;

        poModal.show();

    } catch (error) {
        console.error(error);
    }
}

async function editPurchaseOrder(id) {
    try {
        await loadPurchaseOrderFormData();

        const data = await purchaseOrderApiRequest(
            `${PURCHASE_ORDERS_API_URL}/${id}`
        );

        const order = data.purchaseOrder || data.order || data.data || data;

        if (order.status !== "draft") {
            Swal.fire(
                "Cannot Edit",
                "Only draft purchase orders can be edited.",
                "warning"
            );
            return;
        }

        const orderBranchId = getPurchaseOrderBranchId(order.branch);

        if (isPurchaseOrderBranchUser()) {
            const assignedBranchId = getPurchaseOrderAssignedBranchId();

            if (!assignedBranchId) {
                Swal.fire(
                    "Branch Not Assigned",
                    "Your account does not have an assigned branch. Please contact the administrator.",
                    "error"
                );
                return;
            }

            if (orderBranchId !== String(assignedBranchId)) {
                Swal.fire(
                    "Access Denied",
                    "You can only edit purchase orders belonging to your assigned branch.",
                    "error"
                );
                return;
            }
        }

        editingPurchaseOrderId = id;

        document.getElementById("purchaseOrderId").value = id;

        const branchSelect = document.getElementById("poBranch");

branchSelect.value = orderBranchId;

applyPurchaseOrderBranchAccess(orderBranchId);

if (poBranchChoices) {
    poBranchChoices.destroy();
    poBranchChoices = null;
}

initializePurchaseOrderChoices(branchSelect, "branch");

const orderSupplierId = getPurchaseOrderBranchId(order.supplier);

filterPurchaseOrderSuppliers(orderSupplierId);

        document.getElementById("poExpectedDelivery").value =
            order.expectedDeliveryDate
                ? new Date(order.expectedDeliveryDate).toISOString().split("T")[0]
                : "";

        document.getElementById("poExpectedDelivery").min = "";

        document.getElementById("poNotes").value = order.notes || "";

        const itemsBody = document.getElementById("purchaseOrderItemsBody");
        itemsBody.innerHTML = "";

        (order.items || []).forEach(item => {
            createPurchaseOrderItemRow(item);
        });

        if (!order.items || order.items.length === 0) {
            createPurchaseOrderItemRow();
        }

        const modalTitle = document.querySelector(
            "#purchaseOrderModal .modal-title"
        );

        const submitButton = document.querySelector(
            "#purchaseOrderForm button[type='submit']"
        );

        if (modalTitle) {
            modalTitle.textContent = `Edit Purchase Order - ${order.poNumber}`;
        }

        if (submitButton) {
            submitButton.innerHTML = `
                <i class="fa-solid fa-floppy-disk me-2"></i>
                Update Purchase Order
            `;
        }

        calculatePurchaseOrderTotal();
        poModal.show();

    } catch (error) {
        console.error("Edit Purchase Order Error:", error);

        Swal.fire({
            icon: "error",
            title: "Unable to Edit Purchase Order",
            text: error.message
        });
    }
}

async function savePurchaseOrder(event) {
    event.preventDefault();

    const supplier = document.getElementById("poSupplier").value;
    let branch = document.getElementById("poBranch").value;

    const expectedDeliveryDate =
        document.getElementById("poExpectedDelivery").value;

    const notes = document.getElementById("poNotes").value.trim();

    if (isPurchaseOrderBranchUser()) {
        const assignedBranchId = getPurchaseOrderAssignedBranchId();

        if (!assignedBranchId) {
            Swal.fire(
                "Branch Not Assigned",
                "Your account does not have an assigned branch. Please contact the administrator.",
                "error"
            );
            return;
        }

        branch = assignedBranchId;

        document.getElementById("poBranch").value = assignedBranchId;
    }

    const rows = document.querySelectorAll("#purchaseOrderItemsBody tr");

    if (!supplier || !branch || !expectedDeliveryDate) {
        Swal.fire(
            "Required Fields",
            "Please complete all required fields.",
            "warning"
        );
        return;
    }

    const selectedSupplier = poSuppliers.find(
        item => String(item._id) === String(supplier)
    );

    if (
        !selectedSupplier ||
        !getSupplierBranchIds(selectedSupplier).includes(String(branch))
    ) {
        Swal.fire({
            icon: "warning",
            title: "Invalid Supplier",
            text: "The selected supplier is not assigned to this branch. Please select a valid supplier.",
            confirmButtonColor: "#142B46"
        });
        return;
    }

    if (rows.length === 0) {
        Swal.fire(
            "No Items",
            "Please add at least one medicine.",
            "warning"
        );
        return;
    }

    const items = [];
    const selectedMedicineIds = new Set();

    for (const row of rows) {
        const medicine = row.querySelector(".po-medicine").value;
        const quantity = Number(row.querySelector(".po-quantity").value);
        const unitCost = Number(row.querySelector(".po-unit-cost").value);

        if (
            !medicine ||
            !Number.isInteger(quantity) ||
            quantity < 1 ||
            !Number.isFinite(unitCost) ||
            unitCost < 0
        ) {
            Swal.fire(
                "Invalid Item",
                "Please select a medicine and enter a valid quantity and unit cost for every row.",
                "warning"
            );
            return;
        }

        if (selectedMedicineIds.has(medicine)) {
            Swal.fire(
                "Duplicate Medicine",
                "Each medicine can only be added once to a purchase order.",
                "warning"
            );
            return;
        }

        selectedMedicineIds.add(medicine);

        items.push({
            medicine,
            quantity,
            unitCost
        });
    }

    const payload = {
        branch,
        supplier,
        items,
        expectedDeliveryDate,
        notes
    };

    const isEditing = Boolean(editingPurchaseOrderId);
    const currentEditingId = editingPurchaseOrderId;

    const submitButton = document.querySelector(
        "#purchaseOrderForm button[type='submit']"
    );

    submitButton.disabled = true;

    submitButton.innerHTML = `
        <i class="fa-solid fa-spinner fa-spin me-2"></i>
        ${isEditing ? "Updating..." : "Saving..."}
    `;

    try {
        const url = isEditing
            ? `${PURCHASE_ORDERS_API_URL}/${currentEditingId}`
            : PURCHASE_ORDERS_API_URL;

        const result = await purchaseOrderApiRequest(url, {
            method: isEditing ? "PUT" : "POST",
            body: JSON.stringify(payload)
        });

        poModal.hide();
        editingPurchaseOrderId = null;

        await loadPurchaseOrders();

        Swal.fire({
            icon: "success",
            title: isEditing
                ? "Purchase Order Updated"
                : "Purchase Order Created",
            text: result.message || (
                isEditing
                    ? "Purchase order updated successfully."
                    : "Purchase order saved as draft successfully."
            ),
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        console.error("Save Purchase Order Error:", error);

        Swal.fire({
            icon: "error",
            title: isEditing
                ? "Unable to Update Purchase Order"
                : "Unable to Create Purchase Order",
            text: error.message
        });

    } finally {
        submitButton.disabled = false;

        submitButton.innerHTML = `
            <i class="fa-solid fa-floppy-disk me-2"></i>
            ${editingPurchaseOrderId ? "Update Purchase Order" : "Save as Draft"}
        `;
    }
}

async function approvePurchaseOrder(id) {
    if (!isPurchaseOrderAdmin()) {
        Swal.fire(
            "Access Denied",
            "Only administrators can approve purchase orders.",
            "error"
        );
        return;
    }

    const order = purchaseOrders.find(item => item._id === id);

    if (!order || !["draft", "pending"].includes(order.status)) {
        Swal.fire(
            "Cannot Approve",
            "Only draft or pending purchase orders can be approved.",
            "warning"
        );
        return;
    }

    const confirmation = await Swal.fire({
        title: "Approve Purchase Order?",
        text: `Are you sure you want to approve ${order.poNumber}?`,
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Yes, Approve",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#16B8A6",
        cancelButtonColor: "#8493A4"
    });

    if (!confirmation.isConfirmed) return;

    try {
        Swal.fire({
            title: "Approving...",
            text: "Please wait",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        const result = await purchaseOrderApiRequest(
            `${PURCHASE_ORDERS_API_URL}/${id}/approve`,
            { method: "PATCH" }
        );

        await loadPurchaseOrders();

        Swal.fire({
            icon: "success",
            title: "Purchase Order Approved",
            text: result.message || `${order.poNumber} approved successfully.`,
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        console.error("Approve Purchase Order Error:", error);

        Swal.fire({
            icon: "error",
            title: "Unable to Approve",
            text: error.message
        });
    }
}

async function placePurchaseOrder(id) {
    const order = purchaseOrders.find(item => item._id === id);

    if (!order || order.status !== "approved") {
        Swal.fire(
            "Cannot Place Order",
            "Only approved purchase orders can be placed.",
            "warning"
        );
        return;
    }

    const confirmation = await Swal.fire({
        title: "Place Purchase Order?",
        html: `Are you sure you want to place <strong>${escapePurchaseOrderHTML(order.poNumber)}</strong> with the supplier?`,
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Yes, Place Order",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#16B8A6"
    });

    if (!confirmation.isConfirmed) return;

    try {
        Swal.fire({
            title: "Placing Order...",
            text: "Please wait",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        const result = await purchaseOrderApiRequest(
            `${PURCHASE_ORDERS_API_URL}/${id}/order`,
            { method: "PATCH" }
        );

        await loadPurchaseOrders();

        Swal.fire({
            icon: "success",
            title: "Order Placed Successfully",
            text: result.message || `${order.poNumber} is now marked as Ordered.`,
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        console.error("Place Purchase Order Error:", error);

        Swal.fire({
            icon: "error",
            title: "Unable to Place Order",
            text: error.message
        });
    }
}

async function receivePurchaseOrder(id) {
    try {
        const data = await purchaseOrderApiRequest(
            `${PURCHASE_ORDERS_API_URL}/${id}`
        );

        const order = data.purchaseOrder || data.order || data.data || data;

        if (!["ordered", "partially_received"].includes(order.status)) {
            Swal.fire(
                "Cannot Receive Items",
                "Items can only be received for ordered or partially received purchase orders.",
                "warning"
            );
            return;
        }

        const items = order.items || [];

        if (!items.length) {
            Swal.fire("No Items", "This purchase order has no items.", "warning");
            return;
        }

        const itemRows = items.map(item => {
            const medicineName = item.medicine?.medicineName || "Medicine";
            const orderedQuantity = Number(item.quantity || 0);
            const receivedQuantity = Number(item.receivedQuantity || 0);

            return `
                <div class="text-start border rounded p-3 mb-2">
                    <label class="form-label fw-semibold">
                        ${escapePurchaseOrderHTML(medicineName)}
                    </label>
                    <div class="small text-muted mb-2">
                        Ordered: ${orderedQuantity}
                        | Already received: ${receivedQuantity}
                    </div>
                    <input
                        type="number"
                        class="form-control po-received-quantity"
                        data-item-id="${escapePurchaseOrderHTML(item._id)}"
                        data-ordered="${orderedQuantity}"
                        min="${receivedQuantity}"
                        max="${orderedQuantity}"
                        step="1"
                        value="${receivedQuantity}"
                        required
                    >
                </div>
            `;
        }).join("");

        const confirmation = await Swal.fire({
            title: `Receive Items - ${escapePurchaseOrderHTML(order.poNumber)}`,
            html: `
                <p class="text-muted small">
                    Enter the total quantity received for each item.
                    Already received quantities are included.
                </p>
                <div style="max-height:400px;overflow-y:auto;padding:2px;">
                    ${itemRows}
                </div>
            `,
            width: "650px",
            showCancelButton: true,
            confirmButtonText: "Save Received Quantities",
            cancelButtonText: "Cancel",
            confirmButtonColor: "#16B8A6",
            preConfirm: () => {
                const inputs = Swal.getPopup().querySelectorAll(
                    ".po-received-quantity"
                );

                const receivedItems = [];

                for (const input of inputs) {
                    const itemId = input.dataset.itemId;
                    const ordered = Number(input.dataset.ordered);
                    const receivedQuantity = Number(input.value);

                    if (
                        !Number.isInteger(receivedQuantity) ||
                        receivedQuantity < 0 ||
                        receivedQuantity > ordered
                    ) {
                        Swal.showValidationMessage(
                            `Enter a whole number between 0 and ${ordered}.`
                        );
                        return false;
                    }

                    receivedItems.push({
                        itemId,
                        receivedQuantity
                    });
                }

                return receivedItems;
            }
        });

        if (!confirmation.isConfirmed) return;

        Swal.fire({
            title: "Updating Received Items...",
            text: "Please wait",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        const result = await purchaseOrderApiRequest(
            `${PURCHASE_ORDERS_API_URL}/${id}/received`,
            {
                method: "PATCH",
                body: JSON.stringify({
                    items: confirmation.value
                })
            }
        );

        await loadPurchaseOrders();

        Swal.fire({
            icon: "success",
            title: "Received Quantities Updated",
            text: result.message || "Purchase order received quantities updated successfully.",
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        console.error("Receive Purchase Order Error:", error);

        Swal.fire({
            icon: "error",
            title: "Unable to Update Received Items",
            text: error.message
        });
    }
}

async function cancelPurchaseOrder(id) {
    const order = purchaseOrders.find(item => item._id === id);

    if (!order || !["draft", "pending", "approved", "ordered"].includes(order.status)) {
        Swal.fire(
            "Cannot Cancel",
            "This purchase order cannot be cancelled.",
            "warning"
        );
        return;
    }

    const confirmation = await Swal.fire({
        title: "Cancel Purchase Order?",
        html: `Are you sure you want to cancel <strong>${escapePurchaseOrderHTML(order.poNumber)}</strong>?`,
        text: "This action cannot be undone.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Yes, Cancel Order",
        cancelButtonText: "Keep Order",
        confirmButtonColor: "#DC3545"
    });

    if (!confirmation.isConfirmed) return;

    try {
        Swal.fire({
            title: "Cancelling...",
            text: "Please wait",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        const result = await purchaseOrderApiRequest(
            `${PURCHASE_ORDERS_API_URL}/${id}/cancel`,
            { method: "PATCH" }
        );

        await loadPurchaseOrders();

        Swal.fire({
            icon: "success",
            title: "Purchase Order Cancelled",
            text: result.message || `${order.poNumber} cancelled successfully.`,
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        console.error("Cancel Purchase Order Error:", error);

        Swal.fire({
            icon: "error",
            title: "Unable to Cancel Purchase Order",
            text: error.message
        });
    }
}

async function viewPurchaseOrder(id) {
    try {
        const data = await purchaseOrderApiRequest(
            `${PURCHASE_ORDERS_API_URL}/${id}`
        );

        const order = data.purchaseOrder || data.order || data.data || data;

        const supplierName = order.supplier?.supplierName || "-";
        const branchName = order.branch?.branchName || "-";

        const itemRows = (order.items || []).map(item => {
            const medicineName = item.medicine?.medicineName || "Medicine";

            return `
                <tr>
                    <td>${escapePurchaseOrderHTML(medicineName)}</td>
                    <td>${Number(item.quantity || 0)}</td>
                    <td>${Number(item.receivedQuantity || 0)}</td>
                    <td>${formatPurchaseOrderAmount(item.unitCost)}</td>
                    <td>${formatPurchaseOrderAmount(item.totalCost)}</td>
                </tr>
            `;
        }).join("");

        Swal.fire({
            title: "Purchase Order Details",
            width: "850px",
            html: `
                <div class="text-start" style="font-size:13px;line-height:1.8;">
                    <p><strong>PO Number:</strong> ${escapePurchaseOrderHTML(order.poNumber)}</p>
                    <p><strong>Supplier:</strong> ${escapePurchaseOrderHTML(supplierName)}</p>
                    <p><strong>Branch:</strong> ${escapePurchaseOrderHTML(branchName)}</p>
                    <p><strong>Order Date:</strong> ${formatPurchaseOrderDate(order.orderDate || order.createdAt)}</p>
                    <p><strong>Expected Delivery:</strong> ${formatPurchaseOrderDate(order.expectedDeliveryDate)}</p>
                    <p><strong>Status:</strong> ${escapePurchaseOrderHTML(getPurchaseOrderStatus(order.status))}</p>

                    <div class="table-responsive mt-3">
                        <table class="table table-bordered">
                            <thead>
                                <tr>
                                    <th>Medicine</th>
                                    <th>Ordered</th>
                                    <th>Received</th>
                                    <th>Unit Cost</th>
                                    <th>Total</th>
                                </tr>
                            </thead>
                            <tbody>${itemRows}</tbody>
                        </table>
                    </div>

                    <h5 class="text-end fw-bold">
                        Total: ${formatPurchaseOrderAmount(order.totalAmount)}
                    </h5>

                    <p><strong>Notes:</strong> ${escapePurchaseOrderHTML(order.notes || "-")}</p>
                </div>
            `,
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        Swal.fire("Error", error.message, "error");
    }
}

document.addEventListener("DOMContentLoaded", () => {
    poModal = new bootstrap.Modal(
        document.getElementById("purchaseOrderModal")
    );

    document.getElementById("purchaseOrderSearch")
        .addEventListener("input", renderPurchaseOrders);

    document.getElementById("purchaseOrderStatusFilter")
        .addEventListener("change", renderPurchaseOrders);

    document.getElementById("refreshPurchaseOrders")
        .addEventListener("click", loadPurchaseOrders);

    document.getElementById("addPurchaseOrderBtn")
        .addEventListener("click", openCreatePurchaseOrderModal);

    document.getElementById("addPurchaseItemBtn")
        .addEventListener("click", () => createPurchaseOrderItemRow());

    document.getElementById("purchaseOrderForm")
        .addEventListener("submit", savePurchaseOrder);

    document.getElementById("poBranch")
        .addEventListener("change", () => {
            filterPurchaseOrderSuppliers();

            document.getElementById("poSupplier").value = "";
        });

    loadPurchaseOrders();
});
