'use strict';
/**
 * AutoMarket KZ — точка входа и «корень композиции» (composition root):
 * здесь создаются все объекты и связываются друг с другом (Dependency Injection).
 *
 *   HTTP → Router → [Decorators] → handler → Service (Facade) → Repository → Database (Singleton) → PostgreSQL
 *                                                  ↘ ChatEvents (Observer) → SSE-клиенты
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const config = require('./src/config');
const Database = require('./src/db/Database');
const UserRepository = require('./src/repositories/UserRepository');
const CarRepository = require('./src/repositories/CarRepository');
const RefRepository = require('./src/repositories/RefRepository');
const FavoriteRepository = require('./src/repositories/FavoriteRepository');
const ChatRepository = require('./src/repositories/ChatRepository');
const AuthService = require('./src/services/AuthService');
const CarService = require('./src/services/CarService');
const ChatService = require('./src/services/ChatService');
const { ChatEvents, ConsoleLogObserver } = require('./src/events/ChatEvents');
const { buildRouter, Reply } = require('./src/http/routes');
const { decorate, withSameOrigin } = require('./src/http/decorators');
const { serveStatic } = require('./src/http/static');
const HttpError = require('./src/http/HttpError');

const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) { try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* пропустить */ } }
  }
  return out;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Слишком большой запрос')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(data));
}

async function main() {
  // ---- Singleton: единственное подключение к БД ----
  const db = Database.getInstance(config.db);
  try {
    const ok = await db.one("SELECT to_regclass('public.v_cars') AS t");
    if (!ok || !ok.t) throw new Error('В базе нет таблиц. Выполните db/schema.sql в pgAdmin (см. README).');
  } catch (e) {
    console.error('\nНе удалось подключиться к базе данных PostgreSQL.');
    console.error('Причина: ' + (e.message || e.code || e));
    console.error('Проверьте: PostgreSQL запущен, база "automarket" создана, выполнен db/schema.sql,');
    console.error('пароль указан в переменной PGPASSWORD или в файле .env (см. README).\n');
    process.exit(1);
  }

  // ---- репозитории → сервисы (Dependency Injection) ----
  const users = new UserRepository(db);
  const carsRepo = new CarRepository(db);
  const refs = new RefRepository(db);
  const favorites = new FavoriteRepository(db);
  const chatRepo = new ChatRepository(db);

  // ---- Observer: издатель и подписчик-логгер ----
  const events = new ChatEvents();
  events.attach(new ConsoleLogObserver());

  const auth = new AuthService(users);
  const cars = new CarService(carsRepo, refs, favorites);
  const chat = new ChatService(chatRepo, events);

  const router = buildRouter({ auth, cars, chat, events, uploadsDir: UPLOADS_DIR });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) {
        const m = router.match(req.method, url.pathname);
        if (!m) throw new HttpError(router.hasPath(url.pathname) ? 405 : 404, 'Метод не найден');
        const ctx = {
          req, res, url, params: m.params, query: Object.fromEntries(url.searchParams),
          cookies: parseCookies(req.headers.cookie), auth, readBody: (limit) => readBody(req, limit),
          body: {}, user: null,
        };
        const result = await decorate(m.handler, withSameOrigin)(ctx);
        if (res.headersSent) return; // например, SSE уже начал ответ
        if (result instanceof Reply) return sendJson(res, result.status, result.data, result.headers);
        return sendJson(res, 200, result);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      return serveStatic(req, res, url, { publicDir: PUBLIC_DIR, uploadsDir: UPLOADS_DIR });
    } catch (e) {
      if (e instanceof HttpError) return sendJson(res, e.code, { error: e.message });
      console.error(e);
      if (!res.headersSent) sendJson(res, 500, { error: 'Внутренняя ошибка сервера' });
    }
  });

  setInterval(() => users.purgeOldSessions(30).catch(() => {}), 24 * 3600 * 1000).unref();

  server.listen(config.port, config.host, () => console.log(`AutoMarket KZ: http://localhost:${config.port}`));
}

main();
