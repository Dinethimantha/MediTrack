
const CASHIER_SALES_API = "http://localhost:5000/api/sales";

let cashierSales = [];
let currentSalesPage = 1;
let totalSalesPages = 1;
let selectedCashierSale = null;
let cashierSaleModal = null;

const CASHIER_SALES_LIMIT = 10;

document.addEventListener("DOMContentLoaded", () => {
    const modalElement = document.getElementById("cashierSaleDetailsModal");

    if (modalElement) {
        cashierSaleModal = new bootstrap.Modal(modalElement);
    }

    loadCashierSales();

    document.getElementById("refreshSalesBtn")
        ?.addEventListener("click", () => loadCashierSales());

    document.getElementById("cashierSalesSearch")
        ?.addEventListener("input", debounce(() => {
            currentSalesPage = 1;
            loadCashierSales();
        }, 400));

    [
        "cashierSalesDateFrom",
        "cashierSalesDateTo",
        "cashierPaymentMethod",
        "cashierPaymentStatus"
    ].forEach(id => {
        document.getElementById(id)?.addEventListener("change", () => {
            currentSalesPage = 1;
            loadCashierSales();
        });
    });

    document.getElementById("resetSalesFilters")
        ?.addEventListener("click", resetCashierSalesFilters);

    document.getElementById("cashierSalesPagination")
        ?.addEventListener("click", handleSalesPagination);

    document.getElementById("cashierSalesTableBody")
        ?.addEventListener("click", handleSaleTableAction);

    document.getElementById("printCashierSaleBtn")
        ?.addEventListener("click", printCashierReceipt);
});

function getCashierToken() {
    return localStorage.getItem("meditrackToken");
}

function debounce(callback, delay) {
    let timeout;

    return (...args) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => callback(...args), delay);
    };
}

