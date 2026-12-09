
const mongoose = require("mongoose");
const Medicine = require("../models/Medicine");
const StockBatch = require("../models/StockBatch");
const XLSX = require("xlsx");
const path = require("path");

const createMedicine = async (req, res) => {
    try {
        const {
            medicineName,
            genericName,
            brandName,
            medicineCode,
            barcode,
            category,
            dosage,
            dosageForm,
            unit,
            description,
            imageUrl,
            sellingPrice,
            unitCost,
            reorderLevel,
            prescriptionRequired
        } = req.body;

        if (
            !medicineName ||
            !medicineCode ||
            !category ||
            !dosage ||
            !dosageForm ||
            !unit ||
            sellingPrice === undefined
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide all required medicine details"
            });
        }

        if (
            !Number.isFinite(Number(sellingPrice)) ||
            Number(sellingPrice) < 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid selling price"
            });
        }

        if (
            unitCost !== undefined &&
            (
                !Number.isFinite(Number(unitCost)) ||
                Number(unitCost) < 0
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid unit cost"
            });
        }

        if (
            reorderLevel !== undefined &&
            (
                !Number.isFinite(Number(reorderLevel)) ||
                Number(reorderLevel) < 0
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid reorder level"
            });
        }

        const normalizedCode = medicineCode.trim().toUpperCase();

        const existingMedicine = await Medicine.findOne({
            medicineCode: normalizedCode
        });

        if (existingMedicine) {
            return res.status(409).json({
                success: false,
                message: "Medicine code already exists"
            });
        }

        if (barcode) {
            const existingBarcode = await Medicine.findOne({
                barcode: barcode.trim()
            });

            if (existingBarcode) {
                return res.status(409).json({
                    success: false,
                    message: "Barcode already exists"
                });
            }
        }

        const medicine = await Medicine.create({
            medicineName,
            genericName,
            brandName,
            medicineCode: normalizedCode,
            barcode: barcode ? barcode.trim() : undefined,
            category,
            dosage,
            dosageForm,
            unit,
            description,
            imageUrl: typeof imageUrl === "string" ? imageUrl.trim() : "",
            sellingPrice: Number(sellingPrice),
            unitCost: unitCost === undefined ? 0 : Number(unitCost),
            reorderLevel: reorderLevel === undefined ? 10 : Number(reorderLevel),
            prescriptionRequired
        });

        return res.status(201).json({
            success: true,
            message: "Medicine created successfully",
            medicine
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to create medicine",
            error: error.message
        });
    }
};


