
const SUPPLIERS_API_URL = "http://localhost:5000/api/suppliers";
const BRANCHES_API_URL = "http://localhost:5000/api/branches";
const CURRENT_USER_API_URL = "http://localhost:5000/api/users/me/profile";

let suppliers = [];
let supplierBranches = [];
let selectedSupplierBranches = [];
let currentSupplierUser = null;
let supplierModal = null;

document.addEventListener("DOMContentLoaded", () => {
    const modalElement = document.getElementById("supplierModal");

    if (modalElement) {
        supplierModal = new bootstrap.Modal(modalElement);
    }

    document.getElementById("addSupplierBtn")
        ?.addEventListener("click", openAddModal);

    document.getElementById("supplierForm")
        ?.addEventListener("submit", saveSupplier);

    document.getElementById("supplierSearch")
        ?.addEventListener("input", renderSuppliers);

    document.getElementById("supplierStatusFilter")
        ?.addEventListener("change", renderSuppliers);

    document.getElementById("supplierBranchFilter")
        ?.addEventListener("change", loadSuppliers);

    document.getElementById("refreshSuppliers")
        ?.addEventListener("click", loadSuppliers);

    document.getElementById("supplierBranchSearch")
        ?.addEventListener("focus", showBranchDropdown);

    document.getElementById("supplierBranchSearch")
        ?.addEventListener("input", renderBranchDropdown);

    document.addEventListener("click", event => {
        const assignment = document.getElementById(
            "supplierBranchAssignment"
        );

        const dropdown = document.getElementById(
            "supplierBranchDropdown"
        );

        if (
            assignment &&
            dropdown &&
            !assignment.contains(event.target)
        ) {
            dropdown.classList.remove("show");
        }
    });

    initializeSupplierPage();
});

function getSupplierToken() {
    return localStorage.getItem("meditrackToken");
}

