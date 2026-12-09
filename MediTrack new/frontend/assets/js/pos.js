
const POS_API_URL = "http://localhost:5000/api";
const POS_SALES_URL = `${POS_API_URL}/sales`;
const POS_MEDICINES_URL = `${POS_API_URL}/medicines`;

let posMedicines = [];
let posCart = [];
let selectedPosMedicine = null;
let posReceiptModal = null;
let selectedMedicineCategory = "all";
let completedSaleData = null;
let selectedPosBranch = "";
let posAvailableBranches = [];
let posCustomerObserver = null;
let posBranchTomSelect = null;

const POS_DISCOUNT_RATES = {
    "0": 0,
    "5": 5,
    "10": 10,
    "15": 15,
    "20": 20,
    silver: 10,
    gold: 15,
    platinum: 20,
    birthday: 10,
    staff: 5
};

document.addEventListener("DOMContentLoaded", () => {
    const receiptModalElement = posElement("receiptModal");

    if (receiptModalElement && typeof bootstrap !== "undefined") {
        posReceiptModal = new bootstrap.Modal(receiptModalElement);
    }

    initializePosPage();
});

async function initializePosPage() {
    setupPosEvents();
    initializePosDateTime();
    initializePosCashier();
    updateLiveReceipt();

    const user = getPosUser();

    if (!getPosToken()) {
        Swal.fire("Login Required", "Please login again.", "warning")
            .then(() => window.location.href = "login.html");
        return;
    }

    if (user.role === "admin") {
        await loadAdminBranches();
    } else {
        await showCashierBranch();
        await loadPosMedicines();
    }

    renderMedicineCategoryFilters();
    renderMedicineProductCards();
    renderPosCart();

    applyLoyaltyDiscount();
    updatePosSummary();
}

function getPosToken() {
    return localStorage.getItem("meditrackToken");
}

function getPosUser() {
    try {
        return JSON.parse(localStorage.getItem("meditrackUser") || "{}");
    } catch {
        return {};
    }
}

function posElement(id) {
    return document.getElementById(id);
}

async function posApiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${getPosToken()}`,
            ...(options.headers || {})
        }
    });

    let data = {};

    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (!response.ok) {
        throw new Error(data.message || data.error || "Something went wrong.");
    }

    return data;
}

function posGetArray(data) {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.medicines)) return data.medicines;
    if (Array.isArray(data.branches)) return data.branches;
    if (Array.isArray(data.data)) return data.data;
    if (Array.isArray(data.data?.medicines)) return data.data.medicines;
    if (Array.isArray(data.results)) return data.results;

    return [];
}

function posId(value) {
    if (!value) return "";

    if (typeof value === "object") {
        return String(value._id || value.id || "");
    }

    return String(value);
}

function posMoney(value) {
    return `LKR ${Number(value || 0).toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;
}

function posEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function posMedicineName(medicine) {
    return medicine.medicineName || medicine.name || medicine.title || "Medicine";
}

function posMedicineCode(medicine) {
    return medicine.medicineCode || medicine.code || "N/A";
}

function posMedicineBarcode(medicine) {
    return String(
        medicine.barcode ||
        medicine.barcodeNumber ||
        medicine.barCode ||
        medicine.barcodeValue ||
        ""
    ).trim();
}

function posMedicinePrice(medicine) {
    return Number(
        medicine.sellingPrice ??
        medicine.salePrice ??
        medicine.price ??
        0
    );
}

function posMedicineImage(medicine) {
    return medicine.imageUrl || medicine.image || "";
}

function posMedicineStock(medicine) {
    return Number(medicine.availableStock ?? medicine.stock ?? 0);
}

function initializePosDateTime() {
    const dateElement = posElement("posDateTime");

    if (!dateElement) return;

    function updateTime() {
        dateElement.textContent = new Date().toLocaleString("en-LK", {
            dateStyle: "medium",
            timeStyle: "short"
        });
    }

    updateTime();
    setInterval(updateTime, 1000);
}

function initializePosCashier() {
    const user = getPosUser();
    const cashierElement = posElement("posCashierName");

    if (!cashierElement) return;

    cashierElement.textContent =
        user.name ||
        user.fullName ||
        user.username ||
        user.email ||
        "Cashier";
}

async function loadAdminBranches() {
    const selector = posElement("adminBranchContainer");
    const branchSelect = posElement("posBranchSelect");
    const cashierContainer = posElement("cashierBranchContainer");

    if (!selector || !branchSelect) {
        console.error("Admin branch selector elements not found.");
        return;
    }

    selector.style.display = "block";

    if (cashierContainer) {
        cashierContainer.style.display = "none";
    }

    branchSelect.disabled = true;
    branchSelect.innerHTML = '<option value="">Loading branches...</option>';

    try {
        const response = await posApiRequest(`${POS_API_URL}/branches`);

        const branches = posGetArray(response);

        posAvailableBranches = branches.filter(branch =>
            branch.isActive !== false && branch.status !== "inactive"
        );

        if (!posAvailableBranches.length) {
            branchSelect.innerHTML =
                '<option value="">No active branches available</option>';
            return;
        }

        branchSelect.innerHTML = `
    <option value="">Select a branch</option>
    ${posAvailableBranches.map(branch => {
            const branchName =
                branch.branchName ||
                branch.name ||
                "Unnamed Branch";

            const branchCode = branch.branchCode || "";

            return `
            <option value="${posEscape(posId(branch._id || branch.id))}">
                ${posEscape(branchName)}${branchCode ? ` - ${posEscape(branchCode)}` : ""}
            </option>
        `;
        }).join("")}
`;

        branchSelect.disabled = false;

        initializePosBranchSearch(branchSelect);

    } catch (error) {
        console.error("Admin branch loading error:", error);

        branchSelect.innerHTML =
            '<option value="">Unable to load branches</option>';

        Swal.fire("Branch Loading Failed", error.message, "error");
    }
}

