
const USER_API = `${API_URL}/users`;
const BRANCH_API = `${API_URL}/branches`;

let users = [];
let branches = [];
let editingUserId = null;

let userModal;

document.addEventListener("DOMContentLoaded", () => {
    const modalElement = document.getElementById("userModal");

    if (modalElement) {
        userModal = bootstrap.Modal.getOrCreateInstance(modalElement);
    }

    document.getElementById("addUserBtn")?.addEventListener("click", openCreateModal);
    document.getElementById("refreshUsersBtn")?.addEventListener("click", loadUsers);
    document.getElementById("userForm")?.addEventListener("submit", saveUser);

    document.getElementById("searchUser")?.addEventListener("input", filterUsers);
    document.getElementById("roleFilter")?.addEventListener("change", filterUsers);
    document.getElementById("branchFilter")?.addEventListener("change", filterUsers);
    document.getElementById("statusFilter")?.addEventListener("change", filterUsers);

    document.getElementById("usersTableBody")?.addEventListener("click", handleUserActions);

    loadInitialData();
});

function getToken() {
    return localStorage.getItem("meditrackToken");
}

function getHeaders() {
    return {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getToken()}`
    };
}

async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            ...getHeaders(),
            ...(options.headers || {})
        }
    });

    let data;

    try {
        data = await response.json();
    } catch (error) {
        data = {};
    }

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

async function loadInitialData() {
    try {
        await Promise.all([
            loadBranches(),
            loadUsers()
        ]);
    } catch (error) {
        console.error("User Management loading error:", error);
    }
}

async function loadBranches() {
    try {
        const data = await apiRequest(BRANCH_API);

        branches = Array.isArray(data.branches)
            ? data.branches
            : Array.isArray(data.data)
                ? data.data
                : [];

        populateBranchDropdowns();
    } catch (error) {
        console.error("Branch loading error:", error);

        Swal.fire({
            icon: "error",
            title: "Branch Loading Failed",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

function populateBranchDropdowns() {
    const branchSelect = document.getElementById("branch");
    const branchFilter = document.getElementById("branchFilter");

    if (branchSelect) {
        branchSelect.innerHTML = '<option value="">Select Branch</option>';

        branches.forEach(branch => {
            const option = document.createElement("option");
            option.value = branch._id;
            option.textContent = `${branch.branchName} (${branch.branchCode})`;

            branchSelect.appendChild(option);
        });
    }

    if (branchFilter) {
        branchFilter.innerHTML = '<option value="">All Branches</option>';

        branches.forEach(branch => {
            const option = document.createElement("option");
            option.value = branch._id;
            option.textContent = branch.branchName;

            branchFilter.appendChild(option);
        });
    }
}

async function loadUsers() {
    const tableBody = document.getElementById("usersTableBody");

    if (tableBody) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center py-5">
                    <i class="fa-solid fa-spinner fa-spin"></i>
                    Loading users...
                </td>
            </tr>
        `;
    }

    try {
        const data = await apiRequest(USER_API);

        users = Array.isArray(data.users)
            ? data.users
            : Array.isArray(data.data)
                ? data.data
                : [];

        updateStatistics();
        filterUsers();
    } catch (error) {
        console.error("User loading error:", error);

        if (tableBody) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="text-center text-danger py-5">
                        Unable to load users: ${escapeHTML(error.message)}
                    </td>
                </tr>
            `;
        }

        Swal.fire({
            icon: "error",
            title: "Unable to Load Users",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

function updateStatistics() {
    const total = users.length;
    const managers = users.filter(user => user.role === "branch_manager").length;
    const cashiers = users.filter(user => user.role === "cashier").length;
    const active = users.filter(user => user.isActive === true).length;

    document.getElementById("totalUsers").textContent = total;
    document.getElementById("totalManagers").textContent = managers;
    document.getElementById("totalCashiers").textContent = cashiers;
    document.getElementById("activeUsers").textContent = active;
}

function filterUsers() {
    const searchValue = document.getElementById("searchUser").value
        .toLowerCase()
        .trim();

    const roleValue = document.getElementById("roleFilter").value;
    const branchValue = document.getElementById("branchFilter").value;
    const statusValue = document.getElementById("statusFilter").value;

    const filteredUsers = users.filter(user => {
        const branchId = getBranchId(user.branch);

        const matchesSearch =
            (user.fullName || "").toLowerCase().includes(searchValue) ||
            (user.email || "").toLowerCase().includes(searchValue) ||
            (user.phone || "").toLowerCase().includes(searchValue);

        const matchesRole = !roleValue || user.role === roleValue;
        const matchesBranch = !branchValue || branchId === branchValue;

        const matchesStatus =
            !statusValue ||
            (statusValue === "active" && user.isActive === true) ||
            (statusValue === "inactive" && user.isActive === false);

        return matchesSearch && matchesRole && matchesBranch && matchesStatus;
    });

    renderUsers(filteredUsers);

    document.getElementById("userCountText").textContent =
        `Showing ${filteredUsers.length} of ${users.length} users`;
}

function renderUsers(filteredUsers) {
    const tableBody = document.getElementById("usersTableBody");

    if (!filteredUsers.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center py-5">
                    <i class="fa-solid fa-users mb-2 d-block"></i>
                    No users found.
                </td>
            </tr>
        `;
        return;
    }

    tableBody.innerHTML = filteredUsers.map(user => {
        const initials = getInitials(user.fullName);
        const branchName = getBranchName(user.branch);
        const roleInfo = getRoleInfo(user.role);
        const isActive = user.isActive === true;
        const joinedDate = user.createdAt
            ? new Date(user.createdAt).toLocaleDateString()
            : "-";

        const isAdmin = user.role === "admin";

        return `
            <tr>
                <td>
                    <div class="user-info">
                        <div class="user-avatar">${escapeHTML(initials)}</div>
                        <div>
                            <div class="user-name">${escapeHTML(user.fullName || "Unknown")}</div>
                            <div class="user-email">${escapeHTML(user.email || "")}</div>
                        </div>
                    </div>
                </td>

                <td>${escapeHTML(user.phone || "-")}</td>

                <td>
                    <span class="role-badge ${roleInfo.className}">
                        ${roleInfo.label}
                    </span>
                </td>

                <td>${escapeHTML(branchName)}</td>

                <td>
                    <span class="status-badge ${isActive ? "status-active" : "status-inactive"}">
                        ${isActive ? "Active" : "Inactive"}
                    </span>
                </td>

                <td>${joinedDate}</td>

                <td>
                    <div class="user-actions">
                        ${
                            isAdmin
                                ? '<span class="text-muted">Protected</span>'
                                : `
                                    <button class="user-action-btn"
                                        data-action="edit"
                                        data-id="${escapeHTML(user._id)}"
                                        title="Edit User">
                                        <i class="fa-solid fa-pen"></i>
                                    </button>

                                    ${
                                        isActive
                                            ? `
                                                <button class="user-action-btn deactivate-btn"
                                                    data-action="deactivate"
                                                    data-id="${escapeHTML(user._id)}"
                                                    title="Deactivate User">
                                                    <i class="fa-solid fa-user-slash"></i>
                                                </button>
                                            `
                                            : `
                                                <button class="user-action-btn"
                                                    data-action="activate"
                                                    data-id="${escapeHTML(user._id)}"
                                                    title="Activate User">
                                                    <i class="fa-solid fa-user-check"></i>
                                                </button>
                                            `
                                    }
                                `
                        }
                    </div>
                </td>
            </tr>
        `;
    }).join("");
}

