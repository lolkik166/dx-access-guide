const SITE_URL = "https://github.com/tashfeenahmed/freellmapi/releases/latest";
const VIDEO_URL = "https://www.youtube.com/results?search_query=FreeLLMAPI+Claude+Code+setup";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const GUIDE = {
  title: "Claude Code через FreeLLMAPI",
  steps: [
    {
      title: "Скачай FreeLLMAPI",
      text: "Для Windows удобнее Microsoft Store. Если ставишь с GitHub, открой Releases и скачай FreeLLMAPI-Setup.exe или архив win.zip. Архив распакуй и запусти FreeLLMAPI.exe.",
      link: { label: "Открыть официальные релизы ↗", url: SITE_URL },
    },
    {
      title: "Добавь ключи провайдеров",
      text: "В приложении открой Keys → Add key, выбери провайдера и добавь его API-ключ. Проверяй ключи только в самом приложении и не отправляй их в чат или на сайт.",
    },
    {
      title: "Проверь, что маршрутизатор работает",
      text: "Открой Playground в FreeLLMAPI, выбери модель и отправь короткое сообщение. Приложение должно показать ответ.",
    },
    {
      title: "Подключи Claude Code",
      text: "Открой терминал и выполни команду настройки. Замени <unified-key> на единый ключ FreeLLMAPI из приложения. FreeLLMAPI должен быть запущен.",
      command: "npx freellmapi setup-claude --url http://localhost:3001 --api-key <unified-key>",
    },
    {
      title: "Запусти Claude Code",
      text: "Открой папку проекта в терминале и запусти команду claude. Если модель не поддерживает инструменты, выбери в FreeLLMAPI модель с поддержкой tool calling.",
    },
  ],
  note: "DX-код открывает эту инструкцию один раз. Ключи провайдеров создаются у соответствующих провайдеров и хранятся в FreeLLMAPI.",
};

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

function cors(req, env) {
  const origin = req.headers.get("Origin");
  const headers = { "Vary": "Origin" };
  if (origin && origin === env.SITE_ORIGIN) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

async function hashCode(code) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return "DX-" + [...bytes].map((byte) => CODE_ALPHABET[byte & 31]).join("");
}

async function redeem(req, env) {
  if (!env.DB) return json({ message: "Проверка кодов не настроена: отсутствует база D1." }, 503, cors(req, env));
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ message: "Не удалось прочитать код. Вставь его ещё раз." }, 400, cors(req, env));
  }
  const code = String(body?.code || "").trim().toUpperCase();
  if (!/^DX-[A-HJ-NP-Z2-9]{20}$/.test(code)) {
    return json({ valid: false, message: "Код должен начинаться с DX-. Проверь, что скопировал его полностью." }, 400, cors(req, env));
  }

  try {
    const codeHash = await hashCode(code);
    const used = await env.DB.prepare(
      "UPDATE access_codes SET redeemed_at = unixepoch() WHERE code_hash = ? AND redeemed_at IS NULL AND revoked_at IS NULL RETURNING code_hash"
    ).bind(codeHash).first();
    if (!used) {
      return json({ valid: false, message: "Код не найден, уже использован или отозван. Проверь DX-код у продавца." }, 401, cors(req, env));
    }
    return json({ valid: true, guide: GUIDE }, 200, cors(req, env));
  } catch {
    return json({ message: "Сервер проверки временно не может обратиться к базе. Повтори попытку позже." }, 503, cors(req, env));
  }
}

async function telegram(env, method, body) {
  return fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function sendMessage(env, chatId, text, replyMarkup) {
  await telegram(env, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

const ownerMenu = (env) => ({
  inline_keyboard: [
    [{ text: "🔐 Создать DX-код", callback_data: "new_code" }],
    ...(env.SITE_URL ? [[{ text: "🌐 Открыть сайт", url: env.SITE_URL }]] : []),
  ],
});

async function handleTelegram(update, env) {
  const message = update.message;
  const query = update.callback_query;
  const sender = message?.from || query?.from;
  const chatId = message?.chat?.id || query?.message?.chat?.id;
  if (!sender || !chatId) return;

  if (String(sender.id) !== String(env.OWNER_ID) || (message && message.chat?.type !== "private")) {
    if (message) await sendMessage(env, chatId, "⛔ Этот бот доступен только владельцу.");
    if (query) await telegram(env, "answerCallbackQuery", { callback_query_id: query.id, text: "Нет доступа" });
    return;
  }

  if (query) {
    await telegram(env, "answerCallbackQuery", { callback_query_id: query.id });
    if (query.data !== "new_code") return;
  } else {
    const command = String(message.text || "").trim().split(/\s+/)[0].split("@")[0];
    if (command === "/id") {
      await sendMessage(env, chatId, `Твой Telegram ID: <code>${sender.id}</code>`);
      return;
    }
    if (command !== "/start" && command !== "/newcode") return;
    if (command === "/start") {
      await sendMessage(env, chatId, "🔐 <b>Панель владельца</b>\n\nСоздавай DX-коды для покупателей. Каждый код открывает инструкцию один раз.", ownerMenu(env));
      return;
    }
  }

  if (!env.DB) {
    await sendMessage(env, chatId, "База кодов не подключена. Настрой D1 для Worker.");
    return;
  }
  const code = newCode();
  try {
    await env.DB.prepare("INSERT INTO access_codes (code_hash, created_at) VALUES (?, unixepoch())")
      .bind(await hashCode(code)).run();
    await sendMessage(env, chatId, `✅ <b>DX-код создан</b>\n\n<code>${code}</code>\n\nПередай его покупателю. Код открывает инструкцию один раз.`);
  } catch {
    await sendMessage(env, chatId, "Не удалось сохранить код в базе. Проверь настройку D1 и попробуй снова.");
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const corsHeaders = cors(req, env);

    if (url.pathname === "/api/redeem") {
      if (req.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: { ...corsHeaders, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600" } });
      }
      if (req.method !== "POST") return json({ message: "Используй POST для проверки кода." }, 405, corsHeaders);
      return redeem(req, env);
    }

    if (url.pathname === "/health") return json({ ok: true });
    if (req.method !== "POST") return new Response("Worker активен.", { status: 200 });
    if (!env.BOT_TOKEN || req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
      return new Response("forbidden", { status: 403 });
    }
    try {
      await handleTelegram(await req.json(), env);
      return new Response("ok");
    } catch {
      return new Response("Внутренняя ошибка бота", { status: 500 });
    }
  },
};
