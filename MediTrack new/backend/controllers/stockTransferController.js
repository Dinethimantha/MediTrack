
const mongoose = require("mongoose");

const StockTransfer = require("../models/StockTransfer");
const StockBatch = require("../models/StockBatch");
const StockLedger = require("../models/StockLedger");
const Branch = require("../models/Branch");
const Notification = require("../models/Notification");

const transferStatuses = [
    "pending",
    "approved",
    "in_transit",
    "completed",
    "rejected",
    "cancelled"
];

const isAdmin = (req) => req.user.role === "admin";

const idOf = (value) => String(value?._id || value || "");

const hasBranchAccess = (req, branchId) => {
    if (isAdmin(req)) return true;

    return idOf(req.user.branch) === idOf(branchId);
};

const canAccessTransfer = (req, transfer) => {
    if (isAdmin(req)) return true;

    const userBranch = idOf(req.user.branch);

    return (
        idOf(transfer.fromBranch) === userBranch ||
        idOf(transfer.toBranch) === userBranch
    );
};

const createError = (statusCode, message) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

const sendError = (res, error, defaultStatus = 500) => {
    return res.status(error.statusCode || defaultStatus).json({
        success: false,
        message: error.message || "Something went wrong"
    });
};

const isValidId = (id) => mongoose.isValidObjectId(id);

const getToday = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
};

const isExpired = (expiryDate) => {
    return new Date(expiryDate) < getToday();
};

const sameDate = (first, second) => {
    if (!first || !second) {
        return !first && !second;
    }

    return new Date(first).getTime() === new Date(second).getTime();
};

const runTransaction = async (callback) => {
    const session = await mongoose.startSession();

    try {
        let result;

        await session.withTransaction(async () => {
            result = await callback(session);
        });

        return result;
    } finally {
        await session.endSession();
    }
};

const generateTransferNumber = async (session) => {
    const date = new Date();

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    const prefix = `TRF-${year}${month}${day}-`;

    const latestTransfer = await StockTransfer.findOne({
        transferNumber: {
            $regex: `^${prefix}`
        }
    })
        .sort({ transferNumber: -1 })
        .select("transferNumber")
        .session(session);

    let nextNumber = 1;

    if (latestTransfer) {
        const lastNumber = Number(
            latestTransfer.transferNumber.split("-").pop()
        );

        if (Number.isInteger(lastNumber)) {
            nextNumber = lastNumber + 1;
        }
    }

    return `${prefix}${String(nextNumber).padStart(4, "0")}`;
};

const createTransferNotification = async (
    transfer,
    title,
    message,
    branch,
    userId,
    session
) => {
    await Notification.create(
        [
            {
                title,
                message,
                type: "transfer",
                branch,
                recipient: null,
                referenceId: transfer._id,
                referenceModel: "StockTransfer",
                createdBy: userId
            }
        ],
        { session }
    );
};

const getTransferById = async (id, session) => {
    if (!isValidId(id)) {
        throw createError(400, "Invalid transfer ID");
    }

    const transfer = await StockTransfer.findById(id).session(session);

    if (!transfer) {
        throw createError(404, "Stock transfer not found");
    }

    return transfer;
};