function getRoleInfo(role) {
    const roleDetails = {
        admin: {
            label: "Administrator",
            className: "role-admin"
        },
        branch_manager: {
            label: "Branch Manager",
            className: "role-manager"
        },
        cashier: {
            label: "Cashier",
            className: "role-cashier"
        }
    };

    return roleDetails[role] || {
        label: "Unknown",
        className: ""
    };
}

function getBranchId(branch) {
    if (!branch) return "";

    if (typeof branch === "object") {
        return branch._id || branch.id || "";
    }

    return branch;
}

function getBranchName(branch) {
    if (!branch) return "Not Assigned";

    if (typeof branch === "object") {
        return branch.branchName || "Not Assigned";
    }

    const foundBranch = branches.find(item => item._id === branch);

    return foundBranch ? foundBranch.branchName : "Not Assigned";
}

function getInitials(name) {
    if (!name) return "U";

    return name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map(word => word.charAt(0).toUpperCase())
        .join("");
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[character];
    });
}

function openCreateModal() {
    editingUserId = null;

    document.getElementById("userForm").reset();
    document.getElementById("userModalTitle").textContent = "Add New User";
    document.getElementById("saveUserBtn").innerHTML =
        '<i class="fa-solid fa-floppy-disk"></i> Save User';

    document.getElementById("passwordGroup").style.display = "block";
    document.getElementById("password").required = true;
    document.getElementById("password").disabled = false;

    document.getElementById("statusGroup").style.display = "none";
    document.getElementById("isActive").value = "true";

    userModal.show();
}