const bulkImportMedicines = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Please upload an Excel or CSV file"
            });
        }

        const extension = path.extname(req.file.originalname).toLowerCase();

        if (![".xlsx", ".xls", ".csv"].includes(extension)) {
            return res.status(400).json({
                success: false,
                message: "Only Excel and CSV files are allowed"
            });
        }

        const workbook = XLSX.read(req.file.buffer, {
            type: "buffer",
            codepage: 65001
        });

        const sheetName = workbook.SheetNames[0];

        if (!sheetName) {
            return res.status(400).json({
                success: false,
                message: "No worksheet found"
            });
        }

        const rows = XLSX.utils.sheet_to_json(
            workbook.Sheets[sheetName],
            { defval: "", raw: false }
        );

        if (!rows.length) {
            return res.status(400).json({
                success: false,
                message: "Excel file is empty"
            });
        }

        const normalize = (row) => {
            const result = {};

            Object.keys(row).forEach((key) => {
                result[
                    key.replace(/^\uFEFF/, "").trim().toLowerCase()
                ] = String(row[key] ?? "").trim();
            });

            return result;
        };

        const existing = await Medicine.find()
            .select("medicineCode barcode")
            .lean();

        const existingCodes = new Set(
            existing.map(item =>
                String(item.medicineCode || "").trim().toUpperCase()
            )
        );

        const existingBarcodes = new Set(
            existing
                .filter(item => item.barcode)
                .map(item => String(item.barcode).trim())
        );

        const importedCodes = new Set();
        const importedBarcodes = new Set();

        const validMedicines = [];
        const skippedRows = [];

        for (let i = 0; i < rows.length; i++) {
            const row = normalize(rows[i]);
            const excelRow = i + 2;

            const medicineName = row["medicine name"] || "";
            const medicineCode = (row["medicine code"] || "").toUpperCase();
            const genericName = row["generic name"] || "";
            const brandName = row["brand name"] || "";
            const category = row["category"] || "";
            const dosage = row["dosage"] || "";
            const dosageForm = row["dosage form"] || "";
            const unit = row["unit"] || "";
            const barcode = row["barcode"] || "";
            const description = row["description"] || "";
            const imageUrl =
                row["medicine image url"] || row["image url"] || "";

            const priceText =
                row["selling price (rs.)"] ||
                row["selling price"] ||
                "";

            const unitCostText =
                row["unit cost (rs.)"] ||
                row["unit cost(rs.)"] ||
                row["unit cost"] ||
                "0";

            const reorderText = row["reorder level"] || "10";

            const prescriptionText = (
                row["prescription required"] || "false"
            ).toLowerCase();

            const sellingPrice = Number(priceText);
            const unitCost = Number(unitCostText);
            const reorderLevel = Number(reorderText);

            const missing = [];

            if (!medicineName) missing.push("Medicine Name");
            if (!medicineCode) missing.push("Medicine Code");
            if (!category) missing.push("Category");
            if (!dosage) missing.push("Dosage");
            if (!dosageForm) missing.push("Dosage Form");
            if (!unit) missing.push("Unit");
            if (priceText === "") missing.push("Selling Price");

            if (missing.length) {
                skippedRows.push({
                    row: excelRow,
                    medicineCode: medicineCode || "N/A",
                    reason: `Missing: ${missing.join(", ")}`
                });
                continue;
            }

            if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
                skippedRows.push({
                    row: excelRow,
                    medicineCode,
                    reason: "Invalid selling price"
                });
                continue;
            }

            if (!Number.isFinite(unitCost) || unitCost < 0) {
                skippedRows.push({
                    row: excelRow,
                    medicineCode,
                    reason: "Invalid unit cost"
                });
                continue;
            }

            if (!Number.isFinite(reorderLevel) || reorderLevel < 0) {
                skippedRows.push({
                    row: excelRow,
                    medicineCode,
                    reason: "Invalid reorder level"
                });
                continue;
            }

            if (!["true", "false"].includes(prescriptionText)) {
                skippedRows.push({
                    row: excelRow,
                    medicineCode,
                    reason: "Prescription Required must be true or false"
                });
                continue;
            }

            if (
                existingCodes.has(medicineCode) ||
                importedCodes.has(medicineCode)
            ) {
                skippedRows.push({
                    row: excelRow,
                    medicineCode,
                    reason: "Medicine code already exists"
                });
                continue;
            }

            if (
                barcode &&
                (
                    existingBarcodes.has(barcode) ||
                    importedBarcodes.has(barcode)
                )
            ) {
                skippedRows.push({
                    row: excelRow,
                    medicineCode,
                    reason: "Barcode already exists"
                });
                continue;
            }

            validMedicines.push({
                medicineName,
                medicineCode,
                genericName,
                brandName,
                category,
                dosage,
                dosageForm,
                unit,
                sellingPrice,
                unitCost,
                reorderLevel,
                barcode,
                description,
                imageUrl,
                prescriptionRequired: prescriptionText === "true"
            });

            importedCodes.add(medicineCode);

            if (barcode) {
                importedBarcodes.add(barcode);
            }
        }

        let importedCount = 0;

        for (let i = 0; i < validMedicines.length; i += 500) {
            const batch = validMedicines.slice(i, i + 500);

            try {
                const inserted = await Medicine.insertMany(batch, {
                    ordered: false
                });

                importedCount += inserted.length;

            } catch (error) {
                const writeErrors = error.writeErrors || [];
                const failedIndexes = new Set();

                writeErrors.forEach((item) => {
                    const index = item.index;
                    failedIndexes.add(index);

                    skippedRows.push({
                        row: "Unknown",
                        medicineCode: batch[index]?.medicineCode || "Unknown",
                        reason:
                            item.errmsg ||
                            item.message ||
                            "Database insert failed"
                    });
                });

                importedCount += batch.length - failedIndexes.size;

                if (!writeErrors.length) {
                    throw error;
                }
            }
        }

        return res.status(200).json({
            success: true,
            message: "Medicine import completed",
            totalRows: rows.length,
            importedCount,
            skippedCount: skippedRows.length,
            skippedRows
        });

    } catch (error) {
        console.error("Medicine bulk import error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to import medicines",
            error: error.message
        });
    }
};