const validateTransferItems = async (items, fromBranch, session) => {
    if (!Array.isArray(items) || items.length === 0) {
        throw createError(
            400,
            "Transfer must contain at least one item"
        );
    }

    if (items.length > 100) {
        throw createError(
            400,
            "A maximum of 100 items is allowed per transfer"
        );
    }

    const seenBatches = new Set();
const seenMedicines = new Set();
const transferItems = [];

    for (const item of items) {
        if (!item.medicine || !isValidId(item.medicine)) {
            throw createError(
                400,
                "A valid medicine ID is required for every item"
            );
        }

        if (!item.batch || !isValidId(item.batch)) {
            throw createError(
                400,
                "A valid stock batch is required for every item"
            );
        }
        const medicineId = String(item.medicine);

if (seenMedicines.has(medicineId)) {
    throw createError(
        400,
        "The same medicine cannot be added more than once in one transfer"
    );
}

seenMedicines.add(medicineId);

        const quantity = Number(item.quantity);

        if (!Number.isInteger(quantity) || quantity <= 0) {
            throw createError(
                400,
                "Transfer quantity must be a positive whole number"
            );
        }

        if (seenBatches.has(String(item.batch))) {
            throw createError(
                400,
                "Duplicate batches are not allowed in one transfer"
            );
        }

        seenBatches.add(String(item.batch));

        const batch = await StockBatch.findOne({
            _id: item.batch,
            branch: fromBranch
        })
            .populate("medicine", "medicineName isActive")
            .session(session);

        if (!batch) {
            throw createError(
                404,
                `Stock batch ${item.batch} was not found in the source branch`
            );
        }

        if (!batch.medicine) {
            throw createError(
                400,
                `Medicine linked to batch ${batch.batchNumber} was not found`
            );
        }

        if (idOf(batch.medicine) !== idOf(item.medicine)) {
            throw createError(
                400,
                `Stock batch ${batch.batchNumber} does not belong to the selected medicine`
            );
        }

        if (!batch.medicine.isActive) {
            throw createError(
                400,
                `Medicine in batch ${batch.batchNumber} is inactive`
            );
        }

        if (
            batch.status !== "available" ||
            isExpired(batch.expiryDate) ||
            batch.availableQuantity <= 0
        ) {
            throw createError(
                400,
                `Batch ${batch.batchNumber} is expired, blocked or unavailable`
            );
        }

        if (quantity > batch.availableQuantity) {
            throw createError(
                400,
                `Insufficient stock in batch ${batch.batchNumber}. Available: ${batch.availableQuantity}`
            );
        }

        transferItems.push({
            medicine: batch.medicine._id,
            batch: batch._id,
            batchNumber: batch.batchNumber,
            quantity,
            receivedQuantity: 0
        });
    }

    return transferItems;
};

const createStockTransfer = async (req, res) => {
    try {
        const {
            fromBranch,
            toBranch,
            items,
            notes
        } = req.body;

        if (!fromBranch || !toBranch) {
            throw createError(
                400,
                "Source branch and destination branch are required"
            );
        }

        if (!isValidId(fromBranch) || !isValidId(toBranch)) {
            throw createError(400, "Invalid branch ID");
        }

        if (String(fromBranch) === String(toBranch)) {
            throw createError(
                400,
                "Source and destination branches must be different"
            );
        }

        if (!hasBranchAccess(req, fromBranch)) {
            throw createError(
                403,
                "You can only request transfers from your assigned branch"
            );
        }

        if (notes !== undefined && typeof notes !== "string") {
            throw createError(400, "Notes must be a string");
        }

        const result = await runTransaction(async (session) => {
            const sourceBranch = await Branch.findOne({
                _id: fromBranch,
                isActive: true
            }).session(session);

            const destinationBranch = await Branch.findOne({
                _id: toBranch,
                isActive: true
            }).session(session);

            if (!sourceBranch || !destinationBranch) {
                throw createError(
                    400,
                    "Both branches must exist and be active"
                );
            }

            const transferItems = await validateTransferItems(
                items,
                fromBranch,
                session
            );

            const transferNumber = await generateTransferNumber(session);

            const adminCreated = isAdmin(req);

            const transfer = new StockTransfer({
                transferNumber,
                fromBranch,
                toBranch,
                items: transferItems,
                requestedBy: req.user._id,
                approvedBy: adminCreated ? req.user._id : undefined,
                notes: notes || "",
                status: adminCreated ? "approved" : "pending"
            });

            await transfer.save({ session });

            await createTransferNotification(
                transfer,
                adminCreated
                    ? "Stock Transfer Approved"
                    : "New Stock Transfer Request",
                adminCreated
                    ? `Transfer ${transferNumber} has been created and automatically approved by admin.`
                    : `Transfer ${transferNumber} has been requested from ${sourceBranch.branchName} to ${destinationBranch.branchName}.`,
                adminCreated ? fromBranch : toBranch,
                req.user._id,
                session
            );

            return transfer;
        });

        return res.status(201).json({
            success: true,
            message: isAdmin(req)
                ? "Stock transfer created and automatically approved"
                : "Stock transfer request created and submitted for admin approval",
            transfer: result
        });

    } catch (error) {
        return sendError(res, error);
    }
};

