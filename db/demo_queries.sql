-- Запросы для демонстрации в pgAdmin (Query Tool). Выполнять по одному: выделить запрос и нажать F5.

-- 1. Последние объявления в читаемом виде (с названиями марки, модели, города).
--    Запустить ДО и ПОСЛЕ создания объявления на сайте — сверху появится новая строка.
SELECT id, brand, model, year, price, mileage, city, status, created_at
FROM v_cars
ORDER BY id DESC
LIMIT 5;

-- 2. То же самое «как лежит в таблице» — только таблица cars, справочники в виде id.
SELECT * FROM cars ORDER BY id DESC LIMIT 5;

-- 3. Фотографии новой записи (отдельная таблица car_photos, связь по car_id).
SELECT p.id, p.car_id, p.url, p.position
FROM car_photos p
WHERE p.car_id = (SELECT max(id) FROM cars);

-- 4. Новое объявление вместе с продавцом (связь cars → users).
SELECT c.id, b.name AS brand, m.name AS model, c.year, c.price, u.name AS seller, u.email
FROM cars c
JOIN models m ON m.id = c.model_id
JOIN brands b ON b.id = m.brand_id
JOIN users  u ON u.id = c.user_id
WHERE c.id = (SELECT max(id) FROM cars);

-- 5. Сколько всего объявлений (было 16 в демо-данных, станет 17).
SELECT count(*) AS total FROM cars;
