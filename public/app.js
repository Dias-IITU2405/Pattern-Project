'use strict';
// AutoMarket KZ — клиентская часть (SPA на чистом JS, маршрутизация по hash)

const $app = document.getElementById('app');
const $nav = document.getElementById('nav');
const $toast = document.getElementById('toast');

const BRANDS = ['Audi', 'BMW', 'Chevrolet', 'Ford', 'Honda', 'Hyundai', 'Kia', 'Lada', 'Lexus', 'Mazda', 'Mercedes-Benz', 'Mitsubishi', 'Nissan', 'Skoda', 'Subaru', 'Toyota', 'Volkswagen', 'Volvo'];
const CITIES = ['Алматы', 'Астана', 'Шымкент', 'Караганда', 'Актобе', 'Тараз', 'Павлодар', 'Усть-Каменогорск', 'Семей', 'Атырау', 'Костанай', 'Кызылорда', 'Актау', 'Уральск', 'Петропавловск', 'Туркестан'];
const BODIES = ['Седан', 'Хэтчбек', 'Лифтбек', 'Универсал', 'Внедорожник', 'Кроссовер', 'Купе', 'Минивэн', 'Пикап'];
const FUELS = ['Бензин', 'Дизель', 'Газ-бензин', 'Гибрид', 'Электро'];
const TRANS = ['Автомат', 'Механика', 'Вариатор', 'Робот'];
const DRIVES = ['Передний', 'Задний', 'Полный'];
const COLORS = [['Белый', '#f2f2f2'], ['Серебристый', '#c9ccd1'], ['Серый', '#6d7b8a'], ['Чёрный', '#101114'], ['Синий', '#2c3e50'], ['Красный', '#c1121f'], ['Зелёный', '#3b5b3a'], ['Коричневый', '#b5651d'], ['Бежевый', '#e8e4dc']];

const state = { user: null, unread: 0, facets: { brands: [], cities: [] }, filters: {}, page: 1, timers: [], cleanups: [] };

// Подписка на события сервера (SSE): новое сообщение приходит мгновенно, без опроса.
let eventSource = null;
function connectEvents() {
  if (eventSource || !state.user || !window.EventSource) return;
  eventSource = new EventSource('/api/events');
  eventSource.addEventListener('message', (e) => {
    refreshUnread();
    try { document.dispatchEvent(new CustomEvent('am:message', { detail: JSON.parse(e.data) })); } catch { /* ignore */ }
  });
}
function disconnectEvents() { if (eventSource) { eventSource.close(); eventSource = null; } }

// ---------- utils ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtPrice = (n) => Number(n).toLocaleString('ru-RU') + ' ₸';
const fmtKm = (n) => Number(n).toLocaleString('ru-RU') + ' км';
function toast(msg) {
  $toast.textContent = msg; $toast.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => $toast.classList.remove('show'), 2600);
}
function ago(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'только что';
  if (s < 3600) return Math.floor(s / 60) + ' мин назад';
  if (s < 86400) return Math.floor(s / 3600) + ' ч назад';
  const d = Math.floor(s / 86400);
  if (d < 30) return d + ' дн назад';
  return new Date(ts).toLocaleDateString('ru-RU');
}
const hhmm = (ts) => new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

async function api(path, { method = 'GET', body, raw } = {}) {
  const opts = { method, headers: {}, credentials: 'same-origin' };
  if (raw) { opts.body = raw; }
  else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const res = await fetch(path, opts);
  let data = {};
  try { data = await res.json(); } catch { /* пусто */ }
  if (!res.ok) { const e = new Error(data.error || 'Ошибка запроса'); e.status = res.status; throw e; }
  return data;
}

