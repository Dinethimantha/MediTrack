
const User = require("../models/User");
const Branch = require("../models/Branch");
const bcrypt = require("bcryptjs");
const XLSX = require("xlsx");

const createUser = async (req, res) => {
    try {
        const {
            fullName,
            email,
            password,
            phone,
            role,
            branch
        } = req.body;

        if (!fullName || !email || !password || !phone || !role) {
            return res.status(400).json({
                success: false,
                message: "Please provide all required user details"
            });
        }

        const allowedRoles = ["branch_manager", "cashier"];

        if (!allowedRoles.includes(role)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user role"
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                success: false,
                message: "Password must contain at least 6 characters"
            });
        }

        const normalizedEmail = email.toLowerCase().trim();

        const existingUser = await User.findOne({
            email: normalizedEmail
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists"
            });
        }

        if (!branch) {
            return res.status(400).json({
                success: false,
                message: "Branch is required"
            });
        }

        const branchExists = await Branch.findOne({
            _id: branch,
            isActive: true
        });

        if (!branchExists) {
            return res.status(404).json({
                success: false,
                message: "Active branch not found"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const user = await User.create({
            fullName,
            email: normalizedEmail,
            password: hashedPassword,
            phone,
            role,
            branch,
            permissions: getDefaultRolePermissions(role)
        });

        res.status(201).json({
            success: true,
            message: "User created successfully",
            user: {
                id: user._id,
                fullName: user.fullName,
                email: user.email,
                phone: user.phone,
                role: user.role,
                branch: user.branch,
                isActive: user.isActive
            }
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to create user",
            error: error.message
        });
    }
};


const bulkImportUsers = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Please upload an Excel or CSV file"
            });
        }

        const path = require("path");
        const fileExtension = path
            .extname(req.file.originalname)
            .toLowerCase();

        let workbook;

        if (fileExtension === ".csv") {
            const csvText = req.file.buffer.toString("utf8");

            workbook = XLSX.read(csvText, {
                type: "string",
                codepage: 65001
            });
        } else if ([".xlsx", ".xls"].includes(fileExtension)) {
            workbook = XLSX.read(req.file.buffer, {
                type: "buffer"
            });
        } else {
            return res.status(400).json({
                success: false,
                message: "Unsupported file format"
            });
        }

        const sheetName = workbook.SheetNames[0];

        if (!sheetName) {
            return res.status(400).json({
                success: false,
                message: "Worksheet not found"
            });
        }

        const rows = XLSX.utils.sheet_to_json(
            workbook.Sheets[sheetName],
            {
                defval: "",
                raw: false
            }
        );

        if (!rows.length) {
            return res.status(400).json({
                success: false,
                message: "Uploaded file is empty"
            });
        }

        const normalizeRow = (row) => {
            const result = {};

            Object.keys(row).forEach(key => {
                const normalizedKey = key
                    .replace(/^\uFEFF/, "")
                    .trim()
                    .toLowerCase();

                result[normalizedKey] = String(
                    row[key] ?? ""
                ).trim();
            });

            return result;
        };

        const branches = await Branch.find({
            isActive: true
        }).select("_id branchCode branchName");

        const branchMap = new Map(
            branches.map(branch => [
                String(branch.branchCode).toUpperCase(),
                branch
            ])
        );

        const existingUsers = await User.find()
            .select("email")
            .lean();

        const existingEmails = new Set(
            existingUsers.map(user =>
                String(user.email).toLowerCase()
            )
        );

        const importedEmails = new Set();
        const usersToInsert = [];
        const skippedRows = [];

        for (let index = 0; index < rows.length; index++) {
            const row = normalizeRow(rows[index]);
            const excelRow = index + 2;

            const fullName = row["full name"] || "";
            const email = (row["email"] || "").toLowerCase();
            const phone = row["phone number"] || "";
            const password = row["password"] || "";
            const role = (row["role"] || "").toLowerCase();
            const branchCode = (row["branch code"] || "").toUpperCase();

            const missingFields = [];

            if (!fullName) missingFields.push("Full Name");
            if (!email) missingFields.push("Email");
            if (!phone) missingFields.push("Phone Number");
            if (!password) missingFields.push("Password");
            if (!role) missingFields.push("Role");
            if (!branchCode) missingFields.push("Branch Code");

            if (missingFields.length) {
                skippedRows.push({
                    row: excelRow,
                    email: email || "N/A",
                    reason: `Missing: ${missingFields.join(", ")}`
                });
                continue;
            }

            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                skippedRows.push({
                    row: excelRow,
                    email,
                    reason: "Invalid email format"
                });
                continue;
            }

            if (!["branch_manager", "cashier"].includes(role)) {
                skippedRows.push({
                    row: excelRow,
                    email,
                    reason: "Invalid role"
                });
                continue;
            }

            if (password.length < 6) {
                skippedRows.push({
                    row: excelRow,
                    email,
                    reason: "Password must contain at least 6 characters"
                });
                continue;
            }

            if (existingEmails.has(email) || importedEmails.has(email)) {
                skippedRows.push({
                    row: excelRow,
                    email,
                    reason: "Email already exists"
                });
                continue;
            }

            const branch = branchMap.get(branchCode);

            if (!branch) {
                skippedRows.push({
                    row: excelRow,
                    email,
                    reason: `Active branch not found: ${branchCode}`
                });
                continue;
            }

            const hashedPassword = await bcrypt.hash(password, 10);

            usersToInsert.push({
                fullName,
                email,
                password: hashedPassword,
                phone,
                role,
                branch: branch._id,
                permissions: getDefaultRolePermissions(role)
            });

            importedEmails.add(email);
        }

        let insertedUsers = [];

        if (usersToInsert.length > 0) {
            try {
                insertedUsers = await User.insertMany(
                    usersToInsert,
                    { ordered: false }
                );
            } catch (insertError) {
                insertedUsers = insertError.insertedDocs || [];

                if (insertError.writeErrors) {
                    insertError.writeErrors.forEach(error => {
                        skippedRows.push({
                            row: "Database",
                            email: error.err?.op?.email || "Unknown",
                            reason: error.err?.errmsg || "Database insertion failed"
                        });
                    });
                } else if (!insertedUsers.length) {
                    throw insertError;
                }
            }
        }

        return res.status(200).json({
            success: true,
            message: "User import completed",
            fileName: req.file.originalname,
            totalRows: rows.length,
            importedCount: insertedUsers.length,
            skippedCount: skippedRows.length,
            skippedRows
        });

    } catch (error) {
        console.error("Bulk user import error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to import users",
            error: error.message
        });
    }
};


