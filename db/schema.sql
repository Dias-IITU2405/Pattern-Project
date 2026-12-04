-- =====================================================================
--  AutoMarket KZ — схема базы данных PostgreSQL (+ демо-данные)
--
--  Как запустить в pgAdmin:
--    1. Databases → Create → Database…  → имя: automarket
--    2. ПКМ по базе automarket → Query Tool
--    3. Открыть этот файл (Open File) или вставить текст → F5 (Execute)
--
--  Скрипт можно запускать повторно: он пересоздаёт все объекты.
--  Демо-пароль всех пользователей: demo1234
-- =====================================================================

BEGIN;

-- ---------- 0. Очистка (для повторного запуска) ----------------------
DROP VIEW  IF EXISTS v_cars CASCADE;
DROP TABLE IF EXISTS messages, conversations, favorites, car_photos, cars,
                     sessions, users, models, brands, cities, body_types,
                     fuel_types, transmissions, drive_types, colors CASCADE;
DROP TYPE  IF EXISTS car_status CASCADE;

-- ---------- 1. Справочники (3НФ: повторяющиеся значения вынесены) -----
CREATE TABLE brands (
    id    INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name  VARCHAR(40) NOT NULL
);
CREATE UNIQUE INDEX ux_brands_name ON brands (lower(name));

CREATE TABLE models (
    id        INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    brand_id  INTEGER     NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
    name      VARCHAR(60) NOT NULL
);
CREATE UNIQUE INDEX ux_models_brand_name ON models (brand_id, lower(name));

CREATE TABLE cities (
    id    INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name  VARCHAR(40) NOT NULL UNIQUE
);

CREATE TABLE body_types (
    id    INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name  VARCHAR(30) NOT NULL UNIQUE
);

CREATE TABLE fuel_types (
    id    INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name  VARCHAR(30) NOT NULL UNIQUE
);

CREATE TABLE transmissions (
    id    INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name  VARCHAR(30) NOT NULL UNIQUE
);

CREATE TABLE drive_types (
    id    INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name  VARCHAR(30) NOT NULL UNIQUE
);

CREATE TABLE colors (
    id    INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name  VARCHAR(30) NOT NULL UNIQUE,
    hex   CHAR(7)     NOT NULL UNIQUE CHECK (hex ~ '^#[0-9a-fA-F]{6}$')
);

