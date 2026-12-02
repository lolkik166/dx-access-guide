const config = window.DX_SITE_CONFIG || {};
const form = document.querySelector("#access-form");
const keyInput = document.querySelector("#access-key");
const message = document.querySelector("#form-message");
const submitButton = form.querySelector("button[type='submit']");
const guide = document.querySelector("#guide");
const panel = document.querySelector("#guide-panel");
const osButtons = [...document.querySelectorAll(".os-option")];
const localHosts = new Set(["localhost", "127.0.0.1"]);
const apiBase = (config.verifyEndpoint || (localHosts.has(location.hostname) ? location.origin : "")).replace(/\/$/, "");
let sessionToken = "";

const releaseUrl = "https://github.com/tashfeenahmed/freellmapi/releases/latest";
const repoUrl = "https://github.com/tashfeenahmed/freellmapi";

function renderGuide(data) {
  panel.replaceChildren();
  const top = document.createElement("div");
  top.className = "panel-top";
  const title = document.createElement("div");
  title.className = "panel-title";
  title.textContent = data.title || "Инструкция";
  const repository = document.createElement("a");
  repository.className = "release-link";
  repository.href = repoUrl;
  repository.target = "_blank";
  repository.rel = "noreferrer";
  repository.textContent = "Открыть GitHub проекта ↗";
  top.append(title, repository);
  panel.append(top);

  const steps = document.createElement("div");
  steps.className = "steps";
  (Array.isArray(data.steps) ? data.steps : []).forEach((item, index) => {
    const article = document.createElement("article");
    article.className = "step";
    const number = document.createElement("span");
    number.className = "step-num";
    number.textContent = String(index + 1).padStart(2, "0");
    const body = document.createElement("div");
    const heading = document.createElement("h3");
    heading.textContent = item.title || `Шаг ${index + 1}`;
    const text = document.createElement("p");
    text.textContent = item.text || "";
    body.append(heading, text);
    if (item.url && item.linkLabel) {
      const link = document.createElement("a");
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = item.linkLabel;
      text.append(" ", link);
    }
    article.append(number, body);
    steps.append(article);
  });
  panel.append(steps);

  const note = document.createElement("div");
  note.className = "note-box";
  note.textContent = data.note || "Пользуйтесь только ключом и адресом, которые указаны в вашем сообщении после покупки.";
  panel.append(note);
}

async function loadGuide(os) {
  if (!sessionToken || !apiBase) return;
  panel.innerHTML = '<div class="panel-title">Загружаем инструкцию…</div>';
  try {
    const response = await fetch(`${apiBase}/guide?os=${encodeURIComponent(os)}`, {
      headers: { Authorization: `Bearer ${sessionToken}` }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Инструкция временно недоступна.");
    renderGuide(data);
  } catch (error) {
    panel.textContent = error.message || "Не удалось загрузить инструкцию. Попробуйте ещё раз.";
  }
}

osButtons.forEach((button) => {
  button.addEventListener("click", () => {
    osButtons.forEach((item) => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
    });
    loadGuide(button.dataset.os);
  });
});

document.querySelector("#toggle-key").addEventListener("click", (event) => {
  const visible = keyInput.type === "text";
  keyInput.type = visible ? "password" : "text";
  event.currentTarget.textContent = visible ? "Показать" : "Скрыть";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "";
  const key = keyInput.value.trim();
  if (!key) {
    message.textContent = "Вставьте ключ доступа из сообщения после покупки.";
    keyInput.focus();
    return;
  }
  if (location.protocol === "file:") {
    message.textContent = "Сначала запустите сайт через сервер — локальный файл не может проверить код.";
    return;
  }
  if (!apiBase) {
    message.textContent = "Сервер проверки ещё не подключён к сайту. Попробуйте позже.";
    return;
  }
  submitButton.disabled = true;
  submitButton.querySelector("span").textContent = "Проверяем ключ…";
  try {
    const response = await fetch(`${apiBase}/redeem`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key })
    });
    const result = await response.json();
    keyInput.value = "";
    if (!response.ok || result.valid !== true || !result.sessionToken) {
      message.textContent = result.message || "Ключ недействителен или уже использован. Проверьте сообщение после покупки.";
      return;
    }
    sessionToken = result.sessionToken;
    document.querySelector("#access-card").classList.add("hidden");
    guide.classList.remove("hidden");
    guide.scrollIntoView({ behavior: "smooth", block: "start" });
    await loadGuide(document.querySelector(".os-option.active").dataset.os);
  } catch {
    message.textContent = "Не удалось связаться с сервером проверки. Попробуйте ещё раз позже.";
  } finally {
    submitButton.disabled = false;
    submitButton.querySelector("span").textContent = "Открыть инструкцию";
  }
});

document.querySelector("#lock-guide").addEventListener("click", () => {
  sessionToken = "";
  guide.classList.add("hidden");
  document.querySelector("#access-card").classList.remove("hidden");
  keyInput.value = "";
  panel.replaceChildren();
  document.querySelector("#access-card").scrollIntoView({ behavior: "smooth", block: "center" });
});

if (config.videoUrl) {
  const videoLink = document.querySelector("#video-link");
  videoLink.href = config.videoUrl;
  videoLink.target = "_blank";
  videoLink.rel = "noreferrer";
  videoLink.innerHTML = "Смотреть видео <span>↗</span>";
  videoLink.classList.remove("disabled");
  videoLink.removeAttribute("aria-disabled");
}
if (config.supportUrl) document.querySelector("#support-link").href = config.supportUrl;
