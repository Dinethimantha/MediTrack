
const EXPENSE_API = `${API_URL}/expenses`;
const EXPENSE_BRANCH_API = `${API_URL}/branches`;

let expenseRecords = [];
let expenseBranches = [];
let currentExpenseUser = null;
let expenseModalInstance = null;

let expenseFilterTomSelect = null;
let expenseBranchTomSelect = null;

document.addEventListener("DOMContentLoaded", () => {
    currentExpenseUser = JSON.parse(
        localStorage.getItem("meditrackUser") || "{}"
    );

    const modalElement = document.getElementById("expenseModal");

    if (modalElement) {
        expenseModalInstance = new bootstrap.Modal(modalElement);
    }

    document.getElementById("addExpenseBtn")
        ?.addEventListener("click", openAddExpenseModal);

    document.getElementById("expenseForm")
        ?.addEventListener("submit", saveExpense);

    document.getElementById("applyFiltersBtn")
        ?.addEventListener("click", loadExpenses);

    document.getElementById("resetFiltersBtn")
        ?.addEventListener("click", resetExpenseFilters);

    document.getElementById("expenseSearch")
        ?.addEventListener("input", renderExpenses);

    document.getElementById("exportExpensesBtn")
        ?.addEventListener("click", exportExpensesCSV);

    initializeExpensePage();
});

function getExpenseToken() {
    return localStorage.getItem("meditrackToken");
}

