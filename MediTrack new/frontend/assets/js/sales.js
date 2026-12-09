
const SALES_API_URL = "http://localhost:5000/api/sales";
const SALES_MEDICINES_API_URL = "http://localhost:5000/api/medicines";
const SALES_BRANCHES_API_URL = "http://localhost:5000/api/branches";

let salesRecords = [];
let salesMedicines = [];
let salesBranches = [];
let posCart = [];
let salesCurrentPage = 1;
const salesPageSize = 10;

let saleDetailsModal;
let saleReturnModal;
let salePaymentModal;
let saleCancelModal;

let selectedSaleForDetails = null;
let medicineSearchTimer = null;

document.addEventListener("DOMContentLoaded", async () => {
    saleDetailsModal = new bootstrap.Modal(
        document.getElementById("saleDetailsModal")
    );

    saleReturnModal = new bootstrap.Modal(
        document.getElementById("saleReturnModal")
    );

    salePaymentModal = new bootstrap.Modal(
        document.getElementById("salePaymentModal")
    );

    saleCancelModal = new bootstrap.Modal(
        document.getElementById("saleCancelModal")
    );

    initializeSalesPage();
});

async function initializeSalesPage() {
    setupSalesEvents();

    try {
        await loadSalesDropdownData();
        await loadSalesHistory();
        updatePosCalculations();
    } catch (error) {
        salesToast(error.message, "error");
    }
}

function getSalesToken() {
    return localStorage.getItem("meditrackToken");
}

function getSalesUser() {
    try {
        return JSON.parse(localStorage.getItem("meditrackUser")) || {};
    } catch {
        return {};
    }
}

async function salesApiRequest(url, options = {}) {
    const token = getSalesToken();

    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...(options.headers || {})
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || data.success === false) {
        throw new Error(data.message || "Something went wrong");
    }

    return data;
}

