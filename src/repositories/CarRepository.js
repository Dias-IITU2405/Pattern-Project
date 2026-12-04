'use strict';
// Репозиторий объявлений. Фильтры каталога собирает CarQueryBuilder.
class CarRepository {
  constructor(db) { this.db = db; }

  /** Поиск по готовому запросу из CarQueryBuilder. */
  async search(built) {
    const [items, count] = await Promise.all([
      this.db.query(built.dataSql, built.dataParams),
      this.db.one(built.countSql, built.countParams),
    ]);
    return { items, total: count.n };
  }

  findById(id, viewerId) {
    return this.db.one(
      `SELECT v_cars.*, ${viewerId ? 'EXISTS (SELECT 1 FROM favorites f WHERE f.car_id = v_cars.id AND f.user_id = $2)' : 'FALSE'} AS is_fav
         FROM v_cars WHERE id = $1`,
      viewerId ? [id, viewerId] : [id]);
  }

  ownerOf(id) {
    return this.db.one('SELECT id, user_id, status::text AS status FROM cars WHERE id = $1', [id]);
  }

  async create(userId, d) {
    const row = await this.db.one(
      `INSERT INTO cars (user_id, model_id, city_id, body_type_id, fuel_type_id, transmission_id,
                         drive_type_id, color_id, year, price, mileage, engine, description)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [userId, d.modelId, d.cityId, d.bodyId, d.fuelId, d.transmissionId, d.driveId, d.colorId,
        d.year, d.price, d.mileage, d.engine, d.description]);
    await this.replacePhotos(row.id, d.photos);
    return row.id;
  }

  async update(id, d) {
    await this.db.query(
      `UPDATE cars SET model_id=$2, city_id=$3, body_type_id=$4, fuel_type_id=$5, transmission_id=$6,
                       drive_type_id=$7, color_id=$8, year=$9, price=$10, mileage=$11, engine=$12, description=$13
        WHERE id = $1 RETURNING id`,
      [id, d.modelId, d.cityId, d.bodyId, d.fuelId, d.transmissionId, d.driveId, d.colorId,
        d.year, d.price, d.mileage, d.engine, d.description]);
    await this.replacePhotos(id, d.photos);
  }

  /** Заменяет все фото объявления (список URL передаётся одним JSON-параметром). */
  async replacePhotos(carId, urls) {
    await this.db.query('DELETE FROM car_photos WHERE car_id = $1 RETURNING id', [carId]);
    if (!urls.length) return;
    await this.db.query(
      `INSERT INTO car_photos (car_id, url, position)
       SELECT $1, t.url, (t.ord - 1)::smallint
         FROM jsonb_array_elements_text($2::jsonb) WITH ORDINALITY AS t(url, ord)
       RETURNING id`,
      [carId, JSON.stringify(urls)]);
  }

  async setStatus(id, status) {
    await this.db.query('UPDATE cars SET status = $2::car_status WHERE id = $1 RETURNING id', [id, status]);
  }

  async remove(id) {
    await this.db.query('DELETE FROM cars WHERE id = $1 RETURNING id', [id]);
  }

  async incrementViews(id) {
    await this.db.query('UPDATE cars SET views = views + 1 WHERE id = $1 RETURNING id', [id]);
  }

  async exists(id) {
    return !!(await this.db.one('SELECT 1 AS x FROM cars WHERE id = $1', [id]));
  }
}

module.exports = CarRepository;