function initializePosBranchSearch(branchSelect) {
    if (!branchSelect || typeof TomSelect === "undefined") {
        console.error("Tom Select library is not loaded.");
        return;
    }

    if (posBranchTomSelect) {
        posBranchTomSelect.destroy();
        posBranchTomSelect = null;
    }

    posBranchTomSelect = new TomSelect(branchSelect, {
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

async function showCashierBranch() {
    const user = getPosUser();
    const branchElement = posElement("cashierBranchName");
    const cashierContainer = posElement("cashierBranchContainer");

    if (cashierContainer) {
        cashierContainer.style.display = "block";
    }

    if (!branchElement) return;

    const branchId = posId(user.branch);

    if (!branchId) {
        branchElement.textContent = "No Branch Assigned";

        Swal.fire(
            "Branch Not Assigned",
            "Your account has no assigned branch. Please contact the administrator.",
            "error"
        );

        return;
    }

    if (typeof user.branch === "object" && user.branch !== null) {
        const branchName =
            user.branch.branchName ||
            user.branch.name ||
            user.branch.branchCode;

        if (branchName) {
            branchElement.textContent = branchName;
            return;
        }
    }

    try {
        const response = await posApiRequest(
            `${POS_API_URL}/branches/${branchId}`
        );

        const branch =
            response.branch ||
            response.data?.branch ||
            response.data ||
            response;

        branchElement.textContent =
            branch.branchName ||
            branch.name ||
            branch.branchCode ||
            "Branch Name Not Found";

    } catch (error) {
        console.error("Branch loading error:", error);
        branchElement.textContent = "Unable to Load Branch";
        Swal.fire("Branch Loading Failed", error.message, "error");
    }
}

async function loadPosMedicines() {
    const searchInput = posElement("medicineSearchInput");

    try {
        const user = getPosUser();
        let medicinesUrl = POS_MEDICINES_URL;

        if (user.role === "admin") {
            if (!selectedPosBranch) {
                posMedicines = [];
                renderMedicineCategoryFilters();
                renderMedicineProductCards();
                updateLiveReceipt();
                return;
            }

            medicinesUrl += `?branch=${encodeURIComponent(selectedPosBranch)}`;
        }

        const data = await posApiRequest(medicinesUrl);

        posMedicines = posGetArray(data).filter(
            medicine => medicine.isActive !== false
        );

        if (searchInput) {
            searchInput.placeholder = posMedicines.length
                ? "Search medicine name, code or barcode..."
                : "No medicines available";
        }

        renderMedicineCategoryFilters();
        renderMedicineProductCards();

    } catch (error) {
        console.error("POS medicine loading error:", error);

        const grid = posElement("medicineProductsGrid");

        if (grid) {
            grid.innerHTML = `
                <div class="medicine-products-empty">
                    <i class="fa-solid fa-circle-exclamation"></i>
                    Unable to load medicines
                </div>
            `;
        }

        Swal.fire("Unable to Load Medicines", error.message, "error");
    }
}

function setupPosEvents() {
    const searchInput = posElement("medicineSearchInput");

    searchInput?.addEventListener("input", handlePosMedicineSearch);

    searchInput?.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            searchInput.value = "";
            renderMedicineProductCards();
        }
    });

    const branchSelect = posElement("posBranchSelect");

    branchSelect?.addEventListener("change", async event => {
        selectedPosBranch = event.target.value;
        posCart = [];
        selectedPosMedicine = null;
        selectedMedicineCategory = "all";

        const selectedCard = posElement("selectedMedicineCard");
        const search = posElement("medicineSearchInput");
        const discount = posElement("orderDiscount");
        const discountType = posElement("orderDiscountType");

        const received = posElement("amountReceived");
        const branchName = posElement("cashierBranchName");

        if (selectedCard) selectedCard.style.display = "none";
        if (search) search.value = "";
        if (discount) discount.value = "0";
        if (discountType) discountType.value = "0";

        if (received) received.value = "";

        const discountStatus = posElement("discountStatus");

        if (discountStatus) {
            discountStatus.textContent = "Select a discount type";
        }

        renderPosCart();
        updatePosSummary();

        if (!selectedPosBranch) {
            posMedicines = [];
            renderMedicineProductCards();
            renderMedicineCategoryFilters();

            if (branchName) branchName.textContent = "Select a Branch";
            return;
        }

        const branch = posAvailableBranches.find(
            item => posId(item._id || item.id) === selectedPosBranch
        );

        if (branchName) {
            branchName.textContent =
                branch?.branchName || branch?.name || "Selected Branch";
        }

        await loadPosMedicines();
    });

    posElement("barcodeSearchInput")?.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            searchPosBarcode();
        }
    });

    posElement("orderDiscountType")?.addEventListener("change", () => {
        applySelectedPosDiscount();
    });

    setupPosCustomerObserver();

    posElement("barcodeSearchBtn")?.addEventListener("click", searchPosBarcode);

    posElement("focusBarcodeBtn")?.addEventListener("click", () => {
        posElement("barcodeSearchInput")?.focus();
    });

    posElement("focusSearchBtn")?.addEventListener("click", () => {
        searchInput?.focus();
    });

    posElement("exitPosBtn")?.addEventListener("click", exitPosMode);
    posElement("addSelectedMedicineBtn")?.addEventListener("click", addSelectedMedicineToCart);

    posElement("orderDiscount")?.addEventListener("input", updatePosSummary);
    posElement("saleTax")?.addEventListener("input", updatePosSummary);
    posElement("amountReceived")?.addEventListener("input", updatePosSummary);

    posElement("paymentMethod")?.addEventListener("change", () => {
        handlePaymentMethodChange();
        updatePosSummary();
    });

    posElement("customerName")?.addEventListener("input", updateLiveReceipt);
    posElement("customerPhone")?.addEventListener("input", updateLiveReceipt);

    posElement("posCartBody")?.addEventListener("input", handlePosCartInput);
    posElement("posCartBody")?.addEventListener("click", handlePosCartClick);

    posElement("clearCartBtn")?.addEventListener("click", clearPosCart);
    posElement("completeSaleBtn")?.addEventListener("click", completePosSale);
    posElement("printReceiptBtn")?.addEventListener("click", printPosReceipt);
    posElement("modalPrintReceiptBtn")?.addEventListener("click", printPosReceipt);

    posElement("medicineProductsGrid")?.addEventListener("click", handleMedicineProductClick);
    posElement("medicineCategoryFilter")?.addEventListener("change", handleMedicineCategoryClick);
    posElement("clearMedicineSearch")?.addEventListener("click", clearMedicineProductSearch);

    setupPosKeyboardShortcuts();
}

function setupPosCustomerObserver() {
    const customerInfo = posElement("posCustomerInfo");

    if (!customerInfo || typeof MutationObserver === "undefined") return;

    if (posCustomerObserver) {
        posCustomerObserver.disconnect();
    }

    posCustomerObserver = new MutationObserver(() => {
        applyLoyaltyDiscount();
    });

    posCustomerObserver.observe(customerInfo, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true
    });
}

function handlePosMedicineSearch() {
    renderMedicineProductCards();
}

