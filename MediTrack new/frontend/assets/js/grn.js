const GRN_API_URL = "http://localhost:5000/api/grns";
const GRN_PO_API_URL = "http://localhost:5000/api/purchase-orders";
const GRN_SUPPLIERS_API_URL = "http://localhost:5000/api/suppliers";
const GRN_BRANCHES_API_URL = "http://localhost:5000/api/branches";
const GRN_MEDICINES_API_URL = "http://localhost:5000/api/medicines";
const GRN_PROFILE_API_URL = "http://localhost:5000/api/users/me/profile";

let grnRecords = [];
let grnFormData = null;
let grnCompletedQuantities = {};
let grnCurrentUser = null;
let grnModalOpen = false;

function getGRNToken() {
    return localStorage.getItem("meditrackToken");
}

function getStoredGRNUser() {
    const possibleKeys = ["meditrackUser", "currentUser", "user"];

    for (const key of possibleKeys) {
        try {
            const user = JSON.parse(localStorage.getItem(key));
            if (user && user.role) return user;
        } catch (error) {
            // Ignore invalid stored user data
        }
    }

    return null;
}

function getGRNArray(data, key) {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.[key])) return data[key];
    if (Array.isArray(data?.data)) return data.data;
    if (Array.isArray(data?.data?.[key])) return data.data[key];
    return [];
}

function getGRNLocalDate() {
    const date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 10);
}

async function grnApiRequest(url, options = {}) {
    const token = getGRNToken();
    if (!token) {
        throw new Error("Login token not found. Please log in again.");
    }

    const response = await fetch(url, {
        ...options,
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    let data = {};
    try {
        data = await response.json();
    } catch (error) {
        data = {};
    }

    if (!response.ok) {
        throw new Error(data.message || "Request failed");
    }

    return data;
}

async function loadGRNCurrentUser() {
    grnCurrentUser = getStoredGRNUser();

    try {
        const data = await grnApiRequest(GRN_PROFILE_API_URL);
        if (data.user) {
            grnCurrentUser = data.user;
        }
    } catch (error) {
        if (!grnCurrentUser) {
            throw new Error("Unable to load your user profile. Please log in again.");
        }
    }

    return grnCurrentUser;
}

function getGRNUserRole() {
    return String(grnCurrentUser?.role || "").toLowerCase().trim();
}

function isGRNBranchUser() {
    return ["branch_manager", "cashier"].includes(getGRNUserRole());
}

function getGRNAssignedBranchId() {
    const user = grnCurrentUser;
    if (!user) return "";

    const branchValues = [
        user.branch,
        user.assignedBranch,
        user.branchId,
        user.assignedBranchId,
        user.branch_id,
        user.assigned_branch
    ];

    for (const value of branchValues) {
        if (value) {
            const id = typeof value === "object" ? value._id || value.id : value;
            if (id) return String(id);
        }
    }

    return "";
}

function grnEscapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function grnFormatDate(value) {
    if (!value) return "-";
    return new Date(value).toLocaleDateString("en-GB");
}

function grnFormatMoney(value) {
    return `Rs. ${Number(value || 0).toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;
}

function grnToast(message, icon = "success") {
    if (grnModalOpen) {
        const typeMap = {
            success: "success",
            error: "danger",
            warning: "warning",
            info: "info"
        };
        setGRNFormMessage(message, typeMap[icon] || "info");
        return;
    }

    Swal.fire({
        toast: true,
        position: "top-end",
        icon,
        title: message,
        showConfirmButton: false,
        timer: 3000
    });
}

function grnGetId(value) {
    if (!value) return "";
    return typeof value === "object" ? String(value._id || value.id || "") : String(value);
}

/* Searchable dropdown helpers */

function setGRNSelectValue(select, value) {
    if (!select) return;
    const stringValue = String(value || "");

    if (select.tomselect) {
        select.tomselect.setValue(stringValue, true);
        select.tomselect.refreshOptions(false);
    } else {
        select.value = stringValue;
    }
}

function setGRNSelectDisabled(select, disabled) {
    if (!select) return;

    if (select.tomselect) {
        if (disabled) select.tomselect.disable();
        else select.tomselect.enable();
    } else {
        select.disabled = disabled;
    }
}

function ensureGRNSelectOption(select, id, label) {
    if (!select || !id) return;

    const value = String(id);
    const text = label || "Selected";

    if (select.tomselect) {
        if (!select.tomselect.options[value]) {
            select.tomselect.addOption({ value, text });
        } else if (label) {
            select.tomselect.updateOption(value, { value, text });
        }
    }

    const exists = [...select.options].some(option => option.value === value);
    if (!exists) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text;
        select.appendChild(option);
    } else if (label) {
        const existingOption = [...select.options].find(o => o.value === value);
        if (existingOption) existingOption.textContent = text;
    }

    setGRNSelectValue(select, value);
}

function initializeGRNSearchableDropdowns() {
    if (typeof TomSelect === "undefined") {
        console.warn("Tom Select library is not loaded.");
        return;
    }

    ["grnFormPO", "grnFormSupplier", "grnFormBranch"].forEach(id => {
        const element = document.getElementById(id);
        if (!element) return;

        if (element.tomselect) {
            element.tomselect.destroy();
        }

        new TomSelect(element, {
            create: false,
            allowEmptyOption: true,
            placeholder: "Search and select...",
            dropdownParent: "body",
            maxOptions: 500,
            closeAfterSelect: true
        });
    });
}

/* GRN list */

async function ensureGRNLookupCaches() {
    if (!grnFormData) {
        const [suppliersData, branchesData, medicinesData] = await Promise.all([
            grnApiRequest(GRN_SUPPLIERS_API_URL).catch(() => ({})),
            grnApiRequest(GRN_BRANCHES_API_URL).catch(() => ({})),
            grnApiRequest(GRN_MEDICINES_API_URL).catch(() => ({}))
        ]);

        grnFormData = {
            orders: [],
            suppliers: getGRNArray(suppliersData, "suppliers"),
            branches: getGRNArray(branchesData, "branches"),
            medicines: getGRNArray(medicinesData, "medicines")
        };
    }
}

async function loadGRNs(savedRecord = null) {
    const tbody = document.getElementById("grnsTableBody");
    const previousRecords = Array.isArray(grnRecords) ? [...grnRecords] : [];

    try {
        await ensureGRNLookupCaches();

        const data = await grnApiRequest(GRN_API_URL);
        let fetched = getGRNArray(data, "grns");

        if (savedRecord && savedRecord._id) {
            const savedId = String(savedRecord._id);
            const existsInFetched = fetched.some(item => String(item._id) === savedId);
            if (!existsInFetched) {
                fetched = [savedRecord, ...fetched];
            }
        }

        if (!fetched.length && previousRecords.length && !savedRecord) {
            grnRecords = previousRecords;
        } else {
            grnRecords = fetched;
        }

        renderGRNs();
        updateGRNStatistics();
    } catch (error) {
        if (savedRecord && savedRecord._id) {
            const exists = previousRecords.some(
                item => String(item._id) === String(savedRecord._id)
            );
            grnRecords = exists ? previousRecords : [savedRecord, ...previousRecords];
            renderGRNs();
            updateGRNStatistics();
            return;
        }

        if (previousRecords.length) {
            grnRecords = previousRecords;
            renderGRNs();
            updateGRNStatistics();
            grnToast(error.message, "warning");
            return;
        }

        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" class="text-center text-danger py-4">
                        ${grnEscapeHTML(error.message)}
                    </td>
                </tr>
            `;
        }
    }
}

function updateGRNStatistics() {
    document.getElementById("totalGRNs").textContent = grnRecords.length;
    document.getElementById("pendingGRNs").textContent =
        grnRecords.filter(grn => (grn.status || "draft") === "draft").length;
    document.getElementById("completedGRNs").textContent =
        grnRecords.filter(grn => grn.status === "completed").length;
    document.getElementById("cancelledGRNs").textContent =
        grnRecords.filter(grn => grn.status === "cancelled").length;
}

function resolveGRNSupplierName(grn) {
    if (typeof grn?.supplier === "object" && grn.supplier?.supplierName) {
        return grn.supplier.supplierName;
    }
    const id = grnGetId(grn?.supplier);
    const found = grnFormData?.suppliers?.find(s => String(s._id) === id);
    return found?.supplierName || found?.name || "-";
}

function resolveGRNBranchName(grn) {
    if (typeof grn?.branch === "object" && grn.branch?.branchName) {
        return grn.branch.branchName;
    }
    const id = grnGetId(grn?.branch);
    const found = grnFormData?.branches?.find(b => String(b._id) === id);
    return found?.branchName || found?.name || "-";
}

function computeGRNTotalAmount(grn) {
    if (
        grn?.totalAmount !== undefined &&
        grn?.totalAmount !== null &&
        Number(grn.totalAmount) > 0
    ) {
        return Number(grn.totalAmount);
    }

    if (Array.isArray(grn?.items) && grn.items.length) {
        return grn.items.reduce((sum, item) => {
            if (item.totalCost !== undefined && item.totalCost !== null) {
                return sum + Number(item.totalCost || 0);
            }
            return sum + (
                Number(item.receivedQuantity || 0) *
                Number(item.purchasePrice || 0)
            );
        }, 0);
    }

    return Number(grn?.totalAmount || 0);
}

