'use strict';
class FavoriteRepository {
  constructor(db) { this.db = db; }

  async add(userId, carId) {
    await this.db.query(
      'INSERT INTO favorites (user_id, car_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING car_id', [userId, carId]);
  }

  async remove(userId, carId) {
    await this.db.query('DELETE FROM favorites WHERE user_id = $1 AND car_id = $2 RETURNING car_id', [userId, carId]);
  }
}

module.exports = FavoriteRepository;