// картинка-заглушка, если у объявления нет фото
function carSvg(color = '#9aa3b2') {
  return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef1f6"/><stop offset="1" stop-color="#d5dbe6"/></linearGradient></defs>
  <rect width="400" height="300" fill="url(#g)"/><rect y="215" width="400" height="85" fill="#c5cddb"/>
  <ellipse cx="200" cy="228" rx="140" ry="12" fill="rgba(0,0,0,.18)"/>
  <path d="M60 205 L72 160 Q76 148 90 146 L140 140 L172 108 Q178 102 188 102 L250 102 Q262 102 270 110 L300 142 L336 148 Q352 150 354 166 L358 205 Q358 214 348 214 L70 214 Q60 214 60 205Z" fill="${color}" stroke="rgba(0,0,0,.25)" stroke-width="2"/>
  <path d="M150 140 L178 112 L246 112 L276 142Z" fill="#dfe8f3" opacity=".9" stroke="rgba(0,0,0,.2)" stroke-width="1.5"/>
  <line x1="214" y1="112" x2="214" y2="142" stroke="rgba(0,0,0,.25)" stroke-width="2"/>
  <circle cx="115" cy="214" r="27" fill="#1b1f27"/><circle cx="115" cy="214" r="12" fill="#aab2c0"/>
  <circle cx="300" cy="214" r="27" fill="#1b1f27"/><circle cx="300" cy="214" r="12" fill="#aab2c0"/></svg>`;
}
const pic = (car, i = 0) => (car.photos && car.photos[i] ? `<img src="${esc(car.photos[i])}" alt="${esc(car.brand + ' ' + car.model)}" loading="lazy">` : carSvg(car.color || undefined));
const picOf = (photo, color) => (photo ? `<img src="${esc(photo)}" alt="" loading="lazy">` : carSvg(color || undefined));

const HEART = '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.7 5 6 5c2 0 3.2 1 4 2.2h4C14.800 6 16 5 18 5c3.300 0 5.100 3.400 3.600 6.800C19.500 16.400 12 21 12 21z" stroke-linejoin="round"/></svg>';

function clearTimers() {
  state.timers.forEach(clearInterval); state.timers = [];
  state.cleanups.forEach((f) => f()); state.cleanups = [];
}

// ---------- шапка ----------
function renderNav() {
  const cur = location.hash || '#/';
  const a = (href, text, extra = '') => `<a href="${href}" class="${cur.startsWith(href) && href !== '#/' ? 'active' : ''} ${extra}">${text}</a>`;
  if (state.user) {
    $nav.innerHTML = a('#/favorites', '♥ Избранное') +
      a('#/chats', 'Сообщения' + (state.unread ? `<span class="badge">${state.unread}</span>` : '')) +
      a('#/my', 'Мои объявления') + a('#/profile', esc(state.user.name)) +
      a('#/new', '+ Подать объявление', 'cta');
  } else {
    $nav.innerHTML = a('#/login', 'Войти') + a('#/register', 'Регистрация') + a('#/new', '+ Подать объявление', 'cta');
  }
}

async function refreshUnread() {
  if (!state.user) return;
  try {
    const { unread } = await api('/api/unread');
    if (unread !== state.unread) { state.unread = unread; renderNav(); }
  } catch { /* игнор */ }
}

// ---------- избранное ----------
async function toggleFav(id, btn) {
  if (!state.user) { location.hash = '#/login?next=' + encodeURIComponent(location.hash); return; }
  const on = btn.classList.contains('on');
  try {
    await api('/api/favorites/' + id, { method: on ? 'DELETE' : 'POST' });
    btn.classList.toggle('on', !on);
    toast(on ? 'Удалено из избранного' : 'Добавлено в избранное');
    if (on && location.hash.startsWith('#/favorites')) btn.closest('.card')?.remove();
  } catch (e) { toast(e.message); }
}

function cardHtml(c) {
  const tag = c.status === 'sold' ? '<span class="tag sold">Продано</span>' : '';
  return `<article class="card" data-id="${c.id}">
    <a href="#/car/${c.id}" class="pic">${tag}${pic(c)}</a>
    <button class="fav ${c.is_fav ? 'on' : ''}" data-fav="${c.id}" title="В избранное" aria-label="В избранное">${HEART}</button>
    <a href="#/car/${c.id}" class="body">
      <div class="price">${fmtPrice(c.price)}</div>
      <div class="title">${esc(c.brand)} ${esc(c.model)}, ${c.year}</div>
      <div class="meta">${[fmtKm(c.mileage), c.fuel, c.transmission].filter(Boolean).map(esc).join(' · ')}</div>
      <div class="foot"><span>${esc(c.city)}</span><span>${ago(c.created)}</span></div>
    </a></article>`;
}
function bindFavs(root) {
  root.querySelectorAll('[data-fav]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); toggleFav(b.dataset.fav, b); }));
}

const opts = (arr, sel, ph) => (ph !== undefined ? `<option value="">${ph}</option>` : '') + arr.map((x) => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');

// ---------- главная / каталог ----------
async function viewHome() {
  const f = state.filters;
  const brandList = [...new Set([...state.facets.brands.map((b) => b.brand)])];
  const cityList = [...new Set([...CITIES])];
  $app.innerHTML = `
  <section class="hero">
    <h1>Найдите свой автомобиль</h1>
    <p>Тысячи объявлений от частных продавцов по всему Казахстану</p>
    <form class="searchbar" id="qform"><input name="q" placeholder="Марка, модель или слово из описания…" value="${esc(f.q || '')}"><button class="btn">Найти</button></form>
  </section>
  <button class="btn ghost block mobile-only" id="ftoggle" type="button">⚙ Фильтры</button>
  <div class="layout">
    <aside class="panel filters collapsed" id="fpanel"><form id="ff">
      <h2>Фильтры <button type="button" class="reset" id="reset">Сбросить</button></h2>
      <div class="field"><label>Марка</label><select name="brand">${opts(brandList, f.brand, 'Любая')}</select></div>
      <div class="field"><label>Модель</label><input name="model" value="${esc(f.model || '')}" placeholder="Например, Camry"></div>
      <div class="field"><label>Город</label><select name="city">${opts(cityList, f.city, 'Любой')}</select></div>
      <div class="field"><label>Цена, ₸</label><div class="row"><input name="priceFrom" type="number" min="0" placeholder="от" value="${esc(f.priceFrom || '')}"><input name="priceTo" type="number" min="0" placeholder="до" value="${esc(f.priceTo || '')}"></div></div>
      <div class="field"><label>Год выпуска</label><div class="row"><input name="yearFrom" type="number" min="1950" placeholder="от" value="${esc(f.yearFrom || '')}"><input name="yearTo" type="number" min="1950" placeholder="до" value="${esc(f.yearTo || '')}"></div></div>
      <div class="field"><label>Пробег до, км</label><input name="mileageTo" type="number" min="0" value="${esc(f.mileageTo || '')}"></div>
      <div class="field"><label>Кузов</label><select name="body">${opts(BODIES, f.body, 'Любой')}</select></div>
      <div class="field"><label>Топливо</label><select name="fuel">${opts(FUELS, f.fuel, 'Любое')}</select></div>
      <div class="field"><label>КПП</label><select name="transmission">${opts(TRANS, f.transmission, 'Любая')}</select></div>
      <div class="field"><label>Привод</label><select name="drive">${opts(DRIVES, f.drive, 'Любой')}</select></div>
      <button class="btn block">Показать</button>
    </form></aside>
    <section>
      <div class="listhead"><h2 id="count" style="margin:0">Загрузка…</h2>
        <select id="sort"><option value="new">Сначала новые</option><option value="price_asc">Сначала дешёвые</option><option value="price_desc">Сначала дорогие</option><option value="year_desc">Сначала новее по году</option><option value="mileage_asc">С меньшим пробегом</option></select></div>
      <div id="results"></div><div class="pager" id="pager"></div>
    </section>
  </div>`;
  const sortEl = document.getElementById('sort'); sortEl.value = f.sort || 'new';
  document.getElementById('ftoggle').addEventListener('click', () => document.getElementById('fpanel').classList.toggle('collapsed'));

  const read = (form) => { const o = { ...state.filters }; new FormData(form).forEach((v, k) => { v = String(v).trim(); if (v) o[k] = v; else delete o[k]; }); return o; };
  document.getElementById('qform').addEventListener('submit', (e) => { e.preventDefault(); state.filters = read(e.target); state.page = 1; load(); });
  document.getElementById('ff').addEventListener('submit', (e) => { e.preventDefault(); state.filters = read(e.target); state.page = 1; load(); });
  document.getElementById('reset').addEventListener('click', () => { state.filters = {}; state.page = 1; viewHome(); });
  sortEl.addEventListener('change', () => { state.filters.sort = sortEl.value; state.page = 1; load(); });

  async function load() {
    const params = new URLSearchParams({ ...state.filters, page: state.page });
    const out = document.getElementById('results');
    try {
      const d = await api('/api/cars?' + params);
      document.getElementById('count').textContent = d.total ? `Найдено: ${d.total}` : 'Ничего не найдено';
      out.innerHTML = d.items.length ? `<div class="cards">${d.items.map(cardHtml).join('')}</div>` :
        '<div class="panel empty"><div class="big">🔍</div><p>Попробуйте изменить фильтры или сбросить их.</p></div>';
      bindFavs(out);
      const pg = document.getElementById('pager'); pg.innerHTML = '';
      if (d.pages > 1) {
        for (let i = 1; i <= d.pages; i++) {
          const b = document.createElement('button'); b.textContent = i; if (i === d.page) b.className = 'cur';
          b.onclick = () => { state.page = i; load(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
          pg.appendChild(b);
        }
      }
    } catch (e) { out.innerHTML = `<div class="error">${esc(e.message)}</div>`; }
  }
  load();
}

// ---------- страница объявления ----------
async function viewCar(id) {
  $app.innerHTML = '<p class="muted">Загрузка…</p>';
  let car;
  try { car = (await api('/api/cars/' + id)).car; } catch (e) { $app.innerHTML = `<div class="panel empty"><div class="big">🚫</div><p>${esc(e.message)}</p><a class="btn" href="#/">На главную</a></div>`; return; }
  const photos = car.photos.length ? car.photos : [null];
  const specs = [['Год выпуска', car.year], ['Пробег', fmtKm(car.mileage)], ['Город', car.city], ['Кузов', car.body], ['Двигатель', [car.engine, car.fuel].filter(Boolean).join(', ')], ['КПП', car.transmission], ['Привод', car.drive]]
    .filter((r) => r[1]);
  const colorName = (COLORS.find((c) => c[1] === car.color) || [])[0];
  if (colorName) specs.push(['Цвет', colorName]);
  const owner = car.is_owner;
  $app.innerHTML = `
  <div class="crumbs"><a href="#/">← Все объявления</a></div>
  <h1>${esc(car.brand)} ${esc(car.model)}, ${car.year} ${car.status === 'sold' ? '<span class="pill sold">Продано</span>' : car.status === 'hidden' ? '<span class="pill hidden">Скрыто</span>' : ''}</h1>
  <div class="car-grid">
    <div class="stack">
      <div class="gallery panel" style="padding:12px">
        <div class="main" id="gmain">${picOf(photos[0], car.color)}</div>
        ${car.photos.length > 1 ? `<div class="thumbs">${car.photos.map((p, i) => `<img src="${esc(p)}" data-i="${i}" class="${i === 0 ? 'cur' : ''}" alt="">`).join('')}</div>` : ''}
      </div>
      <div class="panel"><h2>Характеристики</h2><table class="specs">${specs.map((r) => `<tr><td>${r[0]}</td><td>${esc(r[1])}</td></tr>`).join('')}</table></div>
      ${car.description ? `<div class="panel"><h2>Описание</h2><div class="desc">${esc(car.description)}</div></div>` : ''}
    </div>
    <aside class="side stack">
      <div class="panel">
        <div class="price">${fmtPrice(car.price)}</div>
        <div class="sub">${esc(car.city)} · ${ago(car.created)} · ${car.views} просмотров</div>
        <button class="btn ghost block fav-btn" id="favbtn">${car.is_fav ? '♥ В избранном' : '♡ В избранное'}</button>
        <div class="seller"><div class="avatar">${esc((car.seller.name || '?')[0].toUpperCase())}</div><div><b>${esc(car.seller.name)}</b><div class="muted" style="font-size:13px">Частное лицо</div></div></div>
        <div class="stack">
          ${car.seller.phone ? `<button class="btn block" id="phone">Показать телефон</button>` : ''}
          ${owner ? `<a class="btn ghost block" href="#/edit/${car.id}">Редактировать</a>` :
            `<button class="btn ${car.seller.phone ? 'ghost' : ''} block" id="msgbtn">Написать продавцу</button>
             <div id="msgbox" style="display:none"><textarea id="msgtext" placeholder="Здравствуйте! Автомобиль ещё продаётся?" style="min-height:80px"></textarea><button class="btn block" id="msgsend" style="margin-top:8px">Отправить</button></div>`}
        </div>
      </div>
    </aside>
  </div>`;
  // галерея
  document.querySelectorAll('.thumbs img').forEach((t) => t.addEventListener('click', () => {
    document.getElementById('gmain').innerHTML = picOf(car.photos[t.dataset.i], car.color);
    document.querySelectorAll('.thumbs img').forEach((x) => x.classList.remove('cur')); t.classList.add('cur');
  }));
  // избранное
  const fb = document.getElementById('favbtn');
  fb.addEventListener('click', async () => {
    if (!state.user) { location.hash = '#/login?next=' + encodeURIComponent(location.hash); return; }
    try {
      await api('/api/favorites/' + car.id, { method: car.is_fav ? 'DELETE' : 'POST' });
      car.is_fav = !car.is_fav; fb.textContent = car.is_fav ? '♥ В избранном' : '♡ В избранное';
      toast(car.is_fav ? 'Добавлено в избранное' : 'Удалено из избранного');
    } catch (e) { toast(e.message); }
  });
  const ph = document.getElementById('phone');
  if (ph) ph.addEventListener('click', () => { ph.outerHTML = `<a class="btn block" href="tel:${esc(car.seller.phone.replace(/[^\d+]/g, ''))}">${esc(car.seller.phone)}</a>`; });
  const mb = document.getElementById('msgbtn');
  if (mb) {
    mb.addEventListener('click', () => {
      if (!state.user) { location.hash = '#/login?next=' + encodeURIComponent(location.hash); return; }
      document.getElementById('msgbox').style.display = 'block'; document.getElementById('msgtext').focus(); mb.style.display = 'none';
    });
    document.getElementById('msgsend').addEventListener('click', async (e) => {
      const text = document.getElementById('msgtext').value.trim();
      if (!text) { toast('Введите сообщение'); return; }
      e.target.disabled = true;
      try { const r = await api('/api/conversations', { method: 'POST', body: { carId: car.id, text } }); location.hash = '#/chats/' + r.id; }
      catch (err) { toast(err.message); e.target.disabled = false; }
    });
  }
}

// ---------- вход / регистрация ----------
function nextTarget() { const m = location.hash.match(/[?&]next=([^&]+)/); return m ? decodeURIComponent(m[1]) : '#/'; }

function viewAuth(mode) {
  const reg = mode === 'register';
  $app.innerHTML = `<div class="panel auth"><h1>${reg ? 'Регистрация' : 'Вход в аккаунт'}</h1>
    <form id="af"><div id="err"></div>
      ${reg ? '<div class="field"><label>Имя</label><input name="name" required minlength="2" autocomplete="name"></div>' : ''}
      <div class="field"><label>Email</label><input name="email" type="email" required autocomplete="email"></div>
      ${reg ? '<div class="field"><label>Телефон</label><input name="phone" type="tel" placeholder="+7 7xx xxx xx xx" autocomplete="tel"><div class="hint">Покупатели смогут увидеть его в ваших объявлениях</div></div>' : ''}
      <div class="field"><label>Пароль</label><input name="password" type="password" required minlength="6" autocomplete="${reg ? 'new-password' : 'current-password'}"></div>
      <button class="btn block">${reg ? 'Создать аккаунт' : 'Войти'}</button></form>
    <div class="alt">${reg ? 'Уже есть аккаунт? <a href="#/login">Войти</a>' : 'Нет аккаунта? <a href="#/register">Зарегистрироваться</a>'}</div>
    ${reg ? '' : '<p class="hint" style="text-align:center;margin-top:12px">Демо: demo@automarket.kz / demo1234</p>'}</div>`;
  document.getElementById('af').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try {
      const d = await api(reg ? '/api/register' : '/api/login', { method: 'POST', body });
      state.user = d.user; connectEvents(); await refreshUnread(); renderNav();
      toast(reg ? 'Добро пожаловать!' : 'С возвращением, ' + d.user.name);
      location.hash = nextTarget();
    } catch (err) { document.getElementById('err').innerHTML = `<div class="error">${esc(err.message)}</div>`; btn.disabled = false; }
  });
}

// ---------- создание / редактирование ----------
async function viewForm(id) {
  let car = { brand: '', model: '', year: new Date().getFullYear() - 3, price: '', mileage: '', city: 'Алматы', body: '', fuel: 'Бензин', transmission: 'Автомат', drive: '', color: '', engine: '', description: '', photos: [] };
  if (id) {
    try { car = (await api('/api/cars/' + id)).car; if (!car.is_owner) throw new Error('Это не ваше объявление'); }
    catch (e) { $app.innerHTML = `<div class="error">${esc(e.message)}</div>`; return; }
  }
  const photos = [...car.photos];
  $app.innerHTML = `<h1>${id ? 'Редактирование объявления' : 'Новое объявление'}</h1>
  <form id="cf" class="panel"><div id="err"></div>
    <div class="grid2">
      <div class="field"><label>Марка *</label><input name="brand" list="brands" required value="${esc(car.brand)}"><datalist id="brands">${BRANDS.map((b) => `<option>${b}</option>`).join('')}</datalist></div>
      <div class="field"><label>Модель *</label><input name="model" required value="${esc(car.model)}"></div>
    </div>
    <div class="grid3">
      <div class="field"><label>Год выпуска *</label><input name="year" type="number" required min="1950" max="${new Date().getFullYear() + 1}" value="${esc(car.year)}"></div>
      <div class="field"><label>Цена, ₸ *</label><input name="price" type="number" required min="1" value="${esc(car.price)}"></div>
      <div class="field"><label>Пробег, км</label><input name="mileage" type="number" min="0" value="${esc(car.mileage)}"></div>
    </div>
    <div class="grid3">
      <div class="field"><label>Город *</label><select name="city" required>${opts(CITIES, car.city)}</select></div>
      <div class="field"><label>Кузов</label><select name="body">${opts(BODIES, car.body, '—')}</select></div>
      <div class="field"><label>Двигатель</label><input name="engine" placeholder="2.0 л" value="${esc(car.engine)}"></div>
    </div>
    <div class="grid3">
      <div class="field"><label>Топливо</label><select name="fuel">${opts(FUELS, car.fuel, '—')}</select></div>
      <div class="field"><label>КПП</label><select name="transmission">${opts(TRANS, car.transmission, '—')}</select></div>
      <div class="field"><label>Привод</label><select name="drive">${opts(DRIVES, car.drive, '—')}</select></div>
    </div>
    <div class="field"><label>Цвет</label><select name="color"><option value="">—</option>${COLORS.map(([n, h]) => `<option value="${h}" ${h === car.color ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div class="field"><label>Описание</label><textarea name="description" maxlength="4000" placeholder="Состояние, комплектация, история обслуживания…">${esc(car.description)}</textarea></div>
    <div class="field"><label>Фотографии (до 10, JPG/PNG/WebP, до 6 МБ)</label><div class="photos" id="photos"></div><input type="file" id="file" accept="image/jpeg,image/png,image/webp" multiple hidden></div>
    <div class="row" style="margin-top:16px"><button class="btn" id="save">${id ? 'Сохранить' : 'Опубликовать'}</button><a class="btn ghost" href="${id ? '#/my' : '#/'}" style="flex:0 0 auto">Отмена</a></div>
  </form>`;
  const box = document.getElementById('photos'), file = document.getElementById('file');
  function drawPhotos() {
    box.innerHTML = photos.map((p, i) => `<div class="photo"><img src="${esc(p)}" alt=""><button type="button" data-rm="${i}" aria-label="Удалить">×</button></div>`).join('') +
      (photos.length < 10 ? '<div class="add-photo" id="addph">+ Добавить<br>фото</div>' : '');
    box.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { photos.splice(Number(b.dataset.rm), 1); drawPhotos(); }));
    const add = document.getElementById('addph'); if (add) add.addEventListener('click', () => file.click());
  }
  drawPhotos();
  file.addEventListener('change', async () => {
    for (const f of [...file.files]) {
      if (photos.length >= 10) break;
      if (f.size > 6 * 1024 * 1024) { toast(`«${f.name}» больше 6 МБ`); continue; }
      try { const r = await api('/api/upload', { method: 'POST', raw: f }); photos.push(r.url); drawPhotos(); }
      catch (e) { toast(e.message); }
    }
    file.value = '';
  });
  document.getElementById('cf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target)); body.photos = photos;
    const btn = document.getElementById('save'); btn.disabled = true;
    try {
      if (id) { await api('/api/cars/' + id, { method: 'PUT', body }); toast('Сохранено'); location.hash = '#/car/' + id; }
      else { const r = await api('/api/cars', { method: 'POST', body }); toast('Объявление опубликовано'); location.hash = '#/car/' + r.id; }
    } catch (err) { document.getElementById('err').innerHTML = `<div class="error">${esc(err.message)}</div>`; btn.disabled = false; window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });
}

