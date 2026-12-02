import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const dataDir = join(root, "data");
const codeFile = join(dataDir, "codes.json");
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 8080);
const telegramBotToken = process.env.TELEGRAM_BOT_TOKEN || "";
const telegramAdminIds = new Set((process.env.TELEGRAM_ADMIN_IDS || "").split(",").map((id) => id.trim()).filter(Boolean));
const allowedOrigins = new Set((process.env.ALLOWED_ORIGINS || "https://lolkik166.github.io,http://127.0.0.1:8080,http://localhost:8080").split(",").map((origin) => origin.trim()).filter(Boolean));
const sessionLifetimeMs = 30 * 60 * 1000;
const sessions = new Map();
const attempts = new Map();
let writeQueue = Promise.resolve();

await mkdir(dataDir, { recursive: true });
try {
  await readFile(codeFile, "utf8");
} catch {
  await writeFile(codeFile, "[]\n", { flag: "wx" });
}

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function constantTimeEqual(left, right) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

async function updateCodes(operation) {
  const task = writeQueue.then(async () => {
    const stored = JSON.parse(await readFile(codeFile, "utf8"));
    const result = await operation(stored);
    const tempFile = `${codeFile}.${process.pid}.tmp`;
    await writeFile(tempFile, `${JSON.stringify(stored, null, 2)}\n`, { mode: 0o600 });
    await rename(tempFile, codeFile);
    return result;
  });
  writeQueue = task.catch(() => {});
  return task;
}

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 10_000) throw new Error("Request is too large.");
  }
  return body ? JSON.parse(body) : {};
}

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

function canAttempt(ip) {
  const now = Date.now();
  const recent = (attempts.get(ip) || []).filter((time) => now - time < 15 * 60 * 1000);
  attempts.set(ip, recent);
  return recent.length < 12;
}

function recordAttempt(ip) {
  attempts.set(ip, [...(attempts.get(ip) || []), Date.now()]);
}

function createAccessCode() {
  const raw = randomBytes(10).toString("hex").toUpperCase();
  return `DX-${raw.slice(0, 5)}-${raw.slice(5, 10)}-${raw.slice(10, 15)}-${raw.slice(15)}`;
}

async function storeIssuedCode(code, orderRef) {
  const record = { id: randomUUID(), hash: digest(code), source: "telegram", orderRef, createdAt: new Date().toISOString(), usedAt: null };
  await updateCodes((stored) => stored.push(record));
  return record;
}

