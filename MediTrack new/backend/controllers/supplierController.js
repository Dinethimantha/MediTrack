
const mongoose = require("mongoose");
const Supplier = require("../models/Supplier");
const Branch = require("../models/Branch");
const XLSX = require("xlsx");
const path = require("path");

const getUserBranchId = (req) => {
    const branch = req.user?.branch;

    if (!branch) return null;

    return branch._id
        ? branch._id.toString()
        : branch.toString();
};

const getBranchIds = (value) => {
    if (!Array.isArray(value)) {
        value = value ? [value] : [];
    }

    return [...new Set(
        value
            .map(id => String(id).trim())
            .filter(Boolean)
    )];
};

const validateBranches = async (branchIds) => {
    if (!branchIds.length) {
        return {
            valid: false,
            message: "Please assign at least one branch to this supplier"
        };
    }

    const invalidIds = branchIds.filter(
        id => !mongoose.isValidObjectId(id)
    );

    if (invalidIds.length) {
        return {
            valid: false,
            message: "Invalid branch ID provided"
        };
    }

    const branches = await Branch.find({
        _id: { $in: branchIds },
        isActive: true
    }).select("_id");

    if (branches.length !== branchIds.length) {
        return {
            valid: false,
            message: "One or more branches are invalid or inactive"
        };
    }

    return {
        valid: true,
        branches
    };
};

const checkSupplierBranchAccess = (req, supplier) => {
    if (req.user.role === "admin") {
        return true;
    }

    const userBranchId = getUserBranchId(req);

    if (!userBranchId) {
        return false;
    }

    return supplier.branches.some(
        branch => branch._id
            ? branch._id.toString() === userBranchId
            : branch.toString() === userBranchId
    );
};

const createSupplier = async (req, res) => {
    try {
        const {
            supplierName,
            supplierCode,
            contactPerson,
            email,
            phone,
            alternatePhone,
            address,
            city,
            businessRegistrationNumber,
            notes
        } = req.body;

        if (
            !supplierName?.trim() ||
            !supplierCode?.trim() ||
            !phone?.trim() ||
            !address?.trim() ||
            !city?.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide all required supplier details"
            });
        }

        const normalizedCode = supplierCode.trim().toUpperCase();

        const existingSupplier = await Supplier.findOne({
            supplierCode: normalizedCode
        });

        if (existingSupplier) {
            return res.status(409).json({
                success: false,
                message: "Supplier code already exists"
            });
        }

        let branchIds;

        if (req.user.role === "branch_manager") {
            const userBranchId = getUserBranchId(req);

            if (!userBranchId) {
                return res.status(403).json({
                    success: false,
                    message: "Your account is not assigned to a branch"
                });
            }

            branchIds = [userBranchId];
        } else {
            branchIds = getBranchIds(req.body.branches);
        }

        const branchValidation = await validateBranches(branchIds);

        if (!branchValidation.valid) {
            return res.status(400).json({
                success: false,
                message: branchValidation.message
            });
        }

        const supplier = await Supplier.create({
            supplierName: supplierName.trim(),
            supplierCode: normalizedCode,
            contactPerson: contactPerson?.trim() || "",
            email: email?.trim().toLowerCase() || "",
            phone: phone.trim(),
            alternatePhone: alternatePhone?.trim() || "",
            address: address.trim(),
            city: city.trim(),
            businessRegistrationNumber:
                businessRegistrationNumber?.trim() || "",
            branches: branchIds,
            notes: notes?.trim() || ""
        });

        const populatedSupplier = await Supplier.findById(supplier._id)
            .populate("branches", "branchName branchCode city");

        return res.status(201).json({
            success: true,
            message: "Supplier created successfully",
            supplier: populatedSupplier
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to create supplier",
            error: error.message
        });
    }
};

