'use strict';
/**
 * ПАТТЕРН: Facade (структурный) — часть 2 из 3
 *
 * Один метод фасада (например, create) за кулисами: проверяет данные, находит
 * или создаёт марку и модель, сопоставляет названия с id справочников,
 * сохраняет объявление и фото. Снаружи — один простой вызов.
 *
 * Для каталога используются Builder (CarQueryBuilder) и Strategy (сортировка).
 */
const HttpError = require('../http/HttpError');
const CarQueryBuilder = require('../db/CarQueryBuilder');
const { getSortStrategy } = require('../strategies/sorting');
const { str, optInt, validateCar } = require('../validation');
const { carDto } = require('../mappers');

const PER_PAGE = 12;

class CarService {
  constructor(cars, refs, favorites) { this.cars = cars; this.refs = refs; this.favorites = favorites; }

  /** Каталог с фильтрами. q — объект параметров запроса (URLSearchParams → plain). */
  async list(q, viewer) {
    const page = Math.max(1, optInt(q.page, 1, 100000) || 1);
    const built = new CarQueryBuilder()
      .onlyActive()
      .brand(str(q.brand, 60)).model(str(q.model, 60).replace(/[%_]/g, ''))
      .city(str(q.city, 60)).body(str(q.body, 60)).fuel(str(q.fuel, 60))
      .transmission(str(q.transmission, 60)).drive(str(q.drive, 60))
      .text(str(q.q, 80).replace(/[%_]/g, ''))
      .priceBetween(optInt(q.priceFrom), optInt(q.priceTo))
      .yearBetween(optInt(q.yearFrom), optInt(q.yearTo))
      .mileageTo(optInt(q.mileageTo))
      .sortBy(getSortStrategy(q.sort))
      .page(page, PER_PAGE)
      .forViewer(viewer && viewer.id)
      .build();
    const { items, total } = await this.cars.search(built);
    return { items: items.map((r) => carDto(r, viewer && viewer.id)), total, page, pages: Math.max(1, Math.ceil(total / PER_PAGE)) };
  }

  async get(id, viewer) {
    const row = await this.cars.findById(id, viewer && viewer.id);
    const isOwner = viewer && row && viewer.id === row.user_id;
    if (!row || (row.status === 'hidden' && !isOwner)) throw new HttpError(404, 'Объявление не найдено');
    if (!isOwner) await this.cars.incrementViews(id);
    return carDto(row, viewer && viewer.id);
  }

  async mine(user) {
    const built = new CarQueryBuilder().ownedBy(user.id).forViewer(user.id).page(1, 200).build();
    const { items } = await this.cars.search(built);
    return items.map((r) => carDto(r, user.id));
  }

  async create(user, body) {
    const data = await this.#resolve(validateCar(body));
    return this.cars.create(user.id, data);
  }

  async update(user, id, body) {
    await this.#ownedBy(user, id);
    await this.cars.update(id, await this.#resolve(validateCar(body)));
  }

  async setStatus(user, id, status) {
    if (!['active', 'sold', 'hidden'].includes(status)) throw new HttpError(400, 'Некорректный статус');
    await this.#ownedBy(user, id);
    await this.cars.setStatus(id, status);
  }

  async remove(user, id) {
    await this.#ownedBy(user, id);
    await this.cars.remove(id);
  }

  // ----- избранное -----
  async favoritesList(user) {
    const built = new CarQueryBuilder().inFavoritesOf(user.id).notHidden().forViewer(user.id).page(1, 200).build();
    const { items } = await this.cars.search(built);
    return items.map((r) => carDto(r, user.id));
  }
  async addFavorite(user, carId) {
    if (!(await this.cars.exists(carId))) throw new HttpError(404, 'Объявление не найдено');
    await this.favorites.add(user.id, carId);
  }
  removeFavorite(user, carId) { return this.favorites.remove(user.id, carId); }

  async facets() {
    const [brands, cities] = await Promise.all([this.refs.brandsWithCounts(), this.refs.citiesWithCounts()]);
    return { brands, cities };
  }

  // ----- внутреннее -----
  async #ownedBy(user, id) {
    const car = await this.cars.ownerOf(id);
    if (!car) throw new HttpError(404, 'Объявление не найдено');
    if (car.user_id !== user.id) throw new HttpError(403, 'Это не ваше объявление');
  }

  /** Названия из формы → id справочников. */
  async #resolve(d) {
    const cityId = await this.refs.idByName('city', d.city);
    if (!cityId) throw new HttpError(400, 'Неизвестный город');
    const opt = async (kind, name, label) => {
      if (!name) return null;
      const id = await this.refs.idByName(kind, name);
      if (!id) throw new HttpError(400, `Некорректное значение: ${label}`);
      return id;
    };
    const brandId = await this.refs.ensureBrand(d.brand);
    return {
      modelId: await this.refs.ensureModel(brandId, d.model),
      cityId,
      bodyId: await opt('body', d.body, 'кузов'),
      fuelId: await opt('fuel', d.fuel, 'топливо'),
      transmissionId: await opt('transmission', d.transmission, 'КПП'),
      driveId: await opt('drive', d.drive, 'привод'),
      colorId: await this.refs.colorIdByHex(d.colorHex),
      year: d.year, price: d.price, mileage: d.mileage,
      engine: d.engine, description: d.description, photos: d.photos,
    };
  }
}

module.exports = CarService;
