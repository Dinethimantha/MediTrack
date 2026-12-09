
const API_URL = "http://localhost:5000/api";

const loginForm = document.getElementById("loginForm");
const loginButton = document.getElementById("loginButton");
const passwordInput = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");

togglePassword.addEventListener("click", () => {
    const isPassword = passwordInput.type === "password";

    passwordInput.type = isPassword ? "text" : "password";
    togglePassword.innerHTML = isPassword
        ? '<i class="fa-regular fa-eye-slash"></i>'
        : '<i class="fa-regular fa-eye"></i>';
});

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = passwordInput.value;

    loginButton.disabled = true;
    loginButton.innerHTML = '<span>Signing in...</span> <i class="fa-solid fa-spinner fa-spin"></i>';

    try {
        const response = await fetch(`${API_URL}/auth/login`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ email, password })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || "Login failed. Please try again.");
        }

        if (!data.token || !data.user) {
            throw new Error("Invalid login response from server.");
        }

        localStorage.setItem("meditrackToken", data.token);
        localStorage.setItem("meditrackUser", JSON.stringify(data.user));

        if (document.getElementById("rememberMe").checked) {
            localStorage.setItem("meditrackRememberEmail", email);
        } else {
            localStorage.removeItem("meditrackRememberEmail");
        }

        await Swal.fire({
            icon: "success",
            title: "Login Successful",
            text: `Welcome back, ${data.user.fullName}!`,
            confirmButtonColor: "#16B8A6"
        });

        if (data.user.role === "cashier") {
            window.location.href = "pos.html";
        } else {
            window.location.href = "dashboard.html";
        }
    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Login Failed",
            text: error.message,
            confirmButtonColor: "#142B46"
        });
    } finally {
        loginButton.disabled = false;
        loginButton.innerHTML = '<span>Sign In</span> <i class="fa-solid fa-arrow-right"></i>';
    }
});

const savedEmail = localStorage.getItem("meditrackRememberEmail");

if (savedEmail) {
    document.getElementById("email").value = savedEmail;
    document.getElementById("rememberMe").checked = true;
}
