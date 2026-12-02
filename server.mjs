import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const dataDir = join(root, "data");
const codeFile = join(dataDir, "codes.json");
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 8080);
const adminPassword = process.env.DX_ADMIN_PASSWORD || "";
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

function authorized(request) {
  const provided = request.headers.authorization?.replace(/^Bearer\s+/i, "") || "";
  return Boolean(adminPassword && constantTimeEqual(provided, adminPassword));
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

  try {
    if (url.pathname === "/api/admin/issue" && request.method === "POST") {
      if (!authorized(request)) return sendJson(response, 401, { message: "Неверный пароль администратора." });
      const { count = 1 } = await readJson(request);
      const quantity = Math.min(20, Math.max(1, Number.parseInt(count, 10) || 1));
      const issued = Array.from({ length: quantity }, createAccessCode);
      await updateCodes((stored) => {
        for (const code of issued) stored.push({ hash: digest(code), createdAt: new Date().toISOString(), usedAt: null });
      });
      return sendJson(response, 201, { codes: issued });
    }

    if (url.pathname === "/api/redeem" && request.method === "POST") {
      if (!canAttempt(ip)) return sendJson(response, 429, { message: "Слишком много попыток. Попробуйте позже." });
      recordAttempt(ip);
      const { key } = await readJson(request);
      const normalizedCode = String(key || "").trim().toUpperCase();
      const valid = await updateCodes((stored) => {
        const found = stored.find((item) => item.hash === digest(normalizedCode) && !item.usedAt);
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
  if (!adminPassword) console.warn("DX_ADMIN_PASSWORD is not set. Code generation is disabled until configured.");
  console.log(`DX Access is running at http://${host}:${port}`);
});