function formatCashierCurrency(amount) {
    return `LKR ${Number(amount || 0).toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;
}

function escapeCashierHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function formatCashierDate(date) {
    if (!date) return "-";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "-";

    return parsedDate.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function formatCashierDateTime(date) {
    if (!date) return "-";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "-";

    return parsedDate.toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function formatPaymentMethod(method) {
    const methods = {
        cash: "Cash",
        card: "Card",
        bank_transfer: "Bank Transfer",
        other: "Other"
    };

    return methods[method] || method || "-";
}

function formatPaymentStatus(status) {
    const statuses = {
        paid: "Paid",
        pending: "Pending",
        partially_paid: "Partially Paid",
        refunded: "Refunded",
        partially_refunded: "Partially Refunded"
    };

    return statuses[status] || status || "-";
}

async function cashierSalesRequest(url) {
    const response = await fetch(url, {
        method: "GET",
        headers: {
            Authorization: `Bearer ${getCashierToken()}`,
            "Content-Type": "application/json"
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Unable to load sales");
    }

    return data;
}

async function loadCashierSales() {
    const tableBody = document.getElementById("cashierSalesTableBody");

    if (tableBody) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="sales-empty">
                    <i class="fa-solid fa-spinner fa-spin me-2"></i>
                    Loading sales records...
                </td>
            </tr>
        `;
    }

    try {
        await Promise.all([
            loadCashierSalesSummary(),
            loadCashierSalesTable()
        ]);
    } catch (error) {
        console.error("Cashier sales loading error:", error);

        if (tableBody) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="8" class="sales-empty">
                        ${escapeCashierHTML(error.message)}
                    </td>
                </tr>
            `;
        }

        Swal.fire({
            icon: "error",
            title: "Unable to Load Sales",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

async function loadCashierSalesSummary() {
    const data = await cashierSalesRequest(
        `${CASHIER_SALES_API}/summary`
    );

    const summary = data.summary || {};

    document.getElementById("cashierTodaySales").textContent =
        formatCashierCurrency(summary.todayRevenue);

    document.getElementById("cashierTodayTransactions").textContent =
        Number(summary.todayTransactions || 0).toLocaleString();

    document.getElementById("cashierTotalRevenue").textContent =
        formatCashierCurrency(summary.totalRevenue);

    document.getElementById("cashierPendingPayments").textContent =
        formatCashierCurrency(summary.pendingPayments);
}

async function loadCashierSalesTable() {
    const params = new URLSearchParams();

    const search = document.getElementById("cashierSalesSearch")?.value.trim();
    const startDate = document.getElementById("cashierSalesDateFrom")?.value;
    const endDate = document.getElementById("cashierSalesDateTo")?.value;
    const paymentMethod = document.getElementById("cashierPaymentMethod")?.value;
    const paymentStatus = document.getElementById("cashierPaymentStatus")?.value;

    if (search) params.append("search", search);
    if (startDate) params.append("startDate", startDate);
    if (endDate) params.append("endDate", endDate);
    if (paymentMethod) params.append("paymentMethod", paymentMethod);
    if (paymentStatus) params.append("paymentStatus", paymentStatus);

    params.append("page", currentSalesPage);
    params.append("limit", CASHIER_SALES_LIMIT);

    const data = await cashierSalesRequest(
        `${CASHIER_SALES_API}?${params.toString()}`
    );

    cashierSales = data.sales || [];
    totalSalesPages = Math.max(1, data.pages || 1);

    renderCashierSalesTable();
    renderCashierSalesPagination(data.total || 0);
}

function renderCashierSalesTable() {
    const tableBody = document.getElementById("cashierSalesTableBody");

    if (!tableBody) return;

    if (cashierSales.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="8" class="sales-empty">
                    <i class="fa-solid fa-receipt fa-2x mb-3 d-block"></i>
                    No sales records found
                </td>
            </tr>
        `;
        return;
    }

    tableBody.innerHTML = cashierSales.map(sale => {
        const itemCount = (sale.items || []).reduce(
            (total, item) => total + Number(item.quantity || 0),
            0
        );

        const customerName = escapeCashierHTML(
            sale.customerName || "Walk-in Customer"
        );

        const customerPhone = escapeCashierHTML(
            sale.customerPhone || ""
        );

        const paymentStatus = sale.status === "cancelled"
            ? "cancelled"
            : sale.paymentStatus;

        return `
            <tr>
                <td>
                    <span class="sales-invoice-number">
                        ${escapeCashierHTML(sale.invoiceNumber)}
                    </span>
                </td>

                <td>${formatCashierDateTime(sale.saleDate)}</td>

                <td>
                    <span class="sales-customer-name">${customerName}</span>
                    ${customerPhone
                        ? `<span class="sales-customer-phone">${customerPhone}</span>`
                        : ""}
                </td>

                <td>${itemCount}</td>

                <td>${escapeCashierHTML(formatPaymentMethod(sale.paymentMethod))}</td>

                <td>
                    <span class="sales-amount">
                        ${formatCashierCurrency(sale.totalAmount)}
                    </span>
                </td>

                <td>
                    <span class="sales-status ${escapeCashierHTML(paymentStatus)}">
                        ${escapeCashierHTML(formatPaymentStatus(paymentStatus))}
                    </span>
                </td>

                <td>
                    <button
                        class="sales-view-btn"
                        data-action="view"
                        data-id="${escapeCashierHTML(sale._id)}"
                        title="View sale details"
                    >
                        <i class="fa-solid fa-eye"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join("");
}

function renderCashierSalesPagination(total) {
    const pagination = document.getElementById("cashierSalesPagination");
    const info = document.getElementById("cashierSalesPaginationInfo");

    const start = total === 0
        ? 0
        : (currentSalesPage - 1) * CASHIER_SALES_LIMIT + 1;

    const end = Math.min(
        currentSalesPage * CASHIER_SALES_LIMIT,
        total
    );

    if (info) {
        info.textContent = `Showing ${start}-${end} of ${total} sales`;
    }

    if (!pagination) return;

    if (totalSalesPages <= 1) {
        pagination.innerHTML = "";
        return;
    }

    let buttons = `
        <button data-page="${currentSalesPage - 1}"
            ${currentSalesPage === 1 ? "disabled" : ""}>
            <i class="fa-solid fa-chevron-left"></i>
        </button>
    `;

    for (let page = 1; page <= totalSalesPages; page++) {
        if (
            page === 1 ||
            page === totalSalesPages ||
            Math.abs(page - currentSalesPage) <= 1
        ) {
            buttons += `
                <button
                    data-page="${page}"
                    class="${page === currentSalesPage ? "active" : ""}"
                >
                    ${page}
                </button>
            `;
        } else if (
            page === currentSalesPage - 2 ||
            page === currentSalesPage + 2
        ) {
            buttons += `<button disabled>...</button>`;
        }
    }

    buttons += `
        <button data-page="${currentSalesPage + 1}"
            ${currentSalesPage === totalSalesPages ? "disabled" : ""}>
            <i class="fa-solid fa-chevron-right"></i>
        </button>
    `;

    pagination.innerHTML = buttons;
}

function handleSalesPagination(event) {
    const button = event.target.closest("button[data-page]");

    if (!button || button.disabled) return;

    const page = Number(button.dataset.page);

    if (
        !Number.isInteger(page) ||
        page < 1 ||
        page > totalSalesPages ||
        page === currentSalesPage
    ) return;

    currentSalesPage = page;
    loadCashierSalesTable();
}

function resetCashierSalesFilters() {
    document.getElementById("cashierSalesSearch").value = "";
    document.getElementById("cashierSalesDateFrom").value = "";
    document.getElementById("cashierSalesDateTo").value = "";
    document.getElementById("cashierPaymentMethod").value = "";
    document.getElementById("cashierPaymentStatus").value = "";

    currentSalesPage = 1;
    loadCashierSales();
}

async function handleSaleTableAction(event) {
    const button = event.target.closest('[data-action="view"]');

    if (!button) return;

    await viewCashierSale(button.dataset.id);
}

async function viewCashierSale(saleId) {
    try {
        const data = await cashierSalesRequest(
            `${CASHIER_SALES_API}/${encodeURIComponent(saleId)}`
        );

        selectedCashierSale = data.sale;

        renderCashierSaleDetails(selectedCashierSale);
        cashierSaleModal?.show();

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Unable to View Sale",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    }
}

function renderCashierSaleDetails(sale) {
    const invoiceElement = document.getElementById("cashierSaleInvoice");
    const body = document.getElementById("cashierSaleDetailsBody");

    if (invoiceElement) {
        invoiceElement.textContent = sale.invoiceNumber || "";
    }

    if (!body) return;

    const items = (sale.items || []).map(item => {
        const medicineName = item.medicine?.medicineName || "Medicine";
        const medicineCode = item.medicine?.medicineCode || "-";

        return `
            <tr>
                <td>
                    <strong>${escapeCashierHTML(medicineName)}</strong>
                    <small class="d-block text-muted">
                        ${escapeCashierHTML(medicineCode)}
                    </small>
                </td>
                <td>${Number(item.quantity || 0)}</td>
                <td>${formatCashierCurrency(item.unitPrice)}</td>
                <td>${formatCashierCurrency(item.discount)}</td>
                <td>${formatCashierCurrency(item.totalPrice)}</td>
            </tr>
        `;
    }).join("");

    const branchName = sale.branch?.branchName || "Assigned Branch";
    const cashierName = sale.soldBy?.fullName || "Cashier";

    body.innerHTML = `
        <div class="cashier-receipt-content">

            <div class="d-flex justify-content-between flex-wrap gap-3 mb-4">
                <div>
                    <h6 class="fw-bold text-dark mb-1">
                        ${escapeCashierHTML(branchName)}
                    </h6>
                    <small class="text-muted">MediTrack Pharmacy</small>
                </div>

                <div class="text-md-end">
                    <strong>${escapeCashierHTML(sale.invoiceNumber)}</strong>
                    <small class="d-block text-muted">
                        ${formatCashierDateTime(sale.saleDate)}
                    </small>
                </div>
            </div>

            <div class="row g-3 mb-4">
                <div class="col-sm-6">
                    <small class="text-muted d-block">Customer</small>
                    <strong>${escapeCashierHTML(sale.customerName || "Walk-in Customer")}</strong>
                    <small class="d-block text-muted">
                        ${escapeCashierHTML(sale.customerPhone || "-")}
                    </small>
                </div>

                <div class="col-sm-6">
                    <small class="text-muted d-block">Sold By</small>
                    <strong>${escapeCashierHTML(cashierName)}</strong>
                </div>
            </div>

            <div class="table-responsive">
                <table class="table table-sm">
                    <thead>
                        <tr>
                            <th>Medicine</th>
                            <th>Qty</th>
                            <th>Price</th>
                            <th>Discount</th>
                            <th>Total</th>
                        </tr>
                    </thead>
                    <tbody>${items}</tbody>
                </table>
            </div>

            <div class="ms-auto mt-3" style="max-width:320px">
                <div class="d-flex justify-content-between mb-2">
                    <span>Subtotal</span>
                    <strong>${formatCashierCurrency(sale.subtotal)}</strong>
                </div>

                <div class="d-flex justify-content-between mb-2">
                    <span>Discount</span>
                    <strong>${formatCashierCurrency(sale.discount)}</strong>
                </div>

                <div class="d-flex justify-content-between mb-2">
                    <span>Tax</span>
                    <strong>${formatCashierCurrency(sale.tax)}</strong>
                </div>

                <div class="d-flex justify-content-between border-top pt-3 mb-2">
                    <strong>Total</strong>
                    <strong class="text-success">
                        ${formatCashierCurrency(sale.totalAmount)}
                    </strong>
                </div>

                <div class="d-flex justify-content-between mb-2">
                    <span>Amount Paid</span>
                    <strong>${formatCashierCurrency(sale.amountPaid)}</strong>
                </div>

                <div class="d-flex justify-content-between mb-2">
                    <span>Refunded Amount</span>
                    <strong>${formatCashierCurrency(sale.refundedAmount)}</strong>
                </div>

                <div class="d-flex justify-content-between mb-2">
                    <span>Payment Method</span>
                    <strong>${escapeCashierHTML(formatPaymentMethod(sale.paymentMethod))}</strong>
                </div>

                <div class="d-flex justify-content-between">
                    <span>Payment Status</span>
                    <strong>${escapeCashierHTML(formatPaymentStatus(sale.paymentStatus))}</strong>
                </div>

                <div class="d-flex justify-content-between mt-2">
                    <span>Sale Status</span>
                    <strong>${escapeCashierHTML(sale.status)}</strong>
                </div>
            </div>

            ${sale.status === "cancelled"
                ? `<div class="alert alert-danger mt-4 mb-0">
                    <strong>Cancelled:</strong>
                    ${escapeCashierHTML(sale.cancellationReason || "No reason provided")}
                </div>`
                : ""}
        </div>
    `;
}

function printCashierReceipt() {
    if (!selectedCashierSale) return;

    const receiptBody = document.getElementById("cashierSaleDetailsBody");

    if (!receiptBody) return;

    const printWindow = window.open("", "_blank", "width=850,height=700");

    if (!printWindow) {
        Swal.fire({
            icon: "warning",
            title: "Pop-up Blocked",
            text: "Please allow pop-ups to print the receipt.",
            confirmButtonColor: "#142B46"
        });
        return;
    }

    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Receipt - ${escapeCashierHTML(selectedCashierSale.invoiceNumber)}</title>
            <meta charset="UTF-8">
            <style>
                body {
                    font-family: Arial, sans-serif;
                    padding: 30px;
                    color: #222;
                }
                h6 { margin-bottom: 5px; }
                table {
                    width: 100%;
                    border-collapse: collapse;
                    margin: 20px 0;
                }
                th, td {
                    border-bottom: 1px solid #ddd;
                    padding: 10px 6px;
                    text-align: left;
                    font-size: 12px;
                }
                th { background: #f4f6f8; }
                .text-muted { color: #777; }
                .text-success { color: #168653; }
                .text-dark { color: #142B46; }
                .fw-bold, strong { font-weight: bold; }
                .d-block { display: block; }
                .d-flex {
                    display: flex;
                    justify-content: space-between;
                    gap: 20px;
                }
                .justify-content-between { justify-content: space-between; }
                .justify-content-end { justify-content: flex-end; }
                .flex-wrap { flex-wrap: wrap; }
                .gap-3 { gap: 15px; }
                .mb-1 { margin-bottom: 5px; }
                .mb-2 { margin-bottom: 10px; }
                .mb-4 { margin-bottom: 20px; }
                .mt-2 { margin-top: 10px; }
                .mt-3 { margin-top: 15px; }
                .pt-3 { padding-top: 15px; }
                .border-top { border-top: 1px solid #ddd; }
                .ms-auto { margin-left: auto; }
                .row { display: flex; gap: 25px; }
                .col-sm-6 { flex: 1; }
                .text-md-end { text-align: right; }
                .table-responsive { width: 100%; }
                .alert {
                    padding: 12px;
                    border: 1px solid #e5aaaa;
                    background: #fff0f0;
                }
                @media print {
                    body { padding: 0; }
                    @page { margin: 15mm; }
                }
            </style>
        </head>
        <body>
            ${receiptBody.innerHTML}
            <script>
                window.onload = function() {
                    window.print();
                };
            <\/script>
        </body>
        </html>
    `);

    printWindow.document.close();
}