const getAllUsers = async (req, res) => {
    try {
        const users = await User.find()
            .select("-password")
            .populate("branch", "branchName branchCode")
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: users.length,
            users
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve users",
            error: error.message
        });
    }
};

const getUserById = async (req, res) => {
    try {
        const user = await User.findById(req.params.id)
            .select("-password")
            .populate("branch", "branchName branchCode");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        res.status(200).json({
            success: true,
            user
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve user",
            error: error.message
        });
    }
};

const updateUser = async (req, res) => {
    try {
        const {
            fullName,
            email,
            phone,
            role,
            branch,
            isActive
        } = req.body;

        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        if (user.role === "admin") {
            return res.status(403).json({
                success: false,
                message: "Admin account cannot be updated through this API"
            });
        }

        const allowedRoles = ["branch_manager", "cashier"];

        if (role && !allowedRoles.includes(role)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user role"
            });
        }

        if (email) {
            const normalizedEmail = email.toLowerCase().trim();

            const existingUser = await User.findOne({
                email: normalizedEmail,
                _id: { $ne: user._id }
            });

            if (existingUser) {
                return res.status(409).json({
                    success: false,
                    message: "Email is already registered"
                });
            }

            user.email = normalizedEmail;
        }

        if (branch) {
            const branchExists = await Branch.findOne({
                _id: branch,
                isActive: true
            });

            if (!branchExists) {
                return res.status(404).json({
                    success: false,
                    message: "Active branch not found"
                });
            }

            user.branch = branch;
        }

        if (fullName !== undefined) user.fullName = fullName;
        if (phone !== undefined) user.phone = phone;
        if (role !== undefined && role !== user.role) {
            user.role = role;
            user.permissions = getDefaultRolePermissions(role);
        }
        if (isActive !== undefined) user.isActive = isActive;

        await user.save();

        const updatedUser = await User.findById(user._id)
            .select("-password")
            .populate("branch", "branchName branchCode");

        res.status(200).json({
            success: true,
            message: "User updated successfully",
            user: updatedUser
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to update user",
            error: error.message
        });
    }
};

