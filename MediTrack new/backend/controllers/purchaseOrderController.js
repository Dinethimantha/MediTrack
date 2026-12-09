
const mongoose = require("mongoose");
const PurchaseOrder = require("../models/PurchaseOrder");
const Branch = require("../models/Branch");
const Supplier = require("../models/Supplier");
const Medicine = require("../models/Medicine");

const generatePONumber = async () => {
    const date = new Date();
    const datePart = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
    ].join("");

    const prefix = `PO-${datePart}`;

    const lastOrder = await PurchaseOrder.findOne({
        poNumber: new RegExp(`^${prefix}-`)
    }).sort({ poNumber: -1 });

    let nextNumber = 1;

    if (lastOrder) {
        const lastNumber = Number(lastOrder.poNumber.split("-").pop());
        nextNumber = lastNumber + 1;
    }

    return `${prefix}-${String(nextNumber).padStart(4, "0")}`;
};

const validateOrderItems = async (items) => {
    if (!Array.isArray(items) || items.length === 0) {
        return {
            valid: false,
            message: "Purchase order must contain at least one item"
        };
    }

    let totalAmount = 0;
    const processedItems = [];

    for (const item of items) {
        if (
            !mongoose.isValidObjectId(item.medicine) ||
            !Number.isInteger(Number(item.quantity)) ||
            Number(item.quantity) < 1
        ) {
            return {
                valid: false,
                message: "Invalid medicine or quantity"
            };
        }

        const medicine = await Medicine.findOne({
            _id: item.medicine,
            isActive: true
        });

        if (!medicine) {
            return {
                valid: false,
                message: `Active medicine not found: ${item.medicine}`
            };
        }

        const quantity = Number(item.quantity);
        const unitCost = Number(medicine.unitCost || 0);

        if (!Number.isFinite(unitCost) || unitCost < 0) {
            return {
                valid: false,
                message: `Invalid unit cost for ${medicine.medicineName}`
            };
        }

        const itemTotal = quantity * unitCost;

        totalAmount += itemTotal;

        processedItems.push({
            medicine: medicine._id,
            quantity,
            unitCost,
            receivedQuantity: 0,
            totalCost: itemTotal
        });
    }

    return {
        valid: true,
        items: processedItems,
        totalAmount
    };
};

const createPurchaseOrder = async (req, res) => {
    try {
        const {
            branch,
            supplier,
            items,
            expectedDeliveryDate,
            notes
        } = req.body;

        if (!branch || !supplier || !expectedDeliveryDate) {
            return res.status(400).json({
                success: false,
                message: "Please provide branch, supplier and expected delivery date"
            });
        }

        if (
            !mongoose.isValidObjectId(branch) ||
            !mongoose.isValidObjectId(supplier)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid branch or supplier ID"
            });
        }

        const deliveryDate = new Date(expectedDeliveryDate);

        if (Number.isNaN(deliveryDate.getTime())) {
            return res.status(400).json({
                success: false,
                message: "Invalid expected delivery date"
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

        const supplierExists = await Supplier.findOne({
            _id: supplier,
            isActive: true
        });

        if (!supplierExists) {
            return res.status(404).json({
                success: false,
                message: "Active supplier not found"
            });
        }

        const validated = await validateOrderItems(items);

        if (!validated.valid) {
            return res.status(400).json({
                success: false,
                message: validated.message
            });
        }

        const poNumber = await generatePONumber();

        const initialStatus = req.user.role === "admin"
            ? "approved"
            : "pending";

        const purchaseOrder = await PurchaseOrder.create({
            poNumber,
            branch,
            supplier,
            items: validated.items,
            expectedDeliveryDate: deliveryDate,
            totalAmount: validated.totalAmount,
            notes,
            createdBy: req.user._id,
            status: initialStatus
        });

        const populatedOrder = await PurchaseOrder.findById(purchaseOrder._id)
            .populate("branch", "branchName branchCode")
            .populate("supplier", "supplierName supplierCode")
            .populate(
                "items.medicine",
                "medicineName medicineCode sellingPrice unitCost"
            )
            .populate("createdBy", "fullName email");


        res.status(201).json({
            success: true,
            message: req.user.role === "admin"
                ? "Purchase order created and automatically approved"
                : "Purchase order created and submitted for admin approval",
            purchaseOrder: populatedOrder
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to create purchase order",
            error: error.message
        });
    }
};

const getAllPurchaseOrders = async (req, res) => {
    try {
        const {
            search,
            status,
            branch,
            supplier,
            startDate,
            endDate
        } = req.query;

        const filter = {};

        if (search) {
            const searchRegex = new RegExp(
                search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                "i"
            );

            filter.poNumber = searchRegex;
        }

        if (status) {
            const allowedStatuses = [
                "draft",
                "pending",
                "approved",
                "ordered",
                "partially_received",
                "received",
                "cancelled"
            ];

            if (!allowedStatuses.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid purchase order status"
                });
            }

            filter.status = status;
        }

        if (branch) {
            if (!mongoose.isValidObjectId(branch)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid branch ID"
                });
            }

            filter.branch = branch;
        }

        if (supplier) {
            if (!mongoose.isValidObjectId(supplier)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid supplier ID"
                });
            }

            filter.supplier = supplier;
        }

        if (startDate || endDate) {
            filter.orderDate = {};

            if (startDate) {
                const start = new Date(startDate);

                if (Number.isNaN(start.getTime())) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid start date"
                    });
                }

                filter.orderDate.$gte = start;
            }

            if (endDate) {
                const end = new Date(endDate);

                if (Number.isNaN(end.getTime())) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid end date"
                    });
                }

                end.setHours(23, 59, 59, 999);
                filter.orderDate.$lte = end;
            }
        }

        const purchaseOrders = await PurchaseOrder.find(filter)
            .populate("branch", "branchName branchCode")
            .populate("supplier", "supplierName supplierCode")
            .populate("items.medicine", "medicineName medicineCode")
            .populate("createdBy", "fullName email")
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            count: purchaseOrders.length,
            purchaseOrders
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve purchase orders",
            error: error.message
        });
    }
};

