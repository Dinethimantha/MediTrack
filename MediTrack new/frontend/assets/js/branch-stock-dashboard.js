const BRANCH_DASHBOARD_API = "http://localhost:5000/api";

let branchDashboardUser = null;
let branchSelectChoices = null;

document.addEventListener("DOMContentLoaded", () => {
    const branchSelect = document.getElementById("dashboardBranchSelect");

    try {
        const storedUser = localStorage.getItem("meditrackUser");
        branchDashboardUser = storedUser ? JSON.parse(storedUser) : null;
    } catch (error) {
        console.error("Unable to read logged-in user:", error);
        branchDashboardUser = null;
    }

    if (branchSelect) {
        branchSelect.addEventListener("change", () => {
            if (branchDashboardUser?.role !== "admin") {
                return;
            }

            loadBranchDashboard(branchSelect.value);
        });
    }

    loadBranchDashboard();
});

const branchDashboardRequest = async (endpoint) => {
    const token = localStorage.getItem("meditrackToken");

    if (!token) {
        throw new Error("Please log in to continue.");
    }

    const response = await fetch(`${BRANCH_DASHBOARD_API}${endpoint}`, {
        method: "GET",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to load dashboard data.");
    }

    return data;
};

const getBranchDashboardUser = () => {
    return branchDashboardUser || {};
};

const getBranchDashboardUserRole = () => {
    return getBranchDashboardUser().role || "";
};

const getBranchDashboardAssignedBranch = () => {
    const user = getBranchDashboardUser();

    const branch = user.branch;

    if (!branch) {
        return "";
    }

    if (typeof branch === "string") {
        return branch;
    }

    return branch._id || branch.id || "";
};

const getBranchDashboardBranchId = (branch) => {
    if (!branch) {
        return "";
    }

    if (typeof branch === "string") {
        return branch;
    }

    return branch._id || branch.id || "";
};

const escapeDashboardText = (value) => {
    return String(value ?? "").replace(/[&<>"']/g, (character) => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return entities[character];
    });
};

const formatDashboardDate = (date) => {
    if (!date) return "-";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
        return "-";
    }

    return parsedDate.toLocaleDateString("en-GB");
};

const loadBranchDashboard = async (branchId = "") => {
    try {
        const role = getBranchDashboardUserRole();
        const isAdmin = role === "admin";

        let selectedBranchId = branchId;

        if (!isAdmin) {
            selectedBranchId = getBranchDashboardAssignedBranch();

            if (!selectedBranchId) {
                throw new Error(
                    "Your account does not have an assigned branch. Please contact the administrator."
                );
            }
        }

        let endpoint = selectedBranchId
            ? `/dashboard/overview?branch=${encodeURIComponent(selectedBranchId)}`
            : "/dashboard/overview";

        let data = await branchDashboardRequest(endpoint);

        if (!data.success) {
            throw new Error(data.message || "Dashboard loading failed.");
        }

        // If the backend returns the selected branch, use it to confirm
        // the branch displayed for non-admin users.
        if (!isAdmin && !selectedBranchId) {
            selectedBranchId = getBranchDashboardBranchId(data.selectedBranch);

            if (!selectedBranchId) {
                throw new Error("Unable to identify your assigned branch.");
            }

            endpoint = `/dashboard/overview?branch=${encodeURIComponent(selectedBranchId)}`;

            data = await branchDashboardRequest(endpoint);

            if (!data.success) {
                throw new Error(data.message || "Dashboard loading failed.");
            }
        }

        populateBranchOptions(
            data.branches || [],
            data.selectedBranch,
            selectedBranchId,
            isAdmin
        );

        updateBranchSummary(data.summary || {});

        renderAvailableStock(data.availableMedicines || []);

        renderExpiryTable(
            "branchExpiringBody",
            data.expiringBatches || [],
            "No batches are expiring within the next 7 days."
        );

        renderExpiryTable(
            "branchExpiredBody",
            data.expiredBatches || [],
            "No expired batches found."
        );

    } catch (error) {
        console.error("Branch inventory error:", error);

        showBranchDashboardError(
            "Unable to load branch inventory. " + error.message
        );
    }
};