function renderGRNs() {
    const tbody = document.getElementById("grnsTableBody");
    const search = (document.getElementById("grnSearch")?.value || "")
        .toLowerCase()
        .trim();
    const status = document.getElementById("grnStatusFilter")?.value || "";

    const filtered = grnRecords.filter(grn => {
        const grnNo = String(grn.grnNumber || "").toLowerCase();
        const poNo = String(grn.purchaseOrder?.poNumber || "").toLowerCase();
        const supName = String(resolveGRNSupplierName(grn)).toLowerCase();

        const matchesSearch =
            !search ||
            grnNo.includes(search) ||
            poNo.includes(search) ||
            supName.includes(search);

        const matchesStatus = !status || (grn.status || "draft") === status;

        return matchesSearch && matchesStatus;
    });

    if (!filtered.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center py-4">
                    No GRN records found
                </td>
            </tr>
        `;
    } else {
        tbody.innerHTML = filtered.map(grn => {
            const currentStatus = grn.status || "draft";
            return `
            <tr>
                <td><strong>${grnEscapeHTML(grn.grnNumber || "DRAFT")}</strong></td>
                <td>${grnEscapeHTML(grn.purchaseOrder?.poNumber || "Direct GRN")}</td>
                <td>${grnEscapeHTML(resolveGRNSupplierName(grn))}</td>
                <td>${grnEscapeHTML(resolveGRNBranchName(grn))}</td>
                <td>${grnFormatDate(grn.receivedDate)}</td>
                <td>${grnFormatMoney(computeGRNTotalAmount(grn))}</td>
                <td>
                    <span class="grn-status ${grnEscapeHTML(currentStatus)}">
                        ${grnEscapeHTML(currentStatus)}
                    </span>
                </td>
                <td>
                    <button class="grn-action-btn" title="View"
                        onclick="viewGRN('${grn._id}')">
                        <i class="fa-solid fa-eye"></i>
                    </button>

                    ${currentStatus === "draft" ? `
                        <button class="grn-action-btn" title="Edit"
                            onclick="editGRN('${grn._id}')">
                            <i class="fa-solid fa-pen"></i>
                        </button>

                        <button class="grn-action-btn" title="Complete"
                            onclick="completeGRNRecord('${grn._id}')">
                            <i class="fa-solid fa-check"></i>
                        </button>

                        <button class="grn-action-btn" title="Cancel"
                            onclick="cancelGRNRecord('${grn._id}')">
                            <i class="fa-solid fa-ban"></i>
                        </button>
                    ` : ""}
                </td>
            </tr>
        `;
        }).join("");
    }

    document.getElementById("grnCount").textContent =
        `${filtered.length} GRNs found`;
}

async function viewGRN(id) {
    try {
        const data = await grnApiRequest(`${GRN_API_URL}/${id}`);
        const grn = data.grn || data.data || data;

        const itemsHTML = (grn.items || []).map(item => `
            <tr>
                <td>${grnEscapeHTML(item.medicine?.medicineName || "-")}</td>
                <td>${grnEscapeHTML(item.batchNumber)}</td>
                <td>${item.receivedQuantity}</td>
                <td>${item.freeQuantity}</td>
                <td>${grnFormatMoney(item.purchasePrice)}</td>
                <td>${grnFormatMoney(item.totalCost)}</td>
                <td>${grnFormatDate(item.manufacturingDate)}</td>
                <td>${grnFormatDate(item.expiryDate)}</td>
            </tr>
        `).join("");

        Swal.fire({
            title: `GRN ${grnEscapeHTML(grn.grnNumber || "")}`,
            width: 1050,
            html: `
                <div class="text-start">
                    <p><strong>Supplier:</strong> ${grnEscapeHTML(grn.supplier?.supplierName || resolveGRNSupplierName(grn))}</p>
                    <p><strong>Branch:</strong> ${grnEscapeHTML(grn.branch?.branchName || resolveGRNBranchName(grn))}</p>
                    <p><strong>Purchase Order:</strong> ${grnEscapeHTML(grn.purchaseOrder?.poNumber || "Direct GRN")}</p>
                    <p><strong>Received Date:</strong> ${grnFormatDate(grn.receivedDate)}</p>
                    <p><strong>Status:</strong> ${grnEscapeHTML(grn.status || "draft")}</p>

                    <div class="table-responsive">
                        <table class="table table-sm table-bordered">
                            <thead>
                                <tr>
                                    <th>Medicine</th>
                                    <th>Batch</th>
                                    <th>Received</th>
                                    <th>Free</th>
                                    <th>Purchase Price</th>
                                    <th>Total</th>
                                    <th>Manufactured</th>
                                    <th>Expiry</th>
                                </tr>
                            </thead>
                            <tbody>${itemsHTML}</tbody>
                        </table>
                    </div>

                    <h5 class="text-end">
                        Total: ${grnFormatMoney(computeGRNTotalAmount(grn))}
                    </h5>

                    <p><strong>Notes:</strong> ${grnEscapeHTML(grn.notes || "-")}</p>
                </div>
            `,
            confirmButtonText: "Close"
        });
    } catch (error) {
        grnToast(error.message, "error");
    }
}

async function completeGRNRecord(id) {
    const result = await Swal.fire({
        title: "Complete GRN?",
        text: "This will create stock batches and update the stock ledger.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Complete GRN",
        confirmButtonColor: "#16B8A6"
    });

    if (!result.isConfirmed) return;

    try {
        const data = await grnApiRequest(`${GRN_API_URL}/${id}/complete`, {
            method: "PATCH"
        });
        grnToast(data.message || "GRN completed successfully");
        await loadGRNs();
    } catch (error) {
        grnToast(error.message, "error");
    }
}

async function cancelGRNRecord(id) {
    const result = await Swal.fire({
        title: "Cancel GRN?",
        text: "Only draft GRNs can be cancelled.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Yes, cancel",
        confirmButtonColor: "#DC525B"
    });

    if (!result.isConfirmed) return;

    try {
        const data = await grnApiRequest(`${GRN_API_URL}/${id}/cancel`, {
            method: "PATCH"
        });
        grnToast(data.message || "GRN cancelled");
        await loadGRNs();
    } catch (error) {
        grnToast(error.message, "error");
    }
}

/* Form data */

async function loadGRNFormData() {
    const [ordersData, suppliersData, branchesData, medicinesData, allGrnsData] =
        await Promise.all([
            grnApiRequest(GRN_PO_API_URL).catch(() => ({})),
            grnApiRequest(GRN_SUPPLIERS_API_URL).catch(() => ({})),
            grnApiRequest(GRN_BRANCHES_API_URL).catch(() => ({})),
            grnApiRequest(GRN_MEDICINES_API_URL).catch(() => ({})),
            grnApiRequest(GRN_API_URL).catch(() => ({}))
        ]);

    const allGrns = getGRNArray(allGrnsData, "grns");
    if (allGrns.length) {
        grnRecords = allGrns;
    }

    return {
        orders: getGRNArray(ordersData, "purchaseOrders"),
        suppliers: getGRNArray(suppliersData, "suppliers"),
        branches: getGRNArray(branchesData, "branches"),
        medicines: getGRNArray(medicinesData, "medicines"),
        allGrns
    };
}

async function getGRNPurchaseOrderDetails(id) {
    const data = await grnApiRequest(`${GRN_PO_API_URL}/${id}`);
    if (!data.purchaseOrder) {
        throw new Error("Purchase order details could not be loaded");
    }
    return data.purchaseOrder;
}

function buildCompletedQuantitiesFromGRNs(grnList, purchaseOrderId) {
    const targetPoId = String(purchaseOrderId);
    const quantities = {};

    (grnList || [])
        .filter(grn => grn.status === "completed" && grnGetId(grn.purchaseOrder) === targetPoId)
        .forEach(grn => {
            (grn.items || []).forEach(item => {
                const medicineId = grnGetId(item.medicine);
                quantities[medicineId] =
                    (quantities[medicineId] || 0) +
                    Number(item.receivedQuantity || 0);
            });
        });

    return quantities;
}

async function getGRNCompletedQuantities(purchaseOrderId) {
    if (Array.isArray(grnRecords) && grnRecords.length) {
        return buildCompletedQuantitiesFromGRNs(grnRecords, purchaseOrderId);
    }

    const data = await grnApiRequest(
        `${GRN_API_URL}?purchaseOrder=${encodeURIComponent(purchaseOrderId)}`
    );

    return buildCompletedQuantitiesFromGRNs(
        getGRNArray(data, "grns"),
        purchaseOrderId
    );
}

function getGRNMedicineOptions() {
    return grnFormData.medicines
        .filter(medicine => medicine.isActive !== false)
        .map(medicine => `
            <option value="${grnEscapeHTML(medicine._id)}">
                ${grnEscapeHTML(medicine.medicineName)}
                (${grnEscapeHTML(medicine.medicineCode)})
            </option>
        `).join("");
}

function getGRNRemainingQuantity(orderItem, order) {
    if (!orderItem || !order) return 0;

    const medicineId = grnGetId(orderItem.medicine);
    const completedQuantity = Number(grnCompletedQuantities[medicineId] || 0);

    if (order.status === "received") {
        return Math.max(0, Number(orderItem.receivedQuantity || 0) - completedQuantity);
    }

    return Math.max(0, Number(orderItem.quantity || 0) - Number(orderItem.receivedQuantity || 0));
}

function getAvailableGRNPurchaseOrders(orders, allGrns = []) {
    const availableOrders = [];

    const eligibleOrders = orders.filter(order =>
        ["ordered", "partially_received", "received"].includes(order.status)
    );

    eligibleOrders.forEach(order => {
        const quantities = buildCompletedQuantitiesFromGRNs(allGrns, order._id);

        const hasRemainingQuantity = (order.items || []).some(item => {
            const medicineId = grnGetId(item.medicine);
            const completedQuantity = Number(quantities[medicineId] || 0);

            const remaining = order.status === "received"
                ? Math.max(0, Number(item.receivedQuantity || 0) - completedQuantity)
                : Math.max(0, Number(item.quantity || 0) - Number(item.receivedQuantity || 0));

            return remaining > 0;
        });

        if (hasRemainingQuantity) {
            availableOrders.push(order);
        }
    });

    return availableOrders;
}

function getGRNOrderItem(order, medicineId) {
    if (!order || !medicineId) return null;
    return (order.items || []).find(item => grnGetId(item.medicine) === medicineId) || null;
}

function createGRNOrderItemData(orderItem, order) {
    const medicine = orderItem.medicine || {};
    const remainingQuantity = getGRNRemainingQuantity(orderItem, order);

    return {
        medicine: grnGetId(orderItem.medicine),
        batchNumber: "",
        orderedQuantity: Number(orderItem.quantity || 0),
        remainingQuantity,
        receivedQuantity: remainingQuantity,
        freeQuantity: 0,
        manufacturingDate: "",
        expiryDate: "",
        purchasePrice: Number(orderItem.unitCost || 0),
        sellingPrice: Number(medicine.sellingPrice || 0),
        isPurchaseOrderItem: true
    };
}

function clearGRNItemRows() {
    document.getElementById("grnItemsContainer").innerHTML = "";
}

/* Supplier and branch selection */

function setGRNPOFields(order) {
    const supplierSelect = document.getElementById("grnFormSupplier");
    const branchSelect = document.getElementById("grnFormBranch");

    const supplierId = grnGetId(order.supplier);
    const branchId = grnGetId(order.branch);

    const supplierName =
        typeof order.supplier === "object"
            ? order.supplier?.supplierName
            : grnFormData.suppliers.find(supplier => supplier._id === supplierId)?.supplierName;

    const branchName =
        typeof order.branch === "object"
            ? order.branch?.branchName
            : grnFormData.branches.find(branch => branch._id === branchId)?.branchName;

    ensureGRNSelectOption(supplierSelect, supplierId, supplierName || "Purchase Order Supplier");
    ensureGRNSelectOption(branchSelect, branchId, branchName || "Purchase Order Branch");

    setGRNSelectDisabled(supplierSelect, true);
    setGRNSelectDisabled(branchSelect, true);
}

function enableGRNDirectFields() {
    const supplierSelect = document.getElementById("grnFormSupplier");
    const branchSelect = document.getElementById("grnFormBranch");

    setGRNSelectDisabled(supplierSelect, false);
    setGRNSelectValue(supplierSelect, "");

    if (isGRNBranchUser()) {
        applyGRNAssignedBranch();
    } else {
        setGRNSelectDisabled(branchSelect, false);
        setGRNSelectValue(branchSelect, "");
    }
}

function applyGRNAssignedBranch() {
    const branchSelect = document.getElementById("grnFormBranch");
    const assignedBranchId = getGRNAssignedBranchId();

    if (!assignedBranchId) {
        setGRNSelectValue(branchSelect, "");
        setGRNSelectDisabled(branchSelect, true);
        setGRNFormMessage(
            "Your user account does not have an assigned branch. Please contact the administrator.",
            "danger"
        );
        return false;
    }

    const assignedBranch = grnFormData.branches.find(
        branch => String(branch._id) === assignedBranchId
    );

    if (!assignedBranch) {
        setGRNSelectValue(branchSelect, "");
        setGRNSelectDisabled(branchSelect, true);
        setGRNFormMessage(
            "Your assigned branch could not be found in the branch records. Please contact the administrator.",
            "danger"
        );
        return false;
    }

    ensureGRNSelectOption(
        branchSelect,
        assignedBranchId,
        assignedBranch.branchName || assignedBranch.name
    );
    setGRNSelectDisabled(branchSelect, true);
    return true;
}

function updateGRNItemMode(isPurchaseOrder) {
    const addButton = document.getElementById("addGRNItemBtn");
    if (!addButton) return;
    addButton.style.display = isPurchaseOrder ? "none" : "inline-block";
}

function setGRNFormMessage(message = "", type = "info") {
    const messageBox = document.getElementById("grnFormMessage");
    if (!messageBox) return;

    messageBox.className = message ? `alert alert-${type} py-2 mt-2` : "";
    messageBox.textContent = message;
    messageBox.style.display = message ? "block" : "none";
}

function showGRNDuplicateMessage() {
    Swal.showValidationMessage(
        "This medicine has already been added. Please select a different medicine."
    );
}

function getGRNSelectedMedicineIds(excludedRow = null) {
    return [...document.querySelectorAll(".grn-item-form-row")]
        .filter(row => row !== excludedRow)
        .map(row =>
            row.querySelector(".grnItemMedicineHidden")?.value ||
            row.querySelector(".grnItemMedicine")?.value ||
            ""
        )
        .filter(Boolean);
}

function isGRNMedicineAlreadyAdded(medicineId, currentRow = null) {
    if (!medicineId) return false;
    return getGRNSelectedMedicineIds(currentRow).includes(medicineId);
}

/* Purchase order items */

function renderGRNPurchaseOrderItems(order) {
    const container = document.getElementById("grnItemsContainer");
    clearGRNItemRows();

    const availableItems = (order.items || []).filter(item =>
        getGRNRemainingQuantity(item, order) > 0
    );

    if (!availableItems.length) {
        container.innerHTML = `
            <div class="alert alert-info">
                No remaining received quantities are available for this purchase order.
            </div>
        `;
        return;
    }

    availableItems.forEach(orderItem => {
        addGRNItemRow(createGRNOrderItemData(orderItem, order), "", true);
    });
}

async function handleGRNPOChange() {
    const poSelect = document.getElementById("grnFormPO");
    const poId = poSelect.value;

    clearGRNItemRows();
    setGRNFormMessage("");

    if (!poId) {
        enableGRNDirectFields();
        updateGRNItemMode(false);
        addGRNItemRow({}, getGRNMedicineOptions());
        return;
    }

    try {
        const order = await getGRNPurchaseOrderDetails(poId);

        if (!["ordered", "partially_received", "received"].includes(order.status)) {
            throw new Error("This purchase order is not available for GRN creation");
        }

        grnCompletedQuantities = await getGRNCompletedQuantities(poId);

        const hasRemainingItems = (order.items || []).some(item =>
            getGRNRemainingQuantity(item, order) > 0
        );

        if (!hasRemainingItems) {
            throw new Error("This purchase order has no remaining quantities for GRN.");
        }

        setGRNPOFields(order);
        updateGRNItemMode(true);
        renderGRNPurchaseOrderItems(order);

        setGRNFormMessage(
            "Purchase order loaded. Received quantity is pre-filled. Enter the batch number and batch dates below.",
            "success"
        );
    } catch (error) {
        setGRNSelectValue(poSelect, "");
        enableGRNDirectFields();
        updateGRNItemMode(false);
        addGRNItemRow({}, getGRNMedicineOptions());
        setGRNFormMessage(error.message, "danger");
    }
}

/* Open GRN modal */

async function openGRNModal(id = null) {
    try {
        const [, formData] = await Promise.all([
            loadGRNCurrentUser(),
            loadGRNFormData()
        ]);

        grnFormData = formData;

        const isEdit = Boolean(id);
        let grn = null;
        let selectedOrderDetails = null;

        grnCompletedQuantities = {};

        if (isEdit) {
            const data = await grnApiRequest(`${GRN_API_URL}/${id}`);
            grn = data.grn || data.data || data;

            if (!grn || (grn.status && grn.status !== "draft")) {
                throw new Error("Only draft GRNs can be edited");
            }

            if (grn.purchaseOrder) {
                const purchaseOrderId = grnGetId(grn.purchaseOrder);
                selectedOrderDetails =
                    await getGRNPurchaseOrderDetails(purchaseOrderId).catch(() => null);

                if (selectedOrderDetails) {
                    grnCompletedQuantities =
                        await getGRNCompletedQuantities(purchaseOrderId).catch(() => ({}));
                }
            }
        }

        const availableOrders = getAvailableGRNPurchaseOrders(
            grnFormData.orders,
            grnFormData.allGrns
        );

        if (
            selectedOrderDetails &&
            !availableOrders.some(order => String(order._id) === grnGetId(selectedOrderDetails))
        ) {
            availableOrders.push(selectedOrderDetails);
        }

        const orderOptions = availableOrders.map(order => `
            <option value="${grnEscapeHTML(order._id)}"
                ${grnGetId(grn?.purchaseOrder) === String(order._id) ? "selected" : ""}>
                ${grnEscapeHTML(order.poNumber)}
                (${grnEscapeHTML(order.status)})
            </option>
        `).join("");

        const supplierOptions = grnFormData.suppliers
            .filter(supplier => supplier.isActive !== false)
            .map(supplier => {
                const label = supplier.supplierName || supplier.name || "Supplier";
                return `
                    <option value="${grnEscapeHTML(supplier._id)}"
                        ${grnGetId(grn?.supplier) === String(supplier._id) ? "selected" : ""}>
                        ${grnEscapeHTML(label)}
                    </option>
                `;
            }).join("");

        const branchOptions = grnFormData.branches
            .filter(branch => branch.isActive !== false)
            .map(branch => {
                const label = branch.branchName || branch.name || "Branch";
                return `
                    <option value="${grnEscapeHTML(branch._id)}"
                        ${grnGetId(grn?.branch) === String(branch._id) ? "selected" : ""}>
                        ${grnEscapeHTML(label)}
                    </option>
                `;
            }).join("");

        const medicineOptions = getGRNMedicineOptions();
        const today = getGRNLocalDate();

        const initialItems = grn?.items?.length
            ? grn.items.map(item => {
                const medicineId = grnGetId(item.medicine);
                const orderItem = getGRNOrderItem(selectedOrderDetails, medicineId);

                return {
                    medicine: medicineId,
                    batchNumber: item.batchNumber,
                    orderedQuantity: orderItem?.quantity ?? item.orderedQuantity ?? 0,
                    remainingQuantity: orderItem
                        ? getGRNRemainingQuantity(orderItem, selectedOrderDetails) +
                          Number(item.receivedQuantity || 0)
                        : null,
                    receivedQuantity: item.receivedQuantity,
                    freeQuantity: item.freeQuantity,
                    manufacturingDate: item.manufacturingDate
                        ? String(item.manufacturingDate).slice(0, 10)
                        : "",
                    expiryDate: item.expiryDate
                        ? String(item.expiryDate).slice(0, 10)
                        : "",
                    purchasePrice: item.purchasePrice,
                    sellingPrice: item.sellingPrice,
                    isPurchaseOrderItem: Boolean(selectedOrderDetails)
                };
            })
            : [{}];

        const formHTML = `
            <div class="text-start">

                <div class="grn-ocr-panel mb-3">
                    <div class="d-flex align-items-center gap-2 mb-2">
                        <div class="grn-ocr-icon">
                            <i class="fa-solid fa-camera"></i>
                        </div>
                        <div>
                            <strong>OCR Document Scanner</strong>
                            <div class="small text-muted">
                                Scan a medicine label or supplier invoice to auto-fill GRN fields
                            </div>
                        </div>
                    </div>

                    <input
                        type="file"
                        id="grnOCRFile"
                        class="form-control"
                        accept="application/pdf,.pdf,image/png,image/jpeg,image/webp"
                    >

                    <div class="small text-muted mt-2" id="grnOCRStatus">
                        Upload a PDF or image to fill Supplier, Branch, Medicine, Batch, Qty, Prices, and Dates automatically.
                    </div>

                    <div id="grnOCRPreview" class="grn-ocr-preview mt-2"
                        style="display:none"></div>
                </div>

                <div class="row g-3">
                    <div class="col-md-6">
                        <label class="form-label">Purchase Order (Optional)</label>
                        <select id="grnFormPO" class="form-select">
                            <option value="">Direct GRN</option>
                            ${orderOptions}
                        </select>
                    </div>

                    <div class="col-md-6">
                        <label class="form-label">Received Date *</label>
                        <input type="date" id="grnFormDate"
                            class="form-control"
                            max="${today}"
                            value="${grn?.receivedDate ? String(grn.receivedDate).slice(0, 10) : today}">
                    </div>

                    <div class="col-md-6">
                        <label class="form-label">Supplier *</label>
                        <select id="grnFormSupplier" class="form-select">
                            <option value="">Select Supplier</option>
                            ${supplierOptions}
                        </select>
                    </div>

                    <div class="col-md-6">
                        <label class="form-label">Branch *</label>
                        <select id="grnFormBranch" class="form-select">
                            <option value="">Select Branch</option>
                            ${branchOptions}
                        </select>
                    </div>
                </div>

                <div id="grnFormMessage" class="alert alert-info py-2 mt-2"
                    style="display:none"></div>

                <hr>

                <h6 class="fw-bold">Received Medicines</h6>

                <div id="grnItemsContainer"></div>

                <button type="button" class="btn btn-sm btn-outline-primary mt-2"
                    id="addGRNItemBtn">
                    <i class="fa-solid fa-plus"></i> Add Medicine
                </button>

                <div class="mt-3">
                    <label class="form-label">Notes</label>
                    <textarea id="grnFormNotes" class="form-control"
                        rows="2">${grnEscapeHTML(grn?.notes || "")}</textarea>
                </div>
            </div>
        `;

        const url = isEdit ? `${GRN_API_URL}/${id}` : GRN_API_URL;

        const result = await Swal.fire({
            title: isEdit ? "Edit GRN Draft" : "Create Goods Received Note",
            width: 1050,
            html: formHTML,
            showCancelButton: true,
            confirmButtonText: isEdit ? "Update Draft" : "Save Draft",
            cancelButtonText: "Cancel",
            confirmButtonColor: "#142B46",
            focusConfirm: false,
            allowOutsideClick: false,

            didOpen: () => {
                grnModalOpen = true;

                initialItems.forEach(item => {
                    addGRNItemRow(item, medicineOptions, Boolean(selectedOrderDetails));
                });

                initializeGRNSearchableDropdowns();

                if (selectedOrderDetails) {
                    setGRNPOFields(selectedOrderDetails);
                    updateGRNItemMode(true);
                } else {
                    updateGRNItemMode(false);
                    if (isGRNBranchUser()) {
                        applyGRNAssignedBranch();
                    }
                }

                document.getElementById("addGRNItemBtn")
                    .addEventListener("click", () => addGRNItemRow({}, medicineOptions));

                document.getElementById("grnFormPO")
                    .addEventListener("change", handleGRNPOChange);

                document.getElementById("grnFormBranch")
                    .addEventListener("change", refreshGRNBatchSuggestions);

                document.getElementById("grnOCRFile")
                    .addEventListener("change", handleGRNOCRUpload);

                document.querySelectorAll(".grnItemManufacturing")
                    .forEach(input => (input.max = today));

                document.querySelectorAll(".grnItemExpiry")
                    .forEach(input => (input.min = today));

                refreshGRNBatchSuggestions();
            },

            willClose: () => {
                grnModalOpen = false;
            },

            preConfirm: async () => {
                const payload = collectGRNFormData();
                if (!payload) return false;

                try {
                    return await grnApiRequest(url, {
                        method: isEdit ? "PUT" : "POST",
                        body: JSON.stringify(payload)
                    });
                } catch (error) {
                    Swal.showValidationMessage(
                        error.message || "Unable to save the GRN draft."
                    );
                    return false;
                }
            }
        });

        grnModalOpen = false;

        if (!result.isConfirmed) return;

        const savedRecord =
            result.value?.grn ||
            result.value?.data ||
            (result.value?._id ? result.value : null);

        const searchInput = document.getElementById("grnSearch");
        const statusFilter = document.getElementById("grnStatusFilter");
        if (searchInput) searchInput.value = "";
        if (statusFilter) statusFilter.value = "";

        await loadGRNs(savedRecord);

        grnToast(
            result.value?.message || "GRN draft saved successfully",
            "success"
        );
    } catch (error) {
        grnModalOpen = false;
        grnToast(error.message, "error");
    }
}

/* Medicine item rows */

function addGRNItemRow(item = {}, medicineOptions = "", isPurchaseOrderItem = false) {
    const container = document.getElementById("grnItemsContainer");
    const row = document.createElement("div");

    const medicineId = grnGetId(item.medicine);
    const orderedQuantity = item.orderedQuantity ?? "";
    const remainingQuantity = item.remainingQuantity;
    const isPOItem = isPurchaseOrderItem || item.isPurchaseOrderItem;
    const today = getGRNLocalDate();

    const medicineSelect = isPOItem
        ? `
            <select class="form-select grnItemMedicine" disabled>
                <option value="${grnEscapeHTML(medicineId)}" selected>
                    ${grnEscapeHTML(
            grnFormData.medicines.find(
                medicine => String(medicine._id) === medicineId
            )?.medicineName || "Selected Medicine"
        )}
                </option>
            </select>

            <input type="hidden" class="grnItemMedicineHidden"
                value="${grnEscapeHTML(medicineId)}">
        `
        : `
            <select class="form-select grnItemMedicine">
                <option value="">Select Medicine</option>
                ${medicineOptions}
            </select>
        `;

    row.className = "grn-item-form-row border rounded p-3 mb-3";
    row.dataset.remainingQuantity =
        remainingQuantity === null || remainingQuantity === undefined
            ? ""
            : String(remainingQuantity);

    row.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-2">
            <strong class="small">Medicine Item</strong>
            <button type="button" class="btn btn-sm btn-outline-danger removeGRNItem">
                <i class="fa-solid fa-trash"></i>
            </button>
        </div>

        ${isPOItem ? `
            <div class="row g-2 mb-3">
                <div class="col-md-6">
                    <div class="bg-light rounded p-2">
                        <small class="text-muted">Ordered Quantity</small>
                        <div class="fw-bold">${orderedQuantity}</div>
                    </div>
                </div>
                <div class="col-md-6">
                    <div class="bg-light rounded p-2">
                        <small class="text-muted">Remaining GRN Quantity</small>
                        <div class="fw-bold text-primary">${remainingQuantity}</div>
                    </div>
                </div>
            </div>
        ` : ""}

        <div class="row g-2">
            <div class="col-md-6">
                <label class="form-label small">Medicine *</label>
                ${medicineSelect}
            </div>

            <div class="col-md-6">
                <label class="form-label small">Batch Number *</label>
                <input class="form-control grnItemBatch"
                    value="${grnEscapeHTML(item.batchNumber || "")}">
            </div>

            <div class="col-md-3">
                <label class="form-label small">Received Qty *</label>
                <input type="number" min="1"
                    class="form-control grnItemReceived"
                    value="${item.receivedQuantity ?? ""}">
            </div>

            <div class="col-md-3">
                <label class="form-label small">Free Qty</label>
                <input type="number" min="0"
                    class="form-control grnItemFree"
                    value="${item.freeQuantity ?? 0}"
                    placeholder="0">
            </div>

            <div class="col-md-3">
                <label class="form-label small">Purchase Price *</label>
                <input type="number" min="0" step="0.01"
                    class="form-control grnItemPurchase"
                    value="${item.purchasePrice ?? ""}"
                    ${isPOItem ? "readonly" : ""}>
            </div>

            <div class="col-md-3">
                <label class="form-label small">Selling Price *</label>
                <input type="number" min="0" step="0.01"
                    class="form-control grnItemSelling"
                    value="${item.sellingPrice ?? ""}">
            </div>

            <div class="col-md-6">
                <label class="form-label small">Manufacturing Date</label>
                <input type="date"
                    max="${today}"
                    class="form-control grnItemManufacturing"
                    value="${item.manufacturingDate || ""}">
            </div>

            <div class="col-md-6">
                <label class="form-label small">Expiry Date *</label>
                <input type="date"
                    min="${today}"
                    class="form-control grnItemExpiry"
                    value="${item.expiryDate || ""}">
            </div>
        </div>
    `;

    if (!isPOItem) {
        const select = row.querySelector(".grnItemMedicine");
        select.value = medicineId;

        select.addEventListener("change", () => {
            const selectedId = select.value;
            if (selectedId && isGRNMedicineAlreadyAdded(selectedId, row)) {
                select.value = "";
                showGRNDuplicateMessage();
                return;
            }
            Swal.resetValidationMessage();
            autoSuggestGRNBatchNumber(row);
        });
    }

    const batchInput = row.querySelector(".grnItemBatch");
    batchInput.addEventListener("input", () => {
        const previousSuggestion = batchInput.dataset.autoSuggested || "";
        if (batchInput.value.trim() !== previousSuggestion) {
            batchInput.dataset.manual = "true";
        }
    });

    row.querySelector(".removeGRNItem").addEventListener("click", () => {
        if (container.querySelectorAll(".grn-item-form-row").length === 1) {
            setGRNFormMessage("At least one medicine item is required.", "warning");
            return;
        }
        row.remove();
        Swal.resetValidationMessage();
    });

    container.appendChild(row);

    if (!isPOItem) {
        const select = row.querySelector(".grnItemMedicine");
        if (typeof TomSelect !== "undefined") {
            const ts = new TomSelect(select, {
                create: false,
                allowEmptyOption: true,
                placeholder: "Search medicine by name or code",
                searchField: ["text"],
                maxOptions: 100,
                closeAfterSelect: true,
                onChange: function (value) {
                    if (value && isGRNMedicineAlreadyAdded(value, row)) {
                        this.clear(true);
                        showGRNDuplicateMessage();
                        return;
                    }
                    Swal.resetValidationMessage();
                    autoSuggestGRNBatchNumber(row);
                }
            });

            if (medicineId) {
                ts.setValue(String(medicineId), true);
            }
        }
    }

    autoSuggestGRNBatchNumber(row);
}

/* Date validation */

function validateGRNItemDates(items, receivedDate) {
    const today = getGRNLocalDate();

    if (!receivedDate) return "Please select the received date.";
    if (receivedDate > today) return "Received date cannot be in the future.";

    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const itemNumber = i + 1;

        if (!item.expiryDate) {
            return `Please select an expiry date for medicine item ${itemNumber}.`;
        }
        if (item.expiryDate < today) {
            return `Expiry date for medicine item ${itemNumber} cannot be in the past.`;
        }
        if (item.expiryDate <= receivedDate) {
            return `Expiry date for medicine item ${itemNumber} must be after the received date.`;
        }

        if (item.manufacturingDate) {
            if (item.manufacturingDate > today) {
                return `Manufacturing date for medicine item ${itemNumber} cannot be in the future.`;
            }
            if (item.manufacturingDate > receivedDate) {
                return `Manufacturing date for medicine item ${itemNumber} cannot be after the received date.`;
            }
            if (item.expiryDate <= item.manufacturingDate) {
                return `Expiry date must be later than manufacturing date for medicine item ${itemNumber}.`;
            }
        }
    }

    return "";
}