const getPurchaseOrderById = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid purchase order ID"
            });
        }

        const purchaseOrder = await PurchaseOrder.findById(req.params.id)
            .populate("branch", "branchName branchCode")
            .populate("supplier", "supplierName supplierCode")
            .populate(
                "items.medicine",
                "medicineName medicineCode sellingPrice unitCost"
            )
            .populate("createdBy", "fullName email");

        if (!purchaseOrder) {
            return res.status(404).json({
                success: false,
                message: "Purchase order not found"
            });
        }

        res.status(200).json({
            success: true,
            purchaseOrder
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to retrieve purchase order",
            error: error.message
        });
    }
};

const updatePurchaseOrder = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid purchase order ID"
            });
        }

        const purchaseOrder = await PurchaseOrder.findById(req.params.id);

        if (!purchaseOrder) {
            return res.status(404).json({
                success: false,
                message: "Purchase order not found"
            });
        }

        if (purchaseOrder.status !== "draft") {
            return res.status(400).json({
                success: false,
                message: "Only draft purchase orders can be updated"
            });
        }

        const {
            branch,
            supplier,
            items,
            expectedDeliveryDate,
            notes
        } = req.body;

        if (branch !== undefined) {
            if (!mongoose.isValidObjectId(branch)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid branch ID"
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

            purchaseOrder.branch = branch;
        }

        if (supplier !== undefined) {
            if (!mongoose.isValidObjectId(supplier)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid supplier ID"
                });
            }

            const supplierExists = await Supplier.findOne({
                _id: supplier,
                isActive: true
            });

            if (!supplierExists) {
                return res.status(404).json({
                    success: false,
                    message: "Active supplier not found"
                });
            }

            purchaseOrder.supplier = supplier;
        }

        if (items !== undefined) {
            const validated = await validateOrderItems(items);

            if (!validated.valid) {
                return res.status(400).json({
                    success: false,
                    message: validated.message
                });
            }

            purchaseOrder.items = validated.items;
            purchaseOrder.totalAmount = validated.totalAmount;
        }

        if (expectedDeliveryDate !== undefined) {
            const deliveryDate = new Date(expectedDeliveryDate);

            if (Number.isNaN(deliveryDate.getTime())) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid expected delivery date"
                });
            }

            purchaseOrder.expectedDeliveryDate = deliveryDate;
        }

        if (notes !== undefined) {
            purchaseOrder.notes = notes;
        }

        await purchaseOrder.save();

        const updatedOrder = await PurchaseOrder.findById(purchaseOrder._id)
            .populate("branch", "branchName branchCode")
            .populate("supplier", "supplierName supplierCode")
            .populate(
                "items.medicine",
                "medicineName medicineCode sellingPrice unitCost"
            )
            .populate("createdBy", "fullName email");

        res.status(200).json({
            success: true,
            message: "Purchase order updated successfully",
            purchaseOrder: updatedOrder
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to update purchase order",
            error: error.message
        });
    }
};

