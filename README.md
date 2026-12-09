 MediTrack – Pharmacy Management System

MediTrack is a comprehensive Pharmacy Management System designed to simplify and streamline pharmacy operations. It provides an integrated platform for managing sales, inventory, customers, suppliers, purchases, branches, expenses, and reports.

The system was collaboratively developed by Dineth Imantha and Tharushi Perera.

 Key Features

 Point of Sale (POS)
- User-friendly POS interface.
- Medicine search and barcode support.
- Shopping cart and real-time total calculation.
- Customer selection and registration.
- Customer loyalty points management.
- Discounts and multiple payment methods.
- Invoice generation and receipt printing.
- Sales history and sales return management.
- FEFO (First Expiry, First Out) stock handling.

 Inventory Management
- Medicine and category management.
- Batch-wise stock tracking.
- Expiry date monitoring.
- Branch-wise stock management.
- Automatic batch number suggestions.
- Stock availability monitoring.

 Purchase Management
- Purchase Order (PO) management.
- Supplier management.
- Goods Received Note (GRN) management.
- Purchase and received quantity tracking.
- Invoice OCR support for extracting purchase information.

 Customer Management
- Customer registration and profile management.
- Customer purchase history.
- Loyalty points tracking.
- Membership level management.
- Email notifications.

 Multi-Branch Management
- Multiple pharmacy branch management.
- Branch-wise inventory and sales.
- Branch-specific user access.
- Centralized administration.

 User & Role Management
- Admin management.
- Branch Manager management.
- Cashier management.
- Role-based access control.
- Permission-based module access.

 Financial Management
- Expense tracking.
- Sales and purchase monitoring.
- Profit-related reports.
- Payment method analysis.

 Reports & Analytics
- Daily and monthly sales reports.
- Payment method reports.
- Purchase reports.
- Expense reports.
- Branch performance reports.
- Loyalty customer reports.
- Fast-moving medicine reports.

Technology Stack

 Frontend
- HTML5
- CSS3
- JavaScript
- Bootstrap 5
- Font Awesome
- Chart.js
- SweetAlert2
- Tom Select

 Backend
- Node.js
- Express.js
- MongoDB
- Mongoose
- JSON Web Token (JWT)
- bcrypt
- Nodemailer
- Multer
- XLSX

 Installation & Setup

 Prerequisites
Make sure you have installed:

- Node.js
- npm
- MongoDB
- Visual Studio Code

 1. Clone the Repository

```bash
git clone https://github.com/Dinethimantha/MediTrack.git
```

 2. Navigate to the Project

```bash
cd MediTrack
```

 3. Install Backend Dependencies

```bash
cd backend
npm install
```

 4. Configure Environment Variables

Create a `.env` file inside the backend directory.

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_secret_key

EMAIL_USER=your_email@gmail.com
EMAIL_PASS=your_email_app_password
EMAIL_FROM=MediTrack Pharmacy
```

Replace the placeholder values with your own configuration.

**Important:** Never upload your `.env` file or expose database credentials, email passwords, or secret keys on GitHub.

 5. Start the Backend Server

```bash
npm run dev
```

The backend API runs at:

```text
http://localhost:5000/api
```

 6. Run the Frontend

Open the frontend folder using Visual Studio Code and launch the application with the Live Server extension.

Make sure the backend server and MongoDB are running before using the application.

 User Roles

| Role | Description |
|---|---|
| Admin | Manages the overall system, branches, users, and operations. |
| Branch Manager | Manages assigned branch operations and activities. |
| Cashier | Handles POS transactions and permitted operations. |

 Security Features

- JWT-based authentication.
- Password hashing using bcrypt.
- Role-based access control.
- Permission-based authorization.
- Protected API endpoints.
- Environment-based configuration.

 Project Goals

The main objective of MediTrack is to:

- Reduce manual pharmacy operations.
- Improve inventory accuracy.
- Simplify sales and purchasing processes.
- Monitor medicine batches and expiry dates.
- Improve customer management.
- Support multiple pharmacy branches.
- Provide useful reports for better decision-making.

 Contributors

This project was collaboratively designed and developed by:

1. Dineth Imantha

2. Tharushi Perera

Both contributors worked together on the design, development, and implementation of the MediTrack Pharmacy Management System.

 License

This project was developed for educational and practical software development purposes.



MediTrack – Smart Pharmacy Management Solution