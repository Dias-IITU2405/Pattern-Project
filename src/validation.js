'use strict';
// Проверка и очистка входных данных (общая для сервисов).
const HttpError = require('./http/HttpError');

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v, min, max) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
/** Необязательное число из query-строки: '' / null → null. */
const optInt = (v, min = 0, max = 10_000_000_000) => (v === null || v === undefined || v === '' ? null : int(v, min, max));

function validateCar(b) {
  const car = {
    brand: str(b.brand, 40), model: str(b.model, 60),
    year: int(b.year, 1950, new Date().getFullYear() + 1),
    price: int(b.price, 1, 10_000_000_000),
    mileage: int(b.mileage === '' || b.mileage == null ? 0 : b.mileage, 0, 5_000_000),
    city: str(b.city, 40), body: str(b.body, 30), fuel: str(b.fuel, 30),
    transmission: str(b.transmission, 30), drive: str(b.drive, 30),
    colorHex: str(b.color, 7), engine: str(b.engine, 30), description: str(b.description, 4000),
  };
  if (!car.brand) throw new HttpError(400, 'Укажите марку');
  if (!car.model) throw new HttpError(400, 'Укажите модель');
  if (car.year === null) throw new HttpError(400, 'Некорректный год выпуска');
  if (car.price === null) throw new HttpError(400, 'Некорректная цена');
  if (car.mileage === null) throw new HttpError(400, 'Некорректный пробег');
  if (!car.city) throw new HttpError(400, 'Укажите город');
  const photos = Array.isArray(b.photos) ? b.photos : [];
  car.photos = photos.filter((p) => typeof p === 'string' && /^\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(p)).slice(0, 10);
  return car;
}

module.exports = { str, int, optInt, validateCar };
