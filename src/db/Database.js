'use strict';
/**
 * ПАТТЕРН: Singleton (порождающий)
 *
 * Во всём приложении существует ровно ОДИН объект Database с одним пулом
 * соединений к PostgreSQL. Конструктор закрыт (бросает ошибку при прямом
 * вызове), получить объект можно только через Database.getInstance().
 * Репозитории получают именно этот экземпляр.
 */
const { Pool, types } = require('pg');

// bigint (COUNT, price) приходит из pg строкой — переводим в число
types.setTypeParser(20, (v) => Number(v));

const CREATE_TOKEN = Symbol('Database.create');

class Database {
  static #instance = null;
  #pool;

  constructor(token, config) {
    if (token !== CREATE_TOKEN) {
      throw new Error('Database — Singleton: используйте Database.getInstance(config)');
    }
    this.#pool = new Pool(config);
    this.#pool.on('error', (e) => console.error('[db] ошибка соединения:', e.message));
  }

  /** Единственная точка доступа к экземпляру. */
  static getInstance(config) {
    if (!Database.#instance) {
      if (!config) throw new Error('Database ещё не создан: передайте config при первом вызове');
      Database.#instance = new Database(CREATE_TOKEN, config);
    }
    return Database.#instance;
  }

  /** Выполнить SQL-запрос. Возвращает массив строк. */
  async query(text, params = []) {
    const res = await this.#pool.query(text, params);
    return res.rows;
  }

  /** Выполнить запрос и вернуть первую строку (или null). */
  async one(text, params = []) {
    const rows = await this.query(text, params);
    return rows[0] || null;
  }

  async close() {
    await this.#pool.end();
    Database.#instance = null;
  }
}

module.exports = Database;