function searchPosBarcode() {
    const barcodeInput = posElement("barcodeSearchInput");
    const searchInput = posElement("medicineSearchInput");

    if (!barcodeInput || !searchInput) return;

    const barcode = barcodeInput.value.trim();

    if (!barcode) {
        Swal.fire("Barcode Required", "Please scan or enter a barcode number.", "warning");
        barcodeInput.focus();
        return;
    }

    const medicine = posMedicines.find(item =>
        posMedicineBarcode(item).toLowerCase() === barcode.toLowerCase()
    );

    searchInput.value = barcode;
    selectedPosMedicine = null;

    const selectedCard = posElement("selectedMedicineCard");

    if (selectedCard) selectedCard.style.display = "none";

    renderMedicineProductCards();

    if (!medicine) {
        Swal.fire(
            "Medicine Not Found",
            "No medicine with this barcode was found in the selected branch.",
            "warning"
        );

        barcodeInput.select();
        return;
    }

    if (posMedicineStock(medicine) <= 0) {
        Swal.fire(
            "Out of Stock",
            "This medicine is not available in the selected branch.",
            "warning"
        );
        return;
    }

    selectPosMedicine(medicine);
}

function selectPosMedicine(medicine) {
    selectedPosMedicine = medicine;

    const imageElement = posElement("selectedMedicineImage");
    const selectedCard = posElement("selectedMedicineCard");

    if (imageElement) {
        const image = posMedicineImage(medicine);

        if (image) {
            imageElement.src = image;
            imageElement.style.display = "block";
            imageElement.classList.remove("selected-medicine-placeholder");

            imageElement.onerror = () => {
                imageElement.style.display = "none";
            };
        } else {
            imageElement.removeAttribute("src");
            imageElement.style.display = "flex";
            imageElement.classList.add("selected-medicine-placeholder");
            imageElement.innerHTML = '<i class="fa-solid fa-capsules"></i>';
        }
    }

    const setText = (id, value) => {
        const element = posElement(id);
        if (element) element.textContent = value;
    };

    setText("selectedMedicineName", posMedicineName(medicine));
    setText("selectedMedicineGeneric", medicine.genericName || "Generic name not available");
    setText("selectedMedicineCode", `Code: ${posMedicineCode(medicine)}`);
    setText("selectedMedicineCategory", `Category: ${medicine.category || "N/A"}`);
    setText("selectedMedicineStock", `Available: ${posMedicineStock(medicine)}`);
    setText("selectedMedicinePrice", posMoney(posMedicinePrice(medicine)));

    const addButton = posElement("addSelectedMedicineBtn");

    if (addButton) {
        addButton.disabled = posMedicineStock(medicine) <= 0;
        addButton.innerHTML = posMedicineStock(medicine) > 0
            ? '<i class="fa-solid fa-plus me-1"></i> Add Item'
            : "Out of Stock";
    }

    if (selectedCard) selectedCard.style.display = "block";

    const search = posElement("medicineSearchInput");

    if (search) {
        search.value = posMedicineName(medicine);
    }
}

function addSelectedMedicineToCart() {
    if (!selectedPosMedicine) {
        Swal.fire({
            toast: true,
            position: "top-end",
            icon: "info",
            title: "Select a medicine first",
            showConfirmButton: false,
            timer: 1600
        });
        return;
    }

    const medicineId = posId(selectedPosMedicine._id || selectedPosMedicine.id);
    const availableStock = posMedicineStock(selectedPosMedicine);

    if (!medicineId) {
        Swal.fire("Error", "Invalid medicine information.", "error");
        return;
    }

    if (availableStock <= 0) {
        Swal.fire("Out of Stock", "This medicine is not available in your branch.", "warning");
        return;
    }

    const existingItem = posCart.find(item => item.medicine === medicineId);

    if (existingItem) {
        if (existingItem.quantity + 1 > existingItem.availableStock) {
            Swal.fire(
                "Stock Limit",
                "You cannot add more than the available branch stock.",
                "warning"
            );
            return;
        }

        existingItem.quantity++;
    } else {
        posCart.push({
            medicine: medicineId,
            name: posMedicineName(selectedPosMedicine),
            code: posMedicineCode(selectedPosMedicine),
            genericName: selectedPosMedicine.genericName || "",
            imageUrl: posMedicineImage(selectedPosMedicine),
            unitPrice: posMedicinePrice(selectedPosMedicine),
            availableStock,
            quantity: 1,
            discount: 0
        });
    }

    renderPosCart();
    refreshPosDiscount();

    if (posElement("selectedMedicineCard")) {
        posElement("selectedMedicineCard").style.display = "none";
    }

    if (posElement("medicineSearchInput")) {
        posElement("medicineSearchInput").value = "";
        posElement("medicineSearchInput").focus();
    }

    if (posElement("barcodeSearchInput")) {
        posElement("barcodeSearchInput").value = "";
    }

    selectedPosMedicine = null;
}

function renderMedicineProductCards() {
    const grid = posElement("medicineProductsGrid");
    const countElement = posElement("medicineProductCount");
    const searchInput = posElement("medicineSearchInput");

    if (!grid) return;

    const search = searchInput?.value.trim().toLowerCase() || "";

    const filteredMedicines = posMedicines.filter(medicine => {
        const name = posMedicineName(medicine).toLowerCase();
        const generic = String(medicine.genericName || "").toLowerCase();
        const code = posMedicineCode(medicine).toLowerCase();
        const barcode = posMedicineBarcode(medicine).toLowerCase();
        const category = String(medicine.category || "").toLowerCase();

        const matchesSearch =
            name.includes(search) ||
            generic.includes(search) ||
            code.includes(search) ||
            barcode.includes(search);

        const matchesCategory =
            selectedMedicineCategory === "all" ||
            category === selectedMedicineCategory.toLowerCase();

        return matchesSearch && matchesCategory;
    });

    if (countElement) {
        countElement.textContent = `${filteredMedicines.length} medicines found`;
    }

    if (!filteredMedicines.length) {
        grid.innerHTML = `
            <div class="medicine-products-empty">
                <i class="fa-solid fa-box-open"></i>
                No matching medicines found
            </div>
        `;
        return;
    }

    grid.innerHTML = filteredMedicines.map(medicine => {
        const medicineId = posId(medicine._id || medicine.id);
        const image = posMedicineImage(medicine);
        const stock = posMedicineStock(medicine);
        const barcode = posMedicineBarcode(medicine);
        const isOutOfStock = stock <= 0;

        let stockClass = "";
        let stockText = `Stock: ${stock}`;

        if (isOutOfStock) {
            stockClass = "out";
            stockText = "Out of Stock";
        } else if (stock <= 10) {
            stockClass = "low";
            stockText = `Low: ${stock}`;
        }

        return `
            <div class="medicine-product-card ${isOutOfStock ? "out-of-stock" : ""}"
                data-medicine-id="${posEscape(medicineId)}">

                <div class="medicine-product-image-wrap">
                    ${image
                ? `<img src="${posEscape(image)}"
                            class="medicine-product-image"
                            alt="${posEscape(posMedicineName(medicine))}"
                            onerror="this.style.display='none'; this.nextElementSibling.style.display='flex'">
                       <div class="medicine-product-placeholder" style="display:none">
                            <i class="fa-solid fa-capsules"></i>
                       </div>`
                : `<div class="medicine-product-placeholder">
                            <i class="fa-solid fa-capsules"></i>
                       </div>`
            }
                </div>

                <div class="medicine-product-name">${posEscape(posMedicineName(medicine))}</div>
                <div class="medicine-product-code">${posEscape(posMedicineCode(medicine))}</div>

                ${barcode
                ? `<div class="medicine-product-code">Barcode: ${posEscape(barcode)}</div>`
                : ""}

                <div class="medicine-product-bottom">
                    <span class="medicine-product-price">${posMoney(posMedicinePrice(medicine))}</span>
                    <span class="medicine-product-stock ${stockClass}">${stockText}</span>
                </div>

                <button type="button" class="medicine-product-add"
                    data-add-medicine="${posEscape(medicineId)}"
                    ${isOutOfStock ? "disabled" : ""}>
                    ${isOutOfStock
                ? "Unavailable"
                : '<i class="fa-solid fa-plus me-1"></i> Add to Cart'}
                </button>
            </div>
        `;
    }).join("");
}

