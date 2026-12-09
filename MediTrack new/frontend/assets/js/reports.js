
const REPORT_API = `${API_URL}/reports`;
const BRANCH_API = `${API_URL}/branches`;


let reportChart = null;
let currentReportData = null;
let currentReportType = "sales";
let reportBranchTomSelect = null;

document.addEventListener("DOMContentLoaded", () => {
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);

    document.getElementById("startDate").value = formatDateInput(firstDay);
    document.getElementById("endDate").value = formatDateInput(today);

    document.getElementById("generateReportBtn")
        .addEventListener("click", generateReport);

    document.getElementById("reportType")
        .addEventListener("change", handleReportTypeChange);

    document.getElementById("exportReportBtn")
        .addEventListener("click", exportReport);

    loadReportBranches();
    handleReportTypeChange();
    generateReport();
});

function getReportHeaders() {
    return {
        "Authorization": `Bearer ${localStorage.getItem("meditrackToken")}`,
        "Content-Type": "application/json"
    };
}

async function reportRequest(url) {
    const response = await fetch(url, {
        method: "GET",
        headers: getReportHeaders()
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
        throw new Error(data.message || "Unable to load report.");
    }

    return data;
}

function formatDateInput(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function formatCurrency(value) {
    return "Rs. " + Number(value || 0).toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function formatNumber(value) {
    return Number(value || 0).toLocaleString("en-LK");
}

function escapeReportText(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function getSelectedBranch() {
    return document.getElementById("branchFilter").value;
}

function getSelectedDates() {
    const startDate = document.getElementById("startDate").value;
    const endDate = document.getElementById("endDate").value;

    if (startDate && endDate && startDate > endDate) {
        throw new Error("Start date cannot be after end date.");
    }

    return { startDate, endDate };
}

function buildDateParams() {
    const { startDate, endDate } = getSelectedDates();
    const params = new URLSearchParams();

    if (startDate) params.append("startDate", startDate);
    if (endDate) params.append("endDate", endDate);

    const branch = getSelectedBranch();

    if (branch) params.append("branch", branch);

    return params;
}

async function loadReportBranches() {
    const user = JSON.parse(
        localStorage.getItem("meditrackUser") || "{}"
    );

    const branchContainer = document.getElementById("branchFilterContainer");
    const branchSelect = document.getElementById("branchFilter");

    if (user.role !== "admin") {
        branchContainer.style.display = "none";
        return;
    }

    try {
        const data = await reportRequest(BRANCH_API);
        const branches = data.branches || data.data || [];

        branchSelect.innerHTML = `
            <option value="">All Branches</option>
            ${branches.map(branch => {
                const branchName = branch.branchName || "Unnamed Branch";
                const branchCode = branch.branchCode || "";

                return `
                    <option value="${escapeReportText(branch._id)}">
                        ${escapeReportText(branchName)}${branchCode ? ` - ${escapeReportText(branchCode)}` : ""}
                    </option>
                `;
            }).join("")}
        `;

        initializeReportBranchSearch(branchSelect);

    } catch (error) {
        console.error("Branch loading error:", error);
    }
}

function initializeReportBranchSearch(branchSelect) {
    if (!branchSelect || typeof TomSelect === "undefined") {
        console.error("Tom Select library is not loaded.");
        return;
    }

    if (reportBranchTomSelect) {
        reportBranchTomSelect.destroy();
        reportBranchTomSelect = null;
    }

    reportBranchTomSelect = new TomSelect(branchSelect, {
        create: false,
        maxOptions: null,
        searchField: ["text"],
        placeholder: "Search or select a branch...",
        allowEmptyOption: true,
        closeAfterSelect: true,
        hideSelected: false,
        selectOnTab: true,

        render: {
            no_results: function () {
                return `
                    <div class="no-results">
                        No matching branches found
                    </div>
                `;
            }
        }
    });
}

function handleReportTypeChange() {
    const type = document.getElementById("reportType").value;

    const user = JSON.parse(
        localStorage.getItem("meditrackUser") || "{}"
    );

    const startDate = document.getElementById("startDate");
    const endDate = document.getElementById("endDate");
    const branchContainer = document.getElementById("branchFilterContainer");
    const branchSelect = document.getElementById("branchFilter");

    startDate.disabled = false;
    endDate.disabled = false;

    if (type === "daily") {
        endDate.disabled = true;
    }

    if (type === "monthly") {
        startDate.disabled = true;
        endDate.disabled = true;
    }

    if (type === "branches" && user.role !== "admin") {
        branchContainer.style.display = "none";
    } else if (user.role === "admin") {
        branchContainer.style.display = "";
    }

   if (type === "branches") {
    if (reportBranchTomSelect) {
        reportBranchTomSelect.clear(true);
        reportBranchTomSelect.disable();
    } else {
        branchSelect.value = "";
        branchSelect.disabled = true;
    }
} else {
    if (reportBranchTomSelect) {
        reportBranchTomSelect.enable();
    } else {
        branchSelect.disabled = false;
    }
}

    resetSummaryLabels();
}

function resetSummaryLabels() {
    const labels = [
        "Total Sales",
        "Total Collected",
        "Total Invoices",
        "Total Refunds"
    ];

    const spans = document.querySelectorAll(
        "#reportSummaryCards .report-summary-card span"
    );

    spans.forEach((span, index) => {
        if (labels[index]) {
            span.textContent = labels[index];
        }
    });
}

function setSummaryLabels(first, second, third, fourth) {
    const spans = document.querySelectorAll(
        "#reportSummaryCards .report-summary-card span"
    );

    [first, second, third, fourth].forEach((label, index) => {
        if (spans[index]) {
            spans[index].textContent = label;
        }
    });
}

async function generateReport() {
    const button = document.getElementById("generateReportBtn");

    button.disabled = true;
    button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Loading';

    try {
        const type = document.getElementById("reportType").value;

        currentReportType = type;

        const { startDate, endDate } = getSelectedDates();

        if (type === "daily" && !startDate) {
            throw new Error("Please select a date for the daily report.");
        }

        const data = await fetchReport(type, startDate, endDate);

        currentReportData = data;

        renderReport(type, data);
        updateReportPeriod(type, startDate, endDate);

    } catch (error) {
        console.error("Report error:", error);

        Swal.fire({
            icon: "error",
            title: "Report Failed",
            text: error.message,
            confirmButtonColor: "#142B46"
        });

    } finally {
        button.disabled = false;
        button.innerHTML = '<i class="fa-solid fa-chart-line"></i> Generate';
    }
}

async function fetchReport(type, startDate, endDate) {
    const params = buildDateParams();

    let endpoint = "";

    switch (type) {
        case "sales":
            endpoint = "/sales";
            break;

        case "purchases":
            endpoint = "/purchases";
            break;

        case "profit":
            endpoint = "/profit";
            break;

        case "payment-methods":
            endpoint = "/payment-methods";
            break;

        case "expenses":
            endpoint = "/expenses";
            break;

        case "fast-moving-items":
            endpoint = "/fast-moving-items";
            break;

        case "loyalty-customer-income":
            endpoint = "/loyalty-customer-income";
            break;

        case "branches": {
            const branch = getSelectedBranch();

            endpoint = branch
                ? `/branch-financial/${encodeURIComponent(branch)}`
                : "/branches";

            break;
        }

        case "daily":
            endpoint = "/sales/daily";
            params.delete("startDate");
            params.delete("endDate");
            params.set("date", startDate);
            break;

        case "monthly": {
            endpoint = "/sales/monthly";

            params.delete("startDate");
            params.delete("endDate");

            const today = new Date();

            const year = startDate
                ? Number(startDate.substring(0, 4))
                : today.getFullYear();

            const month = startDate
                ? Number(startDate.substring(5, 7))
                : today.getMonth() + 1;

            params.set("year", year);
            params.set("month", month);

            break;
        }

        default:
            throw new Error("Invalid report type.");
    }

    return await reportRequest(
        `${REPORT_API}${endpoint}?${params.toString()}`
    );
}

function renderReport(type, data) {
    resetSummaryCards();
    resetSummaryLabels();

    switch (type) {
        case "sales":
            renderSalesReport(data);
            break;

        case "purchases":
            renderPurchaseReport(data);
            break;

        case "profit":
            renderProfitReport(data);
            break;

        case "payment-methods":
            renderPaymentMethodReport(data);
            break;

        case "branches":
            renderBranchReport(data);
            break;

        case "daily":
        case "monthly":
            renderDailyMonthlyReport(data, type);
            break;

        case "expenses":
            renderExpensesReport(data);
            break;

        case "fast-moving-items":
            renderFastMovingItemsReport(data);
            break;

        case "loyalty-customer-income":
            renderLoyaltyCustomerIncomeReport(data);
            break;
    }
}

function resetSummaryCards() {
    document.getElementById("totalSalesValue").textContent = formatCurrency(0);
    document.getElementById("totalCollectedValue").textContent = formatCurrency(0);
    document.getElementById("totalInvoicesValue").textContent = "0";
    document.getElementById("totalRefundsValue").textContent = formatCurrency(0);
}

function updateSummaryCards(sales, collected, invoices, refunds) {
    document.getElementById("totalSalesValue").textContent =
        formatCurrency(sales);

    document.getElementById("totalCollectedValue").textContent =
        formatCurrency(collected);

    document.getElementById("totalInvoicesValue").textContent =
        formatNumber(invoices);

    document.getElementById("totalRefundsValue").textContent =
        formatCurrency(refunds);
}

function renderSalesReport(data) {
    const summary = data.summary || {};
    const sales = data.sales || [];

    updateSummaryCards(
        summary.totalSales,
        summary.totalCollected,
        summary.totalInvoices,
        summary.totalRefunds
    );

    setFinancialDetails([
        ["Total Sales", formatCurrency(summary.totalSales)],
        ["Total Discount", formatCurrency(summary.totalDiscount)],
        ["Total Tax", formatCurrency(summary.totalTax)],
        ["Total Refunds", formatCurrency(summary.totalRefunds)],
        ["Net Sales", formatCurrency(summary.netSales)],
        ["Net Collected", formatCurrency(summary.netCollected)],
        ["Total Invoices", formatNumber(summary.totalInvoices)]
    ]);

    setReportTable(
        "Sales Records",
        "Detailed sales transaction information",
        sales.length,
        [
            "Invoice",
            "Branch",
            "Sold By",
            "Sale Date",
            "Payment Method",
            "Total Amount",
            "Status"
        ],
        sales.map(sale => [
            escapeReportText(sale.invoiceNumber || sale._id),
            escapeReportText(sale.branch?.branchName || "N/A"),
            escapeReportText(sale.soldBy?.fullName || "N/A"),
            formatDate(sale.saleDate || sale.createdAt),
            escapeReportText(sale.paymentMethod || "N/A"),
            formatCurrency(sale.totalAmount),
            statusBadge(sale.status)
        ])
    );

    createReportChart(
        ["Total Sales", "Total Collected", "Refunds"],
        [
            summary.totalSales || 0,
            summary.totalCollected || 0,
            summary.totalRefunds || 0
        ],
        "Sales Overview"
    );
}

function renderPurchaseReport(data) {
    const summary = data.summary || {};
    const purchases = data.purchases || [];

    updateSummaryCards(
        summary.orderedAmount,
        summary.receivedAmount,
        summary.totalPurchaseOrders,
        summary.pendingAmount
    );

    setFinancialDetails([
        ["Purchase Orders", formatNumber(summary.totalPurchaseOrders)],
        ["Ordered Amount", formatCurrency(summary.orderedAmount)],
        ["Received Amount", formatCurrency(summary.receivedAmount)],
        ["Pending Amount", formatCurrency(summary.pendingAmount)],
        ["Ordered Units", formatNumber(summary.totalOrderedUnits)],
        ["Received Units", formatNumber(summary.totalReceivedUnits)]
    ]);

    setReportTable(
        "Purchase Records",
        "Detailed purchase order information",
        purchases.length,
        [
            "Purchase Order",
            "Branch",
            "Supplier",
            "Order Date",
            "Ordered Amount",
            "Status"
        ],
        purchases.map(purchase => [
            escapeReportText(purchase.poNumber || purchase.orderNumber || purchase._id),
            escapeReportText(purchase.branch?.branchName || "N/A"),
            escapeReportText(purchase.supplier?.supplierName || "N/A"),
            formatDate(purchase.createdAt),
            formatCurrency(purchase.totalAmount),
            statusBadge(purchase.status)
        ])
    );

    createReportChart(
        ["Ordered Amount", "Received Amount", "Pending Amount"],
        [
            summary.orderedAmount || 0,
            summary.receivedAmount || 0,
            summary.pendingAmount || 0
        ],
        "Purchase Overview"
    );
}

function renderProfitReport(data) {
    const report = data.report || {};

    updateSummaryCards(
        report.grossRevenue,
        report.netRevenue,
        report.totalSales,
        report.totalRefunds
    );

    setFinancialDetails([
        ["Gross Revenue", formatCurrency(report.grossRevenue)],
        ["Total Refunds", formatCurrency(report.totalRefunds)],
        ["Refund Revenue Before Tax", formatCurrency(report.refundRevenueBeforeTax)],
        ["Net Revenue", formatCurrency(report.netRevenue)],
        ["Total Tax", formatCurrency(report.totalTax)],
        ["Net Tax Collected", formatCurrency(report.netTaxCollected)],
        ["Cost of Goods Sold", formatCurrency(report.costOfGoodsSold)],
        ["Resalable Returned Cost", formatCurrency(report.resalableReturnedCost)],
        ["Gross Profit", formatCurrency(report.grossProfit)],
        ["Profit Margin", `${Number(report.profitMargin || 0).toFixed(2)}%`]
    ], 8);

    setReportTable(
        "Profit Summary",
        "Revenue and cost analysis",
        1,
        ["Description", "Amount"],
        [
            ["Gross Revenue", formatCurrency(report.grossRevenue)],
            ["Net Revenue", formatCurrency(report.netRevenue)],
            ["Cost of Goods Sold", formatCurrency(report.costOfGoodsSold)],
            ["Gross Profit", formatCurrency(report.grossProfit)],
            ["Profit Margin", `${Number(report.profitMargin || 0).toFixed(2)}%`]
        ]
    );

    createReportChart(
        ["Gross Revenue", "Net Revenue", "Cost of Goods", "Gross Profit"],
        [
            report.grossRevenue || 0,
            report.netRevenue || 0,
            report.costOfGoodsSold || 0,
            report.grossProfit || 0
        ],
        "Profit Overview"
    );
}

function renderPaymentMethodReport(data) {
    const methods = data.summary || [];

    const totalSales = methods.reduce(
        (sum, item) => sum + (item.totalSales || 0), 0
    );

    const totalCollected = methods.reduce(
        (sum, item) => sum + (item.totalCollected || 0), 0
    );

    const totalTransactions = methods.reduce(
        (sum, item) => sum + (item.totalTransactions || 0), 0
    );

    const totalRefunds = methods.reduce(
        (sum, item) => sum + (item.totalRefunds || 0), 0
    );

    updateSummaryCards(
        totalSales,
        totalCollected,
        totalTransactions,
        totalRefunds
    );

    setFinancialDetails([
        ["Payment Methods", formatNumber(methods.length)],
        ["Total Transactions", formatNumber(totalTransactions)],
        ["Total Sales", formatCurrency(totalSales)],
        ["Total Collected", formatCurrency(totalCollected)],
        ["Total Refunds", formatCurrency(totalRefunds)]
    ]);

    setReportTable(
        "Payment Method Records",
        "Sales grouped by payment method",
        methods.length,
        [
            "Payment Method",
            "Transactions",
            "Total Sales",
            "Total Collected",
            "Refunds",
            "Net Sales"
        ],
        methods.map(item => [
            escapeReportText(item._id || "Unknown"),
            formatNumber(item.totalTransactions),
            formatCurrency(item.totalSales),
            formatCurrency(item.totalCollected),
            formatCurrency(item.totalRefunds),
            formatCurrency(item.netSales)
        ])
    );

    createReportChart(
        methods.map(item => item._id || "Unknown"),
        methods.map(item => item.totalSales || 0),
        "Sales by Payment Method"
    );
}

function renderBranchReport(data) {
    const branches = data.report || [];

    const totalSales = branches.reduce(
        (sum, item) => sum + (item.totalSales || 0), 0
    );

    const totalCollected = branches.reduce(
        (sum, item) => sum + (item.totalCollected || 0), 0
    );

    const totalInvoices = branches.reduce(
        (sum, item) => sum + (item.totalInvoices || 0), 0
    );

    const totalRefunds = branches.reduce(
        (sum, item) => sum + (item.totalRefunds || 0), 0
    );

    updateSummaryCards(
        totalSales,
        totalCollected,
        totalInvoices,
        totalRefunds
    );

    setFinancialDetails([
        ["Total Branches", formatNumber(branches.length)],
        ["Total Sales", formatCurrency(totalSales)],
        ["Total Collected", formatCurrency(totalCollected)],
        ["Total Refunds", formatCurrency(totalRefunds)],
        ["Net Sales", formatCurrency(totalSales - totalRefunds)]
    ]);

    setReportTable(
        "Branch Financial Records",
        "Financial performance by pharmacy branch",
        branches.length,
        [
            "Branch",
            "Branch Code",
            "Total Sales",
            "Collected",
            "Refunds",
            "Net Sales",
            "Invoices"
        ],
        branches.map(branch => [
            escapeReportText(branch.branchName),
            escapeReportText(branch.branchCode),
            formatCurrency(branch.totalSales),
            formatCurrency(branch.totalCollected),
            formatCurrency(branch.totalRefunds),
            formatCurrency(branch.netSales),
            formatNumber(branch.totalInvoices)
        ])
    );

    createReportChart(
        branches.map(branch => branch.branchName),
        branches.map(branch => branch.totalSales || 0),
        "Branch Sales Comparison"
    );
}

function renderDailyMonthlyReport(data, type) {
    const summary = data.summary || {};

    updateSummaryCards(
        summary.totalSales,
        summary.totalCollected,
        summary.totalInvoices,
        summary.totalRefunds
    );

    setFinancialDetails([
        ["Total Sales", formatCurrency(summary.totalSales)],
        ["Total Collected", formatCurrency(summary.totalCollected)],
        ["Total Refunds", formatCurrency(summary.totalRefunds)],
        ["Net Sales", formatCurrency(summary.netSales)],
        ["Net Collected", formatCurrency(summary.netCollected)],
        ["Total Invoices", formatNumber(summary.totalInvoices)]
    ]);

    const title = type === "daily"
        ? "Daily Sales Summary"
        : "Monthly Sales Summary";

    setReportTable(
        title,
        "Sales summary for the selected period",
        1,
        ["Description", "Amount"],
        [
            ["Total Sales", formatCurrency(summary.totalSales)],
            ["Total Collected", formatCurrency(summary.totalCollected)],
            ["Total Refunds", formatCurrency(summary.totalRefunds)],
            ["Net Sales", formatCurrency(summary.netSales)],
            ["Net Collected", formatCurrency(summary.netCollected)],
            ["Total Invoices", formatNumber(summary.totalInvoices)]
        ]
    );

    createReportChart(
        ["Total Sales", "Total Collected", "Refunds", "Net Sales"],
        [
            summary.totalSales || 0,
            summary.totalCollected || 0,
            summary.totalRefunds || 0,
            summary.netSales || 0
        ],
        title
    );
}

function renderExpensesReport(data) {
    const summary = data.summary || {};
    const expenses = data.expenses || [];

    const totalExpenses = Number(summary.totalExpenses || 0);
    const totalRecords = Number(summary.totalRecords || expenses.length);

    const breakdown = summary.categoryBreakdown || [];

    const totalCategories = breakdown.length ||
        new Set(expenses.map(expense => expense.category).filter(Boolean)).size;

    const paymentBreakdown = summary.paymentMethodBreakdown || [];

    const totalCash = paymentBreakdown
        .filter(item => String(item.paymentMethod || "").toLowerCase() === "cash")
        .reduce((sum, item) => sum + Number(item.amount || 0), 0);

    setSummaryLabels(
        "Total Expenses",
        "Expense Records",
        "Categories",
        "Cash Expenses"
    );

    document.getElementById("totalSalesValue").textContent =
        formatCurrency(totalExpenses);

    document.getElementById("totalCollectedValue").textContent =
        formatNumber(totalRecords);

    document.getElementById("totalInvoicesValue").textContent =
        formatNumber(totalCategories);

    document.getElementById("totalRefundsValue").textContent =
        formatCurrency(totalCash);

    setFinancialDetails([
        ["Total Expenses", formatCurrency(totalExpenses)],
        ["Total Expense Records", formatNumber(totalRecords)],
        ["Expense Categories", formatNumber(totalCategories)],
        ["Cash Expenses", formatCurrency(totalCash)],
        ["Other Payment Expenses", formatCurrency(totalExpenses - totalCash)]
    ]);

    setReportTable(
        "Expense Records",
        "Branch expenses within the selected period",
        expenses.length,
        [
            "Date",
            "Branch",
            "Category",
            "Description",
            "Payment Method",
            "Reference",
            "Amount"
        ],
        expenses.map(expense => [
            formatDate(expense.expenseDate || expense.createdAt),
            escapeReportText(expense.branch?.branchName || "N/A"),
            escapeReportText(expense.category || "N/A"),
            escapeReportText(expense.description || "N/A"),
            escapeReportText(expense.paymentMethod || "N/A"),
            escapeReportText(expense.referenceNumber || "N/A"),
            formatCurrency(expense.amount)
        ])
    );

    createReportChart(
        breakdown.map(item => item.category || "Other"),
        breakdown.map(item => Number(item.amount || 0)),
        "Expenses by Category"
    );
}

function renderFastMovingItemsReport(data) {
    const summary = data.summary || {};
    const items = data.items || [];

    const totalItems = Number(summary.totalItems || items.length);
    const totalQuantity = Number(summary.totalQuantitySold || 0);
    const totalRevenue = Number(summary.totalSalesValue || 0);
    const totalReturned = Number(summary.totalReturnedQuantity || 0);
    const netQuantity = Number(summary.netQuantitySold || 0);

    setSummaryLabels(
        "Total Medicines",
        "Units Sold",
        "Sales Revenue",
        "Returned Units"
    );

    document.getElementById("totalSalesValue").textContent =
        formatNumber(totalItems);

    document.getElementById("totalCollectedValue").textContent =
        formatNumber(totalQuantity);

    document.getElementById("totalInvoicesValue").textContent =
        formatCurrency(totalRevenue);

    document.getElementById("totalRefundsValue").textContent =
        formatNumber(totalReturned);

    setFinancialDetails([
        ["Total Medicines Sold", formatNumber(totalItems)],
        ["Total Units Sold", formatNumber(totalQuantity)],
        ["Total Sales Revenue", formatCurrency(totalRevenue)],
        ["Returned Units", formatNumber(totalReturned)],
        ["Net Units Sold", formatNumber(netQuantity)]
    ]);

    setReportTable(
        "Fast Moving Medicines",
        "Medicines ranked by quantity sold",
        items.length,
        [
            "Rank",
            "Medicine",
            "Medicine Code",
            "Category",
            "Units Sold",
            "Returned Units",
            "Net Quantity",
            "Sales Value"
        ],
        items.map(item => [
            formatNumber(item.rank),
            escapeReportText(item.medicineName || "N/A"),
            escapeReportText(item.medicineCode || "N/A"),
            escapeReportText(item.category || "N/A"),
            formatNumber(item.totalQuantitySold),
            formatNumber(item.totalReturnedQuantity),
            formatNumber(item.netQuantitySold),
            formatCurrency(item.totalSalesValue)
        ])
    );

    const chartItems = items.slice(0, 10);

    createReportChart(
        chartItems.map(item => item.medicineName || "Medicine"),
        chartItems.map(item => Number(item.netQuantitySold || 0)),
        "Top 10 Fast Moving Medicines",
        "number"
    );
}

function renderLoyaltyCustomerIncomeReport(data) {
    const summary = data.summary || {};
    const customers = data.customers || [];

    const totalCustomers = Number(summary.totalCustomers || 0);
    const totalPurchases = Number(summary.totalInvoices || 0);
    const totalIncome = Number(summary.totalIncome || 0);
    const totalRefunds = Number(summary.totalRefunds || 0);

    setSummaryLabels(
        "Loyalty Customers",
        "Total Invoices",
        "Customer Income",
        "Refunds"
    );

    document.getElementById("totalSalesValue").textContent =
        formatNumber(totalCustomers);

    document.getElementById("totalCollectedValue").textContent =
        formatNumber(totalPurchases);

    document.getElementById("totalInvoicesValue").textContent =
        formatCurrency(totalIncome);

    document.getElementById("totalRefundsValue").textContent =
        formatCurrency(totalRefunds);

    setFinancialDetails([
        ["Total Loyalty Customers", formatNumber(totalCustomers)],
        ["Total Invoices", formatNumber(totalPurchases)],
        ["Total Purchase Amount", formatCurrency(summary.totalPurchases)],
        ["Total Refunds", formatCurrency(totalRefunds)],
        ["Net Customer Income", formatCurrency(totalIncome)],
        ["Average Customer Income", formatCurrency(
            totalCustomers ? totalIncome / totalCustomers : 0
        )]
    ]);

    setReportTable(
        "Loyalty Customer Income Records",
        "Income generated from registered loyalty customers",
        customers.length,
        [
            "Customer",
            "Phone",
            "Membership",
            "Total Invoices",
            "Purchase Amount",
            "Refunds",
            "Net Income",
            "Loyalty Points"
        ],
        customers.map(customer => [
            escapeReportText(customer.customerName || "N/A"),
            escapeReportText(customer.phone || "N/A"),
            escapeReportText(customer.membershipLevel || "Regular"),
            formatNumber(customer.totalInvoices),
            formatCurrency(customer.totalPurchases),
            formatCurrency(customer.totalRefunds),
            formatCurrency(customer.netIncome),
            formatNumber(customer.loyaltyPoints)
        ])
    );

    const chartCustomers = customers.slice(0, 10);

    createReportChart(
        chartCustomers.map(customer => customer.customerName || "Customer"),
        chartCustomers.map(customer => Number(customer.netIncome || 0)),
        "Top 10 Loyalty Customers"
    );
}

function setFinancialDetails(items, highlightIndex = -1) {
    const container = document.getElementById("financialDetails");

    container.innerHTML = `
        <div class="report-detail-list">
            ${items.map((item, index) => `
                <div class="report-detail-item ${index === highlightIndex ? "highlight" : ""}">
                    <span>${escapeReportText(item[0])}</span>
                    <strong>${escapeReportText(item[1])}</strong>
                </div>
            `).join("")}
        </div>
    `;
}

function setReportTable(title, subtitle, count, headers, rows) {
    document.getElementById("reportTableTitle").textContent = title;
    document.getElementById("reportTableSubtitle").textContent = subtitle;
    document.getElementById("reportRecordCount").textContent =
        `${count} Records`;

    document.getElementById("reportTableHead").innerHTML = `
        <tr>
            ${headers.map(header =>
                `<th>${escapeReportText(header)}</th>`
            ).join("")}
        </tr>
    `;

    const body = document.getElementById("reportTableBody");

    if (!rows.length) {
        body.innerHTML = `
            <tr>
                <td colspan="${headers.length}" class="empty-cell">
                    No records found for the selected filters.
                </td>
            </tr>
        `;
        return;
    }

    body.innerHTML = rows.map(row => `
        <tr>
            ${row.map(cell => `<td>${cell}</td>`).join("")}
        </tr>
    `).join("");
}

function statusBadge(status) {
    const safeStatus = escapeReportText(status || "Unknown");
    const className = status === "cancelled" ? "cancelled" : "";

    return `<span class="status-badge ${className}">${safeStatus}</span>`;
}

function formatDate(value) {
    if (!value) return "N/A";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "N/A";

    return date.toLocaleString("en-LK", {
        year: "numeric",
        month: "short",
        day: "2-digit"
    });
}

function createReportChart(labels, values, title, valueType = "currency") {
    const canvas = document.getElementById("reportChart");

    if (reportChart) {
        reportChart.destroy();
    }

    reportChart = new Chart(canvas, {
        type: "bar",
        data: {
            labels,
            datasets: [{
                label: title,
                data: values,
                backgroundColor: "#16B8A6",
                borderRadius: 6,
                maxBarThickness: 55
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: context => valueType === "number"
                            ? formatNumber(context.raw)
                            : formatCurrency(context.raw)
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        callback: value => valueType === "number"
                            ? formatNumber(value)
                            : "Rs. " + Number(value).toLocaleString()
                    },
                    grid: {
                        color: "#EEF2F6"
                    }
                },
                x: {
                    grid: {
                        display: false
                    }
                }
            }
        }
    });
}

function updateReportPeriod(type, startDate, endDate) {
    let period = "";

    if (type === "daily") {
        period = `Daily Report: ${startDate}`;
    } else if (type === "monthly") {
        const date = new Date(
            `${startDate || new Date().getFullYear() + "-01"}-01`
        );

        period = date.toLocaleString("en-US", {
            month: "long",
            year: "numeric"
        });
    } else if (startDate || endDate) {
        period = `${startDate || "Beginning"} to ${endDate || "Today"}`;
    } else {
        period = "All available records";
    }

    document.getElementById("reportPeriod").textContent = period;
}

function exportReport() {
    if (!currentReportData) {
        Swal.fire({
            icon: "info",
            title: "No Report Available",
            text: "Please generate a report before exporting.",
            confirmButtonColor: "#142B46"
        });
        return;
    }

    const table = document.querySelector(".report-table");

    const rows = Array.from(table.querySelectorAll("tr")).map(row =>
        Array.from(row.querySelectorAll("th, td")).map(cell =>
            cell.innerText.trim()
        )
    );

    const csv = rows.map(row =>
        row.map(value =>
            `"${String(value).replace(/"/g, '""')}"`
        ).join(",")
    ).join("\n");

    const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `meditrack-${currentReportType}-${formatDateInput(new Date())}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
}