/* Collect form data */

function collectGRNFormData() {
    const purchaseOrder = document.getElementById("grnFormPO").value;
    const supplier = document.getElementById("grnFormSupplier").value.trim();
    const branch = document.getElementById("grnFormBranch").value.trim();
    const receivedDate = document.getElementById("grnFormDate").value;
    const notes = document.getElementById("grnFormNotes").value.trim();

    if (!supplier) {
        Swal.showValidationMessage("Please select a supplier.");
        return false;
    }
    if (!branch) {
        Swal.showValidationMessage("Please select a branch.");
        return false;
    }
    if (!receivedDate) {
        Swal.showValidationMessage("Please select the received date.");
        return false;
    }
    if (receivedDate > getGRNLocalDate()) {
        Swal.showValidationMessage("Received date cannot be in the future.");
        return false;
    }

    if (isGRNBranchUser()) {
        const assignedBranchId = getGRNAssignedBranchId();
        if (!assignedBranchId || branch !== assignedBranchId) {
            Swal.showValidationMessage("You can only create a GRN for your assigned branch.");
            return false;
        }
    }

    const rows = [...document.querySelectorAll(".grn-item-form-row")];
    if (!rows.length) {
        Swal.showValidationMessage("At least one medicine item is required.");
        return false;
    }

    const items = rows.map(row => ({
        medicine:
            row.querySelector(".grnItemMedicineHidden")?.value ||
            row.querySelector(".grnItemMedicine")?.value,
        batchNumber: row.querySelector(".grnItemBatch").value.trim(),
        receivedQuantity: Number(row.querySelector(".grnItemReceived").value),
        freeQuantity: Number(row.querySelector(".grnItemFree").value || 0),
        manufacturingDate: row.querySelector(".grnItemManufacturing").value || null,
        expiryDate: row.querySelector(".grnItemExpiry").value,
        purchasePrice: Number(row.querySelector(".grnItemPurchase").value),
        sellingPrice: Number(row.querySelector(".grnItemSelling").value)
    }));

    const medicineIds = items.map(item => item.medicine);
    if (medicineIds.some(id => !id)) {
        Swal.showValidationMessage("Please select a medicine for every item.");
        return false;
    }

    if (new Set(medicineIds).size !== medicineIds.length) {
        Swal.showValidationMessage(
            "Duplicate medicine found. Each medicine can only be added once to a GRN."
        );
        return false;
    }

    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const label = `medicine item ${i + 1}`;
        let fieldError = "";

        if (!item.batchNumber) {
            fieldError = `Please enter the batch number for ${label}.`;
        } else if (!Number.isInteger(item.receivedQuantity) || item.receivedQuantity < 1) {
            fieldError = `Received quantity for ${label} must be a whole number of at least 1.`;
        } else if (!Number.isInteger(item.freeQuantity) || item.freeQuantity < 0) {
            fieldError = `Free quantity for ${label} must be a whole number (0 or more).`;
        } else if (
            !Number.isFinite(item.purchasePrice) ||
            item.purchasePrice < 0 ||
            !rows[i].querySelector(".grnItemPurchase").value
        ) {
            fieldError = `Please enter the purchase price for ${label}.`;
        } else if (
            !Number.isFinite(item.sellingPrice) ||
            item.sellingPrice < 0 ||
            !rows[i].querySelector(".grnItemSelling").value
        ) {
            fieldError = `Please enter the selling price for ${label}.`;
        } else if (!item.expiryDate) {
            fieldError = `Please select an expiry date for ${label}.`;
        }

        if (fieldError) {
            Swal.showValidationMessage(fieldError);
            return false;
        }

        if (purchaseOrder) {
            const remaining = Number(rows[i].dataset.remainingQuantity);
            if (!Number.isFinite(remaining) || item.receivedQuantity > remaining) {
                Swal.showValidationMessage(
                    `Received quantity for item ${i + 1} cannot exceed the remaining GRN quantity (${remaining || 0}).`
                );
                return false;
            }
        }
    }

    const dateError = validateGRNItemDates(items, receivedDate);
    if (dateError) {
        Swal.showValidationMessage(dateError);
        return false;
    }

    const selectedOrder = grnFormData.orders.find(
        order => String(order._id) === purchaseOrder
    );

    if (selectedOrder) {
        const orderSupplier = grnGetId(selectedOrder.supplier);
        const orderBranch = grnGetId(selectedOrder.branch);

        if (orderSupplier !== supplier || orderBranch !== branch) {
            Swal.showValidationMessage(
                "Supplier and branch must match the selected purchase order."
            );
            return false;
        }
    }

    return {
        purchaseOrder: purchaseOrder || null,
        supplier,
        branch,
        receivedDate,
        items,
        notes
    };
}