function renderMedicineCategoryFilters() {
    const select = posElement("medicineCategoryFilter");

    if (!select) return;

    const categories = [
        ...new Map(
            posMedicines
                .map(medicine => String(medicine.category || "").trim())
                .filter(Boolean)
                .map(category => [category.toLowerCase(), category])
        ).values()
    ].sort((a, b) => a.localeCompare(b));

    select.innerHTML = `
        <option value="all">All Categories (${categories.length})</option>
        ${categories.map(category => `
            <option value="${posEscape(category)}">
                ${posEscape(category)}
            </option>
        `).join("")}
    `;

    const existingCategory = categories.find(
        category => category.toLowerCase() === selectedMedicineCategory.toLowerCase()
    );

    selectedMedicineCategory = existingCategory || "all";
    select.value = selectedMedicineCategory;
}

function handleMedicineProductClick(event) {
    const addButton = event.target.closest("[data-add-medicine]");
    const productCard = event.target.closest(".medicine-product-card");

    if (!productCard) return;

    const medicineId = addButton
        ? addButton.dataset.addMedicine
        : productCard.dataset.medicineId;

    const medicine = posMedicines.find(item =>
        posId(item._id || item.id) === medicineId
    );

    if (!medicine) return;

    if (posMedicineStock(medicine) <= 0) {
        Swal.fire(
            "Out of Stock",
            "This medicine is not available in your branch.",
            "warning"
        );
        return;
    }

    selectPosMedicine(medicine);
    addSelectedMedicineToCart();
}

function handleMedicineCategoryClick(event) {
    selectedMedicineCategory = event.target.value || "all";
    renderMedicineProductCards();
}

function clearMedicineProductSearch() {
    const searchInput = posElement("medicineSearchInput");
    const barcodeInput = posElement("barcodeSearchInput");

    if (searchInput) searchInput.value = "";
    if (barcodeInput) barcodeInput.value = "";

    selectedMedicineCategory = "all";
    selectedPosMedicine = null;

    if (posElement("selectedMedicineCard")) {
        posElement("selectedMedicineCard").style.display = "none";
    }

    renderMedicineCategoryFilters();
    renderMedicineProductCards();
}

function setupPosKeyboardShortcuts() {
    document.addEventListener("keydown", event => {
        const key = event.key;
        const activeElement = document.activeElement;

        const isTyping =
            activeElement &&
            (
                activeElement.tagName === "INPUT" ||
                activeElement.tagName === "TEXTAREA" ||
                activeElement.tagName === "SELECT" ||
                activeElement.isContentEditable
            );

        if (key === "Escape") {
            const searchInput = posElement("medicineSearchInput");

            if (searchInput) {
                searchInput.value = "";
                renderMedicineProductCards();
            }

            return;
        }

        if (
            isTyping &&
            ![
                "F1", "F2", "F3", "F4",
                "F6", "F7", "F8", "F9",
                "F10", "F11", "F12"
            ].includes(key)
        ) {
            return;
        }

        if (key === "F1") {
            event.preventDefault();
            posElement("barcodeSearchInput")?.focus();
        }

        if (key === "F2") {
            event.preventDefault();
            posElement("medicineSearchInput")?.focus();
        }

        if (key === "F3") {
            event.preventDefault();
            addSelectedMedicineToCart();
        }

        if (key === "F4") {
            event.preventDefault();

            if (posCart.length) {
                posCart.pop();
                renderPosCart();
                refreshPosDiscount();
            } else {
                Swal.fire({
                    toast: true,
                    position: "top-end",
                    icon: "info",
                    title: "No cart items to remove",
                    showConfirmButton: false,
                    timer: 1500
                });
            }
        }

        if (key === "F6") {
            event.preventDefault();
            setPosPaymentMethod("cash");
        }

        if (key === "F7") {
            event.preventDefault();
            setPosPaymentMethod("card");
        }

        if (key === "F8") {
            event.preventDefault();
            setPosPaymentMethod("qr");
        }

        if (key === "F9") {
            event.preventDefault();
            printPosReceipt();
        }

        if (key === "F10") {
            event.preventDefault();

            const completeButton = posElement("completeSaleBtn");

            if (completeButton && !completeButton.disabled) {
                completePosSale();
            }
        }

        if (key === "F11") {
            event.preventDefault();
            posElement("orderDiscountType")?.focus();
        }

        if (key === "F12") {
            event.preventDefault();
            posElement("amountReceived")?.focus();
        }
    });
}

function setPosPaymentMethod(method) {
    const paymentSelect = posElement("paymentMethod");

    if (!paymentSelect) return;

    paymentSelect.value = method;
    handlePaymentMethodChange();
    updatePosSummary();
}

function handlePaymentMethodChange() {
    const paymentMethod = posElement("paymentMethod")?.value || "cash";
    const qrSection = posElement("qrPaymentSection");
    const amountReceived = posElement("amountReceived");

    if (qrSection) {
        qrSection.style.display = paymentMethod === "qr" ? "block" : "none";
    }

    if (
        paymentMethod !== "cash" &&
        amountReceived &&
        calculatePosSummary().netTotal > 0
    ) {
        amountReceived.value = calculatePosSummary().netTotal.toFixed(2);
    }

    updateLiveReceipt();
}

function exitPosMode() {
    window.location.href = "dashboard.html";
}

