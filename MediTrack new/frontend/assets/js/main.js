
const API_URL = "http://localhost:5000/api";
const SIDEBAR_SCROLL_KEY = "meditrackSidebarScroll";

document.addEventListener("DOMContentLoaded", async () => {
    const token = localStorage.getItem("meditrackToken");
    const userData = localStorage.getItem("meditrackUser");

    if (!token || !userData) {
        window.location.href = "login.html";
        return;
    }

    let user;

    try {
        user = JSON.parse(userData);

        const validRoles = ["admin", "branch_manager", "cashier"];

        if (!user || !validRoles.includes(user.role)) {
            throw new Error("Invalid user role");
        }

        const profileResponse = await fetch(`${API_URL}/users/me/profile`, {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        const profileData = await profileResponse.json();

        if (!profileResponse.ok || !profileData.success || !profileData.user) {
            throw new Error("Unable to load user permissions");
        }

        user = profileData.user;

        if (!validRoles.includes(user.role)) {
            throw new Error("Invalid user role");
        }

        user.permissions = Array.isArray(user.permissions)
            ? user.permissions
            : [];

        localStorage.setItem("meditrackUser", JSON.stringify(user));

    } catch (error) {
        console.error("Authentication error:", error);

        localStorage.removeItem("meditrackToken");
        localStorage.removeItem("meditrackUser");

        window.location.href = "login.html";
        return;
    }

    // POS is a standalone full-screen page.
    // It does not use the dashboard sidebar, navbar or footer components.
    if (getCurrentPage() === "pos") {
        document.body.classList.add("pos-fullscreen-mode");
        return;
    }

    const sidebarContainer = document.getElementById("sidebarContainer");
    const navbarContainer = document.getElementById("navbarContainer");
    const footerContainer = document.getElementById("footerContainer");

    try {
        if (!sidebarContainer || !navbarContainer) {
            throw new Error(
                "Sidebar or navbar container is missing from the page."
            );
        }

        const [sidebarResponse, navbarResponse] = await Promise.all([
            fetch("components/sidebar.html"),
            fetch("components/navbar.html")
        ]);

        if (!sidebarResponse.ok) {
            throw new Error("Unable to load components/sidebar.html");
        }

        if (!navbarResponse.ok) {
            throw new Error("Unable to load components/navbar.html");
        }

        const sidebarHTML = await sidebarResponse.text();
        const navbarHTML = await navbarResponse.text();

        sidebarContainer.innerHTML = sidebarHTML;
        navbarContainer.innerHTML = navbarHTML;

        if (footerContainer) {
            try {
                const footerResponse = await fetch("components/footer.html");

                if (footerResponse.ok) {
                    footerContainer.innerHTML = await footerResponse.text();
                }
            } catch (footerError) {
                console.warn("Footer loading skipped:", footerError);
            }
        }

        const hasPageAccess = setupRoleBasedMenu(user);

        setupUserInformation(user);
        setupActiveMenu();
        setupSidebarScrollPosition();
        restoreSidebarScrollPosition();
        setupSidebarToggle();
        setupLogout();
        setupPageHeading();

        if (!hasPageAccess) {
            handlePageAccessDenied();
        }

    } catch (error) {
        console.error("Layout loading error:", error);

        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: "error",
                title: "Layout Error",
                text: "Unable to load MediTrack layout components. Please check the component files and refresh the page.",
                confirmButtonColor: "#142B46"
            });
        } else {
            alert("Unable to load MediTrack layout components. Please refresh the page.");
        }
    }
});


