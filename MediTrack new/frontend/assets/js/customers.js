
const CUSTOMERS_API_URL = "http://localhost:5000/api/customers";

let customers = [];
let loyaltyCustomers = [];
let customerModal;
let viewCustomerModal;
let currentUserRole = "";

document.addEventListener("DOMContentLoaded", () => {
    customerModal = new bootstrap.Modal(
        document.getElementById("customerModal")
    );

    viewCustomerModal = new bootstrap.Modal(
        document.getElementById("viewCustomerModal")
    );

    initializeCustomersPage();
});

function getCustomersToken() {
    return localStorage.getItem("meditrackToken") ||
        localStorage.getItem("token");
}

function getCustomersUser() {
    try {
        return JSON.parse(
            localStorage.getItem("meditrackUser") ||
            localStorage.getItem("user") ||
            "{}"
        );
    } catch {
        return {};
    }
}

function getCustomersRole() {
    const user = getCustomersUser();
    return String(user.role || "").toLowerCase();
}

async function customerApiRequest(url, options = {}) {
    const token = getCustomersToken();

    if (!token) {
        throw new Error("Login session not found. Please login again.");
    }

    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...(options.headers || {})
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            data.message || data.error || "Customer request failed."
        );
    }

    return data;
}

function getCustomerArray(response) {
    if (Array.isArray(response)) return response;
    if (Array.isArray(response.customers)) return response.customers;
    if (Array.isArray(response.data)) return response.data;
    if (Array.isArray(response.data?.customers)) return response.data.customers;
    if (Array.isArray(response.results)) return response.results;

    return [];
}

function getCustomerObject(response) {
    return response.customer ||
        response.data?.customer ||
        response.data ||
        response;
}

function escapeCustomerHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function formatCustomerMoney(value) {
    return "Rs. " + Number(value || 0).toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function getMembershipClass(level) {
    return `membership-${String(level || "Regular").toLowerCase()}`;
}

function getCustomerInitials(name) {
    return String(name || "Customer")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(part => part.charAt(0).toUpperCase())
        .join("");
}

function canManageCustomers() {
    return ["admin", "branch_manager"].includes(currentUserRole);
}

async function initializeCustomersPage() {
    currentUserRole = getCustomersRole();

    setupCustomerEvents();
    applyCustomerRolePermissions();

    await loadCustomers();
}

function applyCustomerRolePermissions() {
    if (!canManageCustomers()) {
        const addButton = document.getElementById("addCustomerBtn");

        if (addButton) {
            addButton.style.display = "none";
        }
    }
}

function setupCustomerEvents() {
    document.getElementById("addCustomerBtn")
        ?.addEventListener("click", openAddCustomerModal);

    document.getElementById("customerForm")
        ?.addEventListener("submit", saveCustomer);

    document.getElementById("customerSearch")
        ?.addEventListener("input", renderCustomers);

    document.getElementById("membershipFilter")
        ?.addEventListener("change", renderCustomers);

    document.getElementById("statusFilter")
        ?.addEventListener("change", renderCustomers);

    document.getElementById("refreshCustomersBtn")
        ?.addEventListener("click", loadCustomers);

    document.getElementById("customersTableBody")
        ?.addEventListener("click", handleCustomerTableActions);
}

async function loadCustomers() {
    const tbody = document.getElementById("customersTableBody");

    tbody.innerHTML = `
        <tr>
            <td colspan="9" class="text-center py-5">
                <div class="spinner-border text-primary"></div>
                <p class="mt-2 mb-0">Loading customers...</p>
            </td>
        </tr>
    `;

    try {
        const [customerResponse, loyaltyResponse] = await Promise.all([
            customerApiRequest(CUSTOMERS_API_URL),
            customerApiRequest(`${CUSTOMERS_API_URL}/loyalty`)
        ]);

        customers = getCustomerArray(customerResponse);
        loyaltyCustomers = getCustomerArray(loyaltyResponse);

        updateCustomerStats();
        renderCustomers();
        renderLoyaltyCustomers();

    } catch (error) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" class="text-center text-danger py-5">
                    ${escapeCustomerHtml(error.message)}
                </td>
            </tr>
        `;

        Swal.fire({
            icon: "error",
            title: "Unable to Load Customers",
            text: error.message
        });
    }
}

function updateCustomerStats() {
    const total = customers.length;

    const active = customers.filter(customer =>
        customer.isActive !== false
    ).length;

    const loyalty = customers.filter(customer =>
        Number(customer.loyaltyPoints || 0) > 0
    ).length;

    const points = customers.reduce((sum, customer) =>
        sum + Number(customer.loyaltyPoints || 0), 0
    );

    document.getElementById("totalCustomers").textContent = total;
    document.getElementById("activeCustomers").textContent = active;
    document.getElementById("loyaltyCustomers").textContent = loyalty;
    document.getElementById("totalLoyaltyPoints").textContent =
        points.toLocaleString();
}

function getFilteredCustomers() {
    const search = document.getElementById("customerSearch")
        .value.trim().toLowerCase();

    const membership = document.getElementById("membershipFilter").value;
    const status = document.getElementById("statusFilter").value;

    return customers.filter(customer => {
        const name = String(customer.customerName || "").toLowerCase();
        const phone = String(customer.phone || "").toLowerCase();
        const email = String(customer.email || "").toLowerCase();

        const matchesSearch =
            name.includes(search) ||
            phone.includes(search) ||
            email.includes(search);

        const matchesMembership =
            !membership || customer.membershipLevel === membership;

        const matchesStatus =
            status === "" ||
            String(customer.isActive !== false) === status;

        return matchesSearch && matchesMembership && matchesStatus;
    });
}

function renderCustomers() {
    const tbody = document.getElementById("customersTableBody");
    const filtered = getFilteredCustomers();

    if (!filtered.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" class="text-center py-5">
                    <i class="fa-solid fa-users fa-2x text-secondary mb-3"></i>
                    <p class="mb-0">No customers found</p>
                </td>
            </tr>
        `;
    } else {
        tbody.innerHTML = filtered.map(customer => {
            const id = customer._id;
            const name = escapeCustomerHtml(customer.customerName);
            const phone = escapeCustomerHtml(customer.phone);
            const email = escapeCustomerHtml(customer.email || "—");
            const membership = customer.membershipLevel || "Regular";
            const active = customer.isActive !== false;

            return `
                <tr>
                    <td>
                        <div class="customer-info">
                            <div class="customer-avatar">
                                ${escapeCustomerHtml(getCustomerInitials(name))}
                            </div>
                            <div>
                                <div class="customer-name">${name}</div>
                                <div class="customer-subtitle">
                                    ${escapeCustomerHtml(customer.city || "Customer")}
                                </div>
                            </div>
                        </div>
                    </td>

                    <td>${phone}</td>
                    <td>${email}</td>

                    <td>
                        <span class="membership-badge ${getMembershipClass(membership)}">
                            ${escapeCustomerHtml(membership)}
                        </span>
                    </td>

                    <td>${Number(customer.totalPurchases || 0)}</td>

                    <td>${formatCustomerMoney(customer.totalSpent)}</td>

                    <td>
                        <strong>${Number(customer.loyaltyPoints || 0).toLocaleString()}</strong>
                    </td>

                    <td>
                        <span class="status-badge ${active ? "status-active" : "status-inactive"}">
                            ${active ? "Active" : "Inactive"}
                        </span>
                    </td>

                    <td>
                        <div class="customer-actions">
                            <button class="view-btn" data-action="view" data-id="${escapeCustomerHtml(id)}"
                                title="View">
                                <i class="fa-solid fa-eye"></i>
                            </button>

                            ${canManageCustomers() ? `
                                <button class="edit-btn" data-action="edit" data-id="${escapeCustomerHtml(id)}"
                                    title="Edit">
                                    <i class="fa-solid fa-pen"></i>
                                </button>

                                <button class="delete-btn" data-action="delete" data-id="${escapeCustomerHtml(id)}"
                                    title="Delete">
                                    <i class="fa-solid fa-trash"></i>
                                </button>
                            ` : ""}
                        </div>
                    </td>
                </tr>
            `;
        }).join("");
    }

    document.getElementById("customerResultCount").textContent =
        `Showing ${filtered.length} of ${customers.length} customers`;
}