async function expenseApiRequest(url, options = {}) {
    const token = getExpenseToken();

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

    let data;

    try {
        data = await response.json();
    } catch (error) {
        throw new Error("Invalid server response.");
    }

    if (response.status === 401) {
        localStorage.removeItem("meditrackToken");
        localStorage.removeItem("meditrackUser");
        window.location.href = "login.html";
        throw new Error("Session expired. Please login again.");
    }

    if (!response.ok || data.success === false) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

function isExpenseAdmin() {
    return currentExpenseUser?.role === "admin";
}

function formatExpenseCurrency(amount) {
    return "Rs. " + Number(amount || 0).toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function formatExpenseDate(dateValue) {
    if (!dateValue) return "-";

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) return "-";

    return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function getLocalDateInputValue(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function escapeExpenseHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

async function initializeExpensePage() {
    if (!currentExpenseUser || !currentExpenseUser.role) {
        window.location.href = "login.html";
        return;
    }

    if (!["admin", "branch_manager"].includes(currentExpenseUser.role)) {
        Swal.fire({
            icon: "error",
            title: "Access Denied",
            text: "You are not allowed to access the Expenses module."
        }).then(() => {
            window.location.href = "dashboard.html";
        });
        return;
    }

    setupExpenseBranchFields();

    await loadExpenseBranches();
    await loadExpenses();
}

function setupExpenseBranchFields() {
    const branchFilter = document.getElementById("branchFilter");
    const branchGroup = document.getElementById("expenseBranchGroup");
    const expenseBranch = document.getElementById("expenseBranch");

    if (!isExpenseAdmin()) {
        if (branchFilter) {
            branchFilter.style.display = "none";
        }

        if (branchGroup) {
            branchGroup.style.display = "none";
        }

        if (expenseBranch) {
            expenseBranch.required = false;
            expenseBranch.disabled = true;
        }
    } else {
        if (branchFilter) {
            branchFilter.style.display = "";
        }

        if (branchGroup) {
            branchGroup.style.display = "";
        }

        if (expenseBranch) {
            expenseBranch.required = true;
            expenseBranch.disabled = false;
        }
    }
}

async function loadExpenseBranches() {
    if (!isExpenseAdmin()) return;

    try {
        const data = await expenseApiRequest(EXPENSE_BRANCH_API);

        console.log("Branches API Response:", data);

        let branches = [];

        if (Array.isArray(data)) {
            branches = data;
        } else if (Array.isArray(data.branches)) {
            branches = data.branches;
        } else if (Array.isArray(data.data)) {
            branches = data.data;
        } else if (Array.isArray(data.data?.branches)) {
            branches = data.data.branches;
        } else if (Array.isArray(data.result?.branches)) {
            branches = data.result.branches;
        }

        expenseBranches = branches;

        const branchFilter = document.getElementById("branchFilter");
        const expenseBranch = document.getElementById("expenseBranch");

        if (!branchFilter || !expenseBranch) {
            console.error("Branch dropdown elements not found.");
            return;
        }

        branchFilter.innerHTML = `
            <option value="">All Branches</option>
        `;

        expenseBranch.innerHTML = `
            <option value="">Select Branch</option>
        `;

        if (expenseBranches.length === 0) {
            console.warn("No branches returned from API.");
            return;
        }

        expenseBranches.forEach(branch => {
            const branchId = branch._id || branch.id;

            if (!branchId) return;

            const branchName = branch.branchName || branch.name || "Unnamed Branch";
            const branchCode = branch.branchCode || "";

            const displayName = branchCode
                ? `${branchName} (${branchCode})`
                : branchName;

            branchFilter.add(new Option(displayName, branchId));
            expenseBranch.add(new Option(displayName, branchId));
        });

        initializeExpenseBranchSearch();

    } catch (error) {
        console.error("Branch loading error:", error);

        Swal.fire({
            icon: "error",
            title: "Branch Loading Failed",
            text: error.message
        });
    }
}

function initializeExpenseBranchSearch() {
    if (typeof TomSelect === "undefined") {
        console.error("Tom Select library is not loaded.");
        return;
    }

    const branchFilter = document.getElementById("branchFilter");
    const expenseBranch = document.getElementById("expenseBranch");

    if (!branchFilter || !expenseBranch) return;

    if (expenseFilterTomSelect) {
        expenseFilterTomSelect.destroy();
        expenseFilterTomSelect = null;
    }

    if (expenseBranchTomSelect) {
        expenseBranchTomSelect.destroy();
        expenseBranchTomSelect = null;
    }

    const commonSettings = {
        create: false,
        maxOptions: null,
        searchField: ["text"],
        placeholder: "Search or select a branch...",
        allowEmptyOption: true,
        closeAfterSelect: true,
        hideSelected: false,
        selectOnTab: true,
        openOnFocus: true,
        preload: true,
        render: {
            no_results: function () {
                return `
                    <div class="no-results">
                        No matching branches found
                    </div>
                `;
            },
            option: function (data, escape) {
                return `
                    <div class="branch-option">
                        ${escape(data.text)}
                    </div>
                `;
            }
        }
    };

    expenseFilterTomSelect = new TomSelect(branchFilter, {
        ...commonSettings
    });

    expenseBranchTomSelect = new TomSelect(expenseBranch, {
        ...commonSettings
    });

    console.log("Expense branch dropdowns initialized.");
    console.log("Available branches:", expenseBranches.length);
}

function setExpenseBranchValue(value) {
    const expenseBranch = document.getElementById("expenseBranch");

    if (!expenseBranch) return;

    expenseBranch.value = value || "";

    expenseBranch.dispatchEvent(
        new Event("change", { bubbles: true })
    );
}

function setExpenseFilterBranchValue(value) {
    if (expenseFilterTomSelect) {
        expenseFilterTomSelect.setValue(value || "", true);
    } else {
        document.getElementById("branchFilter").value = value || "";
    }
}

async function loadExpenses() {
    const tableBody = document.getElementById("expensesTableBody");

    tableBody.innerHTML = `
        <tr>
            <td colspan="8" class="table-loading">
                <i class="fa-solid fa-spinner fa-spin"></i>
                Loading expenses...
            </td>
        </tr>
    `;

    try {
        const params = new URLSearchParams();

        const startDate = document.getElementById("startDateFilter").value;
        const endDate = document.getElementById("endDateFilter").value;
        const category = document.getElementById("categoryFilter").value;
        const branch = document.getElementById("branchFilter").value;

        if (startDate) params.append("startDate", startDate);
        if (endDate) params.append("endDate", endDate);
        if (category) params.append("category", category);

        if (isExpenseAdmin() && branch) {
            params.append("branch", branch);
        }

        const queryString = params.toString();

        const url = queryString
            ? `${EXPENSE_API}?${queryString}`
            : EXPENSE_API;

        const data = await expenseApiRequest(url);

        expenseRecords = Array.isArray(data.expenses)
            ? data.expenses
            : [];

        renderExpenses();

    } catch (error) {
        console.error("Expense loading error:", error);

        tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="table-empty">
                    <i class="fa-solid fa-triangle-exclamation"></i>
                    Unable to load expenses
                    <div class="mt-2">
                        ${escapeExpenseHtml(error.message)}
                    </div>
                </td>
            </tr>
        `;

        updateExpenseSummary([]);
    }
}

function getVisibleExpenses() {
    const searchValue = document.getElementById("expenseSearch")
        .value.trim().toLowerCase();

    return expenseRecords.filter(expense => {
        const description = String(expense.description || "").toLowerCase();
        const reference = String(expense.referenceNumber || "").toLowerCase();
        const category = String(expense.category || "").toLowerCase();
        const branchName = String(
            expense.branch?.branchName || ""
        ).toLowerCase();

        return (
            description.includes(searchValue) ||
            reference.includes(searchValue) ||
            category.includes(searchValue) ||
            branchName.includes(searchValue)
        );
    });
}

function renderExpenses() {
    const tableBody = document.getElementById("expensesTableBody");
    const visibleExpenses = getVisibleExpenses();

    updateExpenseSummary(visibleExpenses);

    document.getElementById("expenseResultCount").textContent =
        `Showing ${visibleExpenses.length} of ${expenseRecords.length} records`;

    if (visibleExpenses.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="table-empty">
                    <i class="fa-solid fa-receipt"></i>
                    No expense records found
                </td>
            </tr>
        `;
        return;
    }

    tableBody.innerHTML = visibleExpenses.map(expense => {
        const branchName = expense.branch?.branchName || "Unknown Branch";
        const recordedBy = expense.recordedBy?.fullName || "Unknown User";

        return `
            <tr>
                <td>${formatExpenseDate(expense.expenseDate)}</td>

                <td>
                    <div class="expense-description">
                        ${escapeExpenseHtml(expense.description)}
                    </div>

                    ${expense.referenceNumber ? `
                        <div class="expense-reference">
                            Ref: ${escapeExpenseHtml(expense.referenceNumber)}
                        </div>
                    ` : ""}
                </td>

                <td>
                    <span class="category-badge">
                        ${escapeExpenseHtml(expense.category)}
                    </span>
                </td>

                <td>${escapeExpenseHtml(branchName)}</td>

                <td>
                    <span class="payment-badge">
                        ${escapeExpenseHtml(expense.paymentMethod)}
                    </span>
                </td>

                <td class="expense-amount">
                    ${formatExpenseCurrency(expense.amount)}
                </td>

                <td>
                    <span class="recorded-user">
                        ${escapeExpenseHtml(recordedBy)}
                    </span>
                </td>

                <td>
                    <div class="action-buttons">
                        <button class="action-btn edit-expense-btn"
                            onclick="editExpense('${expense._id}')"
                            title="Edit Expense">
                            <i class="fa-solid fa-pen"></i>
                        </button>

                        <button class="action-btn delete-expense-btn"
                            onclick="deleteExpense('${expense._id}')"
                            title="Delete Expense">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join("");
}

function updateExpenseSummary(expenses) {
    const total = expenses.reduce(
        (sum, expense) => sum + Number(expense.amount || 0),
        0
    );

    const now = new Date();

    const monthlyTotal = expenses.reduce((sum, expense) => {
        const expenseDate = new Date(expense.expenseDate);

        if (
            expenseDate.getMonth() === now.getMonth() &&
            expenseDate.getFullYear() === now.getFullYear()
        ) {
            return sum + Number(expense.amount || 0);
        }

        return sum;
    }, 0);

    document.getElementById("totalExpenses").textContent =
        formatExpenseCurrency(total);

    document.getElementById("monthlyExpenses").textContent =
        formatExpenseCurrency(monthlyTotal);

    document.getElementById("totalRecords").textContent =
        expenses.length.toLocaleString("en-LK");
}

function openAddExpenseModal() {
    document.getElementById("expenseForm").reset();

    document.getElementById("expenseId").value = "";

    document.getElementById("expenseModalTitle").textContent =
        "Add New Expense";

    document.getElementById("saveExpenseBtn").innerHTML =
        `<i class="fa-solid fa-floppy-disk"></i> Save Expense`;

    document.getElementById("expenseDate").value =
        getLocalDateInputValue();

    document.getElementById("expensePaymentMethod").value = "Cash";

    if (isExpenseAdmin()) {
        setExpenseBranchValue("");
    }

    expenseModalInstance.show();
}

function editExpense(expenseId) {
    const expense = expenseRecords.find(
        item => item._id === expenseId
    );

    if (!expense) return;

    document.getElementById("expenseId").value = expense._id;

    document.getElementById("expenseModalTitle").textContent =
        "Edit Expense";

    document.getElementById("expenseCategory").value =
        expense.category || "";

    document.getElementById("expenseDescription").value =
        expense.description || "";

    document.getElementById("expenseAmount").value =
        expense.amount || "";

    document.getElementById("expenseDate").value =
        getLocalDateInputValue(new Date(expense.expenseDate));

    document.getElementById("expensePaymentMethod").value =
        expense.paymentMethod || "Cash";

    document.getElementById("expenseReference").value =
        expense.referenceNumber || "";

    document.getElementById("expenseNotes").value =
        expense.notes || "";

    if (isExpenseAdmin()) {
        const branchId = expense.branch?._id || expense.branch || "";
        setExpenseBranchValue(branchId);
    }

    document.getElementById("saveExpenseBtn").innerHTML =
        `<i class="fa-solid fa-floppy-disk"></i> Update Expense`;

    expenseModalInstance.show();
}

async function saveExpense(event) {
    event.preventDefault();

    const expenseId = document.getElementById("expenseId").value;
    const saveButton = document.getElementById("saveExpenseBtn");

    const payload = {
        category: document.getElementById("expenseCategory").value,
        description: document.getElementById("expenseDescription").value.trim(),
        amount: Number(document.getElementById("expenseAmount").value),
        expenseDate: document.getElementById("expenseDate").value,
        paymentMethod: document.getElementById("expensePaymentMethod").value,
        referenceNumber: document.getElementById("expenseReference").value.trim(),
        notes: document.getElementById("expenseNotes").value.trim()
    };

    if (isExpenseAdmin()) {
        payload.branch = document.getElementById("expenseBranch").value;
    }

    if (
        !payload.category ||
        !payload.description ||
        !payload.expenseDate ||
        !Number.isFinite(payload.amount) ||
        payload.amount <= 0 ||
        (isExpenseAdmin() && !payload.branch)
    ) {
        Swal.fire({
            icon: "warning",
            title: "Check Required Fields",
            text: "Please enter valid expense details and select a branch."
        });
        return;
    }

    saveButton.disabled = true;

    saveButton.innerHTML =
        `<i class="fa-solid fa-spinner fa-spin"></i> Saving...`;

    try {
        const url = expenseId
            ? `${EXPENSE_API}/${expenseId}`
            : EXPENSE_API;

        const data = await expenseApiRequest(url, {
            method: expenseId ? "PUT" : "POST",
            body: JSON.stringify(payload)
        });

        expenseModalInstance.hide();

        await loadExpenses();

        Swal.fire({
            icon: "success",
            title: expenseId ? "Expense Updated" : "Expense Recorded",
            text: data.message || "Expense saved successfully.",
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Unable to Save Expense",
            text: error.message
        });

    } finally {
        saveButton.disabled = false;

        saveButton.innerHTML = expenseId
            ? `<i class="fa-solid fa-floppy-disk"></i> Update Expense`
            : `<i class="fa-solid fa-floppy-disk"></i> Save Expense`;
    }
}

async function deleteExpense(expenseId) {
    const expense = expenseRecords.find(
        item => item._id === expenseId
    );

    if (!expense) return;

    const confirmation = await Swal.fire({
        icon: "warning",
        title: "Delete Expense?",
        text: `Are you sure you want to delete "${expense.description}"?`,
        showCancelButton: true,
        confirmButtonText: "Yes, Delete",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#dc3545"
    });

    if (!confirmation.isConfirmed) return;

    try {
        const data = await expenseApiRequest(
            `${EXPENSE_API}/${expenseId}`,
            { method: "DELETE" }
        );

        await loadExpenses();

        Swal.fire({
            icon: "success",
            title: "Expense Deleted",
            text: data.message || "Expense deleted successfully.",
            confirmButtonColor: "#142B46"
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Delete Failed",
            text: error.message
        });
    }
}

function resetExpenseFilters() {
    document.getElementById("expenseSearch").value = "";
    document.getElementById("categoryFilter").value = "";
    document.getElementById("startDateFilter").value = "";
    document.getElementById("endDateFilter").value = "";

    if (isExpenseAdmin()) {
        setExpenseFilterBranchValue("");
    }

    loadExpenses();
}

function exportExpensesCSV() {
    const expenses = getVisibleExpenses();

    if (expenses.length === 0) {
        Swal.fire({
            icon: "info",
            title: "No Records",
            text: "There are no expense records to export."
        });
        return;
    }

    const headers = [
        "Date",
        "Description",
        "Category",
        "Branch",
        "Payment Method",
        "Reference Number",
        "Amount (LKR)",
        "Recorded By",
        "Notes"
    ];

    const rows = expenses.map(expense => [
        formatExpenseDate(expense.expenseDate),
        expense.description,
        expense.category,
        expense.branch?.branchName || "",
        expense.paymentMethod,
        expense.referenceNumber || "",
        Number(expense.amount || 0).toFixed(2),
        expense.recordedBy?.fullName || "",
        expense.notes || ""
    ]);

    const escapeCSV = value =>
        `"${String(value ?? "").replace(/"/g, '""')}"`;

    const csvContent = [
        headers.map(escapeCSV).join(","),
        ...rows.map(row => row.map(escapeCSV).join(","))
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csvContent], {
        type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `MediTrack_Expenses_${getLocalDateInputValue()}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
}