// ---------- мои объявления ----------
async function viewMy() {
  $app.innerHTML = '<p class="muted">Загрузка…</p>';
  const { items } = await api('/api/my/cars');
  const label = { active: 'Активно', sold: 'Продано', hidden: 'Скрыто' };
  $app.innerHTML = `<div class="listhead"><h1 style="margin:0">Мои объявления</h1><a class="btn" href="#/new">+ Подать объявление</a></div>` +
    (items.length ? `<div class="list">${items.map((c) => `
      <div class="item" data-id="${c.id}">
        <a class="pic" href="#/car/${c.id}">${pic(c)}</a>
        <div class="info"><span class="pill ${c.status}">${label[c.status]}</span>
          <div style="font-weight:700;margin-top:4px"><a href="#/car/${c.id}">${esc(c.brand)} ${esc(c.model)}, ${c.year}</a></div>
          <div style="font-weight:800;font-size:18px">${fmtPrice(c.price)}</div>
          <div class="muted" style="font-size:13px">${esc(c.city)} · ${c.views} просмотров · ${ago(c.created)}</div></div>
        <div class="actions">
          <a class="btn small ghost" href="#/edit/${c.id}">Изменить</a>
          ${c.status !== 'active' ? `<button class="btn small ghost" data-st="active">Активировать</button>` : ''}
          ${c.status === 'active' ? `<button class="btn small ghost" data-st="sold">Продано</button><button class="btn small ghost" data-st="hidden">Скрыть</button>` : ''}
          <button class="btn small danger" data-del="1">Удалить</button>
        </div></div>`).join('')}</div>` :
      '<div class="panel empty"><div class="big">🚗</div><p>У вас пока нет объявлений.</p><a class="btn" href="#/new">Подать первое объявление</a></div>');
  $app.querySelectorAll('.item').forEach((it) => {
    const id = it.dataset.id;
    it.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', async () => {
      try { await api('/api/cars/' + id, { method: 'PUT', body: { onlyStatus: true, status: b.dataset.st } }); toast('Статус обновлён'); viewMy(); } catch (e) { toast(e.message); }
    }));
    it.querySelector('[data-del]').addEventListener('click', async () => {
      if (!confirm('Удалить объявление безвозвратно?')) return;
      try { await api('/api/cars/' + id, { method: 'DELETE' }); toast('Объявление удалено'); viewMy(); } catch (e) { toast(e.message); }
    });
  });
}