-- ---------- 2. Пользователи и сессии ---------------------------------
CREATE TABLE users (
    id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name           VARCHAR(60)  NOT NULL CHECK (char_length(name) >= 2),
    email          VARCHAR(120) NOT NULL CHECK (email = lower(email) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    phone          VARCHAR(30)  NOT NULL DEFAULT '',
    password_salt  CHAR(32)     NOT NULL,
    password_hash  CHAR(128)    NOT NULL,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_users_email ON users (email);

CREATE TABLE sessions (
    token       CHAR(64)    PRIMARY KEY,
    user_id     INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_sessions_user ON sessions (user_id);

-- ---------- 3. Объявления --------------------------------------------
CREATE TYPE car_status AS ENUM ('active', 'sold', 'hidden');

CREATE TABLE cars (
    id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id          INTEGER     NOT NULL REFERENCES users(id)         ON DELETE CASCADE,
    model_id         INTEGER     NOT NULL REFERENCES models(id)        ON DELETE RESTRICT,
    city_id          INTEGER     NOT NULL REFERENCES cities(id)        ON DELETE RESTRICT,
    body_type_id     INTEGER              REFERENCES body_types(id)    ON DELETE SET NULL,
    fuel_type_id     INTEGER              REFERENCES fuel_types(id)    ON DELETE SET NULL,
    transmission_id  INTEGER              REFERENCES transmissions(id) ON DELETE SET NULL,
    drive_type_id    INTEGER              REFERENCES drive_types(id)   ON DELETE SET NULL,
    color_id         INTEGER              REFERENCES colors(id)        ON DELETE SET NULL,
    year             SMALLINT    NOT NULL CHECK (year BETWEEN 1950 AND 2100),
    price            BIGINT      NOT NULL CHECK (price > 0),
    mileage          INTEGER     NOT NULL DEFAULT 0 CHECK (mileage >= 0),
    engine           VARCHAR(30) NOT NULL DEFAULT '',
    description      TEXT        NOT NULL DEFAULT '' CHECK (char_length(description) <= 4000),
    status           car_status  NOT NULL DEFAULT 'active',
    views            INTEGER     NOT NULL DEFAULT 0 CHECK (views >= 0),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_cars_status_created ON cars (status, created_at DESC);
CREATE INDEX ix_cars_model          ON cars (model_id);
CREATE INDEX ix_cars_city           ON cars (city_id);
CREATE INDEX ix_cars_price          ON cars (price);
CREATE INDEX ix_cars_year           ON cars (year);
CREATE INDEX ix_cars_user           ON cars (user_id);

CREATE TABLE car_photos (
    id        INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    car_id    INTEGER      NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    url       VARCHAR(200) NOT NULL,
    position  SMALLINT     NOT NULL DEFAULT 0
);
CREATE INDEX ix_car_photos_car ON car_photos (car_id, position);

-- ---------- 4. Избранное (многие-ко-многим) --------------------------
CREATE TABLE favorites (
    user_id     INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    car_id      INTEGER     NOT NULL REFERENCES cars(id)  ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, car_id)
);
CREATE INDEX ix_favorites_car ON favorites (car_id);

-- ---------- 5. Чат ---------------------------------------------------
CREATE TABLE conversations (
    id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    car_id      INTEGER     NOT NULL REFERENCES cars(id)  ON DELETE CASCADE,
    buyer_id    INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seller_id   INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (car_id, buyer_id),
    CHECK (buyer_id <> seller_id)
);
CREATE INDEX ix_conv_buyer  ON conversations (buyer_id);
CREATE INDEX ix_conv_seller ON conversations (seller_id);

CREATE TABLE messages (
    id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    conversation_id  INTEGER     NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id        INTEGER     NOT NULL REFERENCES users(id)         ON DELETE CASCADE,
    text             VARCHAR(2000) NOT NULL CHECK (char_length(btrim(text)) > 0),
    is_read          BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_messages_conv   ON messages (conversation_id, id);
CREATE INDEX ix_messages_unread ON messages (conversation_id) WHERE NOT is_read;

-- ---------- 6. Представление: объявление «плоским» видом --------------
-- Склеивает справочники, фото и продавца. Используется каталогом.
CREATE VIEW v_cars AS
SELECT c.id,
       c.user_id,
       b.name                              AS brand,
       m.name                              AS model,
       c.year,
       c.price,
       c.mileage,
       ci.name                             AS city,
       COALESCE(bt.name, '')               AS body,
       COALESCE(ft.name, '')               AS fuel,
       COALESCE(tr.name, '')               AS transmission,
       COALESCE(dt.name, '')               AS drive,
       COALESCE(co.hex, '')                AS color,
       c.engine,
       c.description,
       c.status::text                      AS status,
       c.views,
       c.created_at,
       (EXTRACT(EPOCH FROM c.created_at) * 1000)::bigint AS created,
       COALESCE((SELECT json_agg(p.url ORDER BY p.position, p.id)
                   FROM car_photos p WHERE p.car_id = c.id), '[]'::json) AS photos,
       u.name                              AS seller_name,
       u.phone                             AS seller_phone
  FROM cars c
  JOIN models        m  ON m.id  = c.model_id
  JOIN brands        b  ON b.id  = m.brand_id
  JOIN cities        ci ON ci.id = c.city_id
  JOIN users         u  ON u.id  = c.user_id
  LEFT JOIN body_types    bt ON bt.id = c.body_type_id
  LEFT JOIN fuel_types    ft ON ft.id = c.fuel_type_id
  LEFT JOIN transmissions tr ON tr.id = c.transmission_id
  LEFT JOIN drive_types   dt ON dt.id = c.drive_type_id
  LEFT JOIN colors        co ON co.id = c.color_id;

-- =====================================================================
--  ДЕМО-ДАННЫЕ
-- =====================================================================

-- ---------- Справочники ----------------------------------------------
INSERT INTO cities (name) VALUES
 ('Алматы'),('Астана'),('Шымкент'),('Караганда'),('Актобе'),('Тараз'),('Павлодар'),
 ('Усть-Каменогорск'),('Семей'),('Атырау'),('Костанай'),('Кызылорда'),('Актау'),
 ('Уральск'),('Петропавловск'),('Туркестан');

INSERT INTO body_types (name) VALUES
 ('Седан'),('Хэтчбек'),('Лифтбек'),('Универсал'),('Внедорожник'),('Кроссовер'),('Купе'),('Минивэн'),('Пикап');

INSERT INTO fuel_types (name) VALUES ('Бензин'),('Дизель'),('Газ-бензин'),('Гибрид'),('Электро');

INSERT INTO transmissions (name) VALUES ('Автомат'),('Механика'),('Вариатор'),('Робот');

INSERT INTO drive_types (name) VALUES ('Передний'),('Задний'),('Полный');

INSERT INTO colors (name, hex) VALUES
 ('Белый','#f2f2f2'),('Серебристый','#c9ccd1'),('Серый','#6d7b8a'),('Чёрный','#101114'),
 ('Синий','#2c3e50'),('Красный','#c1121f'),('Зелёный','#3b5b3a'),('Коричневый','#b5651d'),
 ('Бежевый','#e8e4dc');

INSERT INTO brands (name) VALUES
 ('Audi'),('BMW'),('Chevrolet'),('Ford'),('Honda'),('Hyundai'),('Kia'),('Lada'),('Lexus'),
 ('Mazda'),('Mercedes-Benz'),('Mitsubishi'),('Nissan'),('Skoda'),('Subaru'),('Toyota'),
 ('Volkswagen'),('Volvo');

INSERT INTO models (brand_id, name)
SELECT b.id, v.model
  FROM (VALUES
    ('Toyota','Camry'),('Toyota','Land Cruiser Prado'),('Toyota','RAV4'),
    ('Hyundai','Elantra'),('Hyundai','Tucson'),
    ('Kia','K5'),('Kia','Sportage'),
    ('Chevrolet','Cobalt'),('BMW','X5'),('Mercedes-Benz','E 200'),
    ('Lada','Vesta'),('Lexus','RX 350'),('Volkswagen','Polo'),
    ('Skoda','Octavia'),('Nissan','X-Trail'),('Ford','Mustang'),('Mazda','CX-5')
  ) AS v(brand, model)
  JOIN brands b ON b.name = v.brand;

-- ---------- Пользователи (пароль: demo1234) --------------------------
INSERT INTO users (name, email, phone, password_salt, password_hash) VALUES
 ('Айдар',  'demo@automarket.kz',    '+7 701 111 22 33', 'c2b6689401a1fc135fb850a10bde2919',
  'c2bb9a8467696d1a6bd5d39f5abba47cb9a3938bfcb8207bb0b7b90799db98b7621176bb414011a351ea8e7e9fada242cfe1d7f63e0d155c020bb492c8389508'),
 ('Динара', 'dinara@automarket.kz',  '+7 707 444 55 66', '5ed83a22bff4ad8a586c2cd0361e8f49',
  '6d79320b95de1057652cace061f1db13112b520ee0c4cd1557ec2250691964af8b1e13efa73f9ddaf457d2fb3b7419d275260a9adf901122ac7bd6ef087c8bb9'),
 ('Руслан', 'ruslan@automarket.kz',  '+7 777 888 99 00', 'd752f0eb0da9e0640cc8a704aa71bac2',
  '242ee43a81f7beb299b44c0c73422ade64b5bbbb777f30fb4b515dcebfb8d5280469cf1cc89aa3669ec7c452377c7a0d96afd0d6e6716a62bf770c46ed2c0cdd');

-- ---------- Объявления ------------------------------------------------
INSERT INTO cars (user_id, model_id, city_id, body_type_id, fuel_type_id, transmission_id,
                  drive_type_id, color_id, year, price, mileage, engine, description, created_at)
SELECT u.id, m.id, ci.id, bt.id, ft.id, tr.id, dt.id, co.id,
       v.year, v.price, v.mileage, v.engine, v.descr, now() - (v.age_hours || ' hours')::interval
  FROM (VALUES
    ('demo@automarket.kz',   'Toyota','Camry',              'Алматы',    'Седан',       'Бензин','Автомат', 'Передний','Серебристый',2021,14500000, 48000,'2.5 л','Один владелец, обслуживание у официального дилера. Салон не курили, второй комплект резины в подарок.', 0),
    ('dinara@automarket.kz', 'Toyota','Land Cruiser Prado', 'Астана',    'Внедорожник', 'Дизель','Автомат', 'Полный',  'Синий',       2019,24900000, 87000,'2.8 л','Полная комплектация, кожа, камеры 360, TSS. Без ДТП, состояние отличное.', 7),
    ('ruslan@automarket.kz', 'Hyundai','Elantra',           'Шымкент',   'Седан',       'Бензин','Автомат', 'Передний','Красный',     2022, 9800000, 22000,'2.0 л','Почти новая, гарантия до 2027 года. Торг возможен.', 14),
    ('demo@automarket.kz',   'Kia','K5',                    'Алматы',    'Седан',       'Бензин','Автомат', 'Передний','Белый',       2020,11200000, 61000,'2.0 л','Привезена из Кореи, чистая история. Панорамная крыша, подогревы.', 21),
    ('dinara@automarket.kz', 'Chevrolet','Cobalt',          'Караганда', 'Седан',       'Бензин','Механика','Передний','Серый',       2018, 4300000,112000,'1.5 л','Экономичный городской автомобиль, все ТО по регламенту.', 28),
    ('ruslan@automarket.kz', 'BMW','X5',                    'Алматы',    'Внедорожник', 'Дизель','Автомат', 'Полный',  'Чёрный',      2018,23500000, 94000,'3.0 л','M-пакет, пневмоподвеска, проекция на стекло. Идеальное состояние.', 35),
    ('demo@automarket.kz',   'Mercedes-Benz','E 200',       'Астана',    'Седан',       'Бензин','Автомат', 'Задний',  'Синий',       2017,15900000,103000,'2.0 л','Комфортный бизнес-седан, сервисная книжка, два ключа.', 42),
    ('dinara@automarket.kz', 'Lada','Vesta',                'Актау',     'Седан',       'Бензин','Механика','Передний','Серебристый',2022, 6200000, 31000,'1.6 л','Состояние нового авто, ухоженная, зимой стояла в гараже.', 49),
    ('ruslan@automarket.kz', 'Hyundai','Tucson',            'Атырау',    'Кроссовер',   'Бензин','Автомат', 'Полный',  'Зелёный',     2021,13700000, 52000,'2.0 л','Кроссовер для семьи и города, камера, подогрев руля.', 56),
    ('demo@automarket.kz',   'Lexus','RX 350',              'Алматы',    'Кроссовер',   'Бензин','Автомат', 'Полный',  'Бежевый',     2020,26800000, 59000,'3.5 л','Белый перламутр, красный салон. Все обслуживания у дилера.', 63),
    ('dinara@automarket.kz', 'Volkswagen','Polo',           'Шымкент',   'Седан',       'Бензин','Автомат', 'Передний','Красный',     2019, 6900000, 77000,'1.6 л','Надёжный и экономичный, без вложений.', 70),
    ('ruslan@automarket.kz', 'Skoda','Octavia',             'Астана',    'Лифтбек',     'Бензин','Автомат', 'Передний','Синий',       2020, 9900000, 66000,'1.8 л','Лифтбек с огромным багажником, один хозяин.', 77),
    ('demo@automarket.kz',   'Nissan','X-Trail',            'Караганда', 'Кроссовер',   'Бензин','Вариатор','Полный',  'Серый',       2017, 8700000,128000,'2.5 л','Полный привод, регулярное обслуживание.', 84),
    ('dinara@automarket.kz', 'Toyota','RAV4',               'Алматы',    'Кроссовер',   'Бензин','Автомат', 'Полный',  'Коричневый',  2022,17400000, 28000,'2.0 л','Пробег небольшой, дилерское обслуживание, гарантия.', 91),
    ('ruslan@automarket.kz', 'Kia','Sportage',              'Астана',    'Кроссовер',   'Бензин','Автомат', 'Полный',  'Синий',       2023,16800000, 15000,'2.0 л','Практически новый, комплектация Prestige.', 98),
    ('demo@automarket.kz',   'Ford','Mustang',              'Алматы',    'Купе',        'Бензин','Автомат', 'Задний',  'Красный',     2016,15500000, 71000,'5.0 л','Культовый V8, выхлоп Borla. Для настоящих ценителей.', 105)
  ) AS v(owner_email, brand, model, city, body, fuel, trans, drive, color, year, price, mileage, engine, descr, age_hours)
  JOIN users         u  ON u.email = v.owner_email
  JOIN brands        b  ON b.name  = v.brand
  JOIN models        m  ON m.brand_id = b.id AND m.name = v.model
  JOIN cities        ci ON ci.name = v.city
  JOIN body_types    bt ON bt.name = v.body
  JOIN fuel_types    ft ON ft.name = v.fuel
  JOIN transmissions tr ON tr.name = v.trans
  JOIN drive_types   dt ON dt.name = v.drive
  JOIN colors        co ON co.name = v.color;

COMMIT;

-- Проверка (выполните отдельно):
--   SELECT count(*) FROM cars;            -- 16
--   SELECT brand, model, price, city FROM v_cars ORDER BY price DESC LIMIT 5;