const getAllMedicines = async (req, res) => {
    try {
        const {
            search,
            category,
            isActive,
            branch: requestedBranch
        } = req.query;

        const filter = {};

        if (search) {
            const searchRegex = new RegExp(
                search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                "i"
            );

            filter.$or = [
                { medicineName: searchRegex },
                { genericName: searchRegex },
                { brandName: searchRegex },
                { medicineCode: searchRegex },
                { barcode: searchRegex }
            ];
        }

        if (category) {
            filter.category = category;
        }

        if (isActive !== undefined) {
            if (!["true", "false"].includes(isActive)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid isActive filter"
                });
            }

            filter.isActive = isActive === "true";
        }

        const medicines = await Medicine.find(filter)
            .sort({ createdAt: -1 })
            .lean();

        let branchId = null;

        if (
            req.user.role === "cashier" ||
            req.user.role === "branch_manager"
        ) {
            branchId = req.user.branch;
        } else if (
            req.user.role === "admin" &&
            requestedBranch
        ) {
            branchId = requestedBranch;
        }

        if (branchId) {
            if (!mongoose.isValidObjectId(branchId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid branch ID"
                });
            }

            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const stockRecords = await StockBatch.aggregate([
                {
                    $match: {
                        branch: new mongoose.Types.ObjectId(branchId),
                        medicine: {
                            $in: medicines.map(item => item._id)
                        },
                        availableQuantity: { $gt: 0 },
                        expiryDate: { $gte: today },
                        status: "available"
                    }
                },
                {
                    $group: {
                        _id: "$medicine",
                        availableStock: {
                            $sum: "$availableQuantity"
                        }
                    }
                }
            ]);

            const stockMap = new Map(
                stockRecords.map(item => [
                    item._id.toString(),
                    item.availableStock
                ])
            );

            medicines.forEach(medicine => {
                medicine.availableStock =
                    stockMap.get(medicine._id.toString()) || 0;
            });
        }

        return res.status(200).json({
            success: true,
            count: medicines.length,
            branch: branchId || null,
            medicines
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve medicines",
            error: error.message
        });
    }
};


const getMedicineById = async (req, res) => {
    try {
        const medicine = await Medicine.findById(req.params.id);

        if (!medicine) {
            return res.status(404).json({
                success: false,
                message: "Medicine not found"
            });
        }

        return res.status(200).json({
            success: true,
            medicine
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve medicine",
            error: error.message
        });
    }
};