// ---------- избранное ----------
async function viewFavs() {
  $app.innerHTML = '<p class="muted">Загрузка…</p>';
  const { items } = await api('/api/favorites');
  $app.innerHTML = `<h1>Избранное</h1>` + (items.length ? `<div class="cards">${items.map(cardHtml).join('')}</div>` :
    '<div class="panel empty"><div class="big">♡</div><p>Вы пока ничего не добавили в избранное.<br>Нажмите на сердечко на карточке автомобиля.</p><a class="btn" href="#/">Смотреть объявления</a></div>');
  bindFavs($app);
}

// ---------- профиль ----------
function viewProfile() {
  const u = state.user;
  $app.innerHTML = `<div class="panel auth"><h1>Профиль</h1><form id="pf"><div id="err"></div>
    <div class="field"><label>Email</label><input value="${esc(u.email)}" disabled></div>
    <div class="field"><label>Имя</label><input name="name" required minlength="2" value="${esc(u.name)}"></div>
    <div class="field"><label>Телефон</label><input name="phone" type="tel" value="${esc(u.phone)}"></div>
    <button class="btn block">Сохранить</button></form>
    <p style="text-align:center;margin-top:14px"><button class="btn ghost" id="logout">Выйти из аккаунта</button></p></div>`;
  document.getElementById('pf').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const d = await api('/api/me', { method: 'PUT', body: Object.fromEntries(new FormData(e.target)) }); state.user = d.user; renderNav(); toast('Профиль сохранён'); }
    catch (err) { document.getElementById('err').innerHTML = `<div class="error">${esc(err.message)}</div>`; }
  });
  document.getElementById('logout').addEventListener('click', async () => { await api('/api/logout', { method: 'POST' }); disconnectEvents(); state.user = null; state.unread = 0; renderNav(); location.hash = '#/'; toast('Вы вышли'); });
}