function handlePosCartInput(event) {
    const index = Number(event.target.dataset.index);

    if (!Number.isInteger(index) || !posCart[index]) return;

    const item = posCart[index];

    if (event.target.classList.contains("cart-quantity")) {
        let quantity = Math.floor(Number(event.target.value));

        if (!Number.isFinite(quantity) || quantity < 1) {
            quantity = 1;
        }

        if (quantity > item.availableStock) {
            quantity = item.availableStock;

            Swal.fire({
                toast: true,
                position: "top-end",
                icon: "warning",
                title: `Only ${item.availableStock} available in this branch`,
                showConfirmButton: false,
                timer: 1800
            });
        }

        item.quantity = quantity;
        event.target.value = quantity;
    }

    if (event.target.classList.contains("cart-item-discount")) {
        let discount = Number(event.target.value);

        if (!Number.isFinite(discount) || discount < 0) {
            discount = 0;
        }

        if (discount > item.unitPrice) {
            discount = item.unitPrice;
        }

        item.discount = discount;
        event.target.value = discount;
    }

    const row = event.target.closest("tr");
    const totalCell = row?.children[5];

    if (totalCell) {
        totalCell.textContent = posMoney(
            Math.max(
                0,
                item.unitPrice * item.quantity -
                item.discount * item.quantity
            )
        );
    }

    const countElement = posElement("cartItemCount");

    if (countElement) {
        countElement.textContent =
            `${posCart.reduce((sum, cartItem) => sum + cartItem.quantity, 0)} Items`;
    }

    refreshPosDiscount();
}

function handlePosCartClick(event) {
    const removeButton = event.target.closest(".remove-cart-item");

    if (!removeButton) return;

    const index = Number(removeButton.dataset.index);

    if (!Number.isInteger(index) || !posCart[index]) return;

    posCart.splice(index, 1);

    renderPosCart();
    refreshPosDiscount();
}

function renderPosCart() {
    const tbody = posElement("posCartBody");

    if (!tbody) return;

    if (!posCart.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-cart">
                    <i class="fa-solid fa-basket-shopping"></i>
                    <strong>Your cart is empty</strong>
                    <small>Add medicines to start a sale</small>
                </td>
            </tr>
        `;

        if (posElement("cartItemCount")) {
            posElement("cartItemCount").textContent = "0 Items";
        }

        updateLiveReceipt();
        return;
    }

    tbody.innerHTML = posCart.map((item, index) => {
        const lineTotal = Math.max(
            0,
            item.unitPrice * item.quantity -
            item.discount * item.quantity
        );

        return `
            <tr data-cart-index="${index}">
                <td>
                    <div class="cart-medicine">
                        ${item.imageUrl
                ? `<img src="${posEscape(item.imageUrl)}" alt="Medicine"
                            onerror="this.style.display='none'">`
                : `<div class="cart-medicine-placeholder">
                            <i class="fa-solid fa-capsules"></i>
                       </div>`
            }
                        <div>
                            <strong>${posEscape(item.name)}</strong>
                            <small>${posEscape(item.code)}</small>
                        </div>
                    </div>
                </td>

                <td>${item.availableStock}</td>
                <td>${posMoney(item.unitPrice)}</td>

                <td>
                    <input type="number" class="cart-input cart-quantity"
                        min="1" max="${item.availableStock}" step="1"
                        value="${item.quantity}" data-index="${index}">
                </td>

                <td>
                    <input type="number" class="cart-discount-input cart-item-discount"
                        min="0" max="${item.unitPrice}" step="0.01"
                        value="${item.discount}" data-index="${index}">
                </td>

                <td class="fw-bold">${posMoney(lineTotal)}</td>

                <td>
                    <button type="button" class="remove-cart-item"
                        data-index="${index}" title="Remove item">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join("");

    const totalQuantity = posCart.reduce(
        (sum, item) => sum + item.quantity,
        0
    );

    if (posElement("cartItemCount")) {
        posElement("cartItemCount").textContent = `${totalQuantity} Items`;
    }

    updateLiveReceipt();
}

function getPosCustomerMembership() {
    const membershipElement = posElement("posCustomerMembership");

    if (!membershipElement) return "";

    return membershipElement.textContent.trim().toLowerCase();
}

function getPosDiscountableAmount() {
    const subtotal = posCart.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0
    );

    const itemDiscount = posCart.reduce(
        (sum, item) => sum + item.discount * item.quantity,
        0
    );

    return Math.max(0, subtotal - itemDiscount);
}

function getPosDiscountRate() {
    const discountSelect = posElement("orderDiscountType");

    return POS_DISCOUNT_RATES[discountSelect?.value || "0"] || 0;
}

function applySelectedPosDiscount() {
    const discountSelect = posElement("orderDiscountType");
    const discountInput = posElement("orderDiscount");
    const statusElement = posElement("discountStatus");

    if (!discountSelect || !discountInput) return;

    const selectedType = discountSelect.value;
    const membership = getPosCustomerMembership();
    const discountableAmount = getPosDiscountableAmount();

    if (["silver", "gold", "platinum"].includes(selectedType)) {
        if (!membership.includes(selectedType)) {
            discountSelect.value = "0";
            discountInput.value = "0";

            if (statusElement) {
                statusElement.textContent =
                    `${selectedType.toUpperCase()} membership is required.`;
            }

            updatePosSummary();
            return;
        }
    }

    if (selectedType === "silver" && discountableAmount <= 10000) {
        discountInput.value = "0";

        if (statusElement) {
            statusElement.textContent =
                "Silver discount applies only when the bill exceeds LKR 10,000.";
        }

        updatePosSummary();
        return;
    }

    const rate = getPosDiscountRate();
    const discountAmount = discountableAmount * rate / 100;

    discountInput.value = discountAmount.toFixed(2);

    if (statusElement) {
        if (rate > 0) {
            statusElement.textContent =
                `${rate}% discount applied (${posMoney(discountAmount)}).`;
        } else {
            statusElement.textContent = "No discount applied.";
        }
    }

    updatePosSummary();
}

function applyLoyaltyDiscount() {
    const membership = getPosCustomerMembership();
    const discountSelect = posElement("orderDiscountType");

    if (!discountSelect) return;

    const discountableAmount = getPosDiscountableAmount();

    if (membership.includes("silver") && discountableAmount > 10000) {
        discountSelect.value = "silver";
        applySelectedPosDiscount();
        return;
    }

    if (
        discountSelect.value === "silver" &&
        (!membership.includes("silver") || discountableAmount <= 10000)
    ) {
        discountSelect.value = "0";
        applySelectedPosDiscount();
        return;
    }

    applySelectedPosDiscount();
}

function refreshPosDiscount() {
    applyLoyaltyDiscount();
}