const deactivateUser = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        if (user.role === "admin") {
            return res.status(403).json({
                success: false,
                message: "Admin account cannot be deactivated"
            });
        }

        if (!user.isActive) {
            return res.status(400).json({
                success: false,
                message: "User account is already inactive"
            });
        }

        user.isActive = false;

        await user.save();

        res.status(200).json({
            success: true,
            message: "User deactivated successfully",
            user: {
                id: user._id,
                fullName: user.fullName,
                email: user.email,
                role: user.role,
                isActive: user.isActive
            }
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to deactivate user",
            error: error.message
        });
    }
};


const getMyProfile = async (req, res) => {
    try {
        const userId = req.user._id || req.user.id;

        const user = await User.findById(userId)
            .select("-password")
            .populate("branch", "branchName branchCode");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        res.status(200).json({
            success: true,
            user
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve profile",
            error: error.message
        });
    }
};

const updateMyProfile = async (req, res) => {
    try {
        const userId = req.user._id || req.user.id;
        const { fullName, phone } = req.body;

        if (!fullName || !fullName.trim()) {
            return res.status(400).json({
                success: false,
                message: "Full name is required"
            });
        }

        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        user.fullName = fullName.trim();

        if (phone !== undefined) {
            user.phone = phone.trim();
        }

        await user.save();

        const updatedUser = await User.findById(userId)
            .select("-password")
            .populate("branch", "branchName branchCode");

        res.status(200).json({
            success: true,
            message: "Profile updated successfully",
            user: updatedUser
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to update profile",
            error: error.message
        });
    }
};

const changeMyPassword = async (req, res) => {
    try {
        const userId = req.user._id || req.user.id;
        const { currentPassword, newPassword, confirmPassword } = req.body;

        if (!currentPassword || !newPassword || !confirmPassword) {
            return res.status(400).json({
                success: false,
                message: "Please fill all password fields"
            });
        }

        if (newPassword.length < 6) {
            return res.status(400).json({
                success: false,
                message: "New password must contain at least 6 characters"
            });
        }

        if (newPassword !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: "New passwords do not match"
            });
        }

        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        const isMatch = await bcrypt.compare(
            currentPassword,
            user.password
        );

        if (!isMatch) {
            return res.status(400).json({
                success: false,
                message: "Current password is incorrect"
            });
        }

        user.password = await bcrypt.hash(newPassword, 10);
        await user.save();

        res.status(200).json({
            success: true,
            message: "Password changed successfully"
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to change password",
            error: error.message
        });
    }
};


const allowedPermissionPages = [
    "dashboard",
    "users",
    "branches",
    "customers",
    "branch-inventory",
    "medicines",
    "suppliers",
    "purchase-orders",
    "grn",
    "stock-ledger",
    "stock-batches",
    "transfers",
    "sales",
    "pos",
    "cashier-sales",
    "my-branch-stock",
    "profile",
    "notifications",
    "reports",
    "branch-cashiers",
    "expenses"
];

const allowedPermissionActions = [
    "add",
    "edit",
    "delete",
    "view",
    "print",
    "others"
];

const getUserPermissions = async (req, res) => {
    try {
        const user = await User.findById(req.params.id)
            .select("fullName email role permissions");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        if (user.role === "admin") {
            return res.status(403).json({
                success: false,
                message: "Admin permissions cannot be modified"
            });
        }

        res.status(200).json({
            success: true,
            user: {
                id: user._id,
                fullName: user.fullName,
                email: user.email,
                role: user.role
            },
            permissions: user.permissions
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve permissions",
            error: error.message
        });
    }
};


