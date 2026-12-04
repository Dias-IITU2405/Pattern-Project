'use strict';
/**
 * ПАТТЕРН: Builder (порождающий)
 *
 * Пошагово (цепочкой вызовов) собирает сложный параметризованный SQL-запрос
 * каталога из набора необязательных фильтров. Результат — готовый объект
 * { dataSql, dataParams, countSql, countParams }, который получается
 * методом build(). Значения всегда передаются параметрами ($1, $2, …),
 * поэтому SQL-инъекции невозможны.
 *
 *   const q = new CarQueryBuilder()
 *     .onlyActive().brand('Toyota').priceBetween(null, 15000000)
 *     .sortBy(new PriceAscending()).page(1, 12).build();
 */
const { NewestFirst } = require('../strategies/sorting');

class CarQueryBuilder {
  #where = [];       // { sql: 'brand = ?', values: [...] }
  #sort = new NewestFirst();
  #limit = 12;
  #offset = 0;
  #viewerId = null;

  #add(sql, ...values) { this.#where.push({ sql, values }); return this; }

  onlyActive() { return this.#add("status = 'active'"); }
  ownedBy(userId) { return this.#add('user_id = ?', userId); }
  inFavoritesOf(userId) { return this.#add('id IN (SELECT car_id FROM favorites WHERE user_id = ?)', userId); }
  notHidden() { return this.#add("status <> 'hidden'"); }

  brand(v) { return v ? this.#add('brand = ?', v) : this; }
  model(v) { return v ? this.#add('model ILIKE ?', `%${v}%`) : this; }
  city(v) { return v ? this.#add('city = ?', v) : this; }
  body(v) { return v ? this.#add('body = ?', v) : this; }
  fuel(v) { return v ? this.#add('fuel = ?', v) : this; }
  transmission(v) { return v ? this.#add('transmission = ?', v) : this; }
  drive(v) { return v ? this.#add('drive = ?', v) : this; }

  text(v) { return v ? this.#add("(brand || ' ' || model || ' ' || description) ILIKE ?", `%${v}%`) : this; }

  priceBetween(from, to) {
    if (from != null) this.#add('price >= ?', from);
    if (to != null) this.#add('price <= ?', to);
    return this;
  }
  yearBetween(from, to) {
    if (from != null) this.#add('year >= ?', from);
    if (to != null) this.#add('year <= ?', to);
    return this;
  }
  mileageTo(v) { return v != null ? this.#add('mileage <= ?', v) : this; }

  /** Стратегия сортировки (паттерн Strategy). */
  sortBy(strategy) { this.#sort = strategy; return this; }

  page(page, perPage = 12) {
    this.#limit = perPage;
    this.#offset = (Math.max(1, page) - 1) * perPage;
    return this;
  }

  /** Добавить в результат признак «в избранном у этого пользователя». */
  forViewer(userId) { this.#viewerId = userId || null; return this; }

  /** Превращает «?» в $1, $2, … */
  static #number(sql, start = 1) {
    let n = start - 1;
    return sql.replace(/\?/g, () => `$${++n}`);
  }

  build() {
    const whereSql = this.#where.length ? 'WHERE ' + this.#where.map((w) => w.sql).join(' AND ') : '';
    const whereValues = this.#where.flatMap((w) => w.values);

    // запрос данных: [viewerId?] + значения фильтров + limit + offset
    const dataParams = [];
    let favExpr = 'FALSE';
    if (this.#viewerId) {
      dataParams.push(this.#viewerId);
      favExpr = 'EXISTS (SELECT 1 FROM favorites f WHERE f.car_id = v_cars.id AND f.user_id = $1)';
    }
    const whereNumbered = CarQueryBuilder.#number(whereSql, dataParams.length + 1);
    dataParams.push(...whereValues);
    const limitIdx = dataParams.length + 1;
    dataParams.push(this.#limit, this.#offset);

    const dataSql = `SELECT v_cars.*, ${favExpr} AS is_fav FROM v_cars ${whereNumbered} ` +
      `ORDER BY ${this.#sort.orderBy()} LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`;

    const countSql = `SELECT COUNT(*) AS n FROM v_cars ${CarQueryBuilder.#number(whereSql)}`;
    return { dataSql, dataParams, countSql, countParams: whereValues };
  }
}

module.exports = CarQueryBuilder;
