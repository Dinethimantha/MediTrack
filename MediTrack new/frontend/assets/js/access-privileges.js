
const ACCESS_API_URL = "http://localhost:5000/api";
const ACCESS_USERS_URL = `${ACCESS_API_URL}/users`;
const permissionPages = [
    { page: "dashboard", label: "Dashboard", category: "Main Menu" },
    { page: "users", label: "Users", category: "Main Menu" },
    { page: "branches", label: "Branches", category: "Main Menu" },
    { page: "customers", label: "Customers", category: "Main Menu" },

    { page: "branch-inventory", label: "Branch Inventory", category: "Inventory" },
    { page: "medicines", label: "Medicines", category: "Inventory" },
    { page: "suppliers", label: "Suppliers", category: "Inventory" },
    { page: "stock-ledger", label: "Stock Ledger", category: "Inventory" },
    { page: "stock-batches", label: "Stock Batches", category: "Inventory" },

    { page: "purchase-orders", label: "Purchase Orders", category: "Operations" },
    { page: "grn", label: "Goods Received (GRN)", category: "Operations" },
    { page: "transfers", label: "Stock Transfers", category: "Operations" },
    { page: "sales", label: "Sales", category: "Operations" },
    { page: "notifications", label: "Notifications", category: "Operations" },

    { page: "expenses", label: "Expenses", category: "Financial Management" },

    { page: "pos", label: "Point of Sale (POS)", category: "Cashier Menu" },
    { page: "cashier-sales", label: "My Sales", category: "Cashier Menu" },
    { page: "my-branch-stock", label: "My Branch Stock", category: "Cashier Menu" },

    { page: "branch-cashiers", label: "My Branch Cashiers", category: "Branch Management" },

    { page: "reports", label: "Reports", category: "Reports" },
    { page: "profile", label: "My Profile", category: "Account" }
];
const permissionActions = ["view", "add", "edit", "delete", "print", "others"];

let accessUsers = [];
let selectedAccessUser = null;

document.addEventListener("DOMContentLoaded", () => {
    const userSelect = document.getElementById("userSelect");
    const searchInput = document.getElementById("userSearchInput");

    if (userSelect) {
        userSelect.addEventListener("change", handleUserSelection);
    }

    if (searchInput) {
        searchInput.addEventListener("input", handleUserSearch);
    }

    document.getElementById("savePermissionsBtn")
        ?.addEventListener("click", saveUserPermissions);

    document.getElementById("resetPermissionsBtn")
        ?.addEventListener("click", resetUserPermissions);

    document.getElementById("refreshBtn")
        ?.addEventListener("click", loadAccessUsers);

    loadAccessUsers();
});

function getAccessToken() {
    return localStorage.getItem("meditrackToken");
}

async function accessApiRequest(url, options = {}) {
    const token = getAccessToken();

    if (!token) {
        throw new Error("Authentication token not found. Please login again.");
    }

    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...options.headers
        }
    });

    const data = await response.json();

    if (!response.ok || data.success === false) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

// Load users from the backend
async function loadAccessUsers() {
    const userSelect = document.getElementById("userSelect");
    const searchInput = document.getElementById("userSearchInput");

    userSelect.disabled = true;
    userSelect.innerHTML = `<option value="">Loading users...</option>`;

    try {
        const data = await accessApiRequest(ACCESS_USERS_URL);

        accessUsers = Array.isArray(data.users)
            ? data.users.filter(user => user.role !== "admin")
            : [];

        if (searchInput) {
            searchInput.value = "";
        }

        userSelect.disabled = false;

        renderUserDropdown(accessUsers);

        if (selectedAccessUser) {
            const existingUser = accessUsers.find(
                user => user._id === selectedAccessUser._id
            );

            if (existingUser) {
                selectedAccessUser = existingUser;
                userSelect.value = existingUser._id;
                await handleUserSelection();
                return;
            }
        }

        selectedAccessUser = null;
        clearPermissionView();

    } catch (error) {
        userSelect.disabled = false;
        userSelect.innerHTML = `<option value="">Unable to load users</option>`;

        Swal.fire({
            icon: "error",
            title: "Unable to Load Users",
            text: error.message
        });
    }
}

