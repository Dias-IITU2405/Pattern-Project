'use strict';
// Таблица маршрутов: '/api/cars/:id' → регулярное выражение + имена параметров.
class Router {
  #routes = [];

  add(method, pattern, handler) {
    const names = [];
    const re = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, n) => { names.push(n); return '([^/]+)'; }) + '$');
    this.#routes.push({ method, re, names, handler });
    return this;
  }
  get(p, h) { return this.add('GET', p, h); }
  post(p, h) { return this.add('POST', p, h); }
  put(p, h) { return this.add('PUT', p, h); }
  delete(p, h) { return this.add('DELETE', p, h); }

  /** @returns {{handler, params}|null} */
  match(method, pathname) {
    for (const r of this.#routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(pathname);
      if (m) return { handler: r.handler, params: Object.fromEntries(r.names.map((n, i) => [n, decodeURIComponent(m[i + 1])])) };
    }
    return null;
  }

  /** Есть ли такой путь хотя бы с одним методом (для ответа 405 вместо 404). */
  hasPath(pathname) { return this.#routes.some((r) => r.re.test(pathname)); }
}

module.exports = Router;
