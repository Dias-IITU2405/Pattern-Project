'use strict';
// Репозиторий чата: диалоги и сообщения.
const MS = (col) => `(EXTRACT(EPOCH FROM ${col}) * 1000)::bigint`;

class ChatRepository {
  constructor(db) { this.db = db; }

  carBrief(carId) {
    return this.db.one('SELECT id, user_id, status FROM v_cars WHERE id = $1', [carId]);
  }

  findConversation(carId, buyerId) {
    return this.db.one('SELECT id FROM conversations WHERE car_id = $1 AND buyer_id = $2', [carId, buyerId]);
  }

  async createConversation(carId, buyerId, sellerId) {
    const row = await this.db.one(
      `INSERT INTO conversations (car_id, buyer_id, seller_id) VALUES ($1, $2, $3)
       ON CONFLICT (car_id, buyer_id) DO UPDATE SET car_id = EXCLUDED.car_id RETURNING id`,
      [carId, buyerId, sellerId]);
    return row.id;
  }

  getConversation(id) {
    return this.db.one('SELECT * FROM conversations WHERE id = $1', [id]);
  }

  async addMessage(conversationId, senderId, text) {
    return this.db.one(
      `INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1, $2, $3)
       RETURNING id, sender_id, text, ${MS('created_at')} AS created`,
      [conversationId, senderId, text]);
  }

  /** Сообщения диалога с id > after. */
  messages(conversationId, after) {
    return this.db.query(
      `SELECT id, sender_id, text, ${MS('created_at')} AS created
         FROM messages WHERE conversation_id = $1 AND id > $2 ORDER BY id LIMIT 500`,
      [conversationId, after]);
  }

  async markRead(conversationId, readerId) {
    await this.db.query(
      'UPDATE messages SET is_read = TRUE WHERE conversation_id = $1 AND sender_id <> $2 AND NOT is_read RETURNING id',
      [conversationId, readerId]);
  }

  async unreadCount(userId) {
    const row = await this.db.one(
      `SELECT COUNT(*) AS n FROM messages m JOIN conversations c ON c.id = m.conversation_id
        WHERE NOT m.is_read AND m.sender_id <> $1 AND (c.buyer_id = $1 OR c.seller_id = $1)`, [userId]);
    return row.n;
  }

  listForUser(userId) {
    return this.db.query(
      `SELECT c.id, v.id AS car_id, v.brand, v.model, v.year, v.price, v.color,
              v.photos ->> 0 AS photo,
              ou.id AS other_id, ou.name AS other_name,
              lm.text AS last_text, lm.created AS last_at,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND NOT m.is_read AND m.sender_id <> $1) AS unread
         FROM conversations c
         JOIN v_cars v ON v.id = c.car_id
         JOIN users ou ON ou.id = CASE WHEN c.buyer_id = $1 THEN c.seller_id ELSE c.buyer_id END
         LEFT JOIN LATERAL (SELECT text, ${MS('created_at')} AS created
                              FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) lm ON TRUE
        WHERE c.buyer_id = $1 OR c.seller_id = $1
        ORDER BY COALESCE(lm.created, ${MS('c.created_at')}) DESC`,
      [userId]);
  }

  /** Шапка диалога: собеседник и объявление. */
  async header(conversation, userId) {
    const otherId = conversation.buyer_id === userId ? conversation.seller_id : conversation.buyer_id;
    const [other, car] = await Promise.all([
      this.db.one('SELECT id, name FROM users WHERE id = $1', [otherId]),
      this.db.one('SELECT id, brand, model, year, price, color, status, photos ->> 0 AS photo FROM v_cars WHERE id = $1', [conversation.car_id]),
    ]);
    return { other, car };
  }
}

module.exports = ChatRepository;