function salesToast(message, icon = "success") {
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

function salesConfirm(title, text, confirmText = "Confirm") {
    return Swal.fire({
        title,
        text,
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: confirmText,
        cancelButtonText: "Cancel",
        confirmButtonColor: "#142B46",
        cancelButtonColor: "#8493A4"
    });
}

function salesEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function salesMoney(value) {
    return "Rs. " + Number(value || 0).toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function salesGetArray(data, keys) {
    for (const key of keys) {
        if (Array.isArray(data[key])) return data[key];

        if (data.data && Array.isArray(data.data[key])) {
            return data.data[key];
        }
    }

    if (Array.isArray(data.data)) return data.data;

    return [];
}

function salesId(value) {
    if (!value) return "";
    return typeof value === "object" ? value._id : value;
}

function salesMedicineName(medicine) {
    if (!medicine) return "Unknown Medicine";

    return typeof medicine === "object"
        ? medicine.medicineName || "Unknown Medicine"
        : salesMedicines.find(item => item._id === medicine)?.medicineName || "Unknown Medicine";
}

function salesBranchName(branch) {
    if (!branch) return "Unknown Branch";

    return typeof branch === "object"
        ? branch.branchName || "Unknown Branch"
        : salesBranches.find(item => item._id === branch)?.branchName || "Unknown Branch";
}

function salesFormatDate(date) {
    if (!date) return "-";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "-";

    return parsedDate.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function salesFormatStatus(status) {
    return String(status || "")
        .replace(/_/g, " ")
        .replace(/\b\w/g, letter => letter.toUpperCase());
}

function salesStatusClass(status) {
    return `status-${String(status || "").replace(/_/g, "-")}`;
}

function getSalesUserBranch() {
    const user = getSalesUser();
    return salesId(user.branch);
}

function setupSalesEvents() {
    document.getElementById("refreshSalesBtn")
        .addEventListener("click", loadSalesHistory);

    document.getElementById("posMedicineSearch")
        .addEventListener("input", handleMedicineSearch);

    document.getElementById("posOrderDiscount")
        .addEventListener("input", updatePosCalculations);

    document.getElementById("posTax")
        .addEventListener("input", updatePosCalculations);

    document.getElementById("posAmountPaid")
        .addEventListener("input", updatePosCalculations);

    document.getElementById("posPaymentMethod")
        .addEventListener("change", updatePosCalculations);

    document.getElementById("clearPosBtn")
        .addEventListener("click", clearPosCart);

    document.getElementById("completeSaleBtn")
        .addEventListener("click", completePosSale);

    document.getElementById("salesSearch")
        .addEventListener("input", renderSalesHistory);

    document.getElementById("salesPaymentStatusFilter")
        .addEventListener("change", renderSalesHistory);

    document.getElementById("salesStatusFilter")
        .addEventListener("change", renderSalesHistory);

    document.getElementById("salesStartDate")
        .addEventListener("change", renderSalesHistory);

    document.getElementById("salesEndDate")
        .addEventListener("change", renderSalesHistory);

    document.getElementById("salesHistoryBody")
        .addEventListener("click", handleSalesTableActions);

    document.getElementById("posCartBody")
        .addEventListener("input", handleCartInput);

    document.getElementById("posCartBody")
        .addEventListener("click", handleCartActions);

    document.getElementById("medicineSearchResults")
        .addEventListener("click", handleMedicineResultClick);

    document.getElementById("salesPagination")
        .addEventListener("click", handleSalesPagination);

    document.getElementById("saleReturnForm")
        .addEventListener("submit", submitSaleReturn);

    document.getElementById("salePaymentForm")
        .addEventListener("submit", submitAdditionalPayment);

    document.getElementById("saleCancelForm")
        .addEventListener("submit", submitSaleCancellation);

    document.getElementById("printInvoiceBtn")
        .addEventListener("click", printSaleInvoice);

    document.addEventListener("click", event => {
        const searchArea = document.querySelector(".medicine-search-section");

        if (searchArea && !searchArea.contains(event.target)) {
            document.getElementById("medicineSearchResults").style.display = "none";
        }
    });
}

async function loadSalesDropdownData() {
    const [medicineData, branchData] = await Promise.all([
        salesApiRequest(SALES_MEDICINES_API_URL),
        salesApiRequest(SALES_BRANCHES_API_URL)
    ]);

    salesMedicines = salesGetArray(medicineData, ["medicines"])
        .filter(item => item.isActive !== false);

    salesBranches = salesGetArray(branchData, ["branches"])
        .filter(item => item.isActive !== false);

    setupSalesBranchSelector();
}

function setupSalesBranchSelector() {
    const user = getSalesUser();

    if (user.role !== "admin") return;

    const customerSection = document.querySelector(".customer-section");

    if (!customerSection || document.getElementById("posBranch")) return;

    const branchWrapper = document.createElement("div");
    branchWrapper.className = "mb-3";

    branchWrapper.innerHTML = `
        <label for="posBranch">Select Branch</label>
        <select id="posBranch" class="form-select">
            <option value="">Select Branch</option>
            ${salesBranches.map(branch => `
                <option value="${salesEscape(branch._id)}">
                    ${salesEscape(branch.branchName)}
                </option>
            `).join("")}
        </select>
    `;

    customerSection.insertBefore(
        branchWrapper,
        customerSection.querySelector(".row")
    );
}

function getSelectedSalesBranch() {
    const user = getSalesUser();

    if (user.role !== "admin") {
        return getSalesUserBranch();
    }

    return document.getElementById("posBranch")?.value || "";
}

function handleMedicineSearch(event) {
    clearTimeout(medicineSearchTimer);

    const query = event.target.value.trim();
    const resultsContainer = document.getElementById("medicineSearchResults");

    if (query.length < 2) {
        resultsContainer.style.display = "none";
        resultsContainer.innerHTML = "";
        return;
    }

    medicineSearchTimer = setTimeout(() => {
        renderMedicineSearchResults(query);
    }, 250);
}

function renderMedicineSearchResults(query) {
    const resultsContainer = document.getElementById("medicineSearchResults");
    const searchText = query.toLowerCase();

    const results = salesMedicines.filter(medicine => {
        const name = String(medicine.medicineName || "").toLowerCase();
        const code = String(medicine.medicineCode || "").toLowerCase();
        const generic = String(medicine.genericName || "").toLowerCase();

        return name.includes(searchText) ||
            code.includes(searchText) ||
            generic.includes(searchText);
    }).slice(0, 15);

    if (results.length === 0) {
        resultsContainer.innerHTML = `
            <div class="p-3 text-muted small">No medicines found</div>
        `;
        resultsContainer.style.display = "block";
        return;
    }

    resultsContainer.innerHTML = results.map(medicine => {
        const imageUrl = medicine.imageUrl || "";
        const genericName = medicine.genericName || "Generic name unavailable";
        const availableStock = medicine.availableStock;

        return `
            <div class="medicine-result-card">
                <div class="medicine-result-image">
                    ${
                        imageUrl
                            ? `<img src="${salesEscape(imageUrl)}"
                                    alt="${salesEscape(medicine.medicineName)}"
                                    onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
                               <div class="medicine-image-placeholder" style="display:none">
                                   <i class="fa-solid fa-pills"></i>
                               </div>`
                            : `<div class="medicine-image-placeholder">
                                   <i class="fa-solid fa-pills"></i>
                               </div>`
                    }
                </div>

                <div class="medicine-result-info">
                    <h6>${salesEscape(medicine.medicineName)}</h6>
                    <p>${salesEscape(genericName)}</p>

                    <div class="medicine-result-meta">
                        <span>Code: ${salesEscape(medicine.medicineCode || "-")}</span>
                        <span class="medicine-result-stock">
                            Stock: ${
                                availableStock !== undefined
                                    ? Number(availableStock)
                                    : "Not loaded"
                            }
                        </span>
                    </div>

                    <div class="medicine-result-bottom">
                        <strong>${salesMoney(medicine.sellingPrice)}</strong>

                        <button type="button"
                                class="btn btn-sm btn-primary"
                                data-add-medicine="${salesEscape(medicine._id)}"
                                ${availableStock !== undefined && Number(availableStock) <= 0 ? "disabled" : ""}>
                            <i class="fa-solid fa-plus"></i> Add to Cart
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join("");

    resultsContainer.style.display = "block";
}

function handleMedicineResultClick(event) {
    const button = event.target.closest("[data-add-medicine]");

    if (!button) return;

    const medicineId = button.dataset.addMedicine;

    const medicine = salesMedicines.find(
        item => item._id === medicineId
    );

    if (!medicine) return;

    if (
        medicine.availableStock !== undefined &&
        Number(medicine.availableStock) <= 0
    ) {
        salesToast("This medicine is out of stock in your branch", "warning");
        return;
    }

    addMedicineToCart(medicine);

    document.getElementById("posMedicineSearch").value = "";
    document.getElementById("medicineSearchResults").style.display = "none";
}

function addMedicineToCart(medicine) {
    const existing = posCart.find(item => item.medicine === medicine._id);

    if (existing) {
        existing.quantity += 1;
    } else {
        posCart.push({
            medicine: medicine._id,
            medicineName: medicine.medicineName,
            medicineCode: medicine.medicineCode || "",
            quantity: 1,
            unitPrice: Number(medicine.sellingPrice || 0),
            discount: 0
        });
    }

    renderPosCart();
    updatePosCalculations();
}

function renderPosCart() {
    const tbody = document.getElementById("posCartBody");

    document.getElementById("cartItemCount").textContent =
        `${posCart.length} Items`;

    if (posCart.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="empty-cart">
                    <i class="fa-solid fa-basket-shopping"></i>
                    <span>No medicines added yet</span>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = posCart.map((item, index) => `
        <tr>
            <td>
                <span class="cart-medicine-name">
                    ${salesEscape(item.medicineName)}
                </span>
                <small class="text-muted">${salesEscape(item.medicineCode)}</small>
            </td>
            <td>${salesMoney(item.unitPrice)}</td>
            <td>
                <input type="number"
                       class="cart-quantity-input"
                       data-index="${index}"
                       min="1"
                       step="1"
                       value="${item.quantity}">
            </td>
            <td>
                <input type="number"
                       class="cart-discount-input"
                       data-index="${index}"
                       min="0"
                       step="0.01"
                       value="${item.discount}">
            </td>
            <td>
                <strong>${salesMoney(
                    item.unitPrice * item.quantity - item.discount
                )}</strong>
            </td>
            <td>
                <button class="cart-remove-btn"
                        type="button"
                        data-remove-cart="${index}"
                        title="Remove">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </td>
        </tr>
    `).join("");
}

function handleCartInput(event) {
    const index = Number(event.target.dataset.index);

    if (!Number.isInteger(index) || !posCart[index]) return;

    if (event.target.classList.contains("cart-quantity-input")) {
        const quantity = Number(event.target.value);

        if (!Number.isInteger(quantity) || quantity < 1) return;

        posCart[index].quantity = quantity;
    }

    if (event.target.classList.contains("cart-discount-input")) {
        const discount = Number(event.target.value);

        if (!Number.isFinite(discount) || discount < 0) return;

        const maximum = posCart[index].unitPrice * posCart[index].quantity;

        if (discount > maximum) {
            salesToast("Discount cannot exceed item total", "warning");
            posCart[index].discount = maximum;
        } else {
            posCart[index].discount = discount;
        }
    }

    renderPosCart();
    updatePosCalculations();
}

function handleCartActions(event) {
    const button = event.target.closest("[data-remove-cart]");

    if (!button) return;

    const index = Number(button.dataset.removeCart);

    posCart.splice(index, 1);

    renderPosCart();
    updatePosCalculations();
}

function calculatePosTotals() {
    const subtotal = posCart.reduce(
        (total, item) => total + item.unitPrice * item.quantity,
        0
    );

    const itemDiscount = posCart.reduce(
        (total, item) => total + item.discount,
        0
    );

    const orderDiscount = Math.max(
        0,
        Number(document.getElementById("posOrderDiscount").value) || 0
    );

    const tax = Math.max(
        0,
        Number(document.getElementById("posTax").value) || 0
    );

    const totalDiscount = itemDiscount + orderDiscount;

    const total = Math.max(
        0,
        subtotal - totalDiscount + tax
    );

    return {
        subtotal,
        itemDiscount,
        orderDiscount,
        tax,
        totalDiscount,
        total
    };
}

function updatePosCalculations() {
    const totals = calculatePosTotals();

    document.getElementById("posSubtotal").textContent =
        salesMoney(totals.subtotal);

    document.getElementById("posGrandTotal").textContent =
        salesMoney(totals.total);

    const amountInput = document.getElementById("posAmountPaid");
    const paymentMethod = document.getElementById("posPaymentMethod").value;

    let receivedAmount = Number(amountInput.value) || 0;

    if (receivedAmount < 0) receivedAmount = 0;

    let change = 0;
    let outstanding = 0;

    if (paymentMethod === "cash") {
        change = Math.max(0, receivedAmount - totals.total);
        outstanding = Math.max(0, totals.total - receivedAmount);
    } else {
        outstanding = Math.max(0, totals.total - receivedAmount);
    }

    document.getElementById("posChangeAmount").textContent =
        salesMoney(change);

    document.getElementById("posOutstandingAmount").textContent =
        salesMoney(outstanding);
}

function clearPosCart() {
    if (posCart.length === 0) return;

    Swal.fire({
        title: "Clear Cart?",
        text: "All medicines will be removed from the current sale.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Clear Cart",
        confirmButtonColor: "#142B46"
    }).then(result => {
        if (!result.isConfirmed) return;

        posCart = [];

        document.getElementById("customerName").value = "";
        document.getElementById("customerPhone").value = "";
        document.getElementById("posOrderDiscount").value = 0;
        document.getElementById("posTax").value = 0;
        document.getElementById("posAmountPaid").value = 0;

        renderPosCart();
        updatePosCalculations();
    });
}

async function completePosSale() {
    if (posCart.length === 0) {
        salesToast("Please add at least one medicine", "warning");
        return;
    }

    const branch = getSelectedSalesBranch();

    if (!branch) {
        salesToast("Please select a branch", "warning");
        return;
    }

    const totals = calculatePosTotals();

    if (totals.orderDiscount > totals.subtotal - totals.itemDiscount) {
        salesToast("Order discount exceeds available amount", "warning");
        return;
    }

    const paymentMethod = document.getElementById("posPaymentMethod").value;
    const amountPaid = Number(
        document.getElementById("posAmountPaid").value
    );

    if (!Number.isFinite(amountPaid) || amountPaid < 0) {
        salesToast("Enter a valid payment amount", "warning");
        return;
    }

    if (paymentMethod !== "cash" && amountPaid > totals.total) {
        salesToast("Payment cannot exceed sale total", "warning");
        return;
    }

    const confirmation = await Swal.fire({
        title: "Complete Sale?",
        html: `
            <div class="text-start">
                <p>Items: <strong>${posCart.length}</strong></p>
                <p>Total: <strong>${salesMoney(totals.total)}</strong></p>
                <p>Payment: <strong>${salesEscape(salesFormatStatus(paymentMethod))}</strong></p>
            </div>
        `,
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Complete Sale",
        confirmButtonColor: "#142B46"
    });

    if (!confirmation.isConfirmed) return;

    const button = document.getElementById("completeSaleBtn");
    button.disabled = true;

    try {
        const payload = {
            branch,
            customerName: document.getElementById("customerName").value.trim() ||
                "Walk-in Customer",
            customerPhone: document.getElementById("customerPhone").value.trim(),
            items: posCart.map(item => ({
                medicine: item.medicine,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                discount: item.discount
            })),
            discount: totals.orderDiscount,
            tax: totals.tax,
            paymentMethod,
            amountPaid
        };

        const result = await salesApiRequest(SALES_API_URL, {
            method: "POST",
            body: JSON.stringify(payload)
        });

        posCart = [];

        document.getElementById("customerName").value = "";
        document.getElementById("customerPhone").value = "";
        document.getElementById("posOrderDiscount").value = 0;
        document.getElementById("posTax").value = 0;
        document.getElementById("posAmountPaid").value = 0;

        renderPosCart();
        updatePosCalculations();

        salesToast("Sale completed successfully");

        await loadSalesHistory();

        if (result.sale) {
            await showSaleDetails(result.sale._id);
        }
    } catch (error) {
        salesToast(error.message, "error");
    } finally {
        button.disabled = false;
    }
}

async function loadSalesHistory() {
    try {
        const allSales = [];
        let page = 1;
        let totalPages = 1;

        do {
            const result = await salesApiRequest(
                `${SALES_API_URL}?page=${page}&limit=100`
            );

            allSales.push(...salesGetArray(result, ["sales"]));
            totalPages = Number(result.pages || 1);
            page++;
        } while (page <= totalPages && page <= 100);

        salesRecords = allSales;

        updateSalesStatistics();
        renderSalesHistory();
    } catch (error) {
        document.getElementById("salesHistoryBody").innerHTML = `
            <tr>
                <td colspan="9" class="text-center text-danger py-4">
                    ${salesEscape(error.message)}
                </td>
            </tr>
        `;

        throw error;
    }
}

function updateSalesStatistics() {
    const total = salesRecords.length;

    const revenue = salesRecords.reduce(
        (sum, sale) => sum + Number(sale.totalAmount || 0),
        0
    );

    const pending = salesRecords.filter(sale =>
        ["pending", "partially_paid"].includes(sale.paymentStatus)
    ).length;

    const returned = salesRecords.filter(sale =>
        ["returned", "partially_returned"].includes(sale.status)
    ).length;

    document.getElementById("totalSalesCount").textContent = total;

    document.getElementById("totalSalesRevenue").textContent =
        salesMoney(revenue);

    document.getElementById("pendingSalesCount").textContent = pending;
    document.getElementById("returnedSalesCount").textContent = returned;
}

function getFilteredSales() {
    const search = document.getElementById("salesSearch").value
        .trim()
        .toLowerCase();

    const paymentStatus = document.getElementById(
        "salesPaymentStatusFilter"
    ).value;

    const status = document.getElementById("salesStatusFilter").value;
    const startDate = document.getElementById("salesStartDate").value;
    const endDate = document.getElementById("salesEndDate").value;

    return salesRecords.filter(sale => {
        if (search && !String(sale.invoiceNumber || "").toLowerCase().includes(search)) {
            return false;
        }

        if (paymentStatus && sale.paymentStatus !== paymentStatus) {
            return false;
        }

        if (status && sale.status !== status) {
            return false;
        }

        const saleDate = new Date(sale.saleDate);

        if (startDate) {
            const start = new Date(`${startDate}T00:00:00`);

            if (saleDate < start) return false;
        }

        if (endDate) {
            const end = new Date(`${endDate}T23:59:59`);

            if (saleDate > end) return false;
        }

        return true;
    });
}

function renderSalesHistory() {
    const filtered = getFilteredSales();
    const totalPages = Math.max(1, Math.ceil(filtered.length / salesPageSize));

    if (salesCurrentPage > totalPages) {
        salesCurrentPage = totalPages;
    }

    const startIndex = (salesCurrentPage - 1) * salesPageSize;
    const pageRecords = filtered.slice(
        startIndex,
        startIndex + salesPageSize
    );

    document.getElementById("salesRecordCount").textContent =
        `${filtered.length} Records`;

    document.getElementById("salesPaginationInfo").textContent =
        filtered.length === 0
            ? "Showing 0 records"
            : `Showing ${startIndex + 1}-${Math.min(startIndex + salesPageSize, filtered.length)} of ${filtered.length}`;

    const tbody = document.getElementById("salesHistoryBody");

    if (pageRecords.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" class="text-center py-5 text-muted">
                    No sales records found
                </td>
            </tr>
        `;
    } else {
        tbody.innerHTML = pageRecords.map(sale => `
            <tr>
                <td>
                    <strong>${salesEscape(sale.invoiceNumber)}</strong>
                </td>
                <td>${salesFormatDate(sale.saleDate)}</td>
                <td>${salesEscape(sale.customerName || "Walk-in Customer")}</td>
                <td>${salesEscape(salesBranchName(sale.branch))}</td>
                <td>${salesEscape(salesFormatStatus(sale.paymentMethod))}</td>
                <td><strong>${salesMoney(sale.totalAmount)}</strong></td>
                <td>
                    <span class="sale-status-badge ${salesStatusClass(sale.paymentStatus)}">
                        ${salesEscape(salesFormatStatus(sale.paymentStatus))}
                    </span>
                </td>
                <td>
                    <span class="sale-status-badge ${salesStatusClass(sale.status)}">
                        ${salesEscape(salesFormatStatus(sale.status))}
                    </span>
                </td>
                <td>
                    <button class="sale-action-btn"
                            data-sale-action="view"
                            data-sale-id="${salesEscape(sale._id)}"
                            title="View">
                        <i class="fa-solid fa-eye"></i>
                    </button>

                    ${sale.status !== "cancelled" && sale.status !== "returned" ? `
                        <button class="sale-action-btn"
                                data-sale-action="return"
                                data-sale-id="${salesEscape(sale._id)}"
                                title="Return">
                            <i class="fa-solid fa-rotate-left"></i>
                        </button>
                    ` : ""}

                    ${sale.status !== "cancelled" &&
                      sale.status !== "returned" &&
                      sale.amountPaid < sale.totalAmount ? `
                        <button class="sale-action-btn"
                                data-sale-action="payment"
                                data-sale-id="${salesEscape(sale._id)}"
                                title="Record Payment">
                            <i class="fa-solid fa-money-bill-wave"></i>
                        </button>
                    ` : ""}

                    ${sale.status !== "cancelled" &&
                      sale.status !== "returned" &&
                      (!sale.saleReturns || sale.saleReturns.length === 0) ? `
                        <button class="sale-action-btn"
                                data-sale-action="cancel"
                                data-sale-id="${salesEscape(sale._id)}"
                                title="Cancel Sale">
                            <i class="fa-solid fa-ban"></i>
                        </button>
                    ` : ""}
                </td>
            </tr>
        `).join("");
    }

    renderSalesPagination(totalPages);
}

function renderSalesPagination(totalPages) {
    const container = document.getElementById("salesPagination");

    if (totalPages <= 1) {
        container.innerHTML = "";
        return;
    }

    let html = `
        <button data-page="${salesCurrentPage - 1}"
                ${salesCurrentPage === 1 ? "disabled" : ""}>
            <i class="fa-solid fa-chevron-left"></i>
        </button>
    `;

    for (let page = 1; page <= totalPages; page++) {
        if (
            page === 1 ||
            page === totalPages ||
            Math.abs(page - salesCurrentPage) <= 1
        ) {
            html += `
                <button data-page="${page}"
                        class="${page === salesCurrentPage ? "active" : ""}">
                    ${page}
                </button>
            `;
        }
    }

    html += `
        <button data-page="${salesCurrentPage + 1}"
                ${salesCurrentPage === totalPages ? "disabled" : ""}>
            <i class="fa-solid fa-chevron-right"></i>
        </button>
    `;

    container.innerHTML = html;
}

function handleSalesPagination(event) {
    const button = event.target.closest("[data-page]");

    if (!button || button.disabled) return;

    const page = Number(button.dataset.page);

    if (!Number.isInteger(page) || page < 1) return;

    salesCurrentPage = page;
    renderSalesHistory();
}

async function handleSalesTableActions(event) {
    const button = event.target.closest("[data-sale-action]");

    if (!button) return;

    const saleId = button.dataset.saleId;
    const action = button.dataset.saleAction;

    try {
        if (action === "view") {
            await showSaleDetails(saleId);
        } else if (action === "return") {
            await openSaleReturn(saleId);
        } else if (action === "payment") {
            openAdditionalPayment(saleId);
        } else if (action === "cancel") {
            openSaleCancellation(saleId);
        }
    } catch (error) {
        salesToast(error.message, "error");
    }
}

async function getSaleDetails(saleId) {
    const result = await salesApiRequest(`${SALES_API_URL}/${saleId}`);
    return result.sale;
}

async function showSaleDetails(saleId) {
    const sale = await getSaleDetails(saleId);

    selectedSaleForDetails = sale;

    document.getElementById("saleDetailsInvoice").textContent =
        sale.invoiceNumber;

    const itemsHtml = sale.items.map(item => `
        <tr>
            <td>
                ${salesEscape(salesMedicineName(item.medicine))}
                <div class="text-muted small">
                    ${item.batches.map(batch =>
                        salesEscape(batch.batchNumber)
                    ).join(", ")}
                </div>
            </td>
            <td>${item.quantity}</td>
            <td>${salesMoney(item.unitPrice)}</td>
            <td>${salesMoney(item.discount)}</td>
            <td>${salesMoney(item.totalPrice)}</td>
        </tr>
    `).join("");

    document.getElementById("saleDetailsContent").innerHTML = `
        <div class="row g-3">
            <div class="col-md-6">
                <small class="text-muted">Customer</small>
                <div class="fw-semibold">${salesEscape(sale.customerName)}</div>
            </div>
            <div class="col-md-6">
                <small class="text-muted">Phone</small>
                <div class="fw-semibold">${salesEscape(sale.customerPhone || "-")}</div>
            </div>
            <div class="col-md-6">
                <small class="text-muted">Branch</small>
                <div class="fw-semibold">${salesEscape(salesBranchName(sale.branch))}</div>
            </div>
            <div class="col-md-6">
                <small class="text-muted">Date</small>
                <div class="fw-semibold">${salesFormatDate(sale.saleDate)}</div>
            </div>
        </div>

        <div class="table-responsive">
            <table class="sale-details-table">
                <thead>
                    <tr>
                        <th>Medicine / Batch</th>
                        <th>Qty</th>
                        <th>Price</th>
                        <th>Discount</th>
                        <th>Total</th>
                    </tr>
                </thead>
                <tbody>${itemsHtml}</tbody>
            </table>
        </div>

        <div class="sale-detail-summary">
            <div>
                <span>Subtotal</span>
                <strong>${salesMoney(sale.subtotal)}</strong>
            </div>
            <div>
                <span>Discount</span>
                <strong>${salesMoney(sale.discount)}</strong>
            </div>
            <div>
                <span>Tax</span>
                <strong>${salesMoney(sale.tax)}</strong>
            </div>
            <div class="grand-total">
                <span>Total</span>
                <strong>${salesMoney(sale.totalAmount)}</strong>
            </div>
            <div>
                <span>Paid</span>
                <strong>${salesMoney(sale.amountPaid)}</strong>
            </div>
            <div>
                <span>Refunded</span>
                <strong>${salesMoney(sale.refundedAmount)}</strong>
            </div>
            <div>
                <span>Payment Status</span>
                <strong>${salesEscape(salesFormatStatus(sale.paymentStatus))}</strong>
            </div>
        </div>
    `;

    saleDetailsModal.show();
}

function printSaleInvoice() {
    if (!selectedSaleForDetails) return;

    const sale = selectedSaleForDetails;

    const itemsHtml = sale.items.map(item => `
        <tr>
            <td>${salesEscape(salesMedicineName(item.medicine))}</td>
            <td>${item.quantity}</td>
            <td>${salesMoney(item.unitPrice)}</td>
            <td>${salesMoney(item.totalPrice)}</td>
        </tr>
    `).join("");

    const printWindow = window.open("", "_blank", "width=850,height=700");

    if (!printWindow) {
        salesToast("Please allow pop-ups to print the invoice", "warning");
        return;
    }

    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>${salesEscape(sale.invoiceNumber)}</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 30px; color: #263B53; }
                h2 { color: #142B46; margin-bottom: 5px; }
                .muted { color: #8493A4; font-size: 12px; }
                table { width: 100%; border-collapse: collapse; margin-top: 25px; }
                th, td { padding: 12px; border-bottom: 1px solid #ddd; text-align: left; }
                th { background: #f4f7fa; }
                .summary { width: 300px; margin: 20px 0 0 auto; }
                .summary div { display: flex; justify-content: space-between; padding: 7px; }
                .total { font-weight: bold; border-top: 2px solid #142B46; }
                @media print { button { display: none; } }
            </style>
        </head>
        <body>
            <h2>MediTrack Pharmacy</h2>
            <div class="muted">Pharmacy Management System</div>
            <hr>
            <h3>Sales Invoice</h3>
            <p><strong>Invoice:</strong> ${salesEscape(sale.invoiceNumber)}</p>
            <p><strong>Date:</strong> ${salesFormatDate(sale.saleDate)}</p>
            <p><strong>Customer:</strong> ${salesEscape(sale.customerName)}</p>
            <p><strong>Phone:</strong> ${salesEscape(sale.customerPhone || "-")}</p>
            <p><strong>Branch:</strong> ${salesEscape(salesBranchName(sale.branch))}</p>

            <table>
                <thead>
                    <tr><th>Medicine</th><th>Qty</th><th>Price</th><th>Total</th></tr>
                </thead>
                <tbody>${itemsHtml}</tbody>
            </table>

            <div class="summary">
                <div><span>Subtotal</span><strong>${salesMoney(sale.subtotal)}</strong></div>
                <div><span>Discount</span><strong>${salesMoney(sale.discount)}</strong></div>
                <div><span>Tax</span><strong>${salesMoney(sale.tax)}</strong></div>
                <div class="total"><span>Total</span><strong>${salesMoney(sale.totalAmount)}</strong></div>
                <div><span>Paid</span><strong>${salesMoney(sale.amountPaid)}</strong></div>
                <div><span>Change</span><strong>${salesMoney(sale.changeAmount)}</strong></div>
            </div>

            <p style="text-align:center;margin-top:45px">Thank you for your purchase!</p>
            <script>window.onload = () => window.print();<\/script>
        </body>
        </html>
    `);

    printWindow.document.close();
}

async function openSaleReturn(saleId) {
    const sale = await getSaleDetails(saleId);

    document.getElementById("returnSaleId").value = sale._id;
    document.getElementById("returnInvoiceNumber").textContent =
        sale.invoiceNumber;

    document.getElementById("returnReason").value = "";
    document.getElementById("returnRefundMethod").value = "cash";

    const container = document.getElementById("saleReturnItems");

    let html = "";

    sale.items.forEach(item => {
        item.batches.forEach(batch => {
            const remaining = Number(batch.quantity) -
                Number(batch.returnedQuantity || 0);

            if (remaining <= 0) return;

            html += `
                <div class="return-item-row">
                    <div>
                        <div class="return-item-name">
                            ${salesEscape(salesMedicineName(item.medicine))}
                        </div>
                        <div class="return-item-batch">
                            Batch: ${salesEscape(batch.batchNumber)}
                            | Remaining: ${remaining}
                        </div>
                    </div>

                    <div>
                        <label>Quantity</label>
                        <input type="number"
                               class="form-control return-quantity"
                               data-sale-item="${item._id}"
                               data-batch="${salesId(batch.batch)}"
                               max="${remaining}"
                               min="0"
                               value="0">
                    </div>

                    <div>
                        <label>Condition</label>
                        <select class="form-select return-condition"
                                data-batch="${salesId(batch.batch)}">
                            <option value="resalable">Resalable</option>
                            <option value="damaged">Damaged</option>
                        </select>
                    </div>

                    <div>
                        <label>Refund / Unit</label>
                        <div class="fw-semibold">
                            ${salesMoney(item.unitPrice)}
                        </div>
                    </div>
                </div>
            `;
        });
    });

    if (!html) {
        html = `<p class="text-muted">No remaining quantities available for return.</p>`;
    }

    container.innerHTML = html;

    saleReturnModal.show();
}

async function submitSaleReturn(event) {
    event.preventDefault();

    const saleId = document.getElementById("returnSaleId").value;

    const quantityInputs = [
        ...document.querySelectorAll(".return-quantity")
    ];

    const items = [];

    for (const input of quantityInputs) {
        const quantity = Number(input.value);

        if (quantity <= 0) continue;

        if (!Number.isInteger(quantity) || quantity > Number(input.max)) {
            salesToast("Please enter a valid return quantity", "warning");
            return;
        }

        const batchId = input.dataset.batch;

        const conditionSelect = [
            ...document.querySelectorAll(".return-condition")
        ].find(select => select.dataset.batch === batchId);

        items.push({
            saleItemId: input.dataset.saleItem,
            batchId,
            quantity,
            condition: conditionSelect?.value || "resalable"
        });
    }

    if (items.length === 0) {
        salesToast("Enter at least one return quantity", "warning");
        return;
    }

    const reason = document.getElementById("returnReason").value.trim();

    if (!reason) {
        salesToast("Return reason is required", "warning");
        return;
    }

    const confirmation = await salesConfirm(
        "Process Return?",
        "Are you sure you want to process this return?",
        "Process Return"
    );

    if (!confirmation.isConfirmed) return;

    try {
        const result = await salesApiRequest(
            `${SALES_API_URL}/${saleId}/returns`,
            {
                method: "POST",
                body: JSON.stringify({
                    items,
                    reason,
                    refundMethod: document.getElementById("returnRefundMethod").value
                })
            }
        );

        saleReturnModal.hide();

        salesToast(
            `Return processed. Refund: ${salesMoney(result.totalRefund)}`
        );

        await loadSalesHistory();
    } catch (error) {
        salesToast(error.message, "error");
    }
}

function openAdditionalPayment(saleId) {
    const sale = salesRecords.find(item => item._id === saleId);

    if (!sale) return;

    const outstanding = Math.max(
        0,
        Number(sale.totalAmount) - Number(sale.amountPaid)
    );

    document.getElementById("paymentSaleId").value = saleId;
    document.getElementById("paymentOutstandingAmount").textContent =
        salesMoney(outstanding);

    document.getElementById("additionalPaymentAmount").value = outstanding;
    document.getElementById("additionalPaymentAmount").max = outstanding;

    salePaymentModal.show();
}

async function submitAdditionalPayment(event) {
    event.preventDefault();

    const saleId = document.getElementById("paymentSaleId").value;
    const amount = Number(
        document.getElementById("additionalPaymentAmount").value
    );

    if (!Number.isFinite(amount) || amount <= 0) {
        salesToast("Enter a valid payment amount", "warning");
        return;
    }

    try {
        await salesApiRequest(`${SALES_API_URL}/${saleId}/payments`, {
            method: "POST",
            body: JSON.stringify({
                amount,
                paymentMethod: document.getElementById("additionalPaymentMethod").value
            })
        });

        salePaymentModal.hide();

        salesToast("Payment recorded successfully");

        await loadSalesHistory();
    } catch (error) {
        salesToast(error.message, "error");
    }
}

function openSaleCancellation(saleId) {
    document.getElementById("cancelSaleId").value = saleId;
    document.getElementById("cancelSaleReason").value = "";

    saleCancelModal.show();
}

async function submitSaleCancellation(event) {
    event.preventDefault();

    const saleId = document.getElementById("cancelSaleId").value;
    const reason = document.getElementById("cancelSaleReason").value.trim();

    if (!reason) {
        salesToast("Cancellation reason is required", "warning");
        return;
    }

    const confirmation = await salesConfirm(
        "Cancel This Sale?",
        "The original stock will be restored to its batches.",
        "Cancel Sale"
    );

    if (!confirmation.isConfirmed) return;

    try {
        await salesApiRequest(`${SALES_API_URL}/${saleId}/cancel`, {
            method: "POST",
            body: JSON.stringify({ reason })
        });

        saleCancelModal.hide();

        salesToast("Sale cancelled and stock restored");

        await loadSalesHistory();
    } catch (error) {
        salesToast(error.message, "error");
    }
}
