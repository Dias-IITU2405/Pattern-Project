'use strict';
/**
 * ПАТТЕРН: Observer (поведенческий)
 *
 *  Subject  — ChatEvents: хранит список наблюдателей, умеет attach / detach / notify.
 *  Observer — любой объект с методом update(event).
 *
 * ChatService при каждом новом сообщении вызывает subject.notify(...), не зная,
 * кто и что с этим событием сделает. Наблюдатели:
 *   - ConsoleLogObserver — пишет событие в лог сервера;
 *   - SseClientObserver  — по одному на каждую открытую вкладку браузера:
 *     если сообщение адресовано этому пользователю, отправляет его в браузер
 *     через Server-Sent Events, и чат обновляется мгновенно, без опроса.
 */
class ChatEvents {
  #observers = new Set();

  attach(observer) { this.#observers.add(observer); }
  detach(observer) { this.#observers.delete(observer); }

  notify(event) {
    for (const o of this.#observers) {
      try { o.update(event); } catch (e) { console.error('[observer]', e.message); }
    }
  }

  get size() { return this.#observers.size; }
}

class ConsoleLogObserver {
  update(e) {
    console.log(`[chat] сообщение #${e.messageId} в диалоге ${e.conversationId}: ${e.senderId} → ${e.recipientId}`);
  }
}

class SseClientObserver {
  constructor(userId, res) { this.userId = userId; this.res = res; }

  update(e) {
    if (e.recipientId !== this.userId) return;
    this.res.write(`event: message\ndata: ${JSON.stringify({ conversationId: e.conversationId, messageId: e.messageId })}\n\n`);
  }
}

module.exports = { ChatEvents, ConsoleLogObserver, SseClientObserver };