async function supplierApiRequest(url, options = {}) {
    const token = getSupplierToken();

    if (!token) {
        throw new Error("Login session expired. Please login again.");
    }

    const response = await fetch(url, {
        ...options,
        headers: {
            Authorization: `Bearer ${token}`,
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...options.headers
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            data.message || `Request failed with status ${response.status}`
        );
    }

    return data;
}

async function initializeSupplierPage() {
    try {
        await loadCurrentSupplierUser();
        await loadBranches();
        configureSupplierBranchAccess();
        await loadSuppliers();
    } catch (error) {
        console.error("Supplier page initialization error:", error);
        showSupplierToast("error", error.message);
    }
}

// Logged-in user

async function loadCurrentSupplierUser() {
    const data = await supplierApiRequest(CURRENT_USER_API_URL);

    currentSupplierUser = data.user || data.data || data;

    if (!currentSupplierUser?._id || !currentSupplierUser?.role) {
        throw new Error("Unable to identify the logged-in user.");
    }

    console.log("Logged-in supplier page user:", currentSupplierUser);

    return currentSupplierUser;
}

// Branch loading

async function loadBranches() {
    if (!currentSupplierUser) {
        throw new Error("User details have not been loaded.");
    }

    if (currentSupplierUser.role === "admin") {
        const data = await supplierApiRequest(BRANCHES_API_URL);

        supplierBranches = Array.isArray(data)
            ? data
            : data.branches || data.data || [];

        supplierBranches = supplierBranches.filter(
            branch => branch.isActive !== false
        );

        renderBranchFilter();
        return;
    }

    // Branch Manager and Cashier use the branch populated by getMyProfile.
    const userBranch = currentSupplierUser.branch;

    if (!userBranch || typeof userBranch !== "object" || !userBranch._id) {
        supplierBranches = [];
        throw new Error(
            "Your account does not have a valid assigned branch. Please contact the administrator."
        );
    }

    supplierBranches = [userBranch];
}

function getCurrentUserBranchId() {
    const branch = currentSupplierUser?.branch;

    if (!branch) return "";

    return String(
        typeof branch === "object" ? branch._id : branch
    );
}

function configureSupplierBranchAccess() {
    const isAdmin = currentSupplierUser?.role === "admin";

    const branchFilterGroup = document.getElementById(
        "supplierBranchFilterGroup"
    );

    const assignmentGroup = document.getElementById(
        "supplierBranchAssignmentGroup"
    );

    const branchSearch = document.getElementById(
        "supplierBranchSearch"
    );

    if (isAdmin) {
        branchFilterGroup?.classList.remove("d-none");
        assignmentGroup?.classList.remove("d-none");

        if (branchSearch) {
            branchSearch.disabled = false;
            branchSearch.placeholder = "Search and select branches...";
        }

        return;
    }

    branchFilterGroup?.classList.add("d-none");
    assignmentGroup?.classList.remove("d-none");

    const userBranchId = getCurrentUserBranchId();
    const assignedBranch = supplierBranches.find(
        branch => String(branch._id) === userBranchId
    );

    if (!assignedBranch) {
        assignmentGroup?.classList.add("d-none");

        throw new Error("Your assigned branch could not be found.");
    }

    selectedSupplierBranches = [userBranchId];

    if (branchSearch) {
        branchSearch.value = assignedBranch.branchName || "";
        branchSearch.disabled = true;
    }

    renderSelectedBranchChips();
}

// Admin branch filter

function renderBranchFilter() {
    const branchFilter = document.getElementById(
        "supplierBranchFilter"
    );

    if (!branchFilter) return;

    branchFilter.innerHTML = `
        <option value="all">All Branches</option>
        ${supplierBranches.map(branch => `
            <option value="${escapeSupplierHTML(branch._id)}">
                ${escapeSupplierHTML(branch.branchName)}
                (${escapeSupplierHTML(branch.branchCode)})
            </option>
        `).join("")}
    `;
}

// Branch assignment dropdown

function showBranchDropdown() {
    if (currentSupplierUser?.role !== "admin") return;

    const dropdown = document.getElementById(
        "supplierBranchDropdown"
    );

    dropdown?.classList.add("show");

    renderBranchDropdown();
}

function renderBranchDropdown() {
    if (currentSupplierUser?.role !== "admin") return;

    const dropdown = document.getElementById(
        "supplierBranchDropdown"
    );

    const searchInput = document.getElementById(
        "supplierBranchSearch"
    );

    if (!dropdown || !searchInput) return;

    const search = searchInput.value.toLowerCase().trim();

    const filteredBranches = supplierBranches.filter(branch => {
        const searchable = `
            ${branch.branchName || ""}
            ${branch.branchCode || ""}
        `.toLowerCase();

        return searchable.includes(search);
    });

    if (!filteredBranches.length) {
        dropdown.innerHTML = `
            <div class="text-muted text-center py-3"
                style="font-size:12px;">
                No branches found
            </div>
        `;

        dropdown.classList.add("show");
        return;
    }

    dropdown.innerHTML = filteredBranches.map(branch => {
        const branchId = String(branch._id);

        const selected = selectedSupplierBranches.includes(branchId);

        return `
            <button
                type="button"
                class="supplier-branch-option ${selected ? "selected" : ""}"
                onclick="toggleSupplierBranch('${escapeSupplierHTML(branchId)}')">

                <i class="fa-solid ${
                    selected ? "fa-square-check" : "fa-square"
                }"></i>

                <span>
                    ${escapeSupplierHTML(branch.branchName)}
                    <small class="text-muted">
                        (${escapeSupplierHTML(branch.branchCode)})
                    </small>
                </span>
            </button>
        `;
    }).join("");

    dropdown.classList.add("show");
}

function toggleSupplierBranch(branchId) {
    if (currentSupplierUser?.role !== "admin") return;

    const id = String(branchId);

    if (selectedSupplierBranches.includes(id)) {
        selectedSupplierBranches = selectedSupplierBranches.filter(
            branch => branch !== id
        );
    } else {
        selectedSupplierBranches.push(id);
    }

    renderSelectedBranchChips();
    renderBranchDropdown();

    document.getElementById("supplierBranchSearch")?.focus();
}

function removeSupplierBranch(branchId) {
    if (currentSupplierUser?.role !== "admin") return;

    selectedSupplierBranches = selectedSupplierBranches.filter(
        id => id !== String(branchId)
    );

    renderSelectedBranchChips();
    renderBranchDropdown();
}

function renderSelectedBranchChips() {
    const container = document.getElementById(
        "supplierSelectedBranches"
    );

    if (!container) return;

    const selectedBranches = supplierBranches.filter(branch =>
        selectedSupplierBranches.includes(String(branch._id))
    );

    container.innerHTML = selectedBranches.map(branch => `
        <span class="supplier-branch-chip">
            ${escapeSupplierHTML(branch.branchName)}

            ${
                currentSupplierUser?.role === "admin"
                    ? `
                        <button
                            type="button"
                            title="Remove branch"
                            onclick="removeSupplierBranch('${escapeSupplierHTML(branch._id)}')">
                            &times;
                        </button>
                    `
                    : ""
            }
        </span>
    `).join("");
}

// Supplier loading

async function loadSuppliers() {
    const tbody = document.getElementById("suppliersTableBody");

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center py-5">
                    Loading suppliers...
                </td>
            </tr>
        `;
    }

    try {
        let url = SUPPLIERS_API_URL;

        const branchFilter = document.getElementById(
            "supplierBranchFilter"
        );

        const selectedBranch = branchFilter?.value || "all";

        if (
            currentSupplierUser?.role === "admin" &&
            selectedBranch !== "all"
        ) {
            url += `?branch=${encodeURIComponent(selectedBranch)}`;
        }

        const data = await supplierApiRequest(url);

        suppliers = Array.isArray(data)
            ? data
            : data.suppliers || data.data || [];

        updateSupplierStats();
        renderSuppliers();

    } catch (error) {
        console.error("Load suppliers error:", error);

        suppliers = [];
        updateSupplierStats();

        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" class="text-center py-5 text-danger">
                        ${escapeSupplierHTML(error.message)}
                    </td>
                </tr>
            `;
        }

        showSupplierToast("error", error.message);
    }
}