const bulkImportSuppliers = async (req, res) => {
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
                message: "No worksheet found in the uploaded file"
            });
        }

        const rows = XLSX.utils.sheet_to_json(
            workbook.Sheets[sheetName],
            { defval: "", raw: false }
        );

        if (!rows.length) {
            return res.status(400).json({
                success: false,
                message: "The uploaded file is empty"
            });
        }

        const normalizeRow = (row) => {
            const normalized = {};

            Object.keys(row).forEach(key => {
                const normalizedKey = key
                    .replace(/^\uFEFF/, "")
                    .trim()
                    .toLowerCase();

                normalized[normalizedKey] = String(row[key] ?? "").trim();
            });

            return normalized;
        };

        const existingSuppliers = await Supplier.find()
            .select("supplierCode email")
            .lean();

        const existingCodes = new Set(
            existingSuppliers.map(item =>
                String(item.supplierCode).trim().toUpperCase()
            )
        );

        const existingEmails = new Set(
            existingSuppliers
                .filter(item => item.email)
                .map(item => String(item.email).trim().toLowerCase())
        );

        const importedCodes = new Set();
        const importedEmails = new Set();

        const allBranches = await Branch.find({
            isActive: true
        }).select("_id branchCode");

        const branchMap = new Map(
            allBranches.map(branch => [
                branch.branchCode.toUpperCase(),
                branch._id.toString()
            ])
        );

        const userBranchId = req.user.role === "branch_manager"
            ? getUserBranchId(req)
            : null;

        if (req.user.role === "branch_manager" && !userBranchId) {
            return res.status(403).json({
                success: false,
                message: "Your account is not assigned to a branch"
            });
        }

        if (
            userBranchId &&
            !allBranches.some(branch => branch._id.toString() === userBranchId)
        ) {
            return res.status(403).json({
                success: false,
                message: "Your assigned branch is inactive or unavailable"
            });
        }

        let importedCount = 0;
        const skippedRows = [];

        for (let index = 0; index < rows.length; index++) {
            const row = normalizeRow(rows[index]);
            const excelRow = index + 2;

            const supplierName = row["supplier name"] || "";
            const supplierCode = (row["supplier code"] || "").toUpperCase();
            const contactPerson = row["contact person"] || "";
            const email = (
                row["email address"] || row["email"] || ""
            ).toLowerCase();
            const phone = row["phone number"] || row["phone"] || "";
            const alternatePhone = row["alternate phone"] || "";
            const city = row["city"] || "";
            const businessRegistrationNumber =
                row["business registration number"] || "";
            const address = row["address"] || "";
            const notes = row["notes"] || "";

            const missingFields = [];

            if (!supplierName) missingFields.push("Supplier Name");
            if (!supplierCode) missingFields.push("Supplier Code");
            if (!phone) missingFields.push("Phone Number");
            if (!city) missingFields.push("City");
            if (!address) missingFields.push("Address");

            if (missingFields.length) {
                skippedRows.push({
                    row: excelRow,
                    supplierCode: supplierCode || "N/A",
                    reason: `Missing required fields: ${missingFields.join(", ")}`
                });
                continue;
            }

            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                skippedRows.push({
                    row: excelRow,
                    supplierCode,
                    reason: "Invalid email address"
                });
                continue;
            }

            if (
                existingCodes.has(supplierCode) ||
                importedCodes.has(supplierCode)
            ) {
                skippedRows.push({
                    row: excelRow,
                    supplierCode,
                    reason: "Supplier code already exists"
                });
                continue;
            }

            if (
                email &&
                (existingEmails.has(email) || importedEmails.has(email))
            ) {
                skippedRows.push({
                    row: excelRow,
                    supplierCode,
                    reason: "Email address already exists"
                });
                continue;
            }

            let branchIds = [];

            if (req.user.role === "branch_manager") {
                branchIds = [userBranchId];
            } else {
                const branchCodesText =
                    row["branch codes"] || row["branch code"] || "";

                const branchCodes = branchCodesText
                    .split(",")
                    .map(code => code.trim().toUpperCase())
                    .filter(Boolean);

                if (!branchCodes.length) {
                    skippedRows.push({
                        row: excelRow,
                        supplierCode,
                        reason: "Branch Codes are required"
                    });
                    continue;
                }

                const invalidCodes = branchCodes.filter(
                    code => !branchMap.has(code)
                );

                if (invalidCodes.length) {
                    skippedRows.push({
                        row: excelRow,
                        supplierCode,
                        reason: `Invalid or inactive branch codes: ${invalidCodes.join(", ")}`
                    });
                    continue;
                }

                branchIds = [...new Set(
                    branchCodes.map(code => branchMap.get(code))
                )];
            }

            try {
                await Supplier.create({
                    supplierName,
                    supplierCode,
                    contactPerson,
                    email,
                    phone,
                    alternatePhone,
                    city,
                    businessRegistrationNumber,
                    address,
                    notes,
                    branches: branchIds
                });

                importedCount++;
                importedCodes.add(supplierCode);

                if (email) {
                    importedEmails.add(email);
                }

            } catch (error) {
                skippedRows.push({
                    row: excelRow,
                    supplierCode,
                    reason: error.message
                });
            }
        }

        return res.status(200).json({
            success: true,
            message: "Supplier import completed",
            fileName: req.file.originalname,
            totalRows: rows.length,
            importedCount,
            skippedCount: skippedRows.length,
            skippedRows
        });

    } catch (error) {
        console.error("Supplier bulk import error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to import suppliers",
            error: error.message
        });
    }
};