// ---------- чаты ----------
async function viewChats(activeId) {
  activeId = activeId ? Number(activeId) : null;
  $app.innerHTML = `<h1>Сообщения</h1><div class="chat ${activeId ? 'open' : ''}" id="chat"><div class="convs" id="convs"></div><div class="thread" id="thread"></div></div>`;
  const $convs = document.getElementById('convs'), $thread = document.getElementById('thread');
  let lastId = 0, other = null;

  async function loadConvs() {
    const { items } = await api('/api/conversations');
    $convs.innerHTML = items.length ? items.map((c) => `
      <div class="conv ${c.id === activeId ? 'cur' : ''}" data-id="${c.id}">
        <div class="thumb">${picOf(c.car.photo, c.car.color)}</div>
        <div class="t"><div class="n"><span>${esc(c.other.name)}</span>${c.unread ? `<span class="badge">${c.unread}</span>` : ''}</div>
          <div class="l">${esc(c.car.title)}</div><div class="l">${esc(c.last_text || 'Нет сообщений')}</div></div></div>`).join('')
      : '<div class="thread-empty">Диалогов пока нет.<br>Откройте объявление и нажмите «Написать продавцу».</div>';
    $convs.querySelectorAll('.conv').forEach((el) => el.addEventListener('click', () => { location.hash = '#/chats/' + el.dataset.id; }));
  }

  function bubble(m) { return `<div class="bubble ${m.sender_id === state.user.id ? 'me' : ''}">${esc(m.text)}<span class="tm">${hhmm(m.created)}</span></div>`; }

  async function loadThread(first) {
    const d = await api(`/api/conversations/${activeId}/messages?after=${lastId}`);
    const msgsEl = document.getElementById('msgs');
    if (first) {
      other = d.other;
      $thread.innerHTML = `<div class="thread-head"><a class="btn small ghost back" href="#/chats">←</a>
        <div class="conv-thumb" style="width:54px;height:40px;border-radius:7px;overflow:hidden">${picOf(d.car.photo, d.car.color)}</div>
        <div><div class="who">${esc(d.other.name)}</div><a class="muted" href="#/car/${d.car.id}" style="font-size:13px">${esc(d.car.title)} · ${fmtPrice(d.car.price)}</a></div></div>
        <div class="msgs" id="msgs"></div>
        <form class="composer" id="cmp"><input id="cin" placeholder="Напишите сообщение…" maxlength="2000" autocomplete="off"><button class="btn">Отправить</button></form>`;
      document.getElementById('cmp').addEventListener('submit', async (e) => {
        e.preventDefault();
        const inp = document.getElementById('cin'); const text = inp.value.trim(); if (!text) return;
        inp.value = '';
        try { await api(`/api/conversations/${activeId}/messages`, { method: 'POST', body: { text } }); await loadThread(false); }
        catch (err) { toast(err.message); inp.value = text; }
      });
    }
    if (d.messages.length) {
      const el = document.getElementById('msgs');
      const atBottom = first || el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      el.insertAdjacentHTML('beforeend', d.messages.map(bubble).join(''));
      lastId = d.messages[d.messages.length - 1].id;
      if (atBottom) el.scrollTop = el.scrollHeight;
    } else if (first && !msgsEl) { /* пустой диалог */ }
  }

  // Observer на клиенте: сервер сообщил о новом сообщении — обновляем список и переписку
  const onNewMessage = async (e) => {
    try {
      if (activeId && e.detail.conversationId === activeId) await loadThread(false);
      await loadConvs();
    } catch { /* сеть */ }
  };
  document.addEventListener('am:message', onNewMessage);
  state.cleanups.push(() => document.removeEventListener('am:message', onNewMessage));

  try {
    await loadConvs();
    if (activeId) {
      await loadThread(true);
      state.timers.push(setInterval(async () => { try { await loadThread(false); await loadConvs(); refreshUnread(); } catch { /* сеть */ } }, 3000));
      refreshUnread();
    } else {
      $thread.innerHTML = '<div class="thread-empty">Выберите диалог слева</div>';
      state.timers.push(setInterval(() => { loadConvs().catch(() => {}); refreshUnread(); }, 5000));
    }
  } catch (e) { $thread.innerHTML = `<div class="thread-empty">${esc(e.message)}</div>`; }
}

