
const PROFILE_API_URL = "http://localhost:5000/api/users";

let currentProfile = null;

document.addEventListener("DOMContentLoaded", () => {
    const token = localStorage.getItem("meditrackToken");

    if (!token) {
        window.location.href = "login.html";
        return;
    }

    document.getElementById("profileForm").addEventListener("submit", updateProfile);
    document.getElementById("passwordForm").addEventListener("submit", changePassword);

    loadMyProfile();
});

async function profileRequest(url, method = "GET", body = null) {
    const token = localStorage.getItem("meditrackToken");

    const options = {
        method,
        headers: {
            Authorization: `Bearer ${token}`
        }
    };

    if (body) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }

    const response = await fetch(url, options);
    const data = await response.json();

    if (!response.ok || !data.success) {
        throw new Error(data.message || "Request failed.");
    }

    return data;
}

async function loadMyProfile() {
    try {
        const data = await profileRequest(`${PROFILE_API_URL}/me/profile`);
        currentProfile = data.user;

        displayProfile(currentProfile);

    } catch (error) {
        console.error("Profile loading error:", error);

        Swal.fire({
            icon: "error",
            title: "Profile Loading Failed",
            text: error.message
        });
    }
}

function displayProfile(user) {
    const branchName = user.branch?.branchName || "Not assigned";
    const roleName = (user.role || "user").replaceAll("_", " ");

    document.getElementById("fullName").value = user.fullName || "";
    document.getElementById("email").value = user.email || "";
    document.getElementById("phone").value = user.phone || "";
    document.getElementById("role").value = roleName;

    document.getElementById("overviewName").textContent = user.fullName || "User";
    document.getElementById("overviewEmail").textContent = user.email || "N/A";
    document.getElementById("overviewRole").innerHTML =
        `<i class="fa-solid fa-user-tag"></i> ${escapeProfileHTML(roleName)}`;

    document.getElementById("overviewBranch").textContent = branchName;
    document.getElementById("overviewPhone").textContent = user.phone || "Not provided";
    document.getElementById("overviewCreated").textContent = user.createdAt
        ? new Date(user.createdAt).toLocaleDateString("en-GB")
        : "N/A";

    document.getElementById("profileAvatar").textContent =
        getInitials(user.fullName);
}

function getInitials(name) {
    return String(name || "U")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(part => part.charAt(0).toUpperCase())
        .join("");
}

function escapeProfileHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

async function updateProfile(event) {
    event.preventDefault();

    const fullName = document.getElementById("fullName").value.trim();
    const phone = document.getElementById("phone").value.trim();
    const saveButton = document.getElementById("saveProfileBtn");

    if (!fullName) {
        Swal.fire("Required", "Please enter your full name.", "warning");
        return;
    }

    saveButton.disabled = true;
    saveButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';

    try {
        const data = await profileRequest(
            `${PROFILE_API_URL}/me/profile`,
            "PUT",
            { fullName, phone }
        );

        currentProfile = data.user;
        displayProfile(currentProfile);

        Swal.fire({
            icon: "success",
            title: "Profile Updated",
            text: data.message,
            timer: 1800,
            showConfirmButton: false
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Update Failed",
            text: error.message
        });

    } finally {
        saveButton.disabled = false;
        saveButton.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Changes';
    }
}

async function changePassword(event) {
    event.preventDefault();

    const currentPassword = document.getElementById("currentPassword").value;
    const newPassword = document.getElementById("newPassword").value;
    const confirmPassword = document.getElementById("confirmPassword").value;

    if (newPassword.length < 6) {
        Swal.fire("Invalid Password", "New password must contain at least 6 characters.", "warning");
        return;
    }

    if (newPassword !== confirmPassword) {
        Swal.fire("Password Mismatch", "New passwords do not match.", "warning");
        return;
    }

    if (currentPassword === newPassword) {
        Swal.fire("Invalid Password", "New password must be different from current password.", "warning");
        return;
    }

    const result = await Swal.fire({
        title: "Change Password?",
        text: "Are you sure you want to update your password?",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Yes, Update",
        cancelButtonText: "Cancel"
    });

    if (!result.isConfirmed) return;

    try {
        const data = await profileRequest(
            `${PROFILE_API_URL}/me/change-password`,
            "PUT",
            {
                currentPassword,
                newPassword,
                confirmPassword
            }
        );

        document.getElementById("passwordForm").reset();

        Swal.fire({
            icon: "success",
            title: "Password Changed",
            text: data.message
        });

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Password Change Failed",
            text: error.message
        });
    }
}
