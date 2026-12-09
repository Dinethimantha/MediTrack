
const BRANCH_CASHIERS_API = "http://localhost:5000/api/users/my-branch/cashiers";

let branchCashiers = [];

document.addEventListener("DOMContentLoaded", () => {
    loadBranchCashiers();

    document.getElementById("refreshCashiers").addEventListener("click", loadBranchCashiers);
    document.getElementById("cashierSearch").addEventListener("input", renderCashiers);
    document.getElementById("statusFilter").addEventListener("change", renderCashiers);
});

async function loadBranchCashiers() {
    const tableBody = document.getElementById("cashiersTableBody");

    tableBody.innerHTML = `
        <tr>
            <td colspan="7" class="table-message">
                <i class="fa-solid fa-spinner fa-spin"></i>
                Loading cashiers...
            </td>
        </tr>
    `;

    const token = localStorage.getItem("meditrackToken");

    if (!token) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="table-message">
                    Please log in to view branch cashiers.
                </td>
            </tr>
        `;
        return;
    }

    try {
        const response = await fetch(BRANCH_CASHIERS_API, {
            method: "GET",
            headers: {
                "Authorization": `Bearer ${token}`,
                "Content-Type": "application/json"
            }
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || "Unable to load branch cashiers.");
        }

        branchCashiers = Array.isArray(data.cashiers) ? data.cashiers : [];

        document.getElementById("totalCashiers").textContent = branchCashiers.length;
        document.getElementById("activeCashiers").textContent =
            branchCashiers.filter(cashier => cashier.isActive).length;
        document.getElementById("inactiveCashiers").textContent =
            branchCashiers.filter(cashier => !cashier.isActive).length;

        renderCashiers();

    } catch (error) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="table-message">
                    ${escapeCashierText(error.message)}
                </td>
            </tr>
        `;

        Swal.fire({
            icon: "error",
            title: "Unable to Load Cashiers",
            text: error.message
        });
    }
}

function renderCashiers() {
    const tableBody = document.getElementById("cashiersTableBody");
    const searchValue = document.getElementById("cashierSearch").value.trim().toLowerCase();
    const statusValue = document.getElementById("statusFilter").value;

    const filteredCashiers = branchCashiers.filter(cashier => {
        const name = (cashier.fullName || "").toLowerCase();
        const email = (cashier.email || "").toLowerCase();
        const phone = (cashier.phone || "").toLowerCase();

        const matchesSearch =
            name.includes(searchValue) ||
            email.includes(searchValue) ||
            phone.includes(searchValue);

        const matchesStatus =
            statusValue === "all" ||
            (statusValue === "active" && cashier.isActive) ||
            (statusValue === "inactive" && !cashier.isActive);

        return matchesSearch && matchesStatus;
    });

    document.getElementById("cashierResultsCount").textContent =
        `Showing ${filteredCashiers.length} of ${branchCashiers.length} cashiers`;

    if (filteredCashiers.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="table-message">
                    <i class="fa-solid fa-users"></i>
                    No cashiers found.
                </td>
            </tr>
        `;
        return;
    }

    tableBody.innerHTML = filteredCashiers.map(cashier => {
        const fullName = cashier.fullName || "Unknown";
        const initials = getCashierInitials(fullName);
        const statusClass = cashier.isActive ? "status-active" : "status-inactive";
        const statusText = cashier.isActive ? "Active" : "Inactive";

        const branchName = cashier.branch?.branchName || "Assigned Branch";
        const joinedDate = cashier.createdAt
            ? new Date(cashier.createdAt).toLocaleDateString("en-GB")
            : "N/A";

        return `
            <tr>
                <td>
                    <div class="cashier-name">
                        <div class="cashier-avatar">${escapeCashierText(initials)}</div>
                        <strong>${escapeCashierText(fullName)}</strong>
                    </div>
                </td>

                <td class="cashier-email">${escapeCashierText(cashier.email || "N/A")}</td>
                <td>${escapeCashierText(cashier.phone || "N/A")}</td>
                <td><span class="role-label">${escapeCashierText(cashier.role || "cashier")}</span></td>
                <td>${escapeCashierText(branchName)}</td>
                <td><span class="status-label ${statusClass}">${statusText}</span></td>
                <td>${joinedDate}</td>
            </tr>
        `;
    }).join("");
}

function getCashierInitials(name) {
    return name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(part => part.charAt(0).toUpperCase())
        .join("");
}

function escapeCashierText(value) {
    return String(value).replace(/[&<>"']/g, character => {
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