function calculatePosSummary() {
    const subtotal = posCart.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0
    );

    const itemDiscount = posCart.reduce(
        (sum, item) => sum + item.discount * item.quantity,
        0
    );

    const orderDiscount = Math.max(
        0,
        Number(posElement("orderDiscount")?.value) || 0
    );

    const tax = Math.max(
        0,
        Number(posElement("saleTax")?.value) || 0
    );

    return {
        subtotal,
        itemDiscount,
        orderDiscount,
        tax,
        netTotal: Math.max(
            0,
            subtotal - itemDiscount - orderDiscount + tax
        )
    };
}

function updatePosSummary() {
    const totals = calculatePosSummary();
    const itemCount = posCart.reduce(
        (sum, item) => sum + item.quantity,
        0
    );

    if (posElement("summaryItemCount")) {
        posElement("summaryItemCount").textContent = itemCount;
    }

    if (posElement("summarySubtotal")) {
        posElement("summarySubtotal").textContent = posMoney(totals.subtotal);
    }

    if (posElement("summaryItemDiscount")) {
        posElement("summaryItemDiscount").textContent =
            posMoney(totals.itemDiscount);
    }

    const discountInput = posElement("orderDiscount");
    const maximumDiscount = Math.max(
        0,
        totals.subtotal - totals.itemDiscount
    );

    if (discountInput && Number(discountInput.value) > maximumDiscount) {
        discountInput.value = maximumDiscount.toFixed(2);
    }

    const updatedTotals = calculatePosSummary();

    if (posElement("summaryNetTotal")) {
        posElement("summaryNetTotal").textContent =
            posMoney(updatedTotals.netTotal);
    }

    updatePosBalance();
    updateLiveReceipt();
}

function updatePosBalance() {
    const totals = calculatePosSummary();

    const received = Math.max(
        0,
        Number(posElement("amountReceived")?.value) || 0
    );

    const paymentMethod = posElement("paymentMethod")?.value || "cash";
    const balanceElement = posElement("balanceAmount");
    const balanceLabel = posElement("balanceLabel");

    if (!balanceElement || !balanceLabel) return;

    if (paymentMethod === "cash") {
        const change = Math.max(0, received - totals.netTotal);
        const outstanding = Math.max(0, totals.netTotal - received);

        balanceLabel.textContent =
            outstanding > 0 ? "Outstanding" : "Change";

        balanceElement.textContent =
            posMoney(outstanding > 0 ? outstanding : change);
    } else {
        const outstanding = Math.max(0, totals.netTotal - received);

        balanceLabel.textContent = "Outstanding";
        balanceElement.textContent = posMoney(outstanding);
    }
}

function updateLiveReceipt() {
    const totals = calculatePosSummary();

    const setText = (id, value) => {
        const element = posElement(id);
        if (element) element.textContent = value;
    };

    const cashier = getPosUser();

    setText(
        "liveReceiptDate",
        new Date().toLocaleString("en-LK", {
            dateStyle: "medium",
            timeStyle: "short"
        })
    );

    setText(
        "liveReceiptCashier",
        cashier.name ||
        cashier.fullName ||
        cashier.username ||
        cashier.email ||
        "Cashier"
    );

    setText(
        "liveReceiptCustomer",
        posElement("customerName")?.value.trim() || "Walk-in Customer"
    );

    setText("liveReceiptSubtotal", posMoney(totals.subtotal));
    setText("liveReceiptItemDiscount", posMoney(totals.itemDiscount));
    setText("liveReceiptDiscount", posMoney(totals.orderDiscount));
    setText("liveReceiptTax", posMoney(totals.tax));
    setText("liveReceiptTotal", posMoney(totals.netTotal));

    const paymentMethod = posElement("paymentMethod")?.value || "cash";

    const paymentLabels = {
        cash: "Cash",
        card: "Card",
        bank_transfer: "Bank Transfer",
        qr: "QR Payment"
    };

    setText(
        "liveReceiptPayment",
        paymentLabels[paymentMethod] || paymentMethod
    );

    setText(
        "liveReceiptReceived",
        posMoney(Number(posElement("amountReceived")?.value || 0))
    );

    const itemsContainer = posElement("liveReceiptItems");

    if (itemsContainer) {
        if (!posCart.length) {
            itemsContainer.innerHTML =
                '<div class="receipt-empty">No items added yet</div>';
        } else {
            itemsContainer.innerHTML = posCart.map(item => {
                const lineTotal = Math.max(
                    0,
                    item.unitPrice * item.quantity -
                    item.discount * item.quantity
                );

                return `
                    <div class="receipt-preview-item">
                        <div class="receipt-preview-item-info">
                            <strong>${posEscape(item.name)}</strong>
                            <small>${item.quantity} × ${posMoney(item.unitPrice)}</small>
                        </div>
                        <strong class="receipt-preview-item-total">
                            ${posMoney(lineTotal)}
                        </strong>
                    </div>
                `;
            }).join("");
        }
    }
}

async function clearPosCart() {
    if (!posCart.length) return;

    const result = await Swal.fire({
        title: "Clear all items?",
        text: "All medicines in this cart will be removed.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Yes, clear",
        cancelButtonText: "Keep items",
        confirmButtonColor: "#d9534f"
    });

    if (!result.isConfirmed) return;

    posCart = [];
    selectedPosMedicine = null;

    renderPosCart();

    if (posElement("selectedMedicineCard")) {
        posElement("selectedMedicineCard").style.display = "none";
    }

    [
        "medicineSearchInput",
        "barcodeSearchInput",
        "amountReceived"
    ].forEach(id => {
        if (posElement(id)) {
            posElement(id).value = "";
        }
    });

    ["orderDiscount", "saleTax"].forEach(id => {
        if (posElement(id)) {
            posElement(id).value = "0";
        }
    });

    if (posElement("orderDiscountType")) {
        posElement("orderDiscountType").value = "0";
    }

    if (posElement("discountStatus")) {
        posElement("discountStatus").textContent =
            "Select a discount type";
    }

    updatePosSummary();
}

