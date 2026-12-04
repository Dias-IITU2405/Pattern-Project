'use strict';
// Репозиторий: весь SQL по пользователям и сессиям — только здесь.
class UserRepository {
  constructor(db) { this.db = db; }

  findByEmail(email) {
    return this.db.one('SELECT * FROM users WHERE email = $1', [email]);
  }

  async create({ name, email, phone, salt, hash }) {
    const row = await this.db.one(
      `INSERT INTO users (name, email, phone, password_salt, password_hash)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, name, email, phone`,
      [name, email, phone, salt, hash]);
    return row;
  }

  updateProfile(id, { name, phone }) {
    return this.db.one(
      'UPDATE users SET name = $2, phone = $3 WHERE id = $1 RETURNING id, name, email, phone',
      [id, name, phone]);
  }

  // ----- сессии -----
  async createSession(token, userId) {
    await this.db.one('INSERT INTO sessions (token, user_id) VALUES ($1, $2) RETURNING token', [token, userId]);
  }

  findBySession(token) {
    return this.db.one(
      `SELECT u.id, u.name, u.email, u.phone
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token = $1`, [token]);
  }

  async deleteSession(token) {
    await this.db.query('DELETE FROM sessions WHERE token = $1 RETURNING token', [token]);
  }

  async purgeOldSessions(days = 30) {
    await this.db.query(
      `DELETE FROM sessions WHERE created_at < now() - ($1 || ' days')::interval RETURNING token`, [String(days)]);
  }
}

module.exports = UserRepository;