/* OCR date, entity, and invoice helpers */

const GRN_OCR_EXPIRY_LABELS = [
    "EXP\\.?\\s*DATE",
    "EXPIRY\\s*DATE",
    "EXPIRATION\\s*DATE",
    "EXPIRY",
    "EXP"
];

const GRN_OCR_MFG_LABELS = [
    "MFG\\.?\\s*DATE",
    "MFD\\.?\\s*DATE",
    "MANUFACTURING\\s*DATE",
    "MFG",
    "MFD"
];

const GRN_OCR_BATCH_LABELS = [
    "\\bBATCH\\s*(?:NO|NUMBER|#)?\\.?",
    "\\bLOT\\s*(?:NO|NUMBER|#)?\\.?"
];

function normalizeGRNOCRDate(value, dateType = "expiry") {
    if (!value) return "";

    const clean = String(value).trim().replace(/\./g, "/");
    let year, month, day;
    let match = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);

    if (match) {
        year = Number(match[1]);
        month = Number(match[2]);
        day = Number(match[3]);
    } else {
        match = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
        if (match) {
            day = Number(match[1]);
            month = Number(match[2]);
            year = Number(match[3]);
            if (year < 100) year += year >= 70 ? 1900 : 2000;
        } else {
            match = clean.match(/^(\d{1,2})[-/](\d{4})$/);
            if (!match) {
                match = clean.match(/^(\d{1,2})[-/](\d{2})$/);
                if (!match) return "";
                month = Number(match[1]);
                year = 2000 + Number(match[2]);
            } else {
                month = Number(match[1]);
                year = Number(match[2]);
            }

            if (month < 1 || month > 12) return "";
            day = dateType === "manufacturing" ? 1 : new Date(year, month, 0).getDate();
        }
    }

    if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return "";

    const date = new Date(year, month - 1, day);
    if (
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    ) {
        return "";
    }

    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function extractGRNOCRDate(text, labels, dateType = "expiry") {
    const datePattern =
        "(\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{2,4}|\\d{1,2}[-/.]\\d{4}|\\d{1,2}[-/.]\\d{2}(?!\\d))";

    const match = String(text).match(
        new RegExp(`(?:${labels.join("|")})\\s*[:#-]?\\s*${datePattern}`, "i")
    );

    return match ? normalizeGRNOCRDate(match[1], dateType) : "";
}