function openEditModal(userId) {
    const user = users.find(item => item._id === userId);

    if (!user || user.role === "admin") {
        return;
    }

    editingUserId = userId;

    document.getElementById("userForm").reset();

    document.getElementById("userModalTitle").textContent = "Edit User";
    document.getElementById("saveUserBtn").innerHTML =
        '<i class="fa-solid fa-floppy-disk"></i> Update User';

    document.getElementById("fullName").value = user.fullName || "";
    document.getElementById("email").value = user.email || "";
    document.getElementById("phone").value = user.phone || "";
    document.getElementById("role").value = user.role || "";
    document.getElementById("branch").value = getBranchId(user.branch);
    document.getElementById("isActive").value = String(user.isActive);

    document.getElementById("passwordGroup").style.display = "none";
    document.getElementById("password").required = false;
    document.getElementById("password").disabled = true;

    document.getElementById("statusGroup").style.display = "block";

    userModal.show();
}

async function saveUser(event) {
    event.preventDefault();

    const fullName = document.getElementById("fullName").value.trim();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const phone = document.getElementById("phone").value.trim();
    const role = document.getElementById("role").value;
    const branch = document.getElementById("branch").value;
    const isActive = document.getElementById("isActive").value === "true";

    if (!fullName || !email || !phone || !role || !branch) {
        Swal.fire({
            icon: "warning",
            title: "Missing Information",
            text: "Please complete all required fields.",
            confirmButtonColor: "#142B46"
        });
        return;
    }

    if (!editingUserId && password.length < 6) {
        Swal.fire({
            icon: "warning",
            title: "Invalid Password",
            text: "Password must contain at least 6 characters.",
            confirmButtonColor: "#142B46"
        });
        return;
    }

    const payload = {
        fullName,
        email,
        phone,
        role,
        branch
    };

    let url = USER_API;
    let method = "POST";

    if (editingUserId) {
        payload.isActive = isActive;
        url = `${USER_API}/${editingUserId}`;
        method = "PUT";
    } else {
        payload.password = password;
    }

    const saveButton = document.getElementById("saveUserBtn");
    saveButton.disabled = true;
    saveButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';

    try {
        await apiRequest(url, {
            method,
            body: JSON.stringify(payload)
        });

        userModal.hide();

        await loadUsers();

        Swal.fire({
            icon: "success",
            title: "Success",
            text: editingUserId
                ? "User updated successfully."
                : "New user created successfully.",
            confirmButtonColor: "#142B46"
        });

        editingUserId = null;
    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Operation Failed",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    } finally {
        saveButton.disabled = false;
        saveButton.innerHTML = editingUserId
            ? '<i class="fa-solid fa-floppy-disk"></i> Update User'
            : '<i class="fa-solid fa-floppy-disk"></i> Save User';
    }
}

async function handleUserActions(event) {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const userId = button.dataset.id;
    const action = button.dataset.action;

    if (action === "edit") {
        openEditModal(userId);
    }

    if (action === "deactivate") {
        await deactivateUser(userId);
    }

    if (action === "activate") {
        await activateUser(userId);
    }
}

async function deactivateUser(userId) {
    const user = users.find(item => item._id === userId);

    if (!user || user.role === "admin") return;

    const result = await Swal.fire({
        title: "Deactivate User?",
        text: `Are you sure you want to deactivate ${user.fullName}?`,
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: "#D34B4B",
        cancelButtonColor: "#8493A4",
        confirmButtonText: "Yes, Deactivate",
        cancelButtonText: "Cancel"
    });

    if (!result.isConfirmed) return;

    try {
        await apiRequest(`${USER_API}/${userId}/deactivate`, {
            method: "PATCH"
        });

        await loadUsers();

        Swal.fire({
            icon: "success",
            title: "User Deactivated",
            text: "The user account has been deactivated.",
            confirmButtonColor: "#142B46"
        });
    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Failed",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

async function activateUser(userId) {
    const user = users.find(item => item._id === userId);

    if (!user || user.role === "admin") return;

    const result = await Swal.fire({
        title: "Activate User?",
        text: `Are you sure you want to activate ${user.fullName}?`,
        icon: "question",
        showCancelButton: true,
        confirmButtonColor: "#15966F",
        cancelButtonColor: "#8493A4",
        confirmButtonText: "Yes, Activate",
        cancelButtonText: "Cancel"
    });

    if (!result.isConfirmed) return;

    try {
        await apiRequest(`${USER_API}/${userId}`, {
            method: "PUT",
            body: JSON.stringify({
                fullName: user.fullName,
                email: user.email,
                phone: user.phone,
                role: user.role,
                branch: getBranchId(user.branch),
                isActive: true
            })
        });

        await loadUsers();

        Swal.fire({
            icon: "success",
            title: "User Activated",
            text: "The user account is active again.",
            confirmButtonColor: "#142B46"
        });
    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Activation Failed",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}