// Display users in the dropdown
function renderUserDropdown(users) {
    const userSelect = document.getElementById("userSelect");

    const currentValue = userSelect.value;

    userSelect.innerHTML = "";

    const defaultOption = document.createElement("option");
    defaultOption.value = "";
    defaultOption.textContent = users.length > 0
        ? "Select a user"
        : "No matching users found";

    userSelect.appendChild(defaultOption);

    users.forEach(user => {
        const option = document.createElement("option");

        option.value = user._id;

        option.textContent =
            `${user.fullName} (${(user.role || "").replaceAll("_", " ")}) - ${user.email}`;

        userSelect.appendChild(option);
    });

    if (currentValue && users.some(user => user._id === currentValue)) {
        userSelect.value = currentValue;
    } else if (
        selectedAccessUser &&
        users.some(user => user._id === selectedAccessUser._id)
    ) {
        userSelect.value = selectedAccessUser._id;
    } else {
        userSelect.value = "";
    }
}

// Filter users while typing
function handleUserSearch() {
    const searchInput = document.getElementById("userSearchInput");

    if (!searchInput) return;

    const searchValue = searchInput.value.trim().toLowerCase();

    const filteredUsers = accessUsers.filter(user => {
        const fullName = String(user.fullName || "").toLowerCase();
        const email = String(user.email || "").toLowerCase();
        const role = String(user.role || "")
            .replaceAll("_", " ")
            .toLowerCase();

        return (
            fullName.includes(searchValue) ||
            email.includes(searchValue) ||
            role.includes(searchValue)
        );
    });

    renderUserDropdown(filteredUsers);
}

// Handle dropdown selection
async function handleUserSelection() {
    const userSelect = document.getElementById("userSelect");
    const userId = userSelect.value;

    if (!userId) {
        selectedAccessUser = null;
        clearPermissionView();
        return;
    }

    const user = accessUsers.find(item => item._id === userId);

    if (!user) {
        clearPermissionView();
        return;
    }

    selectedAccessUser = user;

    showSelectedUser(user);
    showPermissionLoading();

    try {
        const data = await accessApiRequest(
            `${ACCESS_USERS_URL}/${userId}/permissions`
        );

        // Ignore old responses if another user was selected
        if (!selectedAccessUser || selectedAccessUser._id !== userId) {
            return;
        }

        renderPermissionTable(data.permissions || []);

    } catch (error) {
        if (!selectedAccessUser || selectedAccessUser._id !== userId) {
            return;
        }

        document.getElementById("permissionContent").innerHTML = `
            <div class="permission-empty">
                <i class="fa-solid fa-triangle-exclamation"></i>
                <h6>Unable to Load Permissions</h6>
                <p>${escapeAccessHtml(error.message)}</p>
            </div>
        `;

        document.getElementById("permissionActions").style.display = "none";

        Swal.fire({
            icon: "error",
            title: "Permission Loading Failed",
            text: error.message
        });
    }
}

function showSelectedUser(user) {
    const branchName = user.branch?.branchName || user.branchName || "Not assigned";
    const branchCode = user.branch?.branchCode || "";

    document.getElementById("selectedUserInfo").innerHTML = `
        <div class="user-details">
            <div class="user-avatar">
                ${escapeAccessHtml((user.fullName || "U").charAt(0).toUpperCase())}
            </div>

            <h6>${escapeAccessHtml(user.fullName || "Unknown User")}</h6>
            <div class="user-email">${escapeAccessHtml(user.email || "")}</div>

            <div class="user-detail-row">
                <span>Role</span>
                <span class="role-badge">${escapeAccessHtml((user.role || "").replaceAll("_", " "))}</span>
            </div>

            <div class="user-detail-row">
                <span>Branch</span>
                <span>${escapeAccessHtml(branchName)} ${escapeAccessHtml(branchCode)}</span>
            </div>

            <div class="user-detail-row">
                <span>Status</span>
                <span>${user.isActive === false ? "Inactive" : "Active"}</span>
            </div>
        </div>
    `;
}

function showPermissionLoading() {
    document.getElementById("permissionContent").innerHTML = `
        <div class="permission-empty">
            <i class="fa-solid fa-spinner fa-spin"></i>
            <h6>Loading Permissions</h6>
            <p>Please wait...</p>
        </div>
    `;

    document.getElementById("permissionActions").style.display = "none";
}

function clearPermissionView() {
    document.getElementById("selectedUserInfo").innerHTML = `
        <div class="empty-user">
            <i class="fa-solid fa-users"></i>
            <p>Select a user to view their details.</p>
        </div>
    `;

    document.getElementById("permissionContent").innerHTML = `
        <div class="permission-empty">
            <i class="fa-solid fa-shield-halved"></i>
            <h6>No User Selected</h6>
            <p>Select a user to manage their permissions.</p>
        </div>
    `;

    document.getElementById("permissionActions").style.display = "none";
    document.getElementById("permissionCount").textContent = "0 permissions enabled";
}