function renderLoyaltyCustomers() {
    const tbody = document.getElementById("loyaltyTableBody");

    const sorted = [...loyaltyCustomers].sort((a, b) =>
        Number(b.loyaltyPoints || 0) - Number(a.loyaltyPoints || 0)
    );

    if (!sorted.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center py-4">
                    No loyalty customers found
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = sorted.slice(0, 10).map(customer => `
        <tr>
            <td>
                <div class="customer-info">
                    <div class="customer-avatar">
                        ${escapeCustomerHtml(getCustomerInitials(customer.customerName))}
                    </div>
                    <strong class="customer-name">
                        ${escapeCustomerHtml(customer.customerName)}
                    </strong>
                </div>
            </td>

            <td>${escapeCustomerHtml(customer.phone)}</td>

            <td>
                <span class="membership-badge ${getMembershipClass(customer.membershipLevel)}">
                    ${escapeCustomerHtml(customer.membershipLevel || "Regular")}
                </span>
            </td>

            <td>${Number(customer.totalPurchases || 0)}</td>

            <td>${formatCustomerMoney(customer.totalSpent)}</td>

            <td>
                <strong>${Number(customer.loyaltyPoints || 0).toLocaleString()}</strong>
            </td>
        </tr>
    `).join("");
}

function openAddCustomerModal() {
    document.getElementById("customerForm").reset();
    document.getElementById("customerId").value = "";

    document.getElementById("customerModalTitle").textContent =
        "Add New Customer";

    document.getElementById("saveCustomerBtn").innerHTML =
        '<i class="fa-solid fa-floppy-disk me-2"></i> Save Customer';

    customerModal.show();
}

function openEditCustomerModal(customer) {
    document.getElementById("customerId").value = customer._id;
    document.getElementById("customerName").value = customer.customerName || "";
    document.getElementById("customerPhone").value = customer.phone || "";
    document.getElementById("customerEmail").value = customer.email || "";
    document.getElementById("customerCity").value = customer.city || "";
    document.getElementById("customerAddress").value = customer.address || "";
    document.getElementById("customerNotes").value = customer.notes || "";

    document.getElementById("customerModalTitle").textContent =
        "Edit Customer";

    document.getElementById("saveCustomerBtn").innerHTML =
        '<i class="fa-solid fa-floppy-disk me-2"></i> Update Customer';

    customerModal.show();
}

async function saveCustomer(event) {
    event.preventDefault();

    if (!canManageCustomers()) {
        Swal.fire("Access Denied", "You cannot manage customer details.", "warning");
        return;
    }

    const id = document.getElementById("customerId").value;

    const payload = {
        customerName: document.getElementById("customerName").value.trim(),
        phone: document.getElementById("customerPhone").value.trim(),
        email: document.getElementById("customerEmail").value.trim(),
        city: document.getElementById("customerCity").value.trim(),
        address: document.getElementById("customerAddress").value.trim(),
        notes: document.getElementById("customerNotes").value.trim()
    };

    if (!payload.customerName || !payload.phone) {
        Swal.fire("Required Fields", "Customer name and phone number are required.", "warning");
        return;
    }

    const saveButton = document.getElementById("saveCustomerBtn");

    saveButton.disabled = true;
    saveButton.innerHTML =
        '<span class="spinner-border spinner-border-sm me-2"></span> Saving...';

    try {
        const url = id ? `${CUSTOMERS_API_URL}/${id}` : CUSTOMERS_API_URL;

        const response = await customerApiRequest(url, {
            method: id ? "PUT" : "POST",
            body: JSON.stringify(payload)
        });

        customerModal.hide();

        await Swal.fire({
            icon: "success",
            title: id ? "Customer Updated" : "Customer Added",
            text: response.message ||
                (id ? "Customer details updated successfully." : "New customer created successfully."),
            timer: 1600,
            showConfirmButton: false
        });

        await loadCustomers();

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Save Failed",
            text: error.message
        });
    } finally {
        saveButton.disabled = false;
        saveButton.innerHTML =
            '<i class="fa-solid fa-floppy-disk me-2"></i> Save Customer';
    }
}

