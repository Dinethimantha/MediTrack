
const MEDICINE_API = "http://localhost:5000/api/medicines";

let medicines = [];
let medicineModal;

document.addEventListener("DOMContentLoaded", () => {
    medicineModal = new bootstrap.Modal(
        document.getElementById("medicineModal")
    );

    loadMedicines();

    document.getElementById("addMedicineBtn").addEventListener("click", openAddMedicineModal);
    document.getElementById("medicineForm").addEventListener("submit", saveMedicine);
    document.getElementById("medicineSearch").addEventListener("input", renderMedicines);
    document.getElementById("medicineCategoryFilter").addEventListener("change", renderMedicines);
    document.getElementById("medicineStatusFilter").addEventListener("change", renderMedicines);
    document.getElementById("refreshMedicines").addEventListener("click", loadMedicines);

    document.getElementById("medicineCode").addEventListener("input", event => {
        event.target.value = event.target.value.toUpperCase();
    });
});

function getMedicineHeaders() {
    const token = localStorage.getItem("meditrackToken");

    return {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
    };
}

async function medicineRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            ...getMedicineHeaders(),
            ...(options.headers || {})
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

async function loadMedicines() {
    const tbody = document.getElementById("medicinesTableBody");

    tbody.innerHTML = `
        <tr>
            <td colspan="10" class="text-center py-5">Loading medicines...</td>
        </tr>
    `;

    try {
        const data = await medicineRequest(MEDICINE_API);

        medicines = Array.isArray(data)
            ? data
            : data.medicines || data.data || [];

        updateMedicineStatistics();
        updateCategoryOptions();
        renderMedicines();

    } catch (error) {
        tbody.innerHTML = `
            <tr>
                <td colspan="10" class="text-center py-5 text-danger">
                    ${escapeMedicineHTML(error.message)}
                </td>
            </tr>
        `;

        Swal.fire({
            icon: "error",
            title: "Unable to Load Medicines",
            text: error.message
        });
    }
}

function updateMedicineStatistics() {
    const total = medicines.length;
    const active = medicines.filter(medicine => medicine.isActive !== false).length;
    const inactive = total - active;

    document.getElementById("totalMedicines").textContent = total;
    document.getElementById("activeMedicines").textContent = active;
    document.getElementById("inactiveMedicines").textContent = inactive;
}

function updateCategoryOptions() {
    const select = document.getElementById("medicineCategoryFilter");
    const selectedValue = select.value;

    const categories = [...new Set(
        medicines
            .map(medicine => String(medicine.category || "").trim())
            .filter(Boolean)
    )].sort();

    select.innerHTML = `<option value="all">All Categories</option>`;

    categories.forEach(category => {
        const option = document.createElement("option");
        option.value = category;
        option.textContent = category;
        select.appendChild(option);
    });

    if (categories.includes(selectedValue)) {
        select.value = selectedValue;
    }
}

