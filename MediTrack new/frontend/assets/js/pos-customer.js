
const POS_CUSTOMER_API = "http://localhost:5000/api/customers";

let selectedPosCustomer = null;
let customerLookupTimer = null;
let customerLookupRequest = 0;

document.addEventListener("DOMContentLoaded", () => {
    initializePosCustomer();
});

function initializePosCustomer() {
    const phoneInput = document.getElementById("customerPhone");
    const registerButton = document.getElementById("registerPosCustomerBtn");

    if (!phoneInput) return;

    phoneInput.addEventListener("input", () => {
        clearTimeout(customerLookupTimer);

        selectedPosCustomer = null;
        resetPosCustomerInfo();

        const phone = phoneInput.value.trim();
        const nameInput = document.getElementById("customerName");

        if (!phone) {
            nameInput.value = "Walk-in Customer";
            nameInput.readOnly = false;
            setCustomerLookupStatus("", "");
            return;
        }

        nameInput.value = "";
        nameInput.readOnly = false;

        if (phone.replace(/\D/g, "").length < 9) {
            setCustomerLookupStatus(
                "Enter a valid phone number to search.",
                "text-muted"
            );
            return;
        }

        setCustomerLookupStatus(
            "Searching customer...",
            "text-primary"
        );

        customerLookupTimer = setTimeout(() => {
            findPosCustomer(phone);
        }, 500);
    });

    registerButton?.addEventListener("click", registerPosCustomer);
}

function getCustomerToken() {
    return localStorage.getItem("meditrackToken");
}

