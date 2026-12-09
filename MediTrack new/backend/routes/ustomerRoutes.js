
const express = require("express");
const router = express.Router();

const {
    createCustomer,
    getAllCustomers,
    getCustomerById,
    getCustomerByPhone,
    updateCustomer,
    deleteCustomer,
    getLoyaltyCustomers
} = require("../controllers/customerController");

const {
    protect,
    authorize
} = require("../middleware/authMiddleware");

router.use(protect);
router.use(authorize("admin", "branch_manager", "cashier"));

router.get("/loyalty", getLoyaltyCustomers);
router.get("/phone/:phone", getCustomerByPhone);
router.get("/", getAllCustomers);
router.get("/:id", getCustomerById);

router.post("/", createCustomer);

router.put("/:id", authorize("admin", "branch_manager"), updateCustomer);

router.delete("/:id", authorize("admin", "branch_manager"), deleteCustomer);

module.exports = router;