function setupRoleBasedMenu(user) {
    const currentRole = user.role;
    const permissions = user.permissions || [];

    document.querySelectorAll(".sidebar-link[data-page]").forEach(link => {
        const page = link.dataset.page;

        const allowedRoles = (link.dataset.roles || "")
            .split(",")
            .map(role => role.trim())
            .filter(Boolean);

        if (page === "branch-cashiers") {
            const permission = permissions.find(item => item.page === page);
            const hasViewPermission = permission?.actions?.view === true;

            link.style.display =
                currentRole === "branch_manager" && hasViewPermission
                    ? ""
                    : "none";

            return;
        }

        if (allowedRoles.length === 1 && allowedRoles[0] === "admin") {
            link.style.display = currentRole === "admin" ? "" : "none";
            return;
        }

        if (currentRole === "admin") {
            link.style.display = "";
            return;
        }

        const permission = permissions.find(item => item.page === page);
        const hasViewPermission = permission?.actions?.view === true;

        const roleAllowed = allowedRoles.length === 0 ||
            allowedRoles.includes(currentRole);

        link.style.display = hasViewPermission && roleAllowed ? "" : "none";
    });

    document.querySelectorAll(".menu-label").forEach(label => {
        let nextElement = label.nextElementSibling;
        let hasVisibleLink = false;

        while (nextElement && !nextElement.classList.contains("menu-label")) {
            if (
                nextElement.classList.contains("sidebar-link") &&
                nextElement.style.display !== "none"
            ) {
                hasVisibleLink = true;
                break;
            }

            nextElement = nextElement.nextElementSibling;
        }

        label.style.display = hasVisibleLink ? "" : "none";
    });

    const currentPage = getCurrentPage();

    const currentPageLink = document.querySelector(
        `.sidebar-link[data-page="${currentPage}"]`
    );

    if (currentPageLink && currentPageLink.style.display === "none") {
        return false;
    }

    return true;
}


function handlePageAccessDenied() {
    const firstAllowedLink = Array.from(
        document.querySelectorAll(".sidebar-link[data-page]")
    ).find(link => link.style.display !== "none");

    if (firstAllowedLink) {
        window.location.replace(firstAllowedLink.getAttribute("href"));
        return;
    }

    const mainContent = document.querySelector(".main-content");

    if (mainContent) {
        mainContent.innerHTML = `
            <div style="
                margin: 40px auto;
                max-width: 600px;
                padding: 35px;
                background: #ffffff;
                border-radius: 12px;
                text-align: center;
                box-shadow: 0 3px 15px rgba(0,0,0,0.06);
            ">
                <i class="fa-solid fa-lock"
                   style="font-size: 45px; color: #dc3545; margin-bottom: 18px;">
                </i>

                <h4 style="color: #142B46;">Access Restricted</h4>

                <p style="color: #8493A4; margin-top: 10px;">
                    You do not have permission to access any pages.
                    Please contact your administrator.
                </p>
            </div>
        `;
    }
}


function getCurrentPage() {
    return window.location.pathname
        .split("/")
        .pop()
        .replace(".html", "");
}


function setupUserInformation(user) {
    const roleNames = {
        admin: "Administrator",
        branch_manager: "Branch Manager",
        cashier: "Cashier"
    };

    const roleShortNames = {
        admin: "AD",
        branch_manager: "BM",
        cashier: "CA"
    };

    const fullName = user.fullName || user.name || "User";
    const roleName = roleNames[user.role] || "User";

    const initials = fullName
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map(word => word.charAt(0).toUpperCase())
        .join("");

    const avatarText = initials || roleShortNames[user.role] || "U";

    const avatarElements = [
        document.getElementById("navbarAvatar"),
        document.getElementById("userAvatar")
    ];

    const nameElements = [
        document.getElementById("navbarUserName"),
        document.getElementById("userName")
    ];

    const roleElements = [
        document.getElementById("navbarUserRole"),
        document.getElementById("userRole")
    ];

    avatarElements.forEach(element => {
        if (element) element.textContent = avatarText;
    });

    nameElements.forEach(element => {
        if (element) element.textContent = fullName;
    });

    roleElements.forEach(element => {
        if (element) element.textContent = roleName;
    });
}


function setupActiveMenu() {
    const currentPage = window.location.pathname
        .split("/")
        .pop();

    document.querySelectorAll(".sidebar-link[data-page]").forEach(link => {
        link.classList.remove("active");

        if (link.getAttribute("href") === currentPage) {
            link.classList.add("active");
        }
    });
}


function setupSidebarScrollPosition() {
    const sidebarMenu = document.querySelector(".sidebar-menu");

    if (!sidebarMenu) return;

    const saveScrollPosition = () => {
        sessionStorage.setItem(
            SIDEBAR_SCROLL_KEY,
            sidebarMenu.scrollTop
        );
    };

    sidebarMenu.addEventListener("scroll", saveScrollPosition, {
        passive: true
    });

    document.querySelectorAll(".sidebar-link").forEach(link => {
        link.addEventListener("click", saveScrollPosition);
    });

    window.addEventListener("beforeunload", saveScrollPosition);
}


