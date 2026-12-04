'use strict';
/**
 * ПАТТЕРН: Decorator (структурный)
 *
 * Каждый декоратор принимает обработчик маршрута (ctx) => результат и возвращает
 * НОВЫЙ обработчик с тем же интерфейсом, добавляя поведение до/после вызова.
 * Сам обработчик ничего не знает об авторизации, лимитах и разборе JSON.
 * Декораторы можно вкладывать друг в друга в любом порядке:
 *
 *   post('/api/cars', decorate(createCar, withAuth, withJson))
 *   // выполнится: withAuth → withJson → createCar
 */
const HttpError = require('./HttpError');

/** Применяет декораторы так, что первый в списке срабатывает первым. */
function decorate(handler, ...decorators) {
  return decorators.reduceRight((h, d) => d(h), handler);
}

/** Требует вход в аккаунт; кладёт пользователя в ctx.user. */
const withAuth = (handler) => async (ctx) => {
  const user = await ctx.auth.authenticate(ctx.cookies.sid);
  if (!user) throw new HttpError(401, 'Необходимо войти в аккаунт');
  ctx.user = user;
  return handler(ctx);
};

/** Подкладывает пользователя, если он вошёл (не требует входа). */
const withOptionalAuth = (handler) => async (ctx) => {
  ctx.user = await ctx.auth.authenticate(ctx.cookies.sid);
  return handler(ctx);
};

/** Читает и разбирает JSON-тело запроса в ctx.body. */
const withJson = (handler) => async (ctx) => {
  const buf = await ctx.readBody(100 * 1024);
  try { ctx.body = buf.length ? JSON.parse(buf.toString('utf8')) : {}; }
  catch { throw new HttpError(400, 'Некорректный JSON'); }
  return handler(ctx);
};

/** Ограничение частоты запросов: не больше max за windowMs на ключ (IP или пользователь). */
function withRateLimit(name, max, windowMs, by = 'ip') {
  const hits = new Map();
  return (handler) => async (ctx) => {
    const key = name + ':' + (by === 'user' && ctx.user ? ctx.user.id : ctx.req.socket.remoteAddress);
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) throw new HttpError(429, 'Слишком много попыток, попробуйте позже');
    recent.push(now);
    hits.set(key, recent);
    return handler(ctx);
  };
}

/** Защита от CSRF: изменяющие запросы принимаются только с того же origin. */
const withSameOrigin = (handler) => async (ctx) => {
  const origin = ctx.req.headers.origin;
  if (ctx.req.method !== 'GET' && origin && new URL(origin).host !== ctx.req.headers.host) {
    throw new HttpError(403, 'Запрещено');
  }
  return handler(ctx);
};

module.exports = { decorate, withAuth, withOptionalAuth, withJson, withRateLimit, withSameOrigin };
