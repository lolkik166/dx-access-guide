const config = window.DX_CONFIG || {};
const apiBase = String(config.apiBase || "").trim().replace(/\/$/, "");
const form = document.querySelector("#access-form");
const input = document.querySelector("#access-code");
const message = document.querySelector("#form-message");
const submit = form.querySelector("button[type=submit]");
const stepsRoot = document.querySelector("#guide-steps");

function setMessage(text, kind = "error") {
  message.textContent = text;
  message.className = `message ${kind}`;
}

function cleanCode(value) {
  return value.trim().toUpperCase().replace(/^DX-/, "").replace(/[^A-Z0-9]/g, "");
}

input.addEventListener("input", () => {
  const cleaned = cleanCode(input.value);
  if (input.value !== cleaned) input.value = cleaned;
});

document.querySelector("#toggle-code").addEventListener("click", (event) => {
  const reveal = input.type === "password";
  input.type = reveal ? "text" : "password";
  event.currentTarget.textContent = reveal ? "СКРЫТЬ" : "ПОКАЗАТЬ";
});

function renderGuide(guide) {
  document.querySelector("#guide-heading").textContent = guide.title || "Инструкция открыта";
  stepsRoot.replaceChildren();
  (Array.isArray(guide.steps) ? guide.steps : []).forEach((step, index) => {
    const card = document.createElement("article");
    card.className = "step-card";
    const number = document.createElement("span");
    number.className = "step-index mono";
    number.textContent = String(index + 1).padStart(2, "0");
    const content = document.createElement("div");
    content.className = "step-content";
    const heading = document.createElement("h3");
    heading.textContent = step.title || `Шаг ${index + 1}`;
    const paragraph = document.createElement("p");
    paragraph.textContent = step.text || "";
    content.append(heading, paragraph);
    if (step.link?.url && step.link?.label) {
      const link = document.createElement("a");
      link.href = step.link.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.className = "step-link";
      link.textContent = step.link.label;
      content.append(link);
    }
    if (step.command) {
      const command = document.createElement("div");
      command.className = "command-line";
      const code = document.createElement("code");
      code.textContent = step.command;
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "copy-command";
      copy.textContent = "КОПИРОВАТЬ";
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(step.command);
          copy.textContent = "СКОПИРОВАНО ✓";
        } catch {
          copy.textContent = "ВЫДЕЛИ И СКОПИРУЙ";
        }
        setTimeout(() => { copy.textContent = "КОПИРОВАТЬ"; }, 1800);
      });
      command.append(code, copy);
      content.append(command);
    }
    card.append(number, content);
    stepsRoot.append(card);
  });
  const note = document.querySelector("#guide-note");
  note.textContent = guide.note || "";
  document.querySelector("#gate").classList.add("hidden");
  document.querySelector("#guide").classList.remove("hidden");
  document.querySelector("#guide").scrollIntoView({ behavior: "smooth", block: "start" });
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  setMessage("");
  const suffix = cleanCode(input.value);
  if (!/^DX-[A-HJ-NP-Z2-9]{20}$/.test(`DX-${suffix}`)) {
    setMessage("Проверь код: после DX- должно быть 20 символов.");
    input.focus();
    return;
  }
  if (!apiBase) {
    setMessage("Сайт ещё не соединён с сервером проверки. Владелец должен настроить адрес Worker в config.js.");
    return;
  }

  submit.disabled = true;
  submit.querySelector(".button-caption").textContent = "Сверяю с базой…";
  setMessage("Подключаюсь к серверу проверки…", "pending");
  try {
    const response = await fetch(`${apiBase}/api/redeem`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: `DX-${suffix}` }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.valid !== true || !result.guide) {
      setMessage(result.message || `Проверка не пройдена (ответ сервера ${response.status}).`);
      return;
    }
    setMessage("Код принят. Открываю инструкцию…", "success");
    input.value = "";
    renderGuide(result.guide);
  } catch {
    setMessage("Сервер проверки недоступен. Проверь интернет, адрес Worker и его статус.");
  } finally {
    submit.disabled = false;
    submit.querySelector(".button-caption").textContent = "Проверить ключ";
  }
});

if (config.videoUrl) {
  const video = document.querySelector(".action-video");
  video.href = config.videoUrl;
  video.setAttribute("aria-label", "Открыть видеоинструкцию");
}

// Subtle matrix rain, disabled when the visitor prefers reduced motion.
const canvas = document.querySelector("#matrix");
const context = canvas.getContext("2d");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
let drops = [];
function resizeCanvas() {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * ratio;
  canvas.height = innerHeight * ratio;
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  drops = Array.from({ length: Math.ceil(innerWidth / 22) }, () => Math.random() * -40);
}
function paintRain() {
  context.fillStyle = "rgba(7, 10, 13, .12)";
  context.fillRect(0, 0, innerWidth, innerHeight);
  context.fillStyle = "#49f2a4";
  context.font = "12px monospace";
  drops.forEach((drop, index) => {
    context.fillText(Math.random() > .5 ? "1" : "0", index * 22, drop * 18);
    if (drop * 18 > innerHeight && Math.random() > .98) drops[index] = 0;
    drops[index] += .35;
  });
  requestAnimationFrame(paintRain);
}
if (!reducedMotion) {
  resizeCanvas();
  addEventListener("resize", resizeCanvas);
  paintRain();
} else canvas.hidden = true;