// ---------- роутер ----------
const PROTECTED = [/^#\/new/, /^#\/edit/, /^#\/my/, /^#\/favorites/, /^#\/chats/, /^#\/profile/];
async function route() {
  clearTimers();
  const hash = location.hash || '#/';
  const path = hash.split('?')[0];
  renderNav();
  window.scrollTo(0, 0);
  if (!state.user && PROTECTED.some((r) => r.test(path))) { location.hash = '#/login?next=' + encodeURIComponent(hash); return; }
  let m;
  try {
    if (path === '#/' || path === '#' || path === '') return await viewHome();
    if ((m = path.match(/^#\/car\/(\d+)$/))) return await viewCar(m[1]);
    if (path === '#/login' || path === '#/register') { if (state.user) { location.hash = '#/'; return; } return viewAuth(path.slice(2)); }
    if (path === '#/new') return await viewForm(null);
    if ((m = path.match(/^#\/edit\/(\d+)$/))) return await viewForm(m[1]);
    if (path === '#/my') return await viewMy();
    if (path === '#/favorites') return await viewFavs();
    if (path === '#/profile') return viewProfile();
    if ((m = path.match(/^#\/chats(?:\/(\d+))?$/))) return await viewChats(m[1]);
    $app.innerHTML = '<div class="panel empty"><div class="big">404</div><p>Страница не найдена</p><a class="btn" href="#/">На главную</a></div>';
  } catch (e) {
    if (e.status === 401) { state.user = null; location.hash = '#/login'; return; }
    $app.innerHTML = `<div class="error">${esc(e.message)}</div>`;
  }
}

window.addEventListener('hashchange', route);
(async function init() {
  try { state.user = (await api('/api/me')).user; } catch { /* гость */ }
  connectEvents();
  try { state.facets = await api('/api/facets'); } catch { /* ignore */ }
  await refreshUnread();
  setInterval(refreshUnread, 10000);
  route();
})();
