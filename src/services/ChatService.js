'use strict';
/**
 * ПАТТЕРН: Facade (структурный) — часть 3 из 3
 * Скрывает правила чата (нельзя писать самому себе, доступ только участникам диалога)
 * и работу с репозиторием.
 *
 * Здесь же ChatService выступает «издателем» для паттерна Observer:
 * после сохранения сообщения вызывает events.notify(...).
 */
const HttpError = require('../http/HttpError');
const { str, int } = require('../validation');
const { carTitle } = require('../mappers');

class ChatService {
  /** @param {ChatRepository} chat  @param {ChatEvents} events — Subject из паттерна Observer */
  constructor(chat, events) { this.chat = chat; this.events = events; }

  unread(user) { return this.chat.unreadCount(user.id); }

  async conversations(user) {
    const rows = await this.chat.listForUser(user.id);
    return rows.map((r) => ({
      id: r.id,
      car: { id: r.car_id, title: carTitle(r), price: r.price, photo: r.photo || null, color: r.color },
      other: { id: r.other_id, name: r.other_name },
      last_text: r.last_text, last_at: r.last_at, unread: r.unread,
    }));
  }

  /** Открыть диалог по объявлению (создать, если нет) и, при желании, отправить первое сообщение. */
  async start(user, carId, text) {
    const id = int(carId, 1, 1e9);
    const car = id && await this.chat.carBrief(id);
    if (!car || car.status === 'hidden') throw new HttpError(404, 'Объявление не найдено');
    if (car.user_id === user.id) throw new HttpError(400, 'Нельзя писать самому себе');
    let conv = await this.chat.findConversation(id, user.id);
    const convId = conv ? conv.id : await this.chat.createConversation(id, user.id, car.user_id);
    const msg = str(text, 2000);
    if (msg) await this.#send(convId, user.id, car.user_id, msg);
    return convId;
  }

  async thread(user, convId, after) {
    const conv = await this.#participant(user, convId);
    await this.chat.markRead(convId, user.id);
    const [messages, head] = await Promise.all([this.chat.messages(convId, after), this.chat.header(conv, user.id)]);
    const c = head.car;
    return {
      messages, other: head.other,
      car: { id: c.id, title: carTitle(c), price: c.price, photo: c.photo || null, color: c.color, status: c.status },
    };
  }

  async send(user, convId, text) {
    const conv = await this.#participant(user, convId);
    const msg = str(text, 2000);
    if (!msg) throw new HttpError(400, 'Пустое сообщение');
    const recipient = conv.buyer_id === user.id ? conv.seller_id : conv.buyer_id;
    return this.#send(convId, user.id, recipient, msg);
  }

  async #send(convId, senderId, recipientId, text) {
    const m = await this.chat.addMessage(convId, senderId, text);
    this.events.notify({ type: 'message.created', conversationId: convId, messageId: m.id, senderId, recipientId });
    return m.id;
  }

  async #participant(user, convId) {
    const conv = await this.chat.getConversation(convId);
    if (!conv || (conv.buyer_id !== user.id && conv.seller_id !== user.id)) throw new HttpError(404, 'Диалог не найден');
    return conv;
  }
}

module.exports = ChatService;