const approvePurchaseOrder = async (req, res) => {
    try {
        const purchaseOrder = await PurchaseOrder.findById(req.params.id);

        if (!purchaseOrder) {
            return res.status(404).json({
                success: false,
                message: "Purchase order not found"
            });
        }

        if (!["draft", "pending"].includes(purchaseOrder.status)) {
            return res.status(400).json({
                success: false,
                message: "This purchase order cannot be approved"
            });
        }

        purchaseOrder.status = "approved";
        await purchaseOrder.save();

        res.status(200).json({
            success: true,
            message: "Purchase order approved successfully",
            purchaseOrder
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to approve purchase order",
            error: error.message
        });
    }
};

const placePurchaseOrder = async (req, res) => {
    try {
        const purchaseOrder = await PurchaseOrder.findById(req.params.id);

        if (!purchaseOrder) {
            return res.status(404).json({
                success: false,
                message: "Purchase order not found"
            });
        }

        if (purchaseOrder.status !== "approved") {
            return res.status(400).json({
                success: false,
                message: "Only approved purchase orders can be marked as ordered"
            });
        }

        purchaseOrder.status = "ordered";
        await purchaseOrder.save();

        res.status(200).json({
            success: true,
            message: "Purchase order marked as ordered",
            purchaseOrder
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to place purchase order",
            error: error.message
        });
    }
};

const updateReceivedQuantities = async (req, res) => {
    try {
        const { items } = req.body;

        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Please provide received item quantities"
            });
        }

        const purchaseOrder = await PurchaseOrder.findById(req.params.id);

        if (!purchaseOrder) {
            return res.status(404).json({
                success: false,
                message: "Purchase order not found"
            });
        }

        if (!["ordered", "partially_received"].includes(purchaseOrder.status)) {
            return res.status(400).json({
                success: false,
                message: "This purchase order is not ready for receiving"
            });
        }

        const updates = new Map();

        for (const item of items) {
            if (
                !mongoose.isValidObjectId(item.itemId) ||
                !Number.isInteger(Number(item.receivedQuantity)) ||
                Number(item.receivedQuantity) < 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid received quantity details"
                });
            }

            if (updates.has(item.itemId)) {
                return res.status(400).json({
                    success: false,
                    message: "Duplicate purchase order item supplied"
                });
            }

            updates.set(item.itemId, Number(item.receivedQuantity));
        }

        let hasReceivedItems = false;
        let allReceived = true;

        for (const orderItem of purchaseOrder.items) {
            if (updates.has(orderItem._id.toString())) {
                const receivedQuantity = updates.get(orderItem._id.toString());

                if (
                    receivedQuantity < orderItem.receivedQuantity ||
                    receivedQuantity > orderItem.quantity
                ) {
                    return res.status(400).json({
                        success: false,
                        message: "Received quantity must be between the current received quantity and ordered quantity"
                    });
                }

                orderItem.receivedQuantity = receivedQuantity;
            }

            if (orderItem.receivedQuantity > 0) {
                hasReceivedItems = true;
            }

            if (orderItem.receivedQuantity < orderItem.quantity) {
                allReceived = false;
            }
        }

        for (const itemId of updates.keys()) {
            const itemExists = purchaseOrder.items.some(
                item => item._id.toString() === itemId
            );

            if (!itemExists) {
                return res.status(404).json({
                    success: false,
                    message: "Purchase order item not found"
                });
            }
        }

        if (allReceived) {
            purchaseOrder.status = "received";
        } else if (hasReceivedItems) {
            purchaseOrder.status = "partially_received";
        }

        await purchaseOrder.save();

        res.status(200).json({
            success: true,
            message: "Received quantities updated successfully",
            purchaseOrder
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to update received quantities",
            error: error.message
        });
    }
};

const cancelPurchaseOrder = async (req, res) => {
    try {
        const purchaseOrder = await PurchaseOrder.findById(req.params.id);

        if (!purchaseOrder) {
            return res.status(404).json({
                success: false,
                message: "Purchase order not found"
            });
        }

        if (
            !["draft", "pending", "approved", "ordered"].includes(
                purchaseOrder.status
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "This purchase order cannot be cancelled"
            });
        }

        if (purchaseOrder.items.some(item => item.receivedQuantity > 0)) {
            return res.status(400).json({
                success: false,
                message: "Purchase order with received quantities cannot be cancelled"
            });
        }

        purchaseOrder.status = "cancelled";
        await purchaseOrder.save();

        res.status(200).json({
            success: true,
            message: "Purchase order cancelled successfully",
            purchaseOrder
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Failed to cancel purchase order",
            error: error.message
        });
    }
};

module.exports = {
    createPurchaseOrder,
    getAllPurchaseOrders,
    getPurchaseOrderById,
    updatePurchaseOrder,
    approvePurchaseOrder,
    placePurchaseOrder,
    updateReceivedQuantities,
    cancelPurchaseOrder
};
