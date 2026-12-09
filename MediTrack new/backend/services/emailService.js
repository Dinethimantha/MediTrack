
const nodemailer = require("nodemailer");

const emailTransporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

const escapeHtml = (value) => {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
};

const sendEmail = async ({ to, subject, html }) => {
    try {
        if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
            throw new Error("Email credentials are not configured.");
        }

        if (!to) {
            return {
                success: false,
                message: "Recipient email is missing."
            };
        }

        const result = await emailTransporter.sendMail({
            from: {
                name: process.env.EMAIL_FROM || "MediTrack Pharmacy",
                address: process.env.EMAIL_USER
            },
            to,
            subject,
            html
        });

        console.log("Email sent successfully:", result.messageId);

        return {
            success: true,
            messageId: result.messageId
        };
    } catch (error) {
        console.error("Email sending failed:", error.message);

        return {
            success: false,
            message: error.message
        };
    }
};

const sendWelcomeEmail = async (customer) => {
    if (!customer?.email) {
        return {
            success: false,
            message: "Customer email is unavailable."
        };
    }

    const customerName = escapeHtml(customer.customerName);

    return sendEmail({
        to: customer.email,
        subject: "Welcome to MediTrack Pharmacy!",
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 25px; color: #263445;">
                <div style="background: #142B46; padding: 25px; text-align: center; border-radius: 10px;">
                    <h1 style="color: #ffffff; margin: 0;">MediTrack Pharmacy</h1>
                </div>

                <div style="padding: 25px 5px;">
                    <h2>Hello ${customerName}!</h2>

                    <p>Thank you for registering with MediTrack Pharmacy.</p>

                    <p>Your customer account has been successfully created.</p>

                    <div style="background: #f0f8f7; padding: 18px; border-radius: 8px;">
                        <p><strong>Customer Name:</strong> ${customerName}</p>
                        <p><strong>Membership:</strong> ${escapeHtml(customer.membershipLevel || "Regular")}</p>
                        <p><strong>Loyalty Points:</strong> ${Number(customer.loyaltyPoints || 0)}</p>
                    </div>

                    <p>You can earn loyalty points with your purchases and enjoy the benefits of our loyalty programme.</p>

                    <p>Thank you for choosing MediTrack Pharmacy!</p>
                </div>

                <div style="border-top: 1px solid #eeeeee; padding-top: 15px; color: #777; font-size: 12px;">
                    This is an automatically generated email. Please do not reply.
                </div>
            </div>
        `
    });
};

const sendPurchaseReceiptEmail = async (sale, customer) => {
    if (!customer?.email) {
        return {
            success: false,
            message: "Customer email is unavailable."
        };
    }

    const items = (sale.items || []).map((item) => {
        const medicineName = escapeHtml(
            item.medicine?.medicineName || "Medicine"
        );

        return `
            <tr>
                <td style="padding: 10px; border-bottom: 1px solid #eeeeee;">
                    ${medicineName}
                </td>
                <td style="padding: 10px; border-bottom: 1px solid #eeeeee; text-align: center;">
                    ${Number(item.quantity || 0)}
                </td>
                <td style="padding: 10px; border-bottom: 1px solid #eeeeee; text-align: right;">
                    LKR ${Number(item.totalPrice || 0).toFixed(2)}
                </td>
            </tr>
        `;
    }).join("");

    const customerName = escapeHtml(customer.customerName);
    const invoiceNumber = escapeHtml(sale.invoiceNumber);
    const earnedPoints = Math.floor(Number(sale.totalAmount || 0) / 100);

    return sendEmail({
        to: customer.email,
        subject: `MediTrack Purchase Receipt - ${invoiceNumber}`,
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 650px; margin: auto; padding: 25px; color: #263445;">
                <div style="background: #142B46; padding: 25px; text-align: center; border-radius: 10px;">
                    <h1 style="color: #ffffff; margin: 0;">MediTrack Pharmacy</h1>
                    <p style="color: #ffffff; margin-bottom: 0;">Purchase Receipt</p>
                </div>

                <div style="padding: 20px 5px;">
                    <h2>Hello ${customerName}!</h2>

                    <p>Thank you for shopping with MediTrack Pharmacy.</p>

                    <p><strong>Invoice Number:</strong> ${invoiceNumber}</p>
                    <p><strong>Purchase Date:</strong> ${new Date(sale.saleDate || Date.now()).toLocaleString("en-GB")}</p>

                    <h3>Purchased Items</h3>

                    <table style="width: 100%; border-collapse: collapse;">
                        <thead>
                            <tr style="background: #f0f3f6;">
                                <th style="padding: 10px; text-align: left;">Medicine</th>
                                <th style="padding: 10px;">Qty</th>
                                <th style="padding: 10px; text-align: right;">Total</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${items}
                        </tbody>
                    </table>

                    <div style="background: #f5f8fa; padding: 18px; margin-top: 20px; border-radius: 8px;">
                        <p>Subtotal: LKR ${Number(sale.subtotal || 0).toFixed(2)}</p>
                        <p>Discount: LKR ${Number(sale.discount || 0).toFixed(2)}</p>
                        <p>Tax: LKR ${Number(sale.tax || 0).toFixed(2)}</p>
                        <h3 style="color: #142B46;">Total: LKR ${Number(sale.totalAmount || 0).toFixed(2)}</h3>
                    </div>

                    <div style="background: #eaf8f5; padding: 18px; margin-top: 20px; border-radius: 8px;">
                        <h3 style="color: #087f70; margin-top: 0;">Your Loyalty Points</h3>

                        <p>Points earned from this purchase: <strong>${earnedPoints}</strong></p>

                        <p>Current points balance: <strong>${Number(customer.loyaltyPoints || 0)}</strong></p>

                        <p>Membership Level: <strong>${escapeHtml(customer.membershipLevel || "Regular")}</strong></p>
                    </div>

                    <p>Thank you for choosing MediTrack Pharmacy!</p>
                </div>

                <div style="border-top: 1px solid #eeeeee; padding-top: 15px; color: #777; font-size: 12px;">
                    This is an automatically generated purchase receipt.
                </div>
            </div>
        `
    });
};

module.exports = {
    sendEmail,
    sendWelcomeEmail,
    sendPurchaseReceiptEmail
};