const updateMedicine = async (req, res) => {
    try {
        const medicine = await Medicine.findById(req.params.id);

        if (!medicine) {
            return res.status(404).json({
                success: false,
                message: "Medicine not found"
            });
        }

        const {
            medicineName,
            medicineCode,
            genericName,
            brandName,
            category,
            dosage,
            dosageForm,
            unit,
            sellingPrice,
            unitCost,
            reorderLevel,
            barcode,
            description,
            imageUrl,
            prescriptionRequired
        } = req.body;

        if (medicineCode !== undefined) {
            if (!medicineCode.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Medicine code cannot be empty"
                });
            }

            const normalizedCode = medicineCode.trim().toUpperCase();

            const existingMedicine = await Medicine.findOne({
                medicineCode: normalizedCode,
                _id: { $ne: medicine._id }
            });

            if (existingMedicine) {
                return res.status(409).json({
                    success: false,
                    message: "Medicine code already exists"
                });
            }

            medicine.medicineCode = normalizedCode;
        }

        if (unitCost !== undefined) {
            const parsedUnitCost = Number(unitCost);

            if (
                !Number.isFinite(parsedUnitCost) ||
                parsedUnitCost < 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid unit cost"
                });
            }

            medicine.unitCost = parsedUnitCost;
        }

        if (barcode !== undefined) {
            if (barcode.trim()) {
                const normalizedBarcode = barcode.trim();

                const existingBarcode = await Medicine.findOne({
                    barcode: normalizedBarcode,
                    _id: { $ne: medicine._id }
                });

                if (existingBarcode) {
                    return res.status(409).json({
                        success: false,
                        message: "Barcode already exists"
                    });
                }

                medicine.barcode = normalizedBarcode;
            } else {
                medicine.barcode = undefined;
            }
        }

        if (sellingPrice !== undefined) {
            if (
                !Number.isFinite(Number(sellingPrice)) ||
                Number(sellingPrice) < 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid selling price"
                });
            }

            medicine.sellingPrice = Number(sellingPrice);
        }

        if (reorderLevel !== undefined) {
            if (
                !Number.isFinite(Number(reorderLevel)) ||
                Number(reorderLevel) < 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid reorder level"
                });
            }

            medicine.reorderLevel = Number(reorderLevel);
        }

        if (medicineName !== undefined) medicine.medicineName = medicineName;
        if (genericName !== undefined) medicine.genericName = genericName;
        if (brandName !== undefined) medicine.brandName = brandName;
        if (category !== undefined) medicine.category = category;
        if (dosage !== undefined) medicine.dosage = dosage;
        if (dosageForm !== undefined) medicine.dosageForm = dosageForm;
        if (unit !== undefined) medicine.unit = unit;
        if (description !== undefined) medicine.description = description;

        if (imageUrl !== undefined) {
            medicine.imageUrl = typeof imageUrl === "string"
                ? imageUrl.trim()
                : "";
        }

        if (prescriptionRequired !== undefined) {
            medicine.prescriptionRequired = prescriptionRequired;
        }

        await medicine.save();

        return res.status(200).json({
            success: true,
            message: "Medicine updated successfully",
            medicine
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to update medicine",
            error: error.message
        });
    }
};


const deleteAllMedicines = async (req, res) => {
    try {
        const result = await Medicine.deleteMany({});

        return res.status(200).json({
            success: true,
            message: "All medicines deleted successfully",
            deletedCount: result.deletedCount
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to delete medicines",
            error: error.message
        });
    }
};


const deactivateMedicine = async (req, res) => {
    try {
        const medicine = await Medicine.findById(req.params.id);

        if (!medicine) {
            return res.status(404).json({
                success: false,
                message: "Medicine not found"
            });
        }

        if (!medicine.isActive) {
            return res.status(400).json({
                success: false,
                message: "Medicine is already inactive"
            });
        }

        medicine.isActive = false;
        await medicine.save();

        return res.status(200).json({
            success: true,
            message: "Medicine deactivated successfully",
            medicine
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to deactivate medicine",
            error: error.message
        });
    }
};

const deactivateAllMedicines = async (req, res) => {
    try {
        const result = await Medicine.updateMany(
            { isActive: true },
            { $set: { isActive: false } }
        );

        return res.status(200).json({
            success: true,
            message: "All active medicines deactivated successfully",
            deactivatedCount: result.modifiedCount
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to deactivate medicines",
            error: error.message
        });
    }
};


const reactivateMedicine = async (req, res) => {
    try {
        const medicine = await Medicine.findById(req.params.id);

        if (!medicine) {
            return res.status(404).json({
                success: false,
                message: "Medicine not found"
            });
        }

        if (medicine.isActive) {
            return res.status(400).json({
                success: false,
                message: "Medicine is already active"
            });
        }

        medicine.isActive = true;
        await medicine.save();

        return res.status(200).json({
            success: true,
            message: "Medicine reactivated successfully",
            medicine
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to reactivate medicine",
            error: error.message
        });
    }
};


module.exports = {
    createMedicine,
    bulkImportMedicines,
    getAllMedicines,
    getMedicineById,
    updateMedicine,
    deleteAllMedicines,
    deactivateMedicine,
    reactivateMedicine
};