function restoreSidebarScrollPosition() {
    const sidebarMenu = document.querySelector(".sidebar-menu");

    if (!sidebarMenu) return;

    const savedPosition = sessionStorage.getItem(SIDEBAR_SCROLL_KEY);

    if (savedPosition === null) {
        sidebarMenu.scrollTop = 0;
        return;
    }

    requestAnimationFrame(() => {
        sidebarMenu.scrollTop = Number(savedPosition);
    });
}


function setupSidebarToggle() {
    const sidebar = document.querySelector(".sidebar");
    const toggleButton = document.getElementById("sidebarToggle");
    const overlay = document.getElementById("sidebarOverlay");

    if (!sidebar || !toggleButton) return;

    toggleButton.addEventListener("click", () => {
        sidebar.classList.toggle("show");

        if (overlay) {
            overlay.classList.toggle("show");
        }
    });

    if (overlay) {
        overlay.addEventListener("click", () => {
            sidebar.classList.remove("show");
            overlay.classList.remove("show");
        });
    }
}


function setupLogout() {
    const logoutButton = document.getElementById("logoutBtn");

    if (!logoutButton) return;

    logoutButton.addEventListener("click", async event => {
        event.preventDefault();

        const result = await Swal.fire({
            title: "Logout?",
            text: "Are you sure you want to logout?",
            icon: "question",
            showCancelButton: true,
            confirmButtonColor: "#142B46",
            cancelButtonColor: "#8493A4",
            confirmButtonText: "Yes, Logout",
            cancelButtonText: "Cancel"
        });

        if (result.isConfirmed) {
            localStorage.removeItem("meditrackToken");
            localStorage.removeItem("meditrackUser");
            sessionStorage.removeItem(SIDEBAR_SCROLL_KEY);

            window.location.href = "login.html";
        }
    });
}


function setupPageHeading() {
    const pageDetails = {
        dashboard: [
            "Dashboard",
            "Overview of your pharmacy management system"
        ],
        users: [
            "User Management",
            "Manage system users and staff accounts"
        ],
        branches: [
            "Branches",
            "Manage pharmacy branches"
        ],
        "branch-inventory": [
            "Branch Inventory",
            "Monitor medicine stock and expiry information across branches"
        ],
        "access-privileges": [
            "Access Privileges",
            "Manage individual user access and permissions"
        ],
        medicines: [
            "Medicines",
            "Manage your medicine inventory"
        ],
        suppliers: [
            "Suppliers",
            "Manage medicine suppliers"
        ],
        "purchase-orders": [
            "Purchase Orders",
            "Manage medicine purchase orders"
        ],
        grn: [
            "Goods Received",
            "Manage received goods and stock batches"
        ],
        "stock-ledger": [
            "Stock Ledger",
            "Track all inventory movements"
        ],
        customers: [
            "Customers",
            "Manage customer profiles, purchase history and loyalty points"
        ],
        "stock-batches": [
            "Stock Batches",
            "Manage medicine stock batches and expiry dates"
        ],
        transfers: [
            "Stock Transfers",
            "Manage stock transfers between branches"
        ],
        sales: [
            "Sales & POS",
            "Manage pharmacy sales and payments"
        ],
        pos: [
            "Point of Sale",
            "Process customer sales for your branch"
        ],
        "cashier-sales": [
            "My Sales",
            "View sales transactions from your branch"
        ],
        "my-branch-stock": [
            "My Branch Stock",
            "View available medicine stock in your branch"
        ],
        "branch-cashiers": [
            "My Branch Cashiers",
            "View cashier accounts assigned to your branch"
        ],
        profile: [
            "My Profile",
            "View and manage your profile information"
        ],
        notifications: [
            "Notifications",
            "View system alerts and notifications"
        ],
        reports: [
            "Reports",
            "View pharmacy financial and operational reports"
        ],
        expenses: [
            "Expenses",
            "Manage pharmacy expenses and branch operating costs"
        ]
    };

    const currentPage = getCurrentPage();
    const details = pageDetails[currentPage];

    if (!details) return;

    const pageTitle = document.getElementById("pageTitle");
    const pageSubtitle = document.getElementById("pageSubtitle");

    if (pageTitle) pageTitle.textContent = details[0];
    if (pageSubtitle) pageSubtitle.textContent = details[1];
}