const deleteAllSuppliers = async (req, res) => {
    try {
        if (req.user.role !== "admin") {
            return res.status(403).json({
                success: false,
                message: "Only administrators can delete all suppliers"
            });
        }

        const result = await Supplier.deleteMany({});

        return res.status(200).json({
            success: true,
            message: "All suppliers deleted successfully",
            deletedCount: result.deletedCount
        });

    } catch (error) {
        console.error("Delete all suppliers error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to delete suppliers",
            error: error.message
        });
    }
};

const getAllSuppliers = async (req, res) => {
    try {
        const { search, city, isActive } = req.query;
        const filter = {};

        if (req.user.role === "branch_manager") {
            const userBranchId = getUserBranchId(req);

            if (!userBranchId) {
                return res.status(403).json({
                    success: false,
                    message: "Your account is not assigned to a branch"
                });
            }

            filter.branches = userBranchId;

        } else if (req.query.branch) {
            if (!mongoose.isValidObjectId(req.query.branch)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid branch ID"
                });
            }

            filter.branches = req.query.branch;
        }

        if (search) {
            const searchRegex = new RegExp(
                search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                "i"
            );

            filter.$or = [
                { supplierName: searchRegex },
                { supplierCode: searchRegex },
                { contactPerson: searchRegex },
                { email: searchRegex },
                { phone: searchRegex },
                { city: searchRegex }
            ];
        }

        if (city) {
            filter.city = new RegExp(
                `^${city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
                "i"
            );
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

        const suppliers = await Supplier.find(filter)
            .populate("branches", "branchName branchCode city")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: suppliers.length,
            suppliers
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve suppliers",
            error: error.message
        });
    }
};

const getSupplierById = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid supplier ID"
            });
        }

        const supplier = await Supplier.findById(req.params.id)
            .populate("branches", "branchName branchCode city");

        if (!supplier) {
            return res.status(404).json({
                success: false,
                message: "Supplier not found"
            });
        }

        if (!checkSupplierBranchAccess(req, supplier)) {
            return res.status(403).json({
                success: false,
                message: "You cannot access this supplier"
            });
        }

        return res.status(200).json({
            success: true,
            supplier
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve supplier",
            error: error.message
        });
    }
};

const updateSupplier = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid supplier ID"
            });
        }

        const supplier = await Supplier.findById(req.params.id);

        if (!supplier) {
            return res.status(404).json({
                success: false,
                message: "Supplier not found"
            });
        }

        if (!checkSupplierBranchAccess(req, supplier)) {
            return res.status(403).json({
                success: false,
                message: "You cannot update this supplier"
            });
        }

        const {
            supplierName,
            supplierCode,
            contactPerson,
            email,
            phone,
            alternatePhone,
            address,
            city,
            businessRegistrationNumber,
            notes
        } = req.body;

        if (supplierCode !== undefined) {
            if (!supplierCode.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Supplier code cannot be empty"
                });
            }

            const normalizedCode = supplierCode.trim().toUpperCase();

            const existingSupplier = await Supplier.findOne({
                supplierCode: normalizedCode,
                _id: { $ne: supplier._id }
            });

            if (existingSupplier) {
                return res.status(409).json({
                    success: false,
                    message: "Supplier code already exists"
                });
            }

            supplier.supplierCode = normalizedCode;
        }

        if (supplierName !== undefined) {
            supplier.supplierName = supplierName.trim();
        }

        if (contactPerson !== undefined) {
            supplier.contactPerson = contactPerson.trim();
        }

        if (email !== undefined) {
            supplier.email = email.trim().toLowerCase();
        }

        if (phone !== undefined) {
            supplier.phone = phone.trim();
        }

        if (alternatePhone !== undefined) {
            supplier.alternatePhone = alternatePhone.trim();
        }

        if (address !== undefined) {
            supplier.address = address.trim();
        }

        if (city !== undefined) {
            supplier.city = city.trim();
        }

        if (businessRegistrationNumber !== undefined) {
            supplier.businessRegistrationNumber =
                businessRegistrationNumber.trim();
        }

        if (notes !== undefined) {
            supplier.notes = notes.trim();
        }

        if (req.user.role === "admin" && req.body.branches !== undefined) {
            const branchIds = getBranchIds(req.body.branches);
            const branchValidation = await validateBranches(branchIds);

            if (!branchValidation.valid) {
                return res.status(400).json({
                    success: false,
                    message: branchValidation.message
                });
            }

            supplier.branches = branchIds;
        }

        if (req.user.role === "branch_manager") {
            const userBranchId = getUserBranchId(req);

            if (!userBranchId) {
                return res.status(403).json({
                    success: false,
                    message: "Your account is not assigned to a branch"
                });
            }

            if (req.body.branches !== undefined) {
                const requestedBranches = getBranchIds(req.body.branches);

                if (
                    requestedBranches.length !== 1 ||
                    requestedBranches[0] !== userBranchId
                ) {
                    return res.status(403).json({
                        success: false,
                        message: "You cannot change the supplier branch assignment"
                    });
                }
            }
        }

        await supplier.save();

        const updatedSupplier = await Supplier.findById(supplier._id)
            .populate("branches", "branchName branchCode city");

        return res.status(200).json({
            success: true,
            message: "Supplier updated successfully",
            supplier: updatedSupplier
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to update supplier",
            error: error.message
        });
    }
};

const deactivateSupplier = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid supplier ID"
            });
        }

        const supplier = await Supplier.findById(req.params.id);

        if (!supplier) {
            return res.status(404).json({
                success: false,
                message: "Supplier not found"
            });
        }

        if (!checkSupplierBranchAccess(req, supplier)) {
            return res.status(403).json({
                success: false,
                message: "You cannot deactivate this supplier"
            });
        }

        if (!supplier.isActive) {
            return res.status(400).json({
                success: false,
                message: "Supplier is already inactive"
            });
        }

        supplier.isActive = false;
        await supplier.save();

        return res.status(200).json({
            success: true,
            message: "Supplier deactivated successfully",
            supplier
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to deactivate supplier",
            error: error.message
        });
    }
};

const reactivateSupplier = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid supplier ID"
            });
        }

        const supplier = await Supplier.findById(req.params.id);

        if (!supplier) {
            return res.status(404).json({
                success: false,
                message: "Supplier not found"
            });
        }

        if (!checkSupplierBranchAccess(req, supplier)) {
            return res.status(403).json({
                success: false,
                message: "You cannot reactivate this supplier"
            });
        }

        if (supplier.isActive) {
            return res.status(400).json({
                success: false,
                message: "Supplier is already active"
            });
        }

        supplier.isActive = true;
        await supplier.save();

        return res.status(200).json({
            success: true,
            message: "Supplier reactivated successfully",
            supplier
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to reactivate supplier",
            error: error.message
        });
    }
};

module.exports = {
    createSupplier,
    bulkImportSuppliers,
    deleteAllSuppliers,
    getAllSuppliers,
    getSupplierById,
    updateSupplier,
    deactivateSupplier,
    reactivateSupplier
};