// Render permission table
function renderPermissionTable(savedPermissions = []) {
    const savedMap = new Map(
        savedPermissions.map(permission => [
            permission.page,
            permission.actions || {}
        ])
    );

    let rows = "";

    permissionPages.forEach(page => {
        const actions = savedMap.get(page.page) || {};

        rows += `
            <tr>
                <td>
                    <div class="permission-page-name">
                        ${escapeAccessHtml(page.label)}
                        <span class="permission-page-category">
                            ${escapeAccessHtml(page.category)}
                        </span>
                    </div>
                </td>

                ${permissionActions.map(action => `
                    <td>
                        <input
                            type="checkbox"
                            class="permission-checkbox"
                            data-page="${page.page}"
                            data-action="${action}"
                            ${actions[action] === true ? "checked" : ""}
                            aria-label="${page.label} ${action}"
                        >
                    </td>
                `).join("")}
            </tr>
        `;
    });

    document.getElementById("permissionContent").innerHTML = `
        <div class="permission-table-wrapper">
            <table class="permission-table">
                <thead>
                    <tr>
                        <th>Page</th>
                        <th>View</th>
                        <th>Add</th>
                        <th>Edit</th>
                        <th>Delete</th>
                        <th>Print</th>
                        <th>Others</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>
        </div>
    `;

    document.getElementById("permissionActions").style.display = "flex";

    document.querySelectorAll(".permission-checkbox").forEach(checkbox => {
        checkbox.addEventListener("change", updatePermissionCount);
    });

    updatePermissionCount();
}

function updatePermissionCount() {
    const enabledCount = document.querySelectorAll(
        ".permission-checkbox:checked"
    ).length;

    document.getElementById("permissionCount").textContent =
        `${enabledCount} permissions enabled`;
}

function collectUserPermissions() {
    return permissionPages.map(page => {
        const actions = {};

        permissionActions.forEach(action => {
            const checkbox = document.querySelector(
                `.permission-checkbox[data-page="${page.page}"][data-action="${action}"]`
            );

            actions[action] = checkbox ? checkbox.checked : false;
        });

        return {
            page: page.page,
            actions
        };
    });
}

// Save permissions
async function saveUserPermissions() {
    if (!selectedAccessUser) {
        Swal.fire({
            icon: "warning",
            title: "Select a User",
            text: "Please select a user before saving permissions."
        });
        return;
    }

    const saveButton = document.getElementById("savePermissionsBtn");
    const permissions = collectUserPermissions();

    const userId = selectedAccessUser._id;
    const userName = selectedAccessUser.fullName;

    const confirmation = await Swal.fire({
        icon: "question",
        title: "Save Permissions?",
        text: `Update access privileges for ${userName}?`,
        showCancelButton: true,
        confirmButtonText: "Yes, Save",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#142B46"
    });

    if (!confirmation.isConfirmed) return;

    saveButton.disabled = true;
    saveButton.innerHTML = `
        <i class="fa-solid fa-spinner fa-spin me-2"></i>Saving...
    `;

    try {
        const data = await accessApiRequest(
            `${ACCESS_USERS_URL}/${userId}/permissions`,
            {
                method: "PUT",
                body: JSON.stringify({ permissions })
            }
        );

        if (!selectedAccessUser || selectedAccessUser._id !== userId) {
            return;
        }

        renderPermissionTable(data.permissions || permissions);

        Swal.fire({
            icon: "success",
            title: "Permissions Saved",
            text: "User access privileges have been updated successfully.",
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Save Failed",
            text: error.message
        });
    } finally {
        saveButton.disabled = false;
        saveButton.innerHTML = `
            <i class="fa-solid fa-floppy-disk me-2"></i>Save Permissions
        `;
    }
}

// Reset permissions in the interface
async function resetUserPermissions() {
    if (!selectedAccessUser) return;

    const confirmation = await Swal.fire({
        icon: "warning",
        title: "Reset All Permissions?",
        text: "This will remove all page and action permissions from this user.",
        showCancelButton: true,
        confirmButtonText: "Yes, Reset All",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#dc3545"
    });

    if (!confirmation.isConfirmed) return;

    document.querySelectorAll(".permission-checkbox").forEach(checkbox => {
        checkbox.checked = false;
    });

    updatePermissionCount();

    Swal.fire({
        icon: "info",
        title: "Permissions Reset",
        text: "All permissions are now unchecked. Click Save Permissions to apply this change.",
        confirmButtonColor: "#142B46"
    });
}

function escapeAccessHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}
