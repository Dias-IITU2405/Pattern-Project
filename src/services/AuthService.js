'use strict';
/**
 * ПАТТЕРН: Facade (структурный) — часть 1 из 3 (AuthService, CarService, ChatService)
 *
 * Фасад даёт обработчикам маршрутов простой интерфейс (register, login, …),
 * скрывая за ним несколько подсистем: валидацию, хэширование паролей (scrypt),
 * репозитории и сессии. Обработчик не знает ни про SQL, ни про криптографию.
 */
const crypto = require('node:crypto');
const HttpError = require('../http/HttpError');
const { str } = require('../validation');
const { publicUser } = require('../mappers');

const hashPassword = (password, salt) => crypto.scryptSync(password, salt, 64).toString('hex');

class AuthService {
  constructor(users) { this.users = users; }

  /** Регистрация + автоматический вход. Возвращает { user, token }. */
  async register(b) {
    const name = str(b.name, 60), email = str(b.email, 120).toLowerCase(), phone = str(b.phone, 30);
    const password = typeof b.password === 'string' ? b.password : '';
    if (name.length < 2) throw new HttpError(400, 'Введите имя');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Некорректный email');
    if (password.length < 6 || password.length > 100) throw new HttpError(400, 'Пароль: от 6 до 100 символов');
    if (await this.users.findByEmail(email)) throw new HttpError(409, 'Этот email уже зарегистрирован');
    const salt = crypto.randomBytes(16).toString('hex');
    const user = await this.users.create({ name, email, phone, salt, hash: hashPassword(password, salt) });
    return { user: publicUser(user), token: await this.#openSession(user.id) };
  }

  async login(b) {
    const email = str(b.email, 120).toLowerCase();
    const password = typeof b.password === 'string' ? b.password : '';
    const u = await this.users.findByEmail(email);
    const ok = u && crypto.timingSafeEqual(Buffer.from(hashPassword(password, u.password_salt), 'hex'), Buffer.from(u.password_hash, 'hex'));
    if (!ok) throw new HttpError(401, 'Неверный email или пароль');
    return { user: publicUser(u), token: await this.#openSession(u.id) };
  }

  async logout(token) { if (token) await this.users.deleteSession(token); }

  /** Пользователь по токену сессии или null. */
  async authenticate(token) {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    return (await this.users.findBySession(token)) || null;
  }

  async updateProfile(user, b) {
    const name = str(b.name, 60), phone = str(b.phone, 30);
    if (name.length < 2) throw new HttpError(400, 'Введите имя');
    return publicUser(await this.users.updateProfile(user.id, { name, phone }));
  }

  async #openSession(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    await this.users.createSession(token, userId);
    return token;
  }
}

module.exports = AuthService;