const getAllStockTransfers = async (req, res) => {
    try {
        const {
            status,
            fromBranch,
            toBranch,
            search,
            page = 1,
            limit = 10
        } = req.query;

        const filter = {};

        if (!isAdmin(req)) {
            filter.$or = [
                { fromBranch: req.user.branch },
                { toBranch: req.user.branch }
            ];
        }

        if (status) {
            if (!transferStatuses.includes(status)) {
                throw createError(400, "Invalid transfer status");
            }

            filter.status = status;
        }

        if (fromBranch) {
            if (!isValidId(fromBranch)) {
                throw createError(400, "Invalid source branch ID");
            }

            filter.fromBranch = fromBranch;
        }

        if (toBranch) {
            if (!isValidId(toBranch)) {
                throw createError(400, "Invalid destination branch ID");
            }

            filter.toBranch = toBranch;
        }

        if (search) {
            const escapedSearch = search.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            filter.transferNumber = {
                $regex: escapedSearch,
                $options: "i"
            };
        }

        const pageNumber = Math.max(1, Number(page) || 1);
        const limitNumber = Math.min(
            100,
            Math.max(1, Number(limit) || 10)
        );

        const [transfers, total] = await Promise.all([
            StockTransfer.find(filter)
                .populate("fromBranch", "branchName branchCode")
                .populate("toBranch", "branchName branchCode")
                .populate("items.medicine", "medicineName medicineCode")
                .populate("items.batch", "batchNumber expiryDate")
                .populate("requestedBy", "fullName email")
                .populate("approvedBy", "fullName")
                .populate("receivedBy", "fullName")
                .sort({ createdAt: -1 })
                .skip((pageNumber - 1) * limitNumber)
                .limit(limitNumber),

            StockTransfer.countDocuments(filter)
        ]);

        return res.status(200).json({
            success: true,
            total,
            page: pageNumber,
            pages: Math.ceil(total / limitNumber),
            count: transfers.length,
            transfers
        });

    } catch (error) {
        return sendError(res, error);
    }
};

const getStockTransferById = async (req, res) => {
    try {
        if (!isValidId(req.params.id)) {
            throw createError(400, "Invalid transfer ID");
        }

        const transfer = await StockTransfer.findById(req.params.id)
            .populate("fromBranch", "branchName branchCode")
            .populate("toBranch", "branchName branchCode")
            .populate("items.medicine", "medicineName medicineCode")
            .populate("items.batch", "batchNumber expiryDate availableQuantity")
            .populate("requestedBy", "fullName email")
            .populate("approvedBy", "fullName")
            .populate("receivedBy", "fullName");

        if (!transfer) {
            throw createError(404, "Stock transfer not found");
        }

        if (!canAccessTransfer(req, transfer)) {
            throw createError(
                403,
                "You do not have permission to view this transfer"
            );
        }

        return res.status(200).json({
            success: true,
            transfer
        });

    } catch (error) {
        return sendError(res, error);
    }
};

const approveStockTransfer = async (req, res) => {
    try {
        if (!isAdmin(req)) {
            throw createError(
                403,
                "Only admin can approve stock transfers"
            );
        }

        const transfer = await runTransaction(async (session) => {
            const existingTransfer = await getTransferById(
                req.params.id,
                session
            );

            if (existingTransfer.status !== "pending") {
                throw createError(
                    400,
                    "Only pending transfers can be approved"
                );
            }

            const updatedTransfer = await StockTransfer.findOneAndUpdate(
                {
                    _id: existingTransfer._id,
                    status: "pending"
                },
                {
                    $set: {
                        status: "approved",
                        approvedBy: req.user._id
                    }
                },
                {
                    new: true,
                    session
                }
            );

            if (!updatedTransfer) {
                throw createError(
                    409,
                    "Transfer status changed. Please refresh and try again"
                );
            }

            await createTransferNotification(
                updatedTransfer,
                "Stock Transfer Approved",
                `Transfer ${updatedTransfer.transferNumber} has been approved.`,
                updatedTransfer.fromBranch,
                req.user._id,
                session
            );

            return updatedTransfer;
        });

        return res.status(200).json({
            success: true,
            message: "Stock transfer approved successfully",
            transfer
        });

    } catch (error) {
        return sendError(res, error);
    }
};

