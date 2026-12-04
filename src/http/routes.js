'use strict';
// Таблица маршрутов API. Каждый обработчик «обёрнут» декораторами (см. decorators.js).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Router = require('./Router');
const HttpError = require('./HttpError');
const { decorate, withAuth, withOptionalAuth, withJson, withRateLimit } = require('./decorators');
const { SseClientObserver } = require('../events/ChatEvents');
const { int } = require('../validation');

/** Результат обработчика с указанием кода и заголовков. */
class Reply {
  constructor(data, status = 200, headers = {}) { this.data = data; this.status = status; this.headers = headers; }
}
const reply = (data, status, headers) => new Reply(data, status, headers);

const COOKIE_AGE = 60 * 60 * 24 * 30;
const sessionCookie = (token) => `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${COOKIE_AGE}`;
const CLEAR_COOKIE = 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0';

const idParam = (ctx, name = 'id') => {
  const id = int(ctx.params[name], 1, 2_000_000_000);
  if (!id) throw new HttpError(404, 'Не найдено');
  return id;
};

function detectImageExt(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

function buildRouter({ auth, cars, chat, events, uploadsDir }) {
  const r = new Router();

  // ---------- аккаунт ----------
  r.post('/api/register', decorate(async (ctx) => {
    const { user, token } = await auth.register(ctx.body);
    return reply({ user }, 201, { 'Set-Cookie': sessionCookie(token) });
  }, withRateLimit('reg', 10, 60 * 60 * 1000), withJson));

  r.post('/api/login', decorate(async (ctx) => {
    const { user, token } = await auth.login(ctx.body);
    return reply({ user }, 200, { 'Set-Cookie': sessionCookie(token) });
  }, withRateLimit('login', 20, 10 * 60 * 1000), withJson));

  r.post('/api/logout', async (ctx) => {
    await auth.logout(ctx.cookies.sid);
    return reply({ ok: true }, 200, { 'Set-Cookie': CLEAR_COOKIE });
  });

  r.get('/api/me', decorate(async (ctx) => ({ user: ctx.user }), withOptionalAuth));
  r.put('/api/me', decorate(async (ctx) => ({ user: await auth.updateProfile(ctx.user, ctx.body) }), withAuth, withJson));

  // ---------- загрузка фото ----------
  r.post('/api/upload', decorate(async (ctx) => {
    const buf = await ctx.readBody(6 * 1024 * 1024);
    const ext = detectImageExt(buf);
    if (!ext) throw new HttpError(400, 'Допустимы только JPG, PNG или WebP');
    const name = crypto.randomBytes(16).toString('hex') + '.' + ext;
    fs.writeFileSync(path.join(uploadsDir, name), buf);
    return reply({ url: '/uploads/' + name }, 201);
  }, withAuth));

  // ---------- объявления ----------
  r.get('/api/cars', decorate((ctx) => cars.list(ctx.query, ctx.user), withOptionalAuth));
  r.get('/api/facets', () => cars.facets());
  r.get('/api/my/cars', decorate(async (ctx) => ({ items: await cars.mine(ctx.user) }), withAuth));

  r.post('/api/cars', decorate(async (ctx) => reply({ id: await cars.create(ctx.user, ctx.body) }, 201), withAuth, withJson));

  r.get('/api/cars/:id', decorate(async (ctx) => ({ car: await cars.get(idParam(ctx), ctx.user) }), withOptionalAuth));

  r.put('/api/cars/:id', decorate(async (ctx) => {
    const id = idParam(ctx);
    if (ctx.body.onlyStatus) await cars.setStatus(ctx.user, id, ctx.body.status);
    else await cars.update(ctx.user, id, ctx.body);
    return { ok: true };
  }, withAuth, withJson));

  r.delete('/api/cars/:id', decorate(async (ctx) => { await cars.remove(ctx.user, idParam(ctx)); return { ok: true }; }, withAuth));

  // ---------- избранное ----------
  r.get('/api/favorites', decorate(async (ctx) => ({ items: await cars.favoritesList(ctx.user) }), withAuth));
  r.post('/api/favorites/:id', decorate(async (ctx) => { await cars.addFavorite(ctx.user, idParam(ctx)); return { ok: true }; }, withAuth));
  r.delete('/api/favorites/:id', decorate(async (ctx) => { await cars.removeFavorite(ctx.user, idParam(ctx)); return { ok: true }; }, withAuth));

  // ---------- чат ----------
  r.get('/api/unread', decorate(async (ctx) => ({ unread: ctx.user ? await chat.unread(ctx.user) : 0 }), withOptionalAuth));
  r.get('/api/conversations', decorate(async (ctx) => ({ items: await chat.conversations(ctx.user) }), withAuth));

  r.post('/api/conversations', decorate(async (ctx) => ({ id: await chat.start(ctx.user, ctx.body.carId, ctx.body.text) }), withAuth, withJson));

  r.get('/api/conversations/:id/messages', decorate(
    (ctx) => chat.thread(ctx.user, idParam(ctx), int(ctx.query.after || 0, 0, 2_000_000_000) || 0), withAuth));

  r.post('/api/conversations/:id/messages', decorate(
    async (ctx) => reply({ id: await chat.send(ctx.user, idParam(ctx), ctx.body.text) }, 201),
    withAuth, withRateLimit('msg', 60, 60 * 1000, 'user'), withJson));

  // ---------- события в реальном времени (SSE) — клиент становится Observer ----------
  r.get('/api/events', decorate(async (ctx) => {
    const { req, res } = ctx;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    const observer = new SseClientObserver(ctx.user.id, res);
    events.attach(observer);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clearInterval(ping); events.detach(observer); });
  }, withAuth));

  return r;
}

module.exports = { buildRouter, Reply };
