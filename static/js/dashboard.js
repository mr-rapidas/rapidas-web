const SUPABASE_URL = "https://" + "esdgiboawiagtwrlttov" + ".supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_MTIGSw_iXxGlO-R7ASBVzw_j6bfr7nl";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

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

async function logoutUser() {
  await sb.auth.signOut();
  window.location.href = "index.html";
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
  if (!confirm("Перевыпустить ключ? Старый ключ перестанет работать, а привязка к ПК сбросится.")) return;
  const { data, error } = await sb.rpc("regenerate_key");
  if (error) {
    showToast(error.message, true);
    return;
  }
  showToast(data.message);
  await loadProfile();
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
  const { data: sessionData } = await sb.auth.getSession();
  if (!sessionData.session) {
    window.location.href = "index.html";
    return;
  }

  const { data: profile, error } = await sb
    .from("profiles")
    .select("*")
    .eq("id", sessionData.session.user.id)
    .single();

  if (error || !profile) {
    showToast("Ошибка загрузки профиля", true);
    return;
  }

  document.getElementById("userName").textContent = profile.username;
  document.getElementById("userEmail").textContent = profile.email;
  document.getElementById("userRpdId").textContent = profile.rpd_id;
  document.getElementById("userAvatar").textContent = profile.username.slice(0, 1).toUpperCase();
  document.getElementById("userCreated").textContent = new Date(profile.created_at).toLocaleDateString("ru-RU");

  const isActive = profile.expires_at && new Date(profile.expires_at).getTime() > Date.now();
  const pill = document.getElementById("subStatusPill");

  if (isActive) {
    pill.className = "status-pill active";
    pill.textContent = "● Активна";
    document.getElementById("subPlanLabel").textContent = `Текущий тариф: ${profile.plan_name}`;
    document.getElementById("timerBlock").style.display = "block";
    document.getElementById("keySection").style.display = "block";
    document.getElementById("noKeyHint").style.display = "none";

    rawLicenseKey = profile.key_string;
    keyRevealed = true;
    document.getElementById("licenseKeyDisplay").textContent = rawLicenseKey;
    document.getElementById("toggleKeyBtn").textContent = "Скрыть";
    document.getElementById("hwidStatusText").textContent = profile.hwid
      ? "Привязка к ПК: активна (HWID зафиксирован)"
      : "Привязка к ПК: ожидает первого входа в лаунчер";

    startCountdown(profile.expires_at);
  } else {
    pill.className = "status-pill inactive";
    pill.textContent = "● Не активна";
    document.getElementById("subPlanLabel").textContent = "Нет активной лицензии";
    document.getElementById("timerBlock").style.display = "none";
    document.getElementById("keySection").style.display = "none";
    document.getElementById("noKeyHint").style.display = "block";
  }
}

async function buyPlan(planId) {
  const { data, error } = await sb.rpc("buy_plan", { p_plan_id: planId });
  if (error) {
    showToast(error.message, true);
    return;
  }
  showToast(data.message);
  await loadProfile();
}

(async function initDashboard() {
  await loadProfile();
  const params = new URLSearchParams(window.location.search);
  const autoBuy = params.get("buy") || localStorage.getItem("rapidas_pending_plan");
  if (autoBuy) {
    localStorage.removeItem("rapidas_pending_plan");
    window.history.replaceState({}, "", "dashboard.html");
    await buyPlan(autoBuy);
  }
})();