function handleCustomerTableActions(event) {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;

    const customer = customers.find(item => item._id === id);

    if (!customer) return;

    if (action === "view") {
        viewCustomer(customer);
    }

    if (action === "edit" && canManageCustomers()) {
        openEditCustomerModal(customer);
    }

    if (action === "delete" && canManageCustomers()) {
        deleteCustomer(customer);
    }
}

function viewCustomer(customer) {
    const name = escapeCustomerHtml(customer.customerName);
    const membership = customer.membershipLevel || "Regular";

    document.getElementById("customerDetailsContent").innerHTML = `
        <div class="customer-profile-header">
            <div class="customer-avatar">
                ${escapeCustomerHtml(getCustomerInitials(name))}
            </div>

            <div>
                <h5>${name}</h5>
                <p>${escapeCustomerHtml(customer.phone)}</p>
            </div>

            <span class="membership-badge ${getMembershipClass(membership)} ms-auto">
                ${escapeCustomerHtml(membership)}
            </span>
        </div>

        <div class="customer-details-grid">

            <div class="customer-detail-item">
                <span>Phone Number</span>
                <strong>${escapeCustomerHtml(customer.phone)}</strong>
            </div>

            <div class="customer-detail-item">
                <span>Email Address</span>
                <strong>${escapeCustomerHtml(customer.email || "Not provided")}</strong>
            </div>

            <div class="customer-detail-item">
                <span>City</span>
                <strong>${escapeCustomerHtml(customer.city || "Not provided")}</strong>
            </div>

            <div class="customer-detail-item">
                <span>Address</span>
                <strong>${escapeCustomerHtml(customer.address || "Not provided")}</strong>
            </div>

            <div class="customer-detail-item">
                <span>Total Purchases</span>
                <strong>${Number(customer.totalPurchases || 0)}</strong>
            </div>

            <div class="customer-detail-item">
                <span>Total Spent</span>
                <strong>${formatCustomerMoney(customer.totalSpent)}</strong>
            </div>

            <div class="customer-detail-item">
                <span>Loyalty Points</span>
                <strong>${Number(customer.loyaltyPoints || 0).toLocaleString()}</strong>
            </div>

            <div class="customer-detail-item">
                <span>Account Status</span>
                <strong>${customer.isActive === false ? "Inactive" : "Active"}</strong>
            </div>

            <div class="customer-detail-item">
                <span>Last Purchase</span>
                <strong>${customer.lastPurchaseAt
                    ? new Date(customer.lastPurchaseAt).toLocaleDateString()
                    : "No purchases yet"}</strong>
            </div>

            <div class="customer-detail-item">
                <span>Notes</span>
                <strong>${escapeCustomerHtml(customer.notes || "No notes")}</strong>
            </div>

        </div>
    `;

    viewCustomerModal.show();
}

async function deleteCustomer(customer) {
    if (!canManageCustomers()) {
        Swal.fire("Access Denied", "You cannot delete customers.", "warning");
        return;
    }

    const result = await Swal.fire({
        title: "Delete Customer?",
        text: `Are you sure you want to delete ${customer.customerName}?`,
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: "#d64545",
        cancelButtonColor: "#8793a1",
        confirmButtonText: "Yes, Delete",
        cancelButtonText: "Cancel"
    });

    if (!result.isConfirmed) return;

    try {
        const response = await customerApiRequest(
            `${CUSTOMERS_API_URL}/${customer._id}`,
            { method: "DELETE" }
        );

        await Swal.fire({
            icon: "success",
            title: "Customer Deleted",
            text: response.message || "Customer deleted successfully.",
            timer: 1500,
            showConfirmButton: false
        });

        await loadCustomers();

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Delete Failed",
            text: error.message
        });
    }
}
