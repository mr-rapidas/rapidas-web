const TOKEN_KEY = "rapidas_jwt_token";

function showToast(message, isError = false) {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const el = document.createElement("div");
  el.className = "toast" + (isError ? " error" : "");
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(10px)";
    el.style.transition = "0.25s ease";
    setTimeout(() => el.remove(), 260);
  }, 3000);
}

// Spotlight эффект под курсором на карточках
document.querySelectorAll(".spotlight-card").forEach((card) => {
  card.addEventListener("mousemove", (e) => {
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mouse-x", `${e.clientX - rect.left}px`);
    card.style.setProperty("--mouse-y", `${e.clientY - rect.top}px`);
  });
});

// Плавное появление элементов при скролле
const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        observer.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.12 }
);
document.querySelectorAll(".reveal").forEach((el) => observer.observe(el));

function toggleFaq(btn) {
  const item = btn.parentElement;
  item.classList.toggle("open");
  btn.lastElementChild.textContent = item.classList.contains("open") ? "−" : "+";
}

function openAuthModal(tab = "login") {
  if (localStorage.getItem(TOKEN_KEY)) {
    window.location.href = "/dashboard";
    return;
  }
  switchAuthTab(tab);
  document.getElementById("authModal").classList.add("open");
}

function closeAuthModal() {
  document.getElementById("authModal").classList.remove("open");
}

function switchAuthTab(tab) {
  const isLogin = tab === "login";
  document.getElementById("tabLoginBtn").classList.toggle("active", isLogin);
  document.getElementById("tabRegBtn").classList.toggle("active", !isLogin);
  document.getElementById("loginForm").style.display = isLogin ? "block" : "none";
  document.getElementById("registerForm").style.display = isLogin ? "none" : "block";
  document.getElementById("authModalTitle").textContent = isLogin ? "Вход в аккаунт" : "Регистрация игрока";
}

async function submitLogin(e) {
  e.preventDefault();
  const login = document.getElementById("loginInput").value.trim();
  const password = document.getElementById("loginPassword").value;

  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Ошибка входа");

    localStorage.setItem(TOKEN_KEY, data.access_token);
    showToast("Вход выполнен! Переходим в кабинет...");
    setTimeout(() => (window.location.href = "/dashboard"), 500);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function submitRegister(e) {
  e.preventDefault();
  const username = document.getElementById("regUsername").value.trim();
  const email = document.getElementById("regEmail").value.trim();
  const password = document.getElementById("regPassword").value;

  try {
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Ошибка регистрации");

    localStorage.setItem(TOKEN_KEY, data.access_token);
    showToast(`Аккаунт создан! Ваш тег: ${data.user.rpd_id}`);
    setTimeout(() => (window.location.href = "/dashboard"), 650);
  } catch (err) {
    showToast(err.message, true);
  }
}

function handlePlanSelect(planId) {
  if (!localStorage.getItem(TOKEN_KEY)) {
    localStorage.setItem("rapidas_pending_plan", planId);
    openAuthModal("register");
    showToast("Войдите или зарегистрируйтесь для покупки тарифа");
    return;
  }
  window.location.href = `/dashboard?buy=${planId}`;
}

// Обновляем кнопку в шапке, если пользователь уже авторизован
if (localStorage.getItem(TOKEN_KEY)) {
  const navBtn = document.getElementById("navAuthBtn");
  if (navBtn) navBtn.textContent = "Личный кабинет";
}