async function customerApiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${getCustomerToken()}`,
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
        throw new Error(
            data.message ||
            data.error ||
            "Customer request failed."
        );
    }

    return data;
}

function getCustomerFromResponse(response) {
    return (
        response.customer ||
        response.data?.customer ||
        response.data ||
        response
    );
}

async function findPosCustomer(phone) {
    const requestNumber = ++customerLookupRequest;

    try {
        const response = await customerApiRequest(
            `${POS_CUSTOMER_API}/phone/${encodeURIComponent(phone)}`
        );

        if (requestNumber !== customerLookupRequest) return;

        const customer = getCustomerFromResponse(response);

        if (!customer || !customer._id) {
            showCustomerNotFound();
            return;
        }

        selectedPosCustomer = customer;

        const phoneInput = document.getElementById("customerPhone");
        const nameInput = document.getElementById("customerName");

        if (phoneInput.value.trim() !== phone) return;

        nameInput.value = customer.customerName || "";
        nameInput.readOnly = true;

        document.getElementById("posCustomerInfo").style.display = "block";
        document.getElementById("customerLookupActions").style.display = "none";

        document.getElementById("posCustomerDisplayName").textContent =
            customer.customerName || "N/A";

        document.getElementById("posCustomerDisplayPhone").textContent =
            customer.phone || phone;

        document.getElementById("posCustomerMembership").textContent =
            customer.membershipLevel || "Regular";

        document.getElementById("posCustomerLoyaltyPoints").textContent =
            Number(customer.loyaltyPoints || 0).toLocaleString();

        setCustomerLookupStatus(
            "Existing customer found.",
            "text-success"
        );

    } catch (error) {
        if (requestNumber !== customerLookupRequest) return;

        const message = error.message.toLowerCase();

        if (
            message.includes("not found") ||
            message.includes("no customer") ||
            message.includes("customer does not exist")
        ) {
            showCustomerNotFound();
            return;
        }

        console.error("Customer lookup error:", error);

        setCustomerLookupStatus(
            error.message,
            "text-danger"
        );
    }
}

function showCustomerNotFound() {
    selectedPosCustomer = null;

    document.getElementById("posCustomerInfo").style.display = "none";
    document.getElementById("customerLookupActions").style.display = "block";

    setCustomerLookupStatus(
        "Customer not found. You can register this customer.",
        "text-warning"
    );
}

function resetPosCustomerInfo() {
    selectedPosCustomer = null;

    document.getElementById("posCustomerInfo").style.display = "none";
    document.getElementById("customerLookupActions").style.display = "none";

    document.getElementById("posCustomerDisplayName").textContent = "";
    document.getElementById("posCustomerDisplayPhone").textContent = "";
    document.getElementById("posCustomerMembership").textContent = "";
    document.getElementById("posCustomerLoyaltyPoints").textContent = "0";
}

function setCustomerLookupStatus(message, className) {
    const status = document.getElementById("customerLookupStatus");

    if (!status) return;

    status.textContent = message;
    status.className = `d-block mt-2 small ${className}`;
}

async function registerPosCustomer() {
    const phone = document.getElementById("customerPhone").value.trim();

    if (!phone) {
        Swal.fire("Phone Required", "Please enter a phone number.", "warning");
        return;
    }

   
const result = await Swal.fire({
    title: "Register New Customer",
    width: "420px",
    padding: "22px",
    html: `
        <div class="text-start customer-register-form">

            <div class="mb-3">
                <label class="form-label">Customer Name <span class="text-danger">*</span></label>
                <input id="newCustomerName"
                    class="form-control"
                    placeholder="Enter customer name">
            </div>

            <div class="mb-3">
                <label class="form-label">Phone Number</label>
                <input id="newCustomerPhone"
                    class="form-control"
                    value="${escapeCustomerHtml(phone)}"
                    readonly>
            </div>

            <div class="mb-3">
                <label class="form-label">Email</label>
                <input id="newCustomerEmail"
                    type="email"
                    class="form-control"
                    placeholder="Email address">
            </div>

            <div class="mb-3">
                <label class="form-label">Address</label>
                <input id="newCustomerAddress"
                    class="form-control"
                    placeholder="Enter address">
            </div>

            <div class="mb-1">
                <label class="form-label">City</label>
                <input id="newCustomerCity"
                    class="form-control"
                    placeholder="Enter city">
            </div>

        </div>
    `,
    customClass: {
        popup: "customer-register-popup",
        title: "customer-register-title",
        confirmButton: "customer-register-confirm",
        cancelButton: "customer-register-cancel"
    },
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: "Register Customer",
    cancelButtonText: "Cancel",
    confirmButtonColor: "#142b46",
    cancelButtonColor: "#e9eef3",
    buttonsStyling: true,
    reverseButtons: true,

    didOpen: () => {
        const style = document.createElement("style");

        style.textContent = `
            .customer-register-popup {
                border-radius: 14px !important;
                font-family: 'Inter', sans-serif !important;
            }

            .customer-register-title {
                color: #142b46 !important;
                font-size: 20px !important;
                font-weight: 700 !important;
                padding: 0 !important;
                margin-bottom: 18px !important;
            }

            .customer-register-form .form-label {
                display: block;
                color: #142b46;
                font-size: 12px;
                font-weight: 600;
                margin-bottom: 6px;
            }

            .customer-register-form .form-control {
                width: 100%;
                height: 39px;
                min-height: 39px;
                border: 1px solid #dce3eb;
                border-radius: 7px;
                padding: 8px 11px;
                font-size: 12px;
                color: #142b46;
                box-shadow: none;
            }

            .customer-register-form .form-control:focus {
                border-color: #16b8a6;
                box-shadow: 0 0 0 3px rgba(22,184,166,0.10);
            }

            .customer-register-form .form-control[readonly] {
                background: #f3f6f9;
                color: #64748b;
            }

            .customer-register-form .form-control::placeholder {
                color: #a0aab6;
                font-size: 12px;
            }

            .customer-register-confirm,
            .customer-register-cancel {
                min-height: 37px;
                padding: 9px 17px !important;
                border-radius: 7px !important;
                font-size: 12px !important;
                font-weight: 600 !important;
            }

            .customer-register-cancel {
                color: #142b46 !important;
            }

            .customer-register-popup .swal2-actions {
                margin-top: 18px !important;
                gap: 8px;
            }
        `;

        document.head.appendChild(style);
    },

    preConfirm: () => {
        const customerName =
            document.getElementById("newCustomerName").value.trim();

        const customerPhone =
            document.getElementById("newCustomerPhone").value.trim();

        const email =
            document.getElementById("newCustomerEmail").value.trim();

        const address =
            document.getElementById("newCustomerAddress").value.trim();

        const city =
            document.getElementById("newCustomerCity").value.trim();

        if (!customerName) {
            Swal.showValidationMessage("Customer name is required.");
            return false;
        }

        return {
            customerName,
            phone: customerPhone,
            email,
            address,
            city
        };
    }
});


    if (!result.isConfirmed) return;

    try {
        const response = await customerApiRequest(
            POS_CUSTOMER_API,
            {
                method: "POST",
                body: JSON.stringify(result.value)
            }
        );

        const customer = getCustomerFromResponse(response);

        if (!customer || !customer._id) {
            throw new Error("Customer was created but customer details were not returned.");
        }

        selectedPosCustomer = customer;

        document.getElementById("customerPhone").value = customer.phone;
        document.getElementById("customerName").value = customer.customerName;
        document.getElementById("customerName").readOnly = true;

        document.getElementById("posCustomerInfo").style.display = "block";
        document.getElementById("customerLookupActions").style.display = "none";

        document.getElementById("posCustomerDisplayName").textContent =
            customer.customerName;

        document.getElementById("posCustomerDisplayPhone").textContent =
            customer.phone;

        document.getElementById("posCustomerMembership").textContent =
            customer.membershipLevel || "Regular";

        document.getElementById("posCustomerLoyaltyPoints").textContent =
            Number(customer.loyaltyPoints || 0).toLocaleString();

        setCustomerLookupStatus(
            "Customer registered successfully.",
            "text-success"
        );

        Swal.fire({
            icon: "success",
            title: "Customer Registered",
            text: `${customer.customerName} has been added successfully.`,
            confirmButtonColor: "#142b46"
        });

    } catch (error) {
        console.error("Customer registration error:", error);

        Swal.fire({
            icon: "error",
            title: "Registration Failed",
            text: error.message
        });
    }
}

function escapeCustomerHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function resetPosCustomerAfterSale() {
    clearTimeout(customerLookupTimer);
    customerLookupRequest++;

    selectedPosCustomer = null;

    document.getElementById("customerPhone").value = "";

    const nameInput = document.getElementById("customerName");
    nameInput.value = "Walk-in Customer";
    nameInput.readOnly = false;

    resetPosCustomerInfo();
    setCustomerLookupStatus("", "");
}

const originalPosApiRequest = window.posApiRequest;

if (typeof originalPosApiRequest === "function") {
    window.posApiRequest = async function(url, options = {}) {
        const method = String(options.method || "GET").toUpperCase();

        if (
            method === "POST" &&
            url === "http://localhost:5000/api/sales"
        ) {
            const phone = document
                .getElementById("customerPhone")
                .value.trim();

            const name = document
                .getElementById("customerName")
                .value.trim();

            let payload = {};

            try {
                payload = JSON.parse(options.body || "{}");
            } catch {
                throw new Error("Invalid sale information.");
            }

            if (phone) {
                if (
                    !selectedPosCustomer ||
                    selectedPosCustomer.phone !== phone
                ) {
                    throw new Error(
                        "Please select an existing customer or register this phone number before completing the sale."
                    );
                }

                payload.customer = selectedPosCustomer._id;
                payload.customerName = selectedPosCustomer.customerName;
                payload.customerPhone = selectedPosCustomer.phone;

            } else {
                delete payload.customer;
                delete payload.customerId;
                payload.customerName = name || "Walk-in Customer";
                payload.customerPhone = "";
            }

            options = {
                ...options,
                body: JSON.stringify(payload)
            };
        }

        const response = await originalPosApiRequest(url, options);

        if (
            method === "POST" &&
            url === "http://localhost:5000/api/sales"
        ) {
            resetPosCustomerAfterSale();
        }

        return response;
    };
} else {
    console.error(
        "POS customer integration: posApiRequest was not found. Check script order."
    );
}