function updateSupplierStats() {
    const total = suppliers.length;

    const active = suppliers.filter(
        supplier => supplier.isActive !== false
    ).length;

    const inactive = total - active;

    const totalElement = document.getElementById("totalSuppliers");
    const activeElement = document.getElementById("activeSuppliers");
    const inactiveElement = document.getElementById("inactiveSuppliers");

    if (totalElement) totalElement.textContent = total;
    if (activeElement) activeElement.textContent = active;
    if (inactiveElement) inactiveElement.textContent = inactive;
}

function getSupplierBranchNames(supplier) {
    if (!Array.isArray(supplier.branches)) return [];

    return supplier.branches.map(branch => {
        if (branch && typeof branch === "object") {
            return branch.branchName || branch.branchCode || "";
        }

        const found = supplierBranches.find(
            item => String(item._id) === String(branch)
        );

        return found?.branchName || "";
    }).filter(Boolean);
}

// Supplier table

function renderSuppliers() {
    const tbody = document.getElementById("suppliersTableBody");

    if (!tbody) return;

    const search = (
        document.getElementById("supplierSearch")?.value || ""
    ).toLowerCase().trim();

    const status = document.getElementById(
        "supplierStatusFilter"
    )?.value || "all";

    const filtered = suppliers.filter(supplier => {
        const searchable = [
            supplier.supplierName,
            supplier.supplierCode,
            supplier.contactPerson,
            supplier.email,
            supplier.phone,
            supplier.city,
            ...getSupplierBranchNames(supplier)
        ].join(" ").toLowerCase();

        const matchesSearch = searchable.includes(search);

        const matchesStatus =
            status === "all" ||
            (status === "active" && supplier.isActive !== false) ||
            (status === "inactive" && supplier.isActive === false);

        return matchesSearch && matchesStatus;
    });

    const countElement = document.getElementById("supplierCount");

    if (countElement) {
        countElement.textContent =
            `Showing ${filtered.length} of ${suppliers.length} suppliers`;
    }

    if (!filtered.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center py-5">
                    <i class="fa-solid fa-truck-field mb-2"
                        style="font-size:25px;color:#AAB5C1;"></i>

                    <div style="color:#8493A4;font-size:12px;">
                        No suppliers found
                    </div>
                </td>
            </tr>
        `;

        return;
    }

    tbody.innerHTML = filtered.map(supplier => {
        const active = supplier.isActive !== false;
        const id = String(supplier._id);

        const initial = (supplier.supplierName || "S")
            .charAt(0).toUpperCase();

        return `
            <tr>
                <td>
                    <div class="supplier-name-cell">
                        <div class="supplier-avatar">
                            ${escapeSupplierHTML(initial)}
                        </div>

                        <div class="supplier-name-info">
                            <strong>
                                ${escapeSupplierHTML(supplier.supplierName || "-")}
                            </strong>

                            <span>
                                ${escapeSupplierHTML(supplier.email || "-")}
                            </span>
                        </div>
                    </div>
                </td>

                <td>${escapeSupplierHTML(supplier.supplierCode || "-")}</td>

                <td>${escapeSupplierHTML(supplier.contactPerson || "-")}</td>

                <td>${escapeSupplierHTML(supplier.phone || "-")}</td>

                <td>${escapeSupplierHTML(supplier.email || "-")}</td>

                <td>${escapeSupplierHTML(supplier.city || "-")}</td>

                <td>
                    <span class="supplier-status ${active ? "active" : "inactive"}">
                        <i class="fa-solid ${
                            active ? "fa-circle-check" : "fa-circle-pause"
                        }"></i>

                        ${active ? "Active" : "Inactive"}
                    </span>
                </td>

                <td>
                    <div class="supplier-actions">
                        <button
                            type="button"
                            class="supplier-action-btn"
                            title="View"
                            onclick="viewSupplier('${id}')">
                            <i class="fa-regular fa-eye"></i>
                        </button>

                        <button
                            type="button"
                            class="supplier-action-btn"
                            title="Edit"
                            onclick="editSupplier('${id}')">
                            <i class="fa-regular fa-pen-to-square"></i>
                        </button>

                        ${
                            active
                                ? `
                                    <button
                                        type="button"
                                        class="supplier-action-btn delete"
                                        title="Deactivate"
                                        onclick="deactivateSupplier('${id}')">
                                        <i class="fa-solid fa-ban"></i>
                                    </button>
                                `
                                : `
                                    <button
                                        type="button"
                                        class="supplier-action-btn activate"
                                        title="Reactivate"
                                        onclick="reactivateSupplier('${id}')">
                                        <i class="fa-solid fa-rotate-left"></i>
                                    </button>
                                `
                        }
                    </div>
                </td>
            </tr>
        `;
    }).join("");
}

// Add supplier

function openAddModal() {
    document.getElementById("supplierForm").reset();
    document.getElementById("supplierId").value = "";

    selectedSupplierBranches = [];

    const branchSearch = document.getElementById(
        "supplierBranchSearch"
    );

    const dropdown = document.getElementById(
        "supplierBranchDropdown"
    );

    if (dropdown) dropdown.classList.remove("show");

    if (currentSupplierUser?.role === "admin") {
        if (branchSearch) {
            branchSearch.disabled = false;
            branchSearch.value = "";
        }
    } else {
        const branchId = getCurrentUserBranchId();

        selectedSupplierBranches = branchId ? [branchId] : [];

        const branch = supplierBranches.find(
            item => String(item._id) === branchId
        );

        if (branchSearch) {
            branchSearch.value = branch?.branchName || "";
            branchSearch.disabled = true;
        }
    }

    renderSelectedBranchChips();

    document.getElementById("supplierModalTitle").textContent =
        "Add New Supplier";

    document.getElementById("saveSupplierBtn").textContent =
        "Save Supplier";

    supplierModal.show();
}

// Save supplier

async function saveSupplier(event) {
    event.preventDefault();

    const id = document.getElementById("supplierId").value;
    const isAdmin = currentSupplierUser?.role === "admin";

    if (!currentSupplierUser) {
        showSupplierToast(
            "error",
            "Unable to identify the logged-in user."
        );
        return;
    }

    if (!isAdmin && !getCurrentUserBranchId()) {
        showSupplierToast(
            "error",
            "Your account has no assigned branch."
        );
        return;
    }

    if (isAdmin && selectedSupplierBranches.length === 0) {
        showSupplierToast(
            "warning",
            "Please select at least one branch."
        );
        return;
    }

    const supplierData = {
        supplierName: document.getElementById("supplierName").value.trim(),
        supplierCode: document.getElementById("supplierCode").value.trim(),
        contactPerson: document.getElementById("contactPerson").value.trim(),
        email: document.getElementById("supplierEmail").value.trim(),
        phone: document.getElementById("supplierPhone").value.trim(),
        alternatePhone: document.getElementById("alternatePhone").value.trim(),
        city: document.getElementById("supplierCity").value.trim(),
        businessRegistrationNumber:
            document.getElementById("businessRegistrationNumber").value.trim(),
        address: document.getElementById("supplierAddress").value.trim(),
        notes: document.getElementById("supplierNotes").value.trim()
    };

    // Only Admin can submit multiple branch assignments.
    // Other roles are assigned their own branch by the backend.
    if (isAdmin) {
        supplierData.branches = selectedSupplierBranches;
    }

    const saveButton = document.getElementById("saveSupplierBtn");

    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {
        if (id) {
            await supplierApiRequest(`${SUPPLIERS_API_URL}/${id}`, {
                method: "PUT",
                body: JSON.stringify(supplierData)
            });

            showSupplierToast(
                "success",
                "Supplier updated successfully."
            );
        } else {
            await supplierApiRequest(SUPPLIERS_API_URL, {
                method: "POST",
                body: JSON.stringify(supplierData)
            });

            showSupplierToast(
                "success",
                "Supplier added successfully."
            );
        }

        supplierModal.hide();
        await loadSuppliers();

    } catch (error) {
        console.error("Save supplier error:", error);
        showSupplierToast("error", error.message);

    } finally {
        saveButton.disabled = false;
        saveButton.textContent = id
            ? "Update Supplier"
            : "Save Supplier";
    }
}

// View supplier

async function viewSupplier(id) {
    try {
        const data = await supplierApiRequest(
            `${SUPPLIERS_API_URL}/${id}`
        );

        const supplier = data.supplier || data.data || data;

        const branchNames = getSupplierBranchNames(supplier);

        Swal.fire({
            title: escapeSupplierHTML(
                supplier.supplierName || "Supplier Details"
            ),

            html: `
                <div style="text-align:left;font-size:13px;line-height:2;">
                    <p><strong>Supplier Code:</strong>
                        ${escapeSupplierHTML(supplier.supplierCode || "-")}
                    </p>

                    <p><strong>Contact Person:</strong>
                        ${escapeSupplierHTML(supplier.contactPerson || "-")}
                    </p>

                    <p><strong>Email:</strong>
                        ${escapeSupplierHTML(supplier.email || "-")}
                    </p>

                    <p><strong>Phone:</strong>
                        ${escapeSupplierHTML(supplier.phone || "-")}
                    </p>

                    <p><strong>Alternate Phone:</strong>
                        ${escapeSupplierHTML(supplier.alternatePhone || "-")}
                    </p>

                    <p><strong>City:</strong>
                        ${escapeSupplierHTML(supplier.city || "-")}
                    </p>

                    <p><strong>Address:</strong>
                        ${escapeSupplierHTML(supplier.address || "-")}
                    </p>

                    <p><strong>Business Registration:</strong>
                        ${escapeSupplierHTML(supplier.businessRegistrationNumber || "-")}
                    </p>

                    <p><strong>Assigned Branches:</strong>
                        ${escapeSupplierHTML(branchNames.join(", ") || "-")}
                    </p>

                    <p><strong>Notes:</strong>
                        ${escapeSupplierHTML(supplier.notes || "-")}
                    </p>

                    <p><strong>Status:</strong>
                        ${supplier.isActive === false ? "Inactive" : "Active"}
                    </p>
                </div>
            `,

            confirmButtonText: "Close",
            confirmButtonColor: "#16B8A6"
        });

    } catch (error) {
        showSupplierToast("error", error.message);
    }
}

// Edit supplier

async function editSupplier(id) {
    try {
        const data = await supplierApiRequest(
            `${SUPPLIERS_API_URL}/${id}`
        );

        const supplier = data.supplier || data.data || data;

        document.getElementById("supplierId").value = supplier._id;
        document.getElementById("supplierName").value = supplier.supplierName || "";
        document.getElementById("supplierCode").value = supplier.supplierCode || "";
        document.getElementById("contactPerson").value = supplier.contactPerson || "";
        document.getElementById("supplierEmail").value = supplier.email || "";
        document.getElementById("supplierPhone").value = supplier.phone || "";
        document.getElementById("alternatePhone").value = supplier.alternatePhone || "";
        document.getElementById("supplierCity").value = supplier.city || "";

        document.getElementById("businessRegistrationNumber").value =
            supplier.businessRegistrationNumber || "";

        document.getElementById("supplierAddress").value =
            supplier.address || "";

        document.getElementById("supplierNotes").value =
            supplier.notes || "";

        const branchSearch = document.getElementById(
            "supplierBranchSearch"
        );

        if (currentSupplierUser?.role === "admin") {
            selectedSupplierBranches = Array.isArray(supplier.branches)
                ? supplier.branches.map(branch =>
                    String(
                        typeof branch === "object"
                            ? branch._id
                            : branch
                    )
                )
                : [];

            if (branchSearch) {
                branchSearch.disabled = false;
                branchSearch.value = "";
            }
        } else {
            const branchId = getCurrentUserBranchId();

            selectedSupplierBranches = branchId ? [branchId] : [];

            const branch = supplierBranches.find(
                item => String(item._id) === branchId
            );

            if (branchSearch) {
                branchSearch.value = branch?.branchName || "";
                branchSearch.disabled = true;
            }
        }

        document.getElementById("supplierBranchDropdown")
            ?.classList.remove("show");

        renderSelectedBranchChips();

        document.getElementById("supplierModalTitle").textContent =
            "Edit Supplier";

        document.getElementById("saveSupplierBtn").textContent =
            "Update Supplier";

        supplierModal.show();

    } catch (error) {
        console.error("Edit supplier error:", error);
        showSupplierToast("error", error.message);
    }
}

// Deactivate supplier

async function deactivateSupplier(id) {
    const result = await Swal.fire({
        title: "Deactivate Supplier?",
        text: "This supplier will be marked as inactive.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Yes, Deactivate",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#D9534F"
    });

    if (!result.isConfirmed) return;

    try {
        await supplierApiRequest(
            `${SUPPLIERS_API_URL}/${id}/deactivate`,
            { method: "PATCH" }
        );

        await loadSuppliers();

        showSupplierToast(
            "success",
            "Supplier deactivated successfully."
        );

    } catch (error) {
        showSupplierToast("error", error.message);
    }
}

// Reactivate supplier

async function reactivateSupplier(id) {
    const result = await Swal.fire({
        title: "Reactivate Supplier?",
        text: "This supplier will become active again.",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Yes, Reactivate",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#16B8A6"
    });

    if (!result.isConfirmed) return;

    try {
        await supplierApiRequest(
            `${SUPPLIERS_API_URL}/${id}/reactivate`,
            { method: "PATCH" }
        );

        document.getElementById("supplierStatusFilter").value = "active";

        await loadSuppliers();

        showSupplierToast(
            "success",
            "Supplier reactivated successfully."
        );

    } catch (error) {
        showSupplierToast("error", error.message);
    }
}

// Helpers

function showSupplierToast(icon, message) {
    Swal.fire({
        toast: true,
        position: "top-end",
        icon,
        title: message,
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true
    });
}

function escapeSupplierHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}
