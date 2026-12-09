
const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const { sendWelcomeEmail } = require("../services/emailService");

const getMembershipLevel = (totalSpent) => {
    if (totalSpent >= 100000) return "Platinum";
    if (totalSpent >= 50000) return "Gold";
    if (totalSpent >= 10000) return "Silver";
    return "Regular";
};

const createCustomer = async (req, res) => {
    try {
        const {
            customerName,
            phone,
            email,
            address,
            city,
            notes
        } = req.body;

        if (!customerName || !phone) {
            return res.status(400).json({
                success: false,
                message: "Customer name and phone number are required."
            });
        }

        const cleanPhone = String(phone).trim();
        const cleanEmail = String(email || "").trim().toLowerCase();

        const existingCustomer = await Customer.findOne({
            phone: cleanPhone
        });

        if (existingCustomer) {
            return res.status(409).json({
                success: false,
                message: "A customer with this phone number already exists.",
                customer: existingCustomer
            });
        }

        const customer = await Customer.create({
            customerName: customerName.trim(),
            phone: cleanPhone,
            email: cleanEmail,
            address: address || "",
            city: city || "",
            notes: notes || ""
        });

        let emailNotification = {
            sent: false,
            message: "Customer email was not provided."
        };

        if (customer.email) {
            const emailResult = await sendWelcomeEmail(customer);

            emailNotification = {
                sent: emailResult.success,
                message: emailResult.success
                    ? "Welcome email sent successfully."
                    : "Customer registered, but welcome email could not be sent."
            };
        }

        return res.status(201).json({
            success: true,
            message: "Customer created successfully.",
            customer,
            emailNotification
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "This phone number is already registered."
            });
        }

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getAllCustomers = async (req, res) => {
    try {
        const {
            search = "",
            membershipLevel,
            status,
            page = 1,
            limit = 10
        } = req.query;

        const filter = {};

        if (search.trim()) {
            const searchRegex = new RegExp(
                search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                "i"
            );

            filter.$or = [
                { customerName: searchRegex },
                { phone: searchRegex },
                { email: searchRegex },
                { city: searchRegex }
            ];
        }

        if (membershipLevel) {
            filter.membershipLevel = membershipLevel;
        }

        if (status === "active") {
            filter.isActive = true;
        } else if (status === "inactive") {
            filter.isActive = false;
        }

        const pageNumber = Math.max(parseInt(page, 10) || 1, 1);
        const limitNumber = Math.min(
            Math.max(parseInt(limit, 10) || 10, 1),
            100
        );

        const skip = (pageNumber - 1) * limitNumber;

        const [customers, total] = await Promise.all([
            Customer.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limitNumber),

            Customer.countDocuments(filter)
        ]);

        return res.status(200).json({
            success: true,
            count: customers.length,
            total,
            page: pageNumber,
            totalPages: Math.ceil(total / limitNumber),
            customers
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getCustomerById = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid customer ID."
            });
        }

        const customer = await Customer.findById(req.params.id);

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found."
            });
        }

        return res.status(200).json({
            success: true,
            customer
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getCustomerByPhone = async (req, res) => {
    try {
        const phone = String(req.params.phone || "").trim();

        if (!phone) {
            return res.status(400).json({
                success: false,
                message: "Phone number is required."
            });
        }

        const customer = await Customer.findOne({
            phone,
            isActive: true
        });

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found."
            });
        }

        return res.status(200).json({
            success: true,
            customer
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const updateCustomer = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid customer ID."
            });
        }

        const allowedFields = [
            "customerName",
            "phone",
            "email",
            "address",
            "city",
            "notes",
            "isActive"
        ];

        const updates = {};

        allowedFields.forEach((field) => {
            if (req.body[field] !== undefined) {
                updates[field] = req.body[field];
            }
        });

        if (updates.customerName !== undefined) {
            updates.customerName = String(updates.customerName).trim();

            if (!updates.customerName) {
                return res.status(400).json({
                    success: false,
                    message: "Customer name cannot be empty."
                });
            }
        }

        if (updates.phone !== undefined) {
            updates.phone = String(updates.phone).trim();

            if (!updates.phone) {
                return res.status(400).json({
                    success: false,
                    message: "Phone number cannot be empty."
                });
            }

            const existingCustomer = await Customer.findOne({
                phone: updates.phone,
                _id: { $ne: req.params.id }
            });

            if (existingCustomer) {
                return res.status(409).json({
                    success: false,
                    message: "This phone number is already used by another customer."
                });
            }
        }

        if (updates.email !== undefined) {
            updates.email = String(updates.email).trim().toLowerCase();
        }

        const customer = await Customer.findByIdAndUpdate(
            req.params.id,
            { $set: updates },
            {
                new: true,
                runValidators: true
            }
        );

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Customer updated successfully.",
            customer
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "This phone number is already registered."
            });
        }

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const deleteCustomer = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid customer ID."
            });
        }

        const customer = await Customer.findByIdAndUpdate(
            req.params.id,
            { $set: { isActive: false } },
            { new: true }
        );

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Customer deactivated successfully.",
            customer
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getLoyaltyCustomers = async (req, res) => {
    try {
        const {
            membershipLevel,
            limit = 10
        } = req.query;

        const filter = {
            isActive: true,
            totalPurchases: { $gt: 0 }
        };

        if (membershipLevel) {
            filter.membershipLevel = membershipLevel;
        }

        const limitNumber = Math.min(
            Math.max(parseInt(limit, 10) || 10, 1),
            100
        );

        const customers = await Customer.find(filter)
            .sort({
                totalSpent: -1,
                loyaltyPoints: -1
            })
            .limit(limitNumber);

        return res.status(200).json({
            success: true,
            count: customers.length,
            customers
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = {
    createCustomer,
    getAllCustomers,
    getCustomerById,
    getCustomerByPhone,
    updateCustomer,
    deleteCustomer,
    getLoyaltyCustomers
};
