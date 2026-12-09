const Branch = require("../models/Branch");
const XLSX = require("xlsx");

const createBranch = async (req, res) => {
    try {
        const {
            branchName,
            branchCode,
            address,
            city,
            province,
            phone,
            email
        } = req.body;

        if (
            !branchName ||
            !branchCode ||
            !address ||
            !city ||
            !province ||
            !phone
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide all required branch details"
            });
        }

        const existingBranch = await Branch.findOne({
            branchCode: branchCode.toUpperCase().trim()
        });

        if (existingBranch) {
            return res.status(409).json({
                success: false,
                message: "Branch code already exists"
            });
        }

        const branch = await Branch.create({
            branchName,
            branchCode,
            address,
            city,
            province,
            phone,
            email
        });

        res.status(201).json({
            success: true,
            message: "Branch created successfully",
            branch
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to create branch",
            error: error.message
        });
    }
};

const bulkImportBranches = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Please upload an Excel file"
            });
        }

        const workbook = XLSX.read(req.file.buffer, {
            type: "buffer"
        });

        const sheetName = workbook.SheetNames[0];

        if (!sheetName) {
            return res.status(400).json({
                success: false,
                message: "Excel file does not contain a worksheet"
            });
        }

        const worksheet = workbook.Sheets[sheetName];

        const rows = XLSX.utils.sheet_to_json(worksheet, {
            defval: "",
            raw: false
        });

        if (!rows.length) {
            return res.status(400).json({
                success: false,
                message: "Excel worksheet is empty"
            });
        }

        const normalizeRow = (row) => {
            const normalized = {};

            Object.keys(row).forEach((key) => {
                normalized[key.trim().toLowerCase()] = String(
                    row[key] ?? ""
                ).trim();
            });

            return normalized;
        };

        const existingCodes = new Set(
            (
                await Branch.find({}, { branchCode: 1, _id: 0 }).lean()
            ).map((branch) => branch.branchCode.toUpperCase())
        );

        const importedCodes = new Set();
        const importedBranches = [];
        const skippedRows = [];

        for (let index = 0; index < rows.length; index++) {
            const row = normalizeRow(rows[index]);
            const excelRowNumber = index + 2;

            const branch = {
                branchName: row["branch name"],
                branchCode: row["branch code"].toUpperCase(),
                city: row["city"],
                province: row["province"],
                address: row["address"],
                phone: row["phone number"],
                email: row["email address"] || ""
            };

            const missingFields = [];

            if (!branch.branchName) missingFields.push("Branch Name");
            if (!branch.branchCode) missingFields.push("Branch Code");
            if (!branch.city) missingFields.push("City");
            if (!branch.province) missingFields.push("Province");
            if (!branch.address) missingFields.push("Address");
            if (!branch.phone) missingFields.push("Phone Number");

            if (missingFields.length) {
                skippedRows.push({
                    row: excelRowNumber,
                    branchCode: branch.branchCode || "N/A",
                    reason: `Missing required fields: ${missingFields.join(", ")}`
                });
                continue;
            }

            if (
                existingCodes.has(branch.branchCode) ||
                importedCodes.has(branch.branchCode)
            ) {
                skippedRows.push({
                    row: excelRowNumber,
                    branchCode: branch.branchCode,
                    reason: "Duplicate branch code"
                });
                continue;
            }

            importedCodes.add(branch.branchCode);
            importedBranches.push(branch);
        }

        let insertedBranches = [];

        if (importedBranches.length) {
            insertedBranches = await Branch.insertMany(
                importedBranches,
                { ordered: false }
            );
        }

        return res.status(200).json({
            success: true,
            message: "Branch import completed",
            totalRows: rows.length,
            importedCount: insertedBranches.length,
            skippedCount: skippedRows.length,
            importedBranches: insertedBranches,
            skippedRows
        });

    } catch (error) {
        console.error("Bulk branch import error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to import branches",
            error: error.message
        });
    }
};

const getAllBranches = async (req, res) => {
    try {
        const branches = await Branch.find()
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: branches.length,
            branches
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve branches",
            error: error.message
        });
    }
};

const getBranchById = async (req, res) => {
    try {
        const branch = await Branch.findById(req.params.id);

        if (!branch) {
            return res.status(404).json({
                success: false,
                message: "Branch not found"
            });
        }

        res.status(200).json({
            success: true,
            branch
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve branch",
            error: error.message
        });
    }
};

const updateBranch = async (req, res) => {
    try {
        const {
            branchName,
            branchCode,
            address,
            city,
            province,
            phone,
            email
        } = req.body;

        const branch = await Branch.findById(req.params.id);

        if (!branch) {
            return res.status(404).json({
                success: false,
                message: "Branch not found"
            });
        }

        if (branchCode) {
            const existingBranch = await Branch.findOne({
                branchCode: branchCode.toUpperCase().trim(),
                _id: { $ne: branch._id }
            });

            if (existingBranch) {
                return res.status(409).json({
                    success: false,
                    message: "Branch code already exists"
                });
            }
        }

        const updatedBranch = await Branch.findByIdAndUpdate(
            req.params.id,
            {
                branchName,
                branchCode,
                address,
                city,
                province,
                phone,
                email
            },
            {
                new: true,
                runValidators: true
            }
        );

        res.status(200).json({
            success: true,
            message: "Branch updated successfully",
            branch: updatedBranch
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to update branch",
            error: error.message
        });
    }
};

const deactivateBranch = async (req, res) => {
    try {
        const branch = await Branch.findById(req.params.id);

        if (!branch) {
            return res.status(404).json({
                success: false,
                message: "Branch not found"
            });
        }

        if (!branch.isActive) {
            return res.status(400).json({
                success: false,
                message: "Branch is already inactive"
            });
        }

        branch.isActive = false;
        await branch.save();

        res.status(200).json({
            success: true,
            message: "Branch deactivated successfully",
            branch
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to deactivate branch",
            error: error.message
        });
    }
};

const reactivateBranch = async (req, res) => {
    try {
        const branch = await Branch.findById(req.params.id);

        if (!branch) {
            return res.status(404).json({
                success: false,
                message: "Branch not found"
            });
        }

        if (branch.isActive) {
            return res.status(400).json({
                success: false,
                message: "Branch is already active"
            });
        }

        branch.isActive = true;
        await branch.save();

        res.status(200).json({
            success: true,
            message: "Branch reactivated successfully",
            branch
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to reactivate branch",
            error: error.message
        });
    }
};

module.exports = {
    createBranch,
    bulkImportBranches,
    getAllBranches,
    getBranchById,
    updateBranch,
    deactivateBranch,
    reactivateBranch
};