const populateBranchOptions = (
    branches,
    selectedBranch,
    assignedBranchId = "",
    isAdmin = false
) => {
    const select = document.getElementById("dashboardBranchSelect");

    if (!select) return;

    if (branchSelectChoices) {
        branchSelectChoices.destroy();
        branchSelectChoices = null;
    }

    if (isAdmin) {
        select.disabled = false;
        select.title = "Search and select a branch";

        select.innerHTML = `
            <option value="">All Branches</option>

            ${branches.map(branch => `
                <option value="${escapeDashboardText(branch._id)}">
                    ${escapeDashboardText(branch.branchName)}
                    ${branch.branchCode
                        ? ` (${escapeDashboardText(branch.branchCode)})`
                        : ""}
                </option>
            `).join("")}
        `;

        const selectedBranchId = getBranchDashboardBranchId(selectedBranch);

        select.value = selectedBranchId || "";

        branchSelectChoices = new Choices(select, {
            searchEnabled: true,
            searchChoices: true,
            searchFields: ["label", "value"],
            searchPlaceholderValue: "Type branch name to search...",
            noResultsText: "No matching branches found",
            noChoicesText: "No branches available",
            itemSelectText: "",
            shouldSort: false,
            shouldSortItems: false,
            allowHTML: false,
            position: "bottom",
            fuseOptions: {
                threshold: 0.3
            }
        });

        return;
    }

    // Branch managers and cashiers can only view their assigned branch.
    select.disabled = true;
    select.title = "You can only view your assigned branch";

    const assignedBranch = branches.find(branch => {
        return String(branch._id) === String(assignedBranchId);
    });

    const branchToDisplay = assignedBranch ||
        (getBranchDashboardBranchId(selectedBranch) === assignedBranchId
            ? selectedBranch
            : null);

    if (!branchToDisplay) {
        select.innerHTML = `
            <option value="${escapeDashboardText(assignedBranchId)}">
                Assigned Branch
            </option>
        `;

        select.value = assignedBranchId;
        return;
    }

    select.innerHTML = `
        <option value="${escapeDashboardText(assignedBranchId)}">
            ${escapeDashboardText(branchToDisplay.branchName || "Assigned Branch")}
            ${branchToDisplay.branchCode
                ? ` (${escapeDashboardText(branchToDisplay.branchCode)})`
                : ""}
        </option>
    `;

    select.value = assignedBranchId;
};

const updateBranchSummary = (summary) => {
    const summaryElements = {
        branchTotalMedicines: summary.totalMedicines ?? 0,
        branchAvailableUnits: summary.totalAvailableUnits ?? 0,
        branchLowStock: summary.lowStockCount ?? 0,
        branchExpiring: summary.expiringBatchCount ?? 0,
        branchExpired: summary.expiredBatchCount ?? 0
    };

    Object.entries(summaryElements).forEach(([id, value]) => {
        const element = document.getElementById(id);

        if (element) {
            element.textContent = value;
        }
    });
};

const renderAvailableStock = (medicines) => {
    const tbody = document.getElementById("branchAvailableStockBody");

    if (!tbody) return;

    if (medicines.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="empty-state">
                    No available medicine stock found.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = medicines.map(medicine => {
        const isLow = medicine.stockStatus === "Low Stock";

        return `
            <tr>
                <td>
                    <strong class="invoice-number">
                        ${escapeDashboardText(medicine.medicineName)}
                    </strong>
                </td>

                <td>${escapeDashboardText(medicine.medicineCode || "-")}</td>

                <td>${escapeDashboardText(medicine.category || "-")}</td>

                <td>
                    ${Number(medicine.availableQuantity) || 0}
                    ${escapeDashboardText(medicine.unit || "")}
                </td>

                <td>${Number(medicine.reorderLevel) || 0}</td>

                <td>
                    <span class="status-badge ${isLow ? "status-pending" : "status-paid"}">
                        ${isLow ? "Low Stock" : "Available"}
                    </span>
                </td>
            </tr>
        `;
    }).join("");
};

const renderExpiryTable = (elementId, batches, emptyMessage) => {
    const tbody = document.getElementById(elementId);

    if (!tbody) return;

    if (batches.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-state">
                    ${escapeDashboardText(emptyMessage)}
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = batches.map(batch => `
        <tr>
            <td>
                <strong class="invoice-number">
                    ${escapeDashboardText(
                        batch.medicine?.medicineName || "Unknown Medicine"
                    )}
                </strong>
            </td>

            <td>
                ${escapeDashboardText(batch.branch?.branchName || "-")}
            </td>

            <td>
                ${escapeDashboardText(batch.batchNumber || "-")}
            </td>

            <td>
                ${Number(batch.availableQuantity) || 0}
            </td>

            <td>
                ${formatDashboardDate(batch.expiryDate)}
            </td>
        </tr>
    `).join("");
};

const showBranchDashboardError = (message) => {
    const tableIds = [
        "branchAvailableStockBody",
        "branchExpiringBody",
        "branchExpiredBody"
    ];

    tableIds.forEach(id => {
        const tbody = document.getElementById(id);

        if (!tbody) return;

        const columnCount = id === "branchAvailableStockBody" ? 6 : 5;

        tbody.innerHTML = `
            <tr>
                <td colspan="${columnCount}" class="empty-state">
                    ${escapeDashboardText(message)}
                </td>
            </tr>
        `;
    });

    updateBranchSummary({});
};