function extractGRNOCRInvoiceDate(text) {
    const labelled = extractGRNOCRDate(
        text,
        ["INVOICE\\s*DATE", "INV\\.?\\s*DATE", "BILL\\s*DATE", "RECEIVED\\s*DATE", "DELIVERY\\s*DATE"],
        "manufacturing"
    );
    if (labelled) return labelled;

    const lines = String(text || "").split(/\r?\n/);
    for (const line of lines) {
        if (/exp|mfg|mfd|manufactur/i.test(line)) continue;
        const found = extractGRNOCRDate(line, ["\\bDATE"], "manufacturing");
        if (found) return found;
    }
    return "";
}

function extractGRNOCRValue(text, labels) {
    const regex = new RegExp(
        `(?:${labels.join("|")})\\s*[:#-]?\\s*([A-Z0-9][A-Z0-9./_-]{1,30})`,
        "ig"
    );
    const ignored = /^(EXP|EXPIRY|MFG|MFD|QTY|DATE|NO|NUMBER|PRICE|RATE|BATCH|LOT|FREE)$/i;

    for (const match of String(text).matchAll(regex)) {
        const value = match[1].replace(/[.,;:]+$/, "").trim();
        if (value && !ignored.test(value)) return value;
    }
    return "";
}

function extractGRNOCRNumber(text, labels) {
    const match = String(text).match(
        new RegExp(
            `(?:${labels.join("|")})\\s*[:#-]?\\s*(?:LKR|RS\\.?|USD)?\\s*([0-9]+(?:[,.][0-9]{1,2})?)`,
            "i"
        )
    );
    if (!match) return "";
    const value = Number(match[1].replace(/,/g, ""));
    return Number.isFinite(value) ? value : "";
}