async function telegramApi(method, payload) {
  const response = await fetch(`https://api.telegram.org/bot${telegramBotToken}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error("Telegram API request failed.");
  return result.result;
}

async function handleTelegramUpdate(update) {
  const message = update.message;
  if (!message?.text || message.chat?.type !== "private") return;
  const senderId = String(message.from?.id || "");
  const command = message.text.trim();
  if (command.startsWith("/start") || command.startsWith("/help")) {
    const help = telegramAdminIds.has(senderId)
      ? "DX бот. Команды: /code [номер-заказа] — создать одноразовый код; /stats — сводка активаций."
      : "Бот выдаёт коды доступа только владельцу.";
    await telegramApi("sendMessage", { chat_id: message.chat.id, text: help });
    return;
  }
  if (!telegramAdminIds.has(senderId)) {
    await telegramApi("sendMessage", { chat_id: message.chat.id, text: "Команда доступна только владельцу бота." });
    return;
  }
  if (/^\/code(?:@\w+)?(?:\s|$)/i.test(command)) {
    const orderRef = command.replace(/^\/code(?:@\w+)?/i, "").trim().slice(0, 80);
    const code = createAccessCode();
    await storeIssuedCode(code, orderRef);
    await telegramApi("sendMessage", {
      chat_id: message.chat.id,
      text: `Код создан${orderRef ? ` для заказа ${orderRef}` : ""}. Передай покупателю:\n\n${code}\n\nКод одноразовый.`
    });
    return;
  }
  if (/^\/stats(?:@\w+)?$/i.test(command)) {
    const stored = JSON.parse(await readFile(codeFile, "utf8"));
    const issued = stored.filter((item) => item.source === "telegram");
    const redeemed = issued.filter((item) => item.usedAt).length;
    await telegramApi("sendMessage", {
      chat_id: message.chat.id,
      text: `DX-коды из Telegram\nВсего: ${issued.length}\nАктивировано: ${redeemed}\nНе использовано: ${issued.length - redeemed}`
    });
  }
}

async function runTelegramBot() {
  let offset = 0;
  while (true) {
    try {
      const updates = await telegramApi("getUpdates", { offset, timeout: 25, allowed_updates: ["message"] });
      for (const update of updates) {
        offset = update.update_id + 1;
        try {
          await handleTelegramUpdate(update);
        } catch {
          console.warn("Could not process a Telegram bot update.");
        }
      }
    } catch {
      console.warn("Telegram bot polling failed. Check bot token and webhook settings.");
      await new Promise((resolveWait) => setTimeout(resolveWait, 3000));
    }
  }
}

async function getGuide(os) {
  try {
    const guides = JSON.parse(await readFile(join(dataDir, "guides.json"), "utf8"));
    return guides[os] || null;
  } catch {
    return null;
  }
}

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

async function serveStatic(pathname, response) {
  if (pathname.startsWith("/data/") || pathname === "/data") {
    response.writeHead(404);
    response.end("Not found");
    return;
  }
  const relativePath = pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1));
  const filePath = resolve(root, normalize(relativePath));
  if (!filePath.startsWith(`${resolve(root)}${sep}`) && filePath !== resolve(root, "index.html")) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }
  try {
    const content = await readFile(filePath);
    response.writeHead(200, { "Content-Type": contentTypes[extname(filePath)] || "application/octet-stream", "X-Content-Type-Options": "nosniff" });
    response.end(content);
  } catch {
    response.writeHead(404);
    response.end("Not found");
  }
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
  const ip = request.socket.remoteAddress || "unknown";
  const origin = request.headers.origin;

  if (origin && allowedOrigins.has(origin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    response.setHeader("Access-Control-Max-Age", "600");
    response.setHeader("Vary", "Origin");
  }
  if (url.pathname.startsWith("/api/") && request.method === "OPTIONS") {
    response.writeHead(204);
    return response.end();
  }

  try {
    if (url.pathname === "/api/redeem" && request.method === "POST") {
      if (!canAttempt(ip)) return sendJson(response, 429, { message: "Слишком много попыток. Попробуйте позже." });
      recordAttempt(ip);
      const { key } = await readJson(request);
      const normalizedCode = String(key || "").trim().toUpperCase();
      const valid = await updateCodes((stored) => {
        const found = stored.find((item) => item.source === "telegram" && item.hash === digest(normalizedCode) && !item.usedAt);
        if (!found) return false;
        found.usedAt = new Date().toISOString();
        return true;
      });
      if (!valid) return sendJson(response, 401, { valid: false, message: "Код неверный или уже использован." });
      const sessionToken = randomBytes(32).toString("base64url");
      sessions.set(digest(sessionToken), Date.now() + sessionLifetimeMs);
      return sendJson(response, 200, { valid: true, sessionToken });
    }

    if (url.pathname === "/api/guide" && request.method === "GET") {
      const token = request.headers.authorization?.replace(/^Bearer\s+/i, "") || "";
      const tokenHash = digest(token);
      const expiresAt = sessions.get(tokenHash) || 0;
      if (!token || expiresAt <= Date.now()) {
        sessions.delete(tokenHash);
        return sendJson(response, 401, { message: "Сессия истекла. Введите новый код доступа." });
      }
      const os = url.searchParams.get("os");
      if (!["windows", "mac", "linux"].includes(os)) return sendJson(response, 400, { message: "Выберите поддерживаемую систему." });
      const guide = await getGuide(os);
      if (!guide) return sendJson(response, 503, { message: "Инструкция ещё не добавлена." });
      return sendJson(response, 200, guide);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      return response.end();
    }
    return serveStatic(url.pathname, response);
  } catch {
    return sendJson(response, 400, { message: "Не удалось обработать запрос." });
  }
});

server.listen(port, host, () => {
  if (!telegramBotToken || telegramAdminIds.size === 0) console.warn("Set TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_IDS to issue DX codes through Telegram.");
  else void runTelegramBot();
  console.log(`DX Access is running at http://${host}:${port}`);
});
