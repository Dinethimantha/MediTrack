
require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const connectDB = require("../config/db");
const User = require("../models/User");

const createAdmin = async () => {
    try {
        const {
            ADMIN_NAME,
            ADMIN_EMAIL,
            ADMIN_PASSWORD,
            ADMIN_PHONE
        } = process.env;

        if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_PHONE) {
            throw new Error("Please provide all admin details in the environment variables");
        }

        if (ADMIN_PASSWORD.length < 6) {
            throw new Error("Admin password must contain at least 6 characters");
        }

        const existingAdmin = await User.findOne({
            role: "admin"
        });

        if (existingAdmin) {
            console.log("An admin account already exists.");
            return;
        }

        const existingUser = await User.findOne({
            email: ADMIN_EMAIL.toLowerCase()
        });

        if (existingUser) {
            throw new Error("This email is already registered");
        }

        const hashedPassword = await bcrypt.hash(ADMIN_PASSWORD, 10);

        const admin = await User.create({
            fullName: ADMIN_NAME,
            email: ADMIN_EMAIL,
            password: hashedPassword,
            phone: ADMIN_PHONE,
            role: "admin",
            branch: null
        });

        console.log("Admin account created successfully!");
        console.log("Admin Email:", admin.email);

    } catch (error) {
        console.error("Admin creation failed:", error.message);
        process.exitCode = 1;

    } finally {
        await mongoose.connection.close();
    }
};

const start = async () => {
    try {
        await connectDB();
        await createAdmin();
    } catch (error) {
        console.error("Database connection failed:", error.message);
        await mongoose.connection.close();
        process.exitCode = 1;
    }
};

start();