function normalizeGRNOCRText(value) {
    return String(value || "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function detectGRNMedicineFromOCRLine(line) {
    if (!grnFormData?.medicines) return null;

    const normalizedLine = normalizeGRNOCRText(line);
    const paddedLine = ` ${normalizedLine} `;
    const squashedLine = normalizedLine.replace(/\s+/g, "");

    return grnFormData.medicines
        .filter(medicine => medicine.isActive !== false)
        .sort((a, b) =>
            Math.max(
                String(b.medicineName || "").length,
                String(b.medicineCode || "").length
            ) -
            Math.max(
                String(a.medicineName || "").length,
                String(a.medicineCode || "").length
            )
        )
        .find(medicine => {
            const name = normalizeGRNOCRText(medicine.medicineName);
            const code = normalizeGRNOCRText(medicine.medicineCode);
            const squashedName = name.replace(/\s+/g, "");

            return (
                (name.length > 2 && paddedLine.includes(` ${name} `)) ||
                (code.length > 2 && paddedLine.includes(` ${code} `)) ||
                (squashedName.length >= 6 && squashedLine.includes(squashedName))
            );
        }) || null;
}

function cleanGRNOCRLineForNumbers(line) {
    return String(line || "")
        .replace(/^\s*\d{1,3}[.)]?\s+(?=[A-Za-z])/, " ")
        .replace(
            /\b(?:BATCH|LOT)\s*(?:NO|NUMBER|#)?\.?\s*[:#-]?\s*[A-Z0-9][A-Z0-9./_-]*/ig,
            " "
        )
        .replace(/\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/g, " ")
        .replace(/\b\d{1,2}[-/]\d{2,4}\b/g, " ")
        .replace(/\d+(?:\.\d+)?\s*(?:mg|mcg|kg|g|ml|l|iu)\b/ig, " ")
        .replace(/\d+(?:\.\d+)?\s*%/g, " ");
}

function getGRNOCRLineNumbers(line, medicine) {
    let remainder = String(line || "");

    [medicine?.medicineName, medicine?.medicineCode]
        .filter(Boolean)
        .forEach(value => {
            const escaped = String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            remainder = remainder.replace(new RegExp(escaped, "ig"), " ");
        });

    remainder = cleanGRNOCRLineForNumbers(remainder);

    const tokens = remainder.match(/(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,4})?/g) || [];
    return tokens
        .map(token => Number(token.replace(/,/g, "")))
        .filter(Number.isFinite);
}

function parseGRNOCRInvoiceItems(text) {
    const lines = String(text || "")
        .split(/\r?\n/)
        .map(line => line.replace(/\s+/g, " ").trim())
        .filter(Boolean);

    const matches = [];
    const seen = new Set();

    lines.forEach((line, index) => {
        const medicine = detectGRNMedicineFromOCRLine(line);
        if (!medicine || seen.has(String(medicine._id))) return;

        const relatedLines = [line];
        for (let offset = 1; offset <= 2; offset++) {
            const nextLine = lines[index + offset];
            if (!nextLine) break;
            if (detectGRNMedicineFromOCRLine(nextLine)) break;
            relatedLines.push(nextLine);
        }

        const combinedText = relatedLines.join(" ");

        let quantity = extractGRNOCRNumber(
            combinedText,
            ["RECEIVED\\s*QTY", "REC\\s*QTY", "\\bQTY", "\\bQUANTITY", "\\bPCS", "\\bUNITS"]
        );

        const freeQtyExtracted = extractGRNOCRNumber(
            combinedText,
            ["FREE\\s*QTY", "FREE", "\\bFOC\\b", "\\bBONUS\\b"]
        );

        let purchasePrice = extractGRNOCRNumber(
            combinedText,
            ["PURCHASE\\s*PRICE", "UNIT\\s*PRICE", "\\bRATE", "\\bCOST"]
        );

        const sellingPriceExtracted = extractGRNOCRNumber(
            combinedText,
            ["SELLING\\s*PRICE", "SELL\\s*PRICE", "RETAIL\\s*PRICE", "\\bMRP\\b"]
        );

        const batchNumber = extractGRNOCRValue(combinedText, GRN_OCR_BATCH_LABELS);
        const manufacturingDate = extractGRNOCRDate(combinedText, GRN_OCR_MFG_LABELS, "manufacturing");
        const expiryDate = extractGRNOCRDate(combinedText, GRN_OCR_EXPIRY_LABELS, "expiry");

        const numbers = relatedLines.flatMap(currentLine =>
            getGRNOCRLineNumbers(currentLine, medicine)
        );

        if (quantity === "") {
            const possibleQuantity = numbers.find(
                number => Number.isInteger(number) && number > 0 && number < 100000
            );
            if (possibleQuantity !== undefined) quantity = possibleQuantity;
        }

        if (purchasePrice === "") {
            const possiblePrice = numbers.find(
                number => number > 0 && !Number.isInteger(number)
            );
            if (possiblePrice !== undefined) purchasePrice = possiblePrice;
        }

        const masterSellingPrice = Number(
            medicine.sellingPrice ?? medicine.retailPrice ?? medicine.price ?? medicine.mrp ?? 0
        );

        const finalSellingPrice = sellingPriceExtracted !== ""
            ? sellingPriceExtracted
            : (masterSellingPrice > 0 ? masterSellingPrice : "");

        matches.push({
            medicine,
            batchNumber,
            manufacturingDate,
            expiryDate,
            quantity,
            freeQuantity: freeQtyExtracted !== "" ? Math.floor(freeQtyExtracted) : 0,
            purchasePrice,
            sellingPrice: finalSellingPrice
        });

        seen.add(String(medicine._id));
    });

    return matches;
}

