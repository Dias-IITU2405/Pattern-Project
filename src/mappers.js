'use strict';
// DTO-мапперы: строка БД → объект для API (лишнее скрываем, нужное добавляем).
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone });

function carDto(r, viewerId) {
  return {
    id: r.id, brand: r.brand, model: r.model, year: r.year, price: r.price, mileage: r.mileage,
    city: r.city, body: r.body, fuel: r.fuel, transmission: r.transmission, drive: r.drive,
    color: r.color, engine: r.engine, description: r.description, photos: r.photos || [],
    status: r.status, views: r.views, created: r.created, user_id: r.user_id,
    seller: { id: r.user_id, name: r.seller_name, phone: r.seller_phone },
    is_fav: !!r.is_fav, is_owner: !!viewerId && r.user_id === viewerId,
  };
}

const carTitle = (c) => `${c.brand} ${c.model} ${c.year}`;

module.exports = { publicUser, carDto, carTitle };