function renderMedicines() {
    const tbody = document.getElementById("medicinesTableBody");
    const search = document.getElementById("medicineSearch").value.trim().toLowerCase();
    const category = document.getElementById("medicineCategoryFilter").value;
    const status = document.getElementById("medicineStatusFilter").value;

    const filteredMedicines = medicines.filter(medicine => {
        const searchMatch = [
            medicine.medicineName,
            medicine.genericName,
            medicine.brandName,
            medicine.medicineCode,
            medicine.barcode
        ].some(value => String(value || "").toLowerCase().includes(search));

        const categoryMatch =
            category === "all" || medicine.category === category;

        const isActive = medicine.isActive !== false;

        const statusMatch =
            status === "all" ||
            (status === "active" && isActive) ||
            (status === "inactive" && !isActive);

        return searchMatch && categoryMatch && statusMatch;
    });

    document.getElementById("medicineCount").textContent =
        `Showing ${filteredMedicines.length} of ${medicines.length} medicines`;

    if (!filteredMedicines.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="10" class="text-center py-5">
                    <div class="text-muted">
                        <i class="fa-solid fa-pills mb-2" style="font-size:25px;"></i>
                        <p class="mb-0">No medicines found.</p>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filteredMedicines.map(medicine => {
        const active = medicine.isActive !== false;
        const imageUrl = String(medicine.imageUrl || "").trim();

        const imageHTML = imageUrl
            ? `
                <div class="medicine-image-wrapper">
                    <img
                        src="${escapeMedicineHTML(imageUrl)}"
                        alt="${escapeMedicineHTML(medicine.medicineName)}"
                        class="medicine-table-image"
                        onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"
                    >
                    <div class="medicine-image-placeholder" style="display:none;">
                        <i class="fa-solid fa-pills"></i>
                    </div>
                </div>
            `
            : `
                <div class="medicine-image-placeholder">
                    <i class="fa-solid fa-pills"></i>
                </div>
            `;

        return `
            <tr>
                <td>
                    ${imageHTML}
                </td>

                <td>
                    <span class="medicine-name">${escapeMedicineHTML(medicine.medicineName)}</span>
                    <span class="medicine-generic">${escapeMedicineHTML(medicine.genericName || "No generic name")}</span>
                </td>

                <td>
                    <span class="medicine-code">${escapeMedicineHTML(medicine.medicineCode)}</span>
                </td>

                <td>${escapeMedicineHTML(medicine.category || "-")}</td>

                <td>${escapeMedicineHTML(medicine.dosageForm || "-")}</td>

                <td>
                    <span class="medicine-price">
                        Rs. ${Number(medicine.sellingPrice || 0).toFixed(2)}
                    </span>
                </td>

                <td>
                    <span class="medicine-price">
                        Rs. ${Number(medicine.unitCost || 0).toFixed(2)}
                    </span>
                </td>

                <td>${Number(medicine.reorderLevel || 0)}</td>

                <td>
                    <span class="medicine-status ${active ? "active" : "inactive"}">
                        ${active ? "Active" : "Inactive"}
                    </span>
                </td>

                <td>
                    <div class="medicine-actions">
                        <button class="medicine-action-btn"
                            title="View"
                            onclick="viewMedicine('${medicine._id}')">
                            <i class="fa-regular fa-eye"></i>
                        </button>

                        <button class="medicine-action-btn"
                            title="Edit"
                            onclick="editMedicine('${medicine._id}')">
                            <i class="fa-solid fa-pen"></i>
                        </button>

                        ${active ? `
                            <button class="medicine-action-btn delete"
                                title="Deactivate"
                                onclick="deactivateMedicine('${medicine._id}')">
                                <i class="fa-solid fa-ban"></i>
                            </button>
                        ` : `
                            <button class="medicine-action-btn"
                                title="Reactivate"
                                onclick="reactivateMedicine('${medicine._id}')">
                                <i class="fa-solid fa-rotate-left"></i>
                            </button>
                        `}
                    </div>
                </td>
            </tr>
        `;
    }).join("");
}

function openAddMedicineModal() {
    document.getElementById("medicineForm").reset();
    document.getElementById("medicineId").value = "";

    document.getElementById("medicineModalTitle").textContent = "Add New Medicine";
    document.getElementById("saveMedicineBtn").textContent = "Save Medicine";

    document.getElementById("medicineCategory").value = "";

    medicineModal.show();
}

async function saveMedicine(event) {
    event.preventDefault();

    const id = document.getElementById("medicineId").value;

    const medicineData = {
        medicineName: document.getElementById("medicineName").value.trim(),
        medicineCode: document.getElementById("medicineCode").value.trim().toUpperCase(),
        genericName: document.getElementById("genericName").value.trim(),
        brandName: document.getElementById("brandName").value.trim(),
        category: document.getElementById("medicineCategory").value,
        dosage: document.getElementById("dosage").value.trim(),
        dosageForm: document.getElementById("dosageForm").value,
        unit: document.getElementById("medicineUnit").value,
        sellingPrice: Number(document.getElementById("sellingPrice").value),
        unitCost: Number(document.getElementById("unitCost").value),
        reorderLevel: Number(document.getElementById("reorderLevel").value),
        barcode: document.getElementById("barcode").value.trim(),
        description: document.getElementById("medicineDescription").value.trim(),
        imageUrl: document.getElementById("imageUrl").value.trim(),
        prescriptionRequired: document.getElementById("prescriptionRequired").checked
    };

    if (!medicineData.category) {
        Swal.fire("Category Required", "Please select a medicine category.", "warning");
        return;
    }

    if (!Number.isFinite(medicineData.unitCost) || medicineData.unitCost < 0) {
        Swal.fire("Invalid Unit Cost", "Please enter a valid unit cost.", "warning");
        return;
    }

    const saveButton = document.getElementById("saveMedicineBtn");
    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {
        const url = id ? `${MEDICINE_API}/${id}` : MEDICINE_API;
        const method = id ? "PUT" : "POST";

        const data = await medicineRequest(url, {
            method,
            body: JSON.stringify(medicineData)
        });

        medicineModal.hide();

        await loadMedicines();

        Swal.fire({
            icon: "success",
            title: "Success",
            text: data.message || (id
                ? "Medicine updated successfully."
                : "Medicine added successfully."),
            timer: 1800,
            showConfirmButton: false
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Unable to Save",
            text: error.message
        });

    } finally {
        saveButton.disabled = false;
        saveButton.textContent = id ? "Update Medicine" : "Save Medicine";
    }
}

function getMedicineById(id) {
    return medicines.find(medicine => medicine._id === id);
}

function fillMedicineForm(medicine) {
    document.getElementById("medicineId").value = medicine._id;
    document.getElementById("medicineName").value = medicine.medicineName || "";
    document.getElementById("medicineCode").value = medicine.medicineCode || "";
    document.getElementById("genericName").value = medicine.genericName || "";
    document.getElementById("brandName").value = medicine.brandName || "";

    const categorySelect = document.getElementById("medicineCategory");
    const savedCategory = String(medicine.category || "").trim();

    if (savedCategory) {
        const existingOption = Array.from(categorySelect.options).find(
            option => option.value.toLowerCase() === savedCategory.toLowerCase()
        );

        if (existingOption) {
            categorySelect.value = existingOption.value;
        } else {
            const newOption = document.createElement("option");
            newOption.value = savedCategory;
            newOption.textContent = savedCategory;

            categorySelect.appendChild(newOption);
            categorySelect.value = savedCategory;
        }
    } else {
        categorySelect.value = "";
    }

    document.getElementById("dosage").value = medicine.dosage || "";
    document.getElementById("dosageForm").value = medicine.dosageForm || "";
    document.getElementById("medicineUnit").value = medicine.unit || "";
    document.getElementById("sellingPrice").value = medicine.sellingPrice ?? "";
    document.getElementById("unitCost").value = medicine.unitCost ?? 0;
    document.getElementById("reorderLevel").value = medicine.reorderLevel ?? "";
    document.getElementById("barcode").value = medicine.barcode || "";
    document.getElementById("medicineDescription").value = medicine.description || "";
    document.getElementById("imageUrl").value = medicine.imageUrl || "";
    document.getElementById("prescriptionRequired").checked =
        Boolean(medicine.prescriptionRequired);
}

async function editMedicine(id) {
    try {
        const medicine = await getMedicineDetails(id);

        fillMedicineForm(medicine);

        document.getElementById("medicineModalTitle").textContent = "Edit Medicine";
        document.getElementById("saveMedicineBtn").textContent = "Update Medicine";

        medicineModal.show();

    } catch (error) {
        Swal.fire("Error", error.message, "error");
    }
}

async function viewMedicine(id) {
    try {
        const medicine = await getMedicineDetails(id);

        const imageHTML = medicine.imageUrl
            ? `
                <div style="text-align:center;margin-bottom:18px;">
                    <img
                        src="${escapeMedicineHTML(medicine.imageUrl)}"
                        alt="${escapeMedicineHTML(medicine.medicineName)}"
                        style="width:130px;height:130px;object-fit:contain;border-radius:12px;border:1px solid #e5e7eb;padding:8px;"
                        onerror="this.style.display='none';"
                    >
                </div>
            `
            : `
                <div style="text-align:center;margin-bottom:18px;">
                    <div style="width:130px;height:130px;margin:auto;background:#f1f5f9;border-radius:12px;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:38px;">
                        <i class="fa-solid fa-pills"></i>
                    </div>
                </div>
            `;

        const details = `
            <div style="text-align:left;font-size:13px;line-height:2;">
                ${imageHTML}
                <p><strong>Medicine:</strong> ${escapeMedicineHTML(medicine.medicineName)}</p>
                <p><strong>Code:</strong> ${escapeMedicineHTML(medicine.medicineCode)}</p>
                <p><strong>Generic Name:</strong> ${escapeMedicineHTML(medicine.genericName || "-")}</p>
                <p><strong>Brand:</strong> ${escapeMedicineHTML(medicine.brandName || "-")}</p>
                <p><strong>Category:</strong> ${escapeMedicineHTML(medicine.category || "-")}</p>
                <p><strong>Dosage:</strong> ${escapeMedicineHTML(medicine.dosage || "-")}</p>
                <p><strong>Form:</strong> ${escapeMedicineHTML(medicine.dosageForm || "-")}</p>
                <p><strong>Unit:</strong> ${escapeMedicineHTML(medicine.unit || "-")}</p>
                <p><strong>Selling Price:</strong> Rs. ${Number(medicine.sellingPrice || 0).toFixed(2)}</p>
                <p><strong>Unit Cost:</strong> Rs. ${Number(medicine.unitCost || 0).toFixed(2)}</p>
                <p><strong>Reorder Level:</strong> ${Number(medicine.reorderLevel || 0)}</p>
                <p><strong>Barcode:</strong> ${escapeMedicineHTML(medicine.barcode || "-")}</p>
                <p><strong>Prescription Required:</strong> ${medicine.prescriptionRequired ? "Yes" : "No"}</p>
                <p><strong>Status:</strong> ${medicine.isActive === false ? "Inactive" : "Active"}</p>
                <p><strong>Description:</strong> ${escapeMedicineHTML(medicine.description || "-")}</p>
            </div>
        `;

        Swal.fire({
            title: "Medicine Details",
            html: details,
            confirmButtonText: "Close",
            confirmButtonColor: "#16B8A6",
            width: 550
        });

    } catch (error) {
        Swal.fire("Error", error.message, "error");
    }
}

async function getMedicineDetails(id) {
    const data = await medicineRequest(`${MEDICINE_API}/${id}`);

    return data.medicine || data.data || data;
}

async function deactivateMedicine(id) {
    const medicine = getMedicineById(id);

    if (!medicine) return;

    const result = await Swal.fire({
        title: "Deactivate Medicine?",
        text: `Do you want to deactivate ${medicine.medicineName}?`,
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Yes, Deactivate",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#dc6652"
    });

    if (!result.isConfirmed) return;

    try {
        const data = await medicineRequest(`${MEDICINE_API}/${id}/deactivate`, {
            method: "PATCH"
        });

        await loadMedicines();

        Swal.fire({
            icon: "success",
            title: "Deactivated",
            text: data.message || "Medicine deactivated successfully.",
            timer: 1800,
            showConfirmButton: false
        });

    } catch (error) {
        Swal.fire("Error", error.message, "error");
    }
}

async function reactivateMedicine(id) {
    const medicine = getMedicineById(id);

    if (!medicine) return;

    const result = await Swal.fire({
        title: "Reactivate Medicine?",
        text: `Do you want to reactivate ${medicine.medicineName}?`,
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Yes, Reactivate",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#16B8A6"
    });

    if (!result.isConfirmed) return;

    try {
        const data = await medicineRequest(`${MEDICINE_API}/${id}/reactivate`, {
            method: "PATCH"
        });

        document.getElementById("medicineStatusFilter").value = "active";

        await loadMedicines();

        Swal.fire({
            icon: "success",
            title: "Reactivated",
            text: data.message || "Medicine reactivated successfully.",
            timer: 1800,
            showConfirmButton: false
        });

    } catch (error) {
        Swal.fire("Error", error.message, "error");
    }
}

function escapeMedicineHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}
