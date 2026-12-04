# AutoMarket KZ

Сайт объявлений о продаже автомобилей (по мотивам kolesa.kz). Node.js + PostgreSQL. Учебный проект по дисциплине «Паттерны проектирования».

## Запуск

### 1. База данных (pgAdmin)
1. В pgAdmin: ПКМ по **Databases → Create → Database…**, имя `automarket`.
2. ПКМ по базе `automarket` → **Query Tool**.
3. Откройте файл `db/schema.sql` (значок папки) → нажмите **F5**. Скрипт создаст таблицы и демо-данные (16 объявлений, 3 пользователя). Его можно запускать повторно: он пересоздаёт всё с нуля.

### 2. Сервер
Нужен Node.js 22.9 или новее.

```
cd automarket
npm install
copy .env.example .env      (Mac/Linux: cp .env.example .env)
```
Откройте `.env` и впишите пароль пользователя `postgres` в `PGPASSWORD`. Затем:
```
npm start
```
Откройте http://localhost:3000. Демо-вход: `demo@automarket.kz` / `demo1234` (также `dinara@…`, `ruslan@…`, тот же пароль).

Если сервер пишет «Не удалось подключиться к базе»: проверьте, что PostgreSQL запущен, база `automarket` создана, `schema.sql` выполнен, пароль и порт в `.env` верные.

## Паттерны проектирования (по 2 из каждой группы)

| Группа | Паттерн | Файл | Что делает |
|---|---|---|---|
| Порождающие | **Singleton** | `src/db/Database.js` | Один экземпляр подключения к БД; `new Database()` запрещён, доступ через `getInstance()` |
| Порождающие | **Builder** | `src/db/CarQueryBuilder.js` | Цепочкой собирает SQL каталога из необязательных фильтров |
| Структурные | **Facade** | `src/services/AuthService.js`, `CarService.js`, `ChatService.js` | Простой интерфейс над валидацией, справочниками, репозиториями |
| Структурные | **Decorator** | `src/http/decorators.js` | Обёртки обработчиков: `withAuth`, `withJson`, `withRateLimit`, `withSameOrigin` |
| Поведенческие | **Strategy** | `src/strategies/sorting.js` | Взаимозаменяемые способы сортировки (`?sort=price_asc`) |
| Поведенческие | **Observer** | `src/events/ChatEvents.js` | Новое сообщение → подписчики (лог, SSE-клиенты); чат обновляется мгновенно |

Дополнительно в проекте: слой Repository (`src/repositories/`), DTO-мапперы (`src/mappers.js`), внедрение зависимостей в `server.js`.

Схема слоёв: `Router → Decorators → Service (Facade) → Repository → Database (Singleton) → PostgreSQL`.

## Диаграммы для draw.io

В `docs/diagrams/` лежит код диаграмм в формате Mermaid, в `docs/png/` готовые картинки для просмотра:

| Файл | Что это |
|---|---|
| `01-er-diagram.mmd` | ER-диаграмма базы данных |
| `02-architecture.mmd` | Архитектура приложения |
| `03…08-*.mmd` | UML-диаграммы классов: Singleton, Builder, Facade, Decorator, Strategy, Observer |

**Как вставить в draw.io** (app.diagrams.net): меню **Arrange → Insert → Advanced → Mermaid…**, вставьте содержимое `.mmd` файла, нажмите **Insert**. Одна диаграмма за раз.
Если ваша версия draw.io вставляет диаграмму картинкой, а не редактируемыми фигурами, это нормально. Запасной вариант: открыть код на mermaid.live, экспортировать SVG и перетащить в draw.io, либо взять готовый PNG из `docs/png/`.

## Структура

```
server.js                 точка входа, сборка объектов
db/schema.sql             скрипт БД для pgAdmin (схема + демо-данные)
src/db/                   Database (Singleton), CarQueryBuilder (Builder)
src/repositories/         SQL-запросы
src/services/             Facade
src/http/                 Router, decorators (Decorator), static
src/strategies/           Strategy
src/events/               Observer
public/                   клиент (SPA)
docs/diagrams, docs/png   диаграммы
```
