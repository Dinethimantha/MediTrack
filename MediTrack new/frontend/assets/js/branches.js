
const BRANCH_API = "http://localhost:5000/api/branches";

let branches = [];
let branchModal;

document.addEventListener("DOMContentLoaded", () => {
    const modalElement = document.getElementById("branchModal");

    branchModal = new bootstrap.Modal(modalElement);

    loadBranches();

    document.getElementById("addBranchBtn").addEventListener("click", openAddModal);
    document.getElementById("branchForm").addEventListener("submit", saveBranch);
    document.getElementById("branchSearch").addEventListener("input", renderBranches);
    document.getElementById("branchStatusFilter").addEventListener("change", renderBranches);
    document.getElementById("refreshBranches").addEventListener("click", loadBranches);

    document.getElementById("branchCode").addEventListener("input", event => {
        event.target.value = event.target.value.toUpperCase();
    });
});

function getBranchHeaders() {
    return {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${localStorage.getItem("meditrackToken")}`
    };
}

async function branchRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            ...getBranchHeaders(),
            ...(options.headers || {})
        }
    });

    const data = await response.json();

    if (!response.ok || data.success === false) {
        throw new Error(data.message || "Branch operation failed.");
    }

    return data;
}

async function loadBranches() {
    const tbody = document.getElementById("branchesTableBody");

    tbody.innerHTML = `
        <tr>
            <td colspan="7" class="text-center py-5">
                Loading branches...
            </td>
        </tr>
    `;

    try {
        const data = await branchRequest(BRANCH_API);

        branches = data.branches || [];

        updateBranchStatistics();
        renderBranches();

    } catch (error) {
        console.error("Branch loading error:", error);

        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-branches">
                    <i class="fa-solid fa-circle-exclamation"></i>
                    ${escapeBranchHTML(error.message)}
                </td>
            </tr>
        `;

        Swal.fire({
            icon: "error",
            title: "Unable to Load Branches",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

function updateBranchStatistics() {
    const total = branches.length;
    const active = branches.filter(branch => branch.isActive !== false).length;
    const inactive = total - active;

    document.getElementById("totalBranches").textContent = total;
    document.getElementById("activeBranches").textContent = active;
    document.getElementById("inactiveBranches").textContent = inactive;
}

function renderBranches() {
    const tbody = document.getElementById("branchesTableBody");
    const searchValue = document.getElementById("branchSearch").value.trim().toLowerCase();
    const statusValue = document.getElementById("branchStatusFilter").value;

    const filteredBranches = branches.filter(branch => {
        const searchableText = [
            branch.branchName,
            branch.branchCode,
            branch.city,
            branch.phone,
            branch.email
        ].join(" ").toLowerCase();

        const matchesSearch = searchableText.includes(searchValue);
        const isActive = branch.isActive !== false;

        const matchesStatus =
            statusValue === "all" ||
            (statusValue === "active" && isActive) ||
            (statusValue === "inactive" && !isActive);

        return matchesSearch && matchesStatus;
    });

    document.getElementById("branchCount").textContent =
        `Showing ${filteredBranches.length} of ${branches.length} branches`;

    if (filteredBranches.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-branches">
                    <i class="fa-solid fa-building-circle-exclamation"></i>
                    No branches found.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filteredBranches.map(branch => {
        const isActive = branch.isActive !== false;
        const initials = getBranchInitials(branch.branchName);

        return `
            <tr>
                <td>
                    <div class="branch-name-cell">
                        <div class="branch-avatar">
                            ${escapeBranchHTML(initials)}
                        </div>
                        <div>
                            <strong>${escapeBranchHTML(branch.branchName)}</strong>
                            <small>${escapeBranchHTML(branch.province || "Sri Lanka")}</small>
                        </div>
                    </div>
                </td>

                <td>
                    <span class="branch-code">
                        ${escapeBranchHTML(branch.branchCode)}
                    </span>
                </td>

                <td>${escapeBranchHTML(branch.city)}</td>

                <td>${escapeBranchHTML(branch.phone)}</td>

                <td>${escapeBranchHTML(branch.email || "N/A")}</td>

                <td>
                    <span class="branch-status ${isActive ? "active" : "inactive"}">
                        ${isActive ? "Active" : "Inactive"}
                    </span>
                </td>

                <td>
                    <div class="branch-actions">
                        <button
                            class="branch-action-btn"
                            title="View Branch"
                            onclick="viewBranch('${branch._id}')"
                        >
                            <i class="fa-regular fa-eye"></i>
                        </button>

                        ${isActive ? `
                            <button
                                class="branch-action-btn"
                                title="Edit Branch"
                                onclick="editBranch('${branch._id}')"
                            >
                                <i class="fa-solid fa-pen"></i>
                            </button>

                            <button
                                class="branch-action-btn delete"
                                title="Deactivate Branch"
                                onclick="deactivateBranch('${branch._id}')"
                            >
                                <i class="fa-solid fa-ban"></i>
                            </button>
                        ` : `
                            <button
                                class="branch-action-btn"
                                title="Reactivate Branch"
                                onclick="reactivateBranch('${branch._id}')"
                            >
                                <i class="fa-solid fa-rotate-left"></i>
                            </button>
                        `}
                    </div>
                </td>
            </tr>
        `;
    }).join("");
}

function openAddModal() {
    document.getElementById("branchForm").reset();
    document.getElementById("branchId").value = "";
    document.getElementById("branchModalTitle").textContent = "Add New Branch";
    document.getElementById("saveBranchBtn").textContent = "Save Branch";
    document.getElementById("branchCode").disabled = false;

    branchModal.show();
}

async function saveBranch(event) {
    event.preventDefault();

    const branchId = document.getElementById("branchId").value;

    const branchData = {
        branchName: document.getElementById("branchName").value.trim(),
        branchCode: document.getElementById("branchCode").value.trim().toUpperCase(),
        city: document.getElementById("branchCity").value.trim(),
        province: document.getElementById("branchProvince").value,
        address: document.getElementById("branchAddress").value.trim(),
        phone: document.getElementById("branchPhone").value.trim(),
        email: document.getElementById("branchEmail").value.trim()
    };

    const saveButton = document.getElementById("saveBranchBtn");

    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {
        const url = branchId
            ? `${BRANCH_API}/${branchId}`
            : BRANCH_API;

        const method = branchId ? "PUT" : "POST";

        const data = await branchRequest(url, {
            method,
            body: JSON.stringify(branchData)
        });

        branchModal.hide();

        await loadBranches();

        Swal.fire({
            icon: "success",
            title: branchId ? "Branch Updated" : "Branch Created",
            text: data.message,
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Unable to Save Branch",
            text: error.message,
            confirmButtonColor: "#142B46"
        });

    } finally {
        saveButton.disabled = false;
        saveButton.textContent = branchId ? "Update Branch" : "Save Branch";
    }
}

async function viewBranch(branchId) {
    try {
        const data = await branchRequest(`${BRANCH_API}/${branchId}`);
        const branch = data.branch;

        Swal.fire({
            title: escapeBranchHTML(branch.branchName),
            html: `
                <div class="text-start branch-details">
                    <p><strong>Branch Code:</strong> ${escapeBranchHTML(branch.branchCode)}</p>
                    <p><strong>Address:</strong> ${escapeBranchHTML(branch.address)}</p>
                    <p><strong>City:</strong> ${escapeBranchHTML(branch.city)}</p>
                    <p><strong>Province:</strong> ${escapeBranchHTML(branch.province)}</p>
                    <p><strong>Phone:</strong> ${escapeBranchHTML(branch.phone)}</p>
                    <p><strong>Email:</strong> ${escapeBranchHTML(branch.email || "N/A")}</p>
                    <p><strong>Status:</strong> ${branch.isActive !== false ? "Active" : "Inactive"}</p>
                </div>
            `,
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Unable to View Branch",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

function editBranch(branchId) {
    const branch = branches.find(item => item._id === branchId);

    if (!branch) {
        Swal.fire({
            icon: "error",
            title: "Branch Not Found",
            text: "Please refresh the branch list.",
            confirmButtonColor: "#142B46"
        });
        return;
    }

    document.getElementById("branchId").value = branch._id;
    document.getElementById("branchName").value = branch.branchName || "";
    document.getElementById("branchCode").value = branch.branchCode || "";
    document.getElementById("branchCity").value = branch.city || "";
    document.getElementById("branchProvince").value = branch.province || "";
    document.getElementById("branchAddress").value = branch.address || "";
    document.getElementById("branchPhone").value = branch.phone || "";
    document.getElementById("branchEmail").value = branch.email || "";

    document.getElementById("branchModalTitle").textContent = "Edit Branch";
    document.getElementById("saveBranchBtn").textContent = "Update Branch";
    document.getElementById("branchCode").disabled = false;

    branchModal.show();
}

async function deactivateBranch(branchId) {
    const branch = branches.find(item => item._id === branchId);

    if (!branch) return;

    const result = await Swal.fire({
        icon: "warning",
        title: "Deactivate Branch?",
        text: `Are you sure you want to deactivate ${branch.branchName}?`,
        showCancelButton: true,
        confirmButtonText: "Yes, Deactivate",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#D9534F",
        cancelButtonColor: "#718294"
    });

    if (!result.isConfirmed) return;

    try {
        const data = await branchRequest(
            `${BRANCH_API}/${branchId}/deactivate`,
            { method: "PATCH" }
        );

        await loadBranches();

        Swal.fire({
            icon: "success",
            title: "Branch Deactivated",
            text: data.message,
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Unable to Deactivate",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

async function reactivateBranch(branchId) {
    const branch = branches.find(item => item._id === branchId);

    if (!branch) return;

    const result = await Swal.fire({
        icon: "question",
        title: "Reactivate Branch?",
        text: `Are you sure you want to reactivate ${branch.branchName}?`,
        showCancelButton: true,
        confirmButtonText: "Yes, Reactivate",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#16A085",
        cancelButtonColor: "#718294"
    });

    if (!result.isConfirmed) return;

    try {
        const data = await branchRequest(
            `${BRANCH_API}/${branchId}/reactivate`,
            { method: "PATCH" }
        );

        await loadBranches();

        Swal.fire({
            icon: "success",
            title: "Branch Reactivated",
            text: data.message,
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Unable to Reactivate",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

function getBranchInitials(name) {
    return String(name || "B")
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map(word => word.charAt(0).toUpperCase())
        .join("");
}

function escapeBranchHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}
