const SUPABASE_URL = "https://" + "esdgiboawiagtwrlttov" + ".supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_MTIGSw_iXxGlO-R7ASBVzw_j6bfr7nl";


const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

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

document.querySelectorAll(".spotlight-card").forEach((card) => {
  card.addEventListener("mousemove", (e) => {
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mouse-x", `${e.clientX - rect.left}px`);
    card.style.setProperty("--mouse-y", `${e.clientY - rect.top}px`);
  });
});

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

async function openAuthModal(tab = "login") {
  const { data } = await sb.auth.getSession();
  if (data.session) {
    window.location.href = "dashboard.html";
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
  const email = document.getElementById("loginInput").value.trim();
  const password = document.getElementById("loginPassword").value;

  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    showToast(error.message === "Invalid login credentials" ? "Неверный Email или пароль" : error.message, true);
    return;
  }
  showToast("Вход выполнен! Переходим в кабинет...");
  setTimeout(() => (window.location.href = "dashboard.html"), 500);
}

async function submitRegister(e) {
  e.preventDefault();
  const username = document.getElementById("regUsername").value.trim();
  const email = document.getElementById("regEmail").value.trim();
  const password = document.getElementById("regPassword").value;

  const { error } = await sb.auth.signUp({
    email,
    password,
    options: { data: { username } },
  });
  if (error) {
    showToast(error.message, true);
    return;
  }
  showToast("Аккаунт создан! Переходим в кабинет...");
  setTimeout(() => (window.location.href = "dashboard.html"), 650);
}

async function handlePlanSelect(planId) {
  const { data } = await sb.auth.getSession();
  if (!data.session) {
    localStorage.setItem("rapidas_pending_plan", planId);
    openAuthModal("register");
    showToast("Войдите или зарегистрируйтесь для покупки тарифа");
    return;
  }
  window.location.href = `dashboard.html?buy=${planId}`;
}

(async function checkNavAuth() {
  const { data } = await sb.auth.getSession();
  if (data.session) {
    const navBtn = document.getElementById("navAuthBtn");
    if (navBtn) navBtn.textContent = "Личный кабинет";
  }
})();