async function completePosSale() {
    if (!posCart.length) {
        Swal.fire("Empty Cart", "Please add at least one medicine.", "warning");
        return;
    }

    const user = getPosUser();

    if (user.role === "admin" && !selectedPosBranch) {
        Swal.fire(
            "Branch Required",
            "Please select a branch before completing the sale.",
            "warning"
        );
        return;
    }

    if (user.role !== "admin" && !posId(user.branch)) {
        Swal.fire(
            "Branch Not Assigned",
            "Your account must be assigned to a branch before making sales.",
            "error"
        );
        return;
    }

    const totals = calculatePosSummary();
    const paymentMethod = posElement("paymentMethod")?.value || "cash";

    const amountPaid = Math.max(
        0,
        Number(posElement("amountReceived")?.value) || 0
    );

    if (totals.netTotal <= 0) {
        Swal.fire(
            "Invalid Total",
            "The sale total must be greater than zero.",
            "warning"
        );
        return;
    }

    if (amountPaid <= 0) {
        Swal.fire(
            "Payment Required",
            "Please enter the received amount.",
            "warning"
        );
        return;
    }

    if (paymentMethod !== "cash" && amountPaid !== totals.netTotal) {
        Swal.fire(
            "Invalid Payment",
            "Card, bank transfer or QR payment must equal the full sale total.",
            "warning"
        );
        return;
    }

    const invalidCartItem = posCart.find(item =>
        item.quantity < 1 ||
        item.quantity > item.availableStock ||
        item.discount < 0 ||
        item.discount > item.unitPrice
    );

    if (invalidCartItem) {
        Swal.fire(
            "Invalid Cart",
            "Please check medicine quantities and discounts.",
            "warning"
        );
        return;
    }

    const confirmResult = await Swal.fire({
        title: "Complete this sale?",
        html: `
            <div class="text-start">
                <p class="mb-2">
                    Total items:
                    <strong>${posCart.reduce((sum, item) => sum + item.quantity, 0)}</strong>
                </p>
                <p class="mb-0">
                    Net total:
                    <strong>${posMoney(totals.netTotal)}</strong>
                </p>
            </div>
        `,
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Complete Sale",
        cancelButtonText: "Go Back",
        confirmButtonColor: "#142b46"
    });

    if (!confirmResult.isConfirmed) return;

    const completeButton = posElement("completeSaleBtn");

    if (completeButton) {
        completeButton.disabled = true;
        completeButton.innerHTML =
            '<i class="fa-solid fa-spinner fa-spin me-2"></i>Processing...';
    }

    const customerName =
        posElement("customerName")?.value.trim() || "Walk-in Customer";

    const customerPhone =
        posElement("customerPhone")?.value.trim() || "";

    const payload = {
        customerName,
        customerPhone,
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

    if (user.role === "admin") {
        payload.branch = selectedPosBranch;
    }

    try {
        const response = await posApiRequest(POS_SALES_URL, {
            method: "POST",
            body: JSON.stringify(payload)
        });

        const sale =
            response.sale ||
            response.data?.sale ||
            response.data ||
            response;

        completedSaleData = {
            ...sale,
            items: sale.items?.length
                ? sale.items
                : payload.items.map((item, index) => ({
                    ...item,
                    medicine: {
                        medicineName: posCart[index]?.name,
                        medicineCode: posCart[index]?.code
                    }
                })),
            customerName: sale.customerName || customerName,
            customerPhone: sale.customerPhone || customerPhone,
            subtotal: sale.subtotal ?? totals.subtotal,
            itemDiscount: sale.itemDiscount ?? totals.itemDiscount,
            discount: sale.discount ?? totals.orderDiscount,
            tax: sale.tax ?? totals.tax,
            totalAmount: sale.totalAmount ?? sale.netTotal ?? totals.netTotal,
            amountPaid: sale.amountPaid ?? amountPaid,
            paymentMethod: sale.paymentMethod || paymentMethod
        };

        renderPosReceipt(completedSaleData);

        if (posReceiptModal) {
            posReceiptModal.show();
        } else {
            Swal.fire(
                "Sale Completed",
                "The sale was saved successfully.",
                "success"
            );
        }

        posCart = [];
        selectedPosMedicine = null;

        [
            "medicineSearchInput",
            "barcodeSearchInput",
            "amountReceived",
            "customerPhone"
        ].forEach(id => {
            if (posElement(id)) {
                posElement(id).value = "";
            }
        });

        if (posElement("selectedMedicineCard")) {
            posElement("selectedMedicineCard").style.display = "none";
        }

        if (posElement("orderDiscount")) {
            posElement("orderDiscount").value = "0";
        }

        if (posElement("orderDiscountType")) {
            posElement("orderDiscountType").value = "0";
        }

        if (posElement("saleTax")) {
            posElement("saleTax").value = "0";
        }

        if (posElement("discountStatus")) {
            posElement("discountStatus").textContent =
                "Select a discount type";
        }

        if (posElement("customerName")) {
            posElement("customerName").value = "Walk-in Customer";
        }

        renderPosCart();
        updatePosSummary();

        await loadPosMedicines();

    } catch (error) {
        console.error("Complete sale error:", error);
        Swal.fire("Sale Failed", error.message, "error");
    } finally {
        if (completeButton) {
            completeButton.disabled = false;
            completeButton.innerHTML =
                '<i class="fa-solid fa-circle-check"></i> Complete Sale <small>F10</small>';
        }
    }
}



function renderPosReceipt(sale) {
    const invoiceNumber =
        sale.invoiceNumber || sale.saleNumber || sale._id || "N/A";

    const saleDate = sale.createdAt
        ? new Date(sale.createdAt).toLocaleString("en-LK", {
            dateStyle: "medium",
            timeStyle: "short"
        })
        : new Date().toLocaleString("en-LK", {
            dateStyle: "medium",
            timeStyle: "short"
        });

    const itemsHtml = (sale.items || []).map((item, index) => {
        const medicine = item.medicine || {};

        const name = typeof medicine === "string"
            ? "Medicine"
            : medicine.medicineName || medicine.name || "Medicine";

        const code = typeof medicine === "object"
            ? medicine.medicineCode || medicine.code || ""
            : "";

        const quantity = Number(item.quantity || 0);
        const unitPrice = Number(item.unitPrice || item.sellingPrice || 0);
        const discount = Number(item.discount || 0);

        const lineDiscount = discount * quantity;

        const lineTotal = Number(
            item.total ??
            item.lineTotal ??
            (unitPrice * quantity - lineDiscount)
        );

        return `
            <tr class="receipt-item-row">
                <td class="receipt-item-name">
                    <div class="receipt-medicine-name">
                        ${posEscape(name)}
                    </div>
                    ${code ? `
                        <div class="receipt-medicine-code">
                            ${posEscape(code)}
                        </div>
                    ` : ""}
                </td>

                <td class="receipt-item-qty">
                    ${quantity}
                </td>

                <td class="receipt-item-price">
                    ${posMoney(unitPrice)}
                </td>

                <td class="receipt-item-discount">
                    ${lineDiscount > 0
                        ? `-${posMoney(lineDiscount)}`
                        : "-"}
                </td>

                <td class="receipt-item-total">
                    ${posMoney(lineTotal)}
                </td>
            </tr>
        `;
    }).join("");

    const subtotal = Number(sale.subtotal || 0);
    const itemDiscount = Number(sale.itemDiscount || 0);
    const discount = Number(sale.discount || 0);
    const tax = Number(sale.tax || 0);
    const total = Number(sale.totalAmount || sale.netTotal || 0);
    const received = Number(sale.amountPaid || 0);

    const change = Math.max(0, received - total);
    const outstanding = Math.max(0, total - received);

    const paymentLabels = {
        cash: "Cash",
        card: "Card",
        bank_transfer: "Bank Transfer",
        qr: "QR Payment",
        other: "Other"
    };

    const paymentMethod =
        paymentLabels[sale.paymentMethod] ||
        sale.paymentMethod ||
        "Cash";

    const receiptArea = posElement("receiptPrintArea");

    if (!receiptArea) return;

    receiptArea.innerHTML = `
        <div class="receipt-header">
            <h4>MediTrack</h4>
            <p class="mb-1 small">Pharmacy Management System</p>
            <p class="mb-0 small">Sales Receipt</p>
        </div>

        <div class="receipt-info">
            <div class="receipt-info-row">
                <span>Invoice No.</span>
                <strong>${posEscape(invoiceNumber)}</strong>
            </div>

            <div class="receipt-info-row">
                <span>Date</span>
                <strong>${posEscape(saleDate)}</strong>
            </div>

            <div class="receipt-info-row">
                <span>Customer</span>
                <strong>${posEscape(sale.customerName || "Walk-in Customer")}</strong>
            </div>

            ${sale.customerPhone ? `
                <div class="receipt-info-row">
                    <span>Phone</span>
                    <strong>${posEscape(sale.customerPhone)}</strong>
                </div>
            ` : ""}
        </div>

        <div class="receipt-items-section">
            <div class="receipt-section-title">
                Purchased Items
                <span>${(sale.items || []).length} Items</span>
            </div>

            <div class="receipt-items-wrap">
                <table class="receipt-items">
                    <thead>
                        <tr>
                            <th>Medicine</th>
                            <th>Qty</th>
                            <th>Price</th>
                            <th>Discount</th>
                            <th class="text-end">Amount</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${itemsHtml || `
                            <tr>
                                <td colspan="5" class="text-center py-3">
                                    No items available
                                </td>
                            </tr>
                        `}
                    </tbody>
                </table>
            </div>
        </div>

        <div class="receipt-totals-section">
            <div class="receipt-total-line">
                <span>Subtotal</span>
                <strong>${posMoney(subtotal)}</strong>
            </div>

            ${itemDiscount > 0 ? `
                <div class="receipt-total-line receipt-discount-line">
                    <span>Item Discount</span>
                    <strong>- ${posMoney(itemDiscount)}</strong>
                </div>
            ` : ""}

            ${discount > 0 ? `
                <div class="receipt-total-line receipt-discount-line">
                    <span>Additional Discount</span>
                    <strong>- ${posMoney(discount)}</strong>
                </div>
            ` : ""}

            ${tax > 0 ? `
                <div class="receipt-total-line">
                    <span>Tax</span>
                    <strong>${posMoney(tax)}</strong>
                </div>
            ` : ""}

            <div class="receipt-total-line receipt-grand-total">
                <span>Net Total</span>
                <strong>${posMoney(total)}</strong>
            </div>

            <div class="receipt-total-line mt-2">
                <span>Payment Method</span>
                <strong>${posEscape(paymentMethod)}</strong>
            </div>

            <div class="receipt-total-line">
                <span>Received Amount</span>
                <strong>${posMoney(received)}</strong>
            </div>

            <div class="receipt-total-line">
                <span>${outstanding > 0 ? "Outstanding" : "Change"}</span>
                <strong>${posMoney(outstanding > 0 ? outstanding : change)}</strong>
            </div>
        </div>

        <div class="receipt-footer text-center mt-4 pt-3">
            <strong>Thank you for your purchase!</strong>
            <p class="small mt-1 mb-0">
                Please keep this receipt for your records.
            </p>
        </div>
    `;
}


function printPosReceipt() {
    const receiptArea = posElement("receiptPrintArea");

    if (!receiptArea || !receiptArea.innerHTML.trim()) {
        Swal.fire(
            "Receipt Not Available",
            "Complete a sale before printing the receipt.",
            "error"
        );
        return;
    }

    const printWindow = window.open("", "_blank", "width=800,height=700");

    if (!printWindow) {
        Swal.fire(
            "Print Window Blocked",
            "Please allow pop-ups for this website and try again.",
            "warning"
        );
        return;
    }

    printWindow.document.open();

    printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>MediTrack Receipt</title>
        <style>
       
.receipt-info {
    margin-top: 15px;
    padding-bottom: 12px;
    border-bottom: 1px dashed #aaa;
}

.receipt-info-row {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: 7px;
    font-size: 11px;
}

.receipt-info-row span {
    color: #555;
}

.receipt-info-row strong {
    text-align: right;
    overflow-wrap: anywhere;
}

.receipt-items-section {
    margin-top: 16px;
}

.receipt-section-title {
    font-size: 13px;
    font-weight: 700;
    margin-bottom: 8px;
}

.receipt-items {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 9px;
}

.receipt-items th {
    padding: 8px 3px;
    text-align: center;
    background: #f1f3f5;
    border-top: 1px solid #333;
    border-bottom: 1px solid #333;
    font-weight: 700;
    overflow-wrap: anywhere;
}

.receipt-items td {
    padding: 9px 3px;
    border-bottom: 1px dashed #ccc;
    vertical-align: top;
    overflow-wrap: anywhere;
}

.receipt-items th:nth-child(1),
.receipt-items td:nth-child(1) {
    width: 30%;
    text-align: left;
}

.receipt-items th:nth-child(2),
.receipt-items td:nth-child(2) {
    width: 8%;
    text-align: center;
}

.receipt-items th:nth-child(3),
.receipt-items td:nth-child(3) {
    width: 20%;
    text-align: right;
}

.receipt-items th:nth-child(4),
.receipt-items td:nth-child(4) {
    width: 19%;
    text-align: right;
}

.receipt-items th:nth-child(5),
.receipt-items td:nth-child(5) {
    width: 23%;
    text-align: right;
}

.receipt-item-name strong {
    display: block;
    font-size: 10px;
}

.receipt-item-name small {
    display: block;
    margin-top: 3px;
    color: #666;
    font-size: 8px;
}

.receipt-item-total strong {
    font-size: 9px;
}

.receipt-totals-section {
    margin-top: 15px;
}

.receipt-discount-line {
    color: #198754;
}

.receipt-grand-total {
    padding-top: 10px;
    margin-top: 12px;
    border-top: 1px solid #333;
    font-size: 15px;
    font-weight: 700;
}

.receipt-footer {
    border-top: 1px dashed #777;
}

        </style>
    </head>

    <body>
        <div class="receipt">
            ${receiptArea.innerHTML}
        </div>

        <script>
            window.onload = function () {
                window.focus();
                window.print();
            };

            window.onafterprint = function () {
                window.close();
            };
        <\/script>
    </body>
    </html>
`);

    printWindow.document.close();
}