const GENERIC_ENTITY_WORDS = new Set([
    "pvt", "ltd", "limited", "co", "company", "corp", "corporation",
    "inc", "plc", "pharmaceuticals", "pharma", "suppliers", "supplier",
    "distributors", "distributor", "trading", "enterprises", "enterprise",
    "branch", "center", "centre", "medical", "pharmacy", "stores", "store"
]);

function matchGRNEntityByText(list = [], nameKeys = [], codeKeys = [], normalizedText = "", squashedText = "") {
    const padded = ` ${normalizedText} `;
    const lineTokens = normalizedText.split(" ").filter(Boolean);

    const candidates = list
        .filter(item => item.isActive !== false)
        .map(item => {
            let score = 0;

            for (const key of codeKeys) {
                const code = normalizeGRNOCRText(item[key]);
                if (code.length >= 2 && padded.includes(` ${code} `)) {
                    score = Math.max(score, 100 + code.length);
                }
            }

            for (const key of nameKeys) {
                const norm = normalizeGRNOCRText(item[key]);
                if (!norm) continue;

                const sq = norm.replace(/\s+/g, "");

                if (norm.length > 2 && padded.includes(` ${norm} `)) {
                    score = Math.max(score, 80 + norm.length);
                } else if (sq.length >= 5 && squashedText.includes(sq)) {
                    score = Math.max(score, 60 + sq.length);
                } else {
                    const words = norm
                        .split(" ")
                        .filter(w => w.length >= 3 && !GENERIC_ENTITY_WORDS.has(w));

                    if (words.length) {
                        const matchedWords = words.filter(w =>
                            padded.includes(` ${w} `) ||
                            lineTokens.some(tok => tok.length >= 4 && (tok.includes(w) || w.includes(tok)))
                        );

                        if (
                            matchedWords.length === words.length ||
                            (words.length >= 2 && matchedWords.length >= Math.ceil(words.length * 0.6))
                        ) {
                            score = Math.max(score, 30 + matchedWords.length * 10);
                        }
                    }
                }
            }

            return { item, score };
        })
        .filter(entry => entry.score > 0)
        .sort((a, b) => b.score - a.score);

    return candidates[0]?.item || null;
}

function parseGRNOCRText(text) {
    const items = parseGRNOCRInvoiceItems(text);
    const normalizedText = normalizeGRNOCRText(text);
    const squashedText = normalizedText.replace(/\s+/g, "");

    const supplier = matchGRNEntityByText(
        grnFormData?.suppliers || [],
        ["supplierName", "name"],
        ["supplierCode", "code"],
        normalizedText,
        squashedText
    );

    const branch = matchGRNEntityByText(
        grnFormData?.branches || [],
        ["branchName", "name"],
        ["branchCode", "code"],
        normalizedText,
        squashedText
    );

    const freeQtyGlobal = extractGRNOCRNumber(
        text,
        ["FREE\\s*QTY", "FREE", "\\bFOC\\b", "\\bBONUS\\b"]
    );

    const sellingPriceGlobal = extractGRNOCRNumber(
        text,
        ["SELLING\\s*PRICE", "SELL\\s*PRICE", "RETAIL\\s*PRICE", "\\bMRP\\b"]
    );

    return {
        items,
        receivedDate: extractGRNOCRInvoiceDate(text),
        supplier,
        branch,
        batchNumber: items[0]?.batchNumber || extractGRNOCRValue(text, GRN_OCR_BATCH_LABELS),
        manufacturingDate: items[0]?.manufacturingDate || extractGRNOCRDate(text, GRN_OCR_MFG_LABELS, "manufacturing"),
        expiryDate: items[0]?.expiryDate || extractGRNOCRDate(text, GRN_OCR_EXPIRY_LABELS, "expiry"),
        quantity: items[0]?.quantity ?? extractGRNOCRNumber(text, ["RECEIVED\\s*QTY", "\\bQTY", "\\bQUANTITY"]),
        freeQuantity: items[0]?.freeQuantity ?? (freeQtyGlobal !== "" ? Math.floor(freeQtyGlobal) : 0),
        purchasePrice: items[0]?.purchasePrice ?? extractGRNOCRNumber(text, ["PURCHASE\\s*PRICE", "UNIT\\s*PRICE", "\\bRATE", "\\bCOST"]),
        sellingPrice: items[0]?.sellingPrice ?? (sellingPriceGlobal !== "" ? sellingPriceGlobal : "")
    };
}

async function recognizeGRNImage(imageSource, pageLabel = "") {
    const result = await Tesseract.recognize(imageSource, "eng", {
        logger: progress => {
            if (progress.status === "recognizing text") {
                const percentage = Math.round((progress.progress || 0) * 100);
                grnOCRStatus(`Reading ${pageLabel || "image"}... ${percentage}%`);
            }
        }
    });

    return result.data.text || "";
}

async function extractGRNPDFText(file) {
    if (!window.pdfjsLib) {
        throw new Error("PDF reader library is missing. Add PDF.js before grn.js in grn.html.");
    }

    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const pageTexts = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        grnOCRStatus(`Preparing PDF page ${pageNumber} of ${pdf.numPages}...`);

        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 2.2 });
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });

        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);

        await page.render({ canvasContext: context, viewport }).promise;
        const pageText = await recognizeGRNImage(canvas, `PDF page ${pageNumber}`);
        pageTexts.push(pageText);

        canvas.width = 0;
        canvas.height = 0;
    }

    return pageTexts.join("\n");
}

function getGRNMissingFields() {
    const missing = [];

    if (!document.getElementById("grnFormSupplier")?.value) {
        missing.push("Supplier");
    }
    if (!document.getElementById("grnFormBranch")?.value) {
        missing.push("Branch");
    }

    document.querySelectorAll(".grn-item-form-row").forEach((row, index) => {
        const number = index + 1;
        const medicine =
            row.querySelector(".grnItemMedicineHidden")?.value ||
            row.querySelector(".grnItemMedicine")?.value;

        if (!medicine) {
            missing.push(`Item ${number} medicine`);
            return;
        }

        [
            [".grnItemBatch", "batch number"],
            [".grnItemReceived", "received qty"],
            [".grnItemPurchase", "purchase price"],
            [".grnItemSelling", "selling price"],
            [".grnItemExpiry", "expiry date"]
        ].forEach(([selector, label]) => {
            if (!row.querySelector(selector)?.value) {
                missing.push(`Item ${number} ${label}`);
            }
        });
    });

    return missing;
}

async function handleGRNOCRUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const isPDF =
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf");
    const isImage = file.type.startsWith("image/");

    if (!isPDF && !isImage) {
        grnOCRStatus("Please upload a PDF, JPG, PNG or WEBP file.", "danger");
        event.target.value = "";
        return;
    }

    const preview = document.getElementById("grnOCRPreview");
    if (preview) {
        preview.style.display = "none";
        preview.innerHTML = "";
    }

    const confirmButton = grnModalOpen ? Swal.getConfirmButton() : null;
    if (confirmButton) confirmButton.disabled = true;

    grnOCRStatus("Starting document scan... Please wait.");

    try {
        if (!window.Tesseract) {
            throw new Error("OCR library could not be loaded. Refresh the page and try again.");
        }

        const extractedText = (
            isPDF
                ? await extractGRNPDFText(file)
                : await recognizeGRNImage(file)
        ).trim();

        if (!extractedText) {
            throw new Error("No readable text found. Please upload a clearer invoice or image.");
        }

        const parsed = parseGRNOCRText(extractedText);

        const previewBox = document.getElementById("grnOCRPreview");
        if (previewBox) {
            previewBox.innerHTML = `
                <div class="grn-ocr-result-title">
                    <i class="fa-solid fa-file-lines me-2"></i>
                    OCR extracted text
                </div>
                <pre>${grnEscapeHTML(extractedText)}</pre>
            `;
            previewBox.style.display = "block";
        }

        const result = await applyGRNOCRResult(parsed);

        const fileType = isPDF ? "PDF" : "Image";
        const missing = getGRNMissingFields();

        const matchedInfo = [];
        if (parsed.supplier) {
            matchedInfo.push(`Supplier: ${parsed.supplier.supplierName || parsed.supplier.name}`);
        }
        if (parsed.branch) {
            matchedInfo.push(`Branch: ${parsed.branch.branchName || parsed.branch.name}`);
        }

        let message = result.filled
            ? `${fileType} scanned. ${result.filled} medicine item(s) auto-filled.`
            : `${fileType} scanned, but no medicine could be matched with the medicine master list.`;

        if (matchedInfo.length) {
            message += ` Matched [${matchedInfo.join(" | ")}].`;
        }
        if (result.unmatched.length) {
            message += ` Not in selected purchase order: ${result.unmatched.join(", ")}.`;
        }
        if (missing.length) {
            message += ` Please complete: ${missing.slice(0, 6).join(", ")}${missing.length > 6 ? "..." : ""}.`;
        } else {
            message += " All fields filled! Click Save Draft to add to Goods Received Records.";
        }

        grnOCRStatus(
            message,
            result.filled && !missing.length ? "success" : "warning"
        );

        Swal.resetValidationMessage();
    } catch (error) {
        console.error("GRN OCR error:", error);
        grnOCRStatus(error.message || "Unable to read this document.", "danger");
    } finally {
        if (confirmButton) confirmButton.disabled = false;
        event.target.value = "";
    }
}