const updateUserPermissions = async (req, res) => {
    try {
        const { permissions } = req.body;

        if (!Array.isArray(permissions)) {
            return res.status(400).json({
                success: false,
                message: "Permissions must be an array"
            });
        }

        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        if (user.role === "admin") {
            return res.status(403).json({
                success: false,
                message: "Admin permissions cannot be modified"
            });
        }

        const submittedPages = new Set();
        const normalizedPermissions = [];

        for (const permission of permissions) {
            if (!permission || typeof permission !== "object") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid permission data"
                });
            }

            const page = String(permission.page || "").trim();

            if (!allowedPermissionPages.includes(page)) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid permission page: ${page}`
                });
            }

            if (submittedPages.has(page)) {
                return res.status(400).json({
                    success: false,
                    message: `Duplicate permission page: ${page}`
                });
            }

            submittedPages.add(page);

            if (
                !permission.actions ||
                typeof permission.actions !== "object" ||
                Array.isArray(permission.actions)
            ) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid actions for ${page}`
                });
            }

            for (const action of allowedPermissionActions) {
                if (
                    permission.actions[action] !== undefined &&
                    typeof permission.actions[action] !== "boolean"
                ) {
                    return res.status(400).json({
                        success: false,
                        message: `Invalid ${action} permission for ${page}`
                    });
                }
            }

            const invalidActions = Object.keys(permission.actions).filter(
                action => !allowedPermissionActions.includes(action)
            );

            if (invalidActions.length > 0) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid permission action for ${page}`
                });
            }

            normalizedPermissions.push({
                page,
                actions: {
                    add: permission.actions.add ?? false,
                    edit: permission.actions.edit ?? false,
                    delete: permission.actions.delete ?? false,
                    view: permission.actions.view ?? false,
                    print: permission.actions.print ?? false,
                    others: permission.actions.others ?? false
                }
            });
        }

        user.permissions = normalizedPermissions;

        await user.save();

        res.status(200).json({
            success: true,
            message: "User permissions updated successfully",
            permissions: user.permissions
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to update user permissions",
            error: error.message
        });
    }
};

const getDefaultRolePermissions = (role) => {
    const pageActions = {
        branch_manager: {
            dashboard: ["view"],
            branches: ["view", "add", "edit"],
            medicines: ["view", "add", "edit"],
            suppliers: ["view", "add", "edit"],
            grn: ["view", "add", "edit"],
            transfers: ["view", "add", "edit"],
            sales: ["view"],
            pos: ["view", "add"],
            "my-branch-stock": ["view"],
            "branch-cashiers": ["view"],
            profile: ["view", "edit"],
            notifications: ["view"]
        },

        cashier: {
            dashboard: ["view"],
            medicines: ["view"],
            pos: ["view", "add"],
            "my-branch-stock": ["view"],
            "branch-cashiers": ["view"],
            profile: ["view", "edit"],
            notifications: ["view"]
        }
    };

    const rolePermissions = pageActions[role] || {};

    return Object.entries(rolePermissions).map(([page, allowedActions]) => ({
        page,
        actions: {
            add: allowedActions.includes("add"),
            edit: allowedActions.includes("edit"),
            delete: false,
            view: allowedActions.includes("view"),
            print: false,
            others: false
        }
    }));
};


const bulkAssignPermissionsByRole = async (req, res) => {
    try {
        // Only admin can assign permissions to multiple users
        if (!req.user || req.user.role !== "admin") {
            return res.status(403).json({
                success: false,
                message: "Only administrators can assign bulk permissions"
            });
        }

        const { role } = req.body;

        if (!["branch_manager", "cashier"].includes(role)) {
            return res.status(400).json({
                success: false,
                message: "Select a valid role"
            });
        }

        const permissions = getDefaultRolePermissions(role);

       const result = await User.updateMany(
    {
        role,
        $or: [
            { permissions: { $exists: false } },
            { permissions: { $size: 0 } }
        ]
    },
    {
        $set: { permissions }
    }
);

        return res.status(200).json({
            success: true,
            message: `Permissions assigned to ${result.modifiedCount} ${role} users successfully`,
            role,
            matchedCount: result.matchedCount,
            updatedCount: result.modifiedCount,
            permissions
        });

    } catch (error) {
        console.error("Bulk permission assignment error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to assign bulk permissions",
            error: error.message
        });
    }
};

const getMyBranchCashiers = async (req, res) => {
    try {
        if (req.user.role !== "branch_manager") {
            return res.status(403).json({
                success: false,
                message: "Only branch managers can access this resource"
            });
        }

        if (!req.user.branch) {
            return res.status(400).json({
                success: false,
                message: "No branch is assigned to this manager"
            });
        }

        const cashiers = await User.find({
            role: "cashier",
            branch: req.user.branch
        })
            .select("fullName email phone role branch isActive createdAt")
            .populate("branch", "branchName branchCode")
            .sort({ fullName: 1 });

        res.status(200).json({
            success: true,
            count: cashiers.length,
            activeCount: cashiers.filter(user => user.isActive).length,
            cashiers
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve branch cashiers",
            error: error.message
        });
    }
};




module.exports = {
    createUser,
    bulkImportUsers,
    getAllUsers,
    getUserById,
    updateUser,
    deactivateUser,
    getMyProfile,
    updateMyProfile,
    changeMyPassword,
    getUserPermissions,
    updateUserPermissions,
    bulkAssignPermissionsByRole,
    getMyBranchCashiers
};