'use strict';
// Репозиторий справочников (марки, модели, города, типы кузова и т. д.).
const SIMPLE_TABLES = {
  city: 'cities',
  body: 'body_types',
  fuel: 'fuel_types',
  transmission: 'transmissions',
  drive: 'drive_types',
};

class RefRepository {
  constructor(db) { this.db = db; }

  /** id записи простого справочника по названию или null. */
  async idByName(kind, name) {
    const table = SIMPLE_TABLES[kind];
    if (!table) throw new Error('Неизвестный справочник: ' + kind);
    const row = await this.db.one(`SELECT id FROM ${table} WHERE name = $1`, [name]);
    return row ? row.id : null;
  }

  async colorIdByHex(hex) {
    if (!hex) return null;
    const row = await this.db.one('SELECT id FROM colors WHERE lower(hex) = lower($1)', [hex]);
    return row ? row.id : null;
  }

  /** Находит марку или создаёт новую (регистр не важен). */
  async ensureBrand(name) {
    await this.db.query('INSERT INTO brands (name) VALUES ($1) ON CONFLICT (lower(name)) DO NOTHING RETURNING id', [name]);
    return (await this.db.one('SELECT id FROM brands WHERE lower(name) = lower($1)', [name])).id;
  }

  /** Находит модель марки или создаёт новую. */
  async ensureModel(brandId, name) {
    await this.db.query('INSERT INTO models (brand_id, name) VALUES ($1, $2) ON CONFLICT (brand_id, lower(name)) DO NOTHING RETURNING id', [brandId, name]);
    return (await this.db.one('SELECT id FROM models WHERE brand_id = $1 AND lower(name) = lower($2)', [brandId, name])).id;
  }

  brandsWithCounts() {
    return this.db.query("SELECT brand, COUNT(*) AS n FROM v_cars WHERE status = 'active' GROUP BY brand ORDER BY brand");
  }

  citiesWithCounts() {
    return this.db.query("SELECT city, COUNT(*) AS n FROM v_cars WHERE status = 'active' GROUP BY city ORDER BY n DESC, city");
  }
}

module.exports = RefRepository;
