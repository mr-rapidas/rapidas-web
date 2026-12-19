const TOKEN_KEY = "rapidas_jwt_token";
let rawLicenseKey = "";
let keyRevealed = false;
let countdownTimer = null;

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

function logoutUser() {
  localStorage.removeItem(TOKEN_KEY);
  window.location.href = "/";
}

function copyRpdId() {
  const idText = document.getElementById("userRpdId").textContent;
  navigator.clipboard.writeText(idText);
  showToast(`Тег ${idText} скопирован в буфер обмена`);
}

function toggleKeyVisibility() {
  if (!rawLicenseKey) return;
  keyRevealed = !keyRevealed;
  document.getElementById("licenseKeyDisplay").textContent = keyRevealed
    ? rawLicenseKey
    : "RPD-••••-••••-••••-••••";
  document.getElementById("toggleKeyBtn").textContent = keyRevealed ? "Скрыть" : "Показать";
}

function copyLicenseKey() {
  if (!rawLicenseKey) return;
  navigator.clipboard.writeText(rawLicenseKey);
  showToast("Ключ доступа скопирован в буфер обмена ✓");
}
async function regenerateKey() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  if (!confirm("Перевыпустить ключ? Старый ключ перестанет работать, а привязка к ПК сбросится.")) return;

  try {
    const res = await fetch("/api/user/regenerate-key", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Ошибка перевыпуска");

    showToast(data.message);
    await loadProfile();
  } catch (err) {
    showToast(err.message, true);
  }
}


function startCountdown(expiresIso) {
  if (countdownTimer) clearInterval(countdownTimer);
  const targetMs = new Date(expiresIso).getTime();

  const tick = () => {
    const diff = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
    if (diff <= 0) {
      document.getElementById("subCountdown").textContent = "Срок действия истёк";
      clearInterval(countdownTimer);
      return;
    }
    const days = Math.floor(diff / 86400);
    const hours = Math.floor((diff % 86400) / 3600);
    const mins = Math.floor((diff % 3600) / 60);
    const secs = diff % 60;
    document.getElementById("subCountdown").textContent =
      `Осталось: ${days} дн. ${hours} ч. ${mins} мин. ${secs} сек.`;
  };

  tick();
  countdownTimer = setInterval(tick, 1000);
}

async function loadProfile() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    window.location.href = "/";
    return;
  }

  try {
    const res = await fetch("/api/user/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      logoutUser();
      return;
    }
    const data = await res.json();

    document.getElementById("userName").textContent = data.username;
    document.getElementById("userEmail").textContent = data.email;
    document.getElementById("userRpdId").textContent = data.rpd_id;
    document.getElementById("userAvatar").textContent = data.username.slice(0, 1).toUpperCase();
    document.getElementById("userCreated").textContent = new Date(data.created_at).toLocaleDateString("ru-RU");

    const sub = data.subscription;
    const pill = document.getElementById("subStatusPill");

    if (sub && sub.active) {
      pill.className = "status-pill active";
      pill.textContent = "● Активна";
      document.getElementById("subPlanLabel").textContent = `Текущий тариф: ${sub.plan_name}`;
      document.getElementById("timerBlock").style.display = "block";
      document.getElementById("keySection").style.display = "block";
      document.getElementById("noKeyHint").style.display = "none";

      rawLicenseKey = sub.key_string;
      keyRevealed = true;
      document.getElementById("licenseKeyDisplay").textContent = rawLicenseKey;
      document.getElementById("toggleKeyBtn").textContent = "Скрыть";
      document.getElementById("hwidStatusText").textContent = sub.hwid_bound
        ? "Привязка к ПК: активна (HWID зафиксирован)"
        : "Привязка к ПК: ожидает первого входа в лаунчер";

      startCountdown(sub.expires_at);
    } else {
      pill.className = "status-pill inactive";
      pill.textContent = "● Не активна";
      document.getElementById("subPlanLabel").textContent = "Нет активной лицензии";
      document.getElementById("timerBlock").style.display = "none";
      document.getElementById("keySection").style.display = "none";
      document.getElementById("noKeyHint").style.display = "block";
    }
  } catch (err) {
    showToast("Ошибка загрузки профиля", true);
  }
}

async function buyPlan(planId) {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;

  try {
    const res = await fetch("/api/shop/buy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ plan_id: planId, payment_method: "demo_instant" }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Ошибка оформления");

    showToast(data.message);
    await loadProfile();
  } catch (err) {
    showToast(err.message, true);
  }
}

(async function initDashboard() {
  await loadProfile();
  const params = new URLSearchParams(window.location.search);
  const autoBuy = params.get("buy") || localStorage.getItem("rapidas_pending_plan");
  if (autoBuy) {
    localStorage.removeItem("rapidas_pending_plan");
    window.history.replaceState({}, "", "/dashboard");
    await buyPlan(autoBuy);
  }
})();