const rejectStockTransfer = async (req, res) => {
    try {
        if (!isAdmin(req)) {
            throw createError(
                403,
                "Only admin can reject stock transfers"
            );
        }

        const transfer = await runTransaction(async (session) => {
            const existingTransfer = await getTransferById(
                req.params.id,
                session
            );

            if (existingTransfer.status !== "pending") {
                throw createError(
                    400,
                    "Only pending transfers can be rejected"
                );
            }

            const updatedTransfer = await StockTransfer.findOneAndUpdate(
                {
                    _id: existingTransfer._id,
                    status: "pending"
                },
                {
                    $set: {
                        status: "rejected",
                        approvedBy: req.user._id
                    }
                },
                {
                    new: true,
                    session
                }
            );

            if (!updatedTransfer) {
                throw createError(
                    409,
                    "Transfer status changed. Please refresh and try again"
                );
            }

            await createTransferNotification(
                updatedTransfer,
                "Stock Transfer Rejected",
                `Transfer ${updatedTransfer.transferNumber} has been rejected.`,
                updatedTransfer.fromBranch,
                req.user._id,
                session
            );

            return updatedTransfer;
        });

        return res.status(200).json({
            success: true,
            message: "Stock transfer rejected successfully",
            transfer
        });

    } catch (error) {
        return sendError(res, error);
    }
};

const dispatchStockTransfer = async (req, res) => {
    try {
        const transfer = await runTransaction(async (session) => {
            const existingTransfer = await getTransferById(
                req.params.id,
                session
            );

            if (
                !isAdmin(req) &&
                !hasBranchAccess(req, existingTransfer.fromBranch)
            ) {
                throw createError(
                    403,
                    "Only the source branch manager or admin can dispatch this transfer"
                );
            }

            if (existingTransfer.status !== "approved") {
                throw createError(
                    400,
                    "Only approved transfers can be dispatched"
                );
            }

            const updatedTransfer = await StockTransfer.findOneAndUpdate(
                {
                    _id: existingTransfer._id,
                    status: "approved"
                },
                {
                    $set: {
                        status: "in_transit"
                    }
                },
                {
                    new: true,
                    session
                }
            );

            if (!updatedTransfer) {
                throw createError(
                    409,
                    "Transfer status changed. Please refresh and try again"
                );
            }

            for (const item of updatedTransfer.items) {
                const batch = await StockBatch.findOneAndUpdate(
                    {
                        _id: item.batch,
                        branch: updatedTransfer.fromBranch,
                        medicine: item.medicine,
                        status: "available",
                        expiryDate: { $gte: getToday() },
                        availableQuantity: { $gte: item.quantity }
                    },
                    {
                        $inc: {
                            availableQuantity: -item.quantity
                        }
                    },
                    {
                        new: true,
                        session
                    }
                );

                if (!batch) {
                    throw createError(
                        400,
                        `Insufficient or unavailable stock for batch ${item.batchNumber}`
                    );
                }

                if (batch.availableQuantity === 0) {
                    batch.status = "depleted";
                    await batch.save({ session });
                }

                await StockLedger.create(
                    [
                        {
                            branch: updatedTransfer.fromBranch,
                            medicine: item.medicine,
                            batch: batch._id,
                            transactionType: "transfer_out",
                            referenceNumber: updatedTransfer.transferNumber,
                            referenceId: updatedTransfer._id,
                            quantityOut: item.quantity,
                            balanceAfter: batch.availableQuantity,
                            unitCost: batch.purchasePrice,
                            notes: `Stock dispatched to branch ${updatedTransfer.toBranch}`,
                            performedBy: req.user._id
                        }
                    ],
                    { session }
                );
            }

            await createTransferNotification(
                updatedTransfer,
                "Stock Transfer Dispatched",
                `Transfer ${updatedTransfer.transferNumber} is now in transit.`,
                updatedTransfer.toBranch,
                req.user._id,
                session
            );

            return updatedTransfer;
        });

        return res.status(200).json({
            success: true,
            message: "Stock transfer dispatched successfully",
            transfer
        });

    } catch (error) {
        return sendError(res, error, 400);
    }
};