function grnOCRStatus(message, type = "info") {
    const status = document.getElementById("grnOCRStatus");
    if (!status) return;
    status.className = `small mt-2 text-${type}`;
    status.textContent = message;
}

function setGRNOCRMedicineValue(row, medicineId) {
    const select = row.querySelector(".grnItemMedicine");
    if (!select || select.disabled) return;

    if (select.tomselect) {
        select.tomselect.setValue(String(medicineId), true);
        select.tomselect.refreshOptions(false);
    } else {
        select.value = String(medicineId);
    }
}

function applyGRNOCRItemToRow(row, data) {
    if (!row || !data) return;

    if (data.batchNumber) {
        const input = row.querySelector(".grnItemBatch");
        input.value = data.batchNumber;
        input.dataset.manual = "true";
    }

    if (data.manufacturingDate) {
        row.querySelector(".grnItemManufacturing").value = data.manufacturingDate;
    }

    if (data.expiryDate) {
        row.querySelector(".grnItemExpiry").value = data.expiryDate;
    }

    if (data.quantity !== "" && data.quantity !== null && data.quantity !== undefined) {
        const input = row.querySelector(".grnItemReceived");
        const qty = Math.floor(Number(data.quantity));
        if (Number.isFinite(qty) && qty > 0) {
            input.value = qty;
        }
    }

    if (data.freeQuantity !== "" && data.freeQuantity !== null && data.freeQuantity !== undefined) {
        const freeInput = row.querySelector(".grnItemFree");
        const freeQty = Math.floor(Number(data.freeQuantity));
        if (Number.isFinite(freeQty) && freeQty >= 0) {
            freeInput.value = freeQty;
        }
    }

    if (data.purchasePrice !== "" && data.purchasePrice !== null && data.purchasePrice !== undefined) {
        const input = row.querySelector(".grnItemPurchase");
        if (!input.readOnly && Number.isFinite(Number(data.purchasePrice))) {
            input.value = Number(data.purchasePrice).toFixed(2);
        }
    }

    if (data.sellingPrice !== "" && data.sellingPrice !== null && data.sellingPrice !== undefined) {
        const price = Number(data.sellingPrice);
        if (Number.isFinite(price) && price >= 0) {
            row.querySelector(".grnItemSelling").value = price.toFixed(2);
        }
    }
}

async function applyGRNOCRResult(data) {
    const result = { filled: 0, unmatched: [] };
    if (!document.getElementById("grnItemsContainer")) return result;

    const items = Array.isArray(data.items) ? data.items : [];
    let rows = [...document.querySelectorAll(".grn-item-form-row")];
    const isPO = Boolean(document.getElementById("grnFormPO")?.value);

    if (data.supplier) {
        const supplierSelect = document.getElementById("grnFormSupplier");
        if (supplierSelect && !supplierSelect.disabled) {
            ensureGRNSelectOption(
                supplierSelect,
                data.supplier._id,
                data.supplier.supplierName || data.supplier.name
            );
        }
    }

    if (data.branch && !isGRNBranchUser()) {
        const branchSelect = document.getElementById("grnFormBranch");
        if (branchSelect && !branchSelect.disabled) {
            ensureGRNSelectOption(
                branchSelect,
                data.branch._id,
                data.branch.branchName || data.branch.name
            );
            refreshGRNBatchSuggestions();
        }
    }

    if (data.receivedDate) {
        const dateInput = document.getElementById("grnFormDate");
        if (dateInput && data.receivedDate <= getGRNLocalDate()) {
            dateInput.value = data.receivedDate;
        }
    }

    for (const item of items) {
        const medicineId = String(item.medicine?._id || item.medicine || "");
        if (!medicineId) continue;

        let targetRow = rows.find(row => {
            const id =
                row.querySelector(".grnItemMedicineHidden")?.value ||
                row.querySelector(".grnItemMedicine")?.value;
            return id === medicineId;
        });

        if (!targetRow && isPO) {
            result.unmatched.push(item.medicine?.medicineName || "Unknown medicine");
            continue;
        }

        if (!targetRow) {
            targetRow = rows.find(row => {
                const id =
                    row.querySelector(".grnItemMedicineHidden")?.value ||
                    row.querySelector(".grnItemMedicine")?.value;
                return !id;
            });

            if (!targetRow) {
                addGRNItemRow({}, getGRNMedicineOptions());
                rows = [...document.querySelectorAll(".grn-item-form-row")];
                targetRow = rows[rows.length - 1];
            }

            setGRNOCRMedicineValue(targetRow, medicineId);

            if (!item.batchNumber) {
                await autoSuggestGRNBatchNumber(targetRow);
            }
        }

        applyGRNOCRItemToRow(targetRow, item);

        if (!targetRow.querySelector(".grnItemBatch")?.value?.trim()) {
            await autoSuggestGRNBatchNumber(targetRow);
        }

        const hasFilledDetails = [
            ".grnItemBatch",
            ".grnItemReceived",
            ".grnItemPurchase",
            ".grnItemSelling",
            ".grnItemManufacturing",
            ".grnItemExpiry"
        ].some(selector => {
            const input = targetRow.querySelector(selector);
            return input && input.value.trim() !== "";
        });

        if (hasFilledDetails) {
            result.filled++;
        }
    }

    if (!items.length && rows.length) {
        const targetRow = rows.find(row =>
            !(
                row.querySelector(".grnItemMedicineHidden")?.value ||
                row.querySelector(".grnItemMedicine")?.value
            )
        ) || rows[0];

        applyGRNOCRItemToRow(targetRow, data);

        if (
            data.batchNumber ||
            data.expiryDate ||
            data.quantity !== "" ||
            data.purchasePrice !== ""
        ) {
            result.filled = 1;
        }
    }

    return result;
}

/* Batch number suggestion */

async function suggestBatchNumber(medicineId, branchId, inputElement) {
    try {
        if (!medicineId || !branchId || !inputElement) return;

        const requestId = String(Date.now());
        inputElement.dataset.batchRequestId = requestId;

        const url =
            `${GRN_API_URL}/next-batch-number` +
            `?medicine=${encodeURIComponent(medicineId)}` +
            `&branch=${encodeURIComponent(branchId)}`;

        const data = await grnApiRequest(url);
        if (inputElement.dataset.batchRequestId !== requestId) return;

        const suggestedBatchNumber = data.batchNumber;
        if (!suggestedBatchNumber) {
            throw new Error("Batch number was not returned by the server.");
        }

        const previousSuggestion = inputElement.dataset.autoSuggested || "";
        if (
            inputElement.value.trim() &&
            inputElement.value.trim() !== previousSuggestion
        ) {
            return;
        }

        inputElement.value = suggestedBatchNumber;
        inputElement.dataset.autoSuggested = suggestedBatchNumber;
        inputElement.dataset.manual = "false";
    } catch (error) {
        console.error("Batch suggestion error:", error);
    }
}

async function autoSuggestGRNBatchNumber(row) {
    if (!row) return;

    const medicineId =
        row.querySelector(".grnItemMedicineHidden")?.value ||
        row.querySelector(".grnItemMedicine")?.value;
    const branchId = document.getElementById("grnFormBranch")?.value;
    const batchInput = row.querySelector(".grnItemBatch");

    if (!medicineId || !branchId || !batchInput) return;
    if (batchInput.dataset.manual === "true") return;

    await suggestBatchNumber(medicineId, branchId, batchInput);
}

function refreshGRNBatchSuggestions() {
    document.querySelectorAll(".grn-item-form-row").forEach(row => {
        autoSuggestGRNBatchNumber(row);
    });
}

/* Edit GRN */

function editGRN(id) {
    openGRNModal(id);
}

/* Page initialization */

document.addEventListener("DOMContentLoaded", () => {
    loadGRNs();

    document.getElementById("addGRNBtn")
        .addEventListener("click", () => openGRNModal());

    document.getElementById("refreshGRNs")
        .addEventListener("click", () => loadGRNs());

    document.getElementById("grnSearch")
        .addEventListener("input", renderGRNs);

    document.getElementById("grnStatusFilter")
        .addEventListener("change", renderGRNs);
});