const receiveStockTransfer = async (req, res) => {
    try {
        const transfer = await runTransaction(async (session) => {
            const existingTransfer = await getTransferById(
                req.params.id,
                session
            );

            if (
                !isAdmin(req) &&
                !hasBranchAccess(req, existingTransfer.toBranch)
            ) {
                throw createError(
                    403,
                    "Only the destination branch manager or admin can receive this transfer"
                );
            }

            if (existingTransfer.status !== "in_transit") {
                throw createError(
                    400,
                    "Only in-transit transfers can be received"
                );
            }

            const updatedTransfer = await StockTransfer.findOneAndUpdate(
                {
                    _id: existingTransfer._id,
                    status: "in_transit"
                },
                {
                    $inc: {
                        __v: 1
                    }
                },
                {
                    new: true,
                    session
                }
            );

            if (!updatedTransfer) {
                throw createError(
                    409,
                    "Transfer status changed. Please refresh and try again"
                );
            }

            const receivedItems = req.body?.items;

            if (
                receivedItems !== undefined &&
                (
                    !Array.isArray(receivedItems) ||
                    receivedItems.length === 0
                )
            ) {
                throw createError(
                    400,
                    "Received items must be a non-empty array"
                );
            }

            const itemsToReceive = receivedItems ||
                updatedTransfer.items
                    .filter(item => item.quantity > item.receivedQuantity)
                    .map(item => ({
                        itemId: item._id,
                        quantity: item.quantity - item.receivedQuantity
                    }));

            if (itemsToReceive.length === 0) {
                throw createError(
                    400,
                    "All transfer items have already been received"
                );
            }

            const seenItems = new Set();

            for (const receivedItem of itemsToReceive) {
                if (
                    !receivedItem.itemId ||
                    !isValidId(receivedItem.itemId)
                ) {
                    throw createError(
                        400,
                        "A valid transfer item ID is required"
                    );
                }

                const receivedQuantity = Number(receivedItem.quantity);

                if (
                    !Number.isInteger(receivedQuantity) ||
                    receivedQuantity <= 0
                ) {
                    throw createError(
                        400,
                        "Received quantity must be a positive whole number"
                    );
                }

                if (seenItems.has(String(receivedItem.itemId))) {
                    throw createError(
                        400,
                        "Duplicate transfer items are not allowed"
                    );
                }

                seenItems.add(String(receivedItem.itemId));

                const item = updatedTransfer.items.id(
                    receivedItem.itemId
                );

                if (!item) {
                    throw createError(
                        404,
                        "Transfer item not found"
                    );
                }

                const outstandingQuantity =
                    item.quantity - item.receivedQuantity;

                if (receivedQuantity > outstandingQuantity) {
                    throw createError(
                        400,
                        `Received quantity exceeds outstanding quantity for batch ${item.batchNumber}. Remaining: ${outstandingQuantity}`
                    );
                }

                const sourceBatch = await StockBatch.findOne({
                    _id: item.batch,
                    branch: updatedTransfer.fromBranch,
                    medicine: item.medicine
                }).session(session);

                if (!sourceBatch) {
                    throw createError(
                        404,
                        `Source batch ${item.batchNumber} could not be found`
                    );
                }

                if (
                    sourceBatch.status === "blocked" ||
                    isExpired(sourceBatch.expiryDate)
                ) {
                    throw createError(
                        400,
                        `Source batch ${item.batchNumber} is blocked or expired`
                    );
                }

                const today = getToday();

                let destinationBatch = await StockBatch.findOne({
                    branch: updatedTransfer.toBranch,
                    medicine: item.medicine,
                    batchNumber: item.batchNumber
                }).session(session);

                if (destinationBatch) {
                    const sameBatchDetails =
                        idOf(destinationBatch.supplier) ===
                            idOf(sourceBatch.supplier) &&
                        idOf(destinationBatch.grn) ===
                            idOf(sourceBatch.grn) &&
                        sameDate(
                            destinationBatch.manufacturingDate,
                            sourceBatch.manufacturingDate
                        ) &&
                        sameDate(
                            destinationBatch.expiryDate,
                            sourceBatch.expiryDate
                        ) &&
                        Number(destinationBatch.purchasePrice) ===
                            Number(sourceBatch.purchasePrice) &&
                        Number(destinationBatch.sellingPrice) ===
                            Number(sourceBatch.sellingPrice);

                    if (!sameBatchDetails) {
                        throw createError(
                            400,
                            `Batch number ${item.batchNumber} already exists at the destination with different batch details`
                        );
                    }

                    if (
                        destinationBatch.status === "blocked" ||
                        destinationBatch.status === "expired" ||
                        new Date(destinationBatch.expiryDate) < today
                    ) {
                        throw createError(
                            400,
                            `Destination batch ${item.batchNumber} is blocked or expired`
                        );
                    }

                    const receivedBatch = await StockBatch.findOneAndUpdate(
                        {
                            _id: destinationBatch._id,
                            status: {
                                $in: ["available", "depleted"]
                            },
                            expiryDate: { $gte: today }
                        },
                        {
                            $inc: {
                                availableQuantity: receivedQuantity,
                                receivedQuantity
                            },
                            $set: {
                                status: "available"
                            }
                        },
                        {
                            new: true,
                            session
                        }
                    );

                    if (!receivedBatch) {
                        throw createError(
                            400,
                            `Destination batch ${item.batchNumber} is unavailable`
                        );
                    }

                    destinationBatch = receivedBatch;

                } else {
                    const createdBatches = await StockBatch.create(
                        [
                            {
                                medicine: item.medicine,
                                branch: updatedTransfer.toBranch,
                                supplier: sourceBatch.supplier,
                                grn: sourceBatch.grn,
                                batchNumber: sourceBatch.batchNumber,
                                manufacturingDate: sourceBatch.manufacturingDate,
                                expiryDate: sourceBatch.expiryDate,
                                receivedQuantity,
                                availableQuantity: receivedQuantity,
                                freeQuantity: 0,
                                purchasePrice: sourceBatch.purchasePrice,
                                sellingPrice: sourceBatch.sellingPrice,
                                status: "available"
                            }
                        ],
                        { session }
                    );

                    destinationBatch = createdBatches[0];
                }

                item.receivedQuantity += receivedQuantity;

                await StockLedger.create(
                    [
                        {
                            branch: updatedTransfer.toBranch,
                            medicine: item.medicine,
                            batch: destinationBatch._id,
                            transactionType: "transfer_in",
                            referenceNumber: updatedTransfer.transferNumber,
                            referenceId: updatedTransfer._id,
                            quantityIn: receivedQuantity,
                            balanceAfter: destinationBatch.availableQuantity,
                            unitCost: destinationBatch.purchasePrice,
                            notes: `Stock received from branch ${updatedTransfer.fromBranch}`,
                            performedBy: req.user._id
                        }
                    ],
                    { session }
                );
            }

            const allItemsReceived = updatedTransfer.items.every(
                item => Number(item.receivedQuantity) === Number(item.quantity)
            );

            if (allItemsReceived) {
                updatedTransfer.status = "completed";
                updatedTransfer.receivedBy = req.user._id;
                updatedTransfer.receivedDate = new Date();
            }

            await updatedTransfer.save({ session });

            await createTransferNotification(
                updatedTransfer,
                allItemsReceived
                    ? "Stock Transfer Completed"
                    : "Partial Stock Transfer Received",
                allItemsReceived
                    ? `Transfer ${updatedTransfer.transferNumber} has been fully received.`
                    : `Some items from transfer ${updatedTransfer.transferNumber} have been received.`,
                updatedTransfer.fromBranch,
                req.user._id,
                session
            );

            return updatedTransfer;
        });

        return res.status(200).json({
            success: true,
            message: transfer.status === "completed"
                ? "Stock transfer received successfully"
                : "Partial stock transfer received successfully",
            transfer
        });

    } catch (error) {
        return sendError(res, error, 400);
    }
};

const cancelStockTransfer = async (req, res) => {
    try {
        const transfer = await runTransaction(async (session) => {
            const existingTransfer = await getTransferById(
                req.params.id,
                session
            );

            if (
                !isAdmin(req) &&
                !hasBranchAccess(req, existingTransfer.fromBranch)
            ) {
                throw createError(
                    403,
                    "Only the source branch manager or admin can cancel this transfer"
                );
            }

            if (
                !["pending", "approved"].includes(existingTransfer.status)
            ) {
                throw createError(
                    400,
                    "Only pending or approved transfers can be cancelled"
                );
            }

            const updatedTransfer = await StockTransfer.findOneAndUpdate(
                {
                    _id: existingTransfer._id,
                    status: {
                        $in: ["pending", "approved"]
                    }
                },
                {
                    $set: {
                        status: "cancelled"
                    }
                },
                {
                    new: true,
                    session
                }
            );

            if (!updatedTransfer) {
                throw createError(
                    409,
                    "Transfer status changed. Please refresh and try again"
                );
            }

            await createTransferNotification(
                updatedTransfer,
                "Stock Transfer Cancelled",
                `Transfer ${updatedTransfer.transferNumber} has been cancelled.`,
                updatedTransfer.toBranch,
                req.user._id,
                session
            );

            return updatedTransfer;
        });

        return res.status(200).json({
            success: true,
            message: "Stock transfer cancelled successfully",
            transfer
        });

    } catch (error) {
        return sendError(res, error);
    }
};

module.exports = {
    createStockTransfer,
    getAllStockTransfers,
    getStockTransferById,
    approveStockTransfer,
    rejectStockTransfer,
    dispatchStockTransfer,
    receiveStockTransfer,
    cancelStockTransfer
};
