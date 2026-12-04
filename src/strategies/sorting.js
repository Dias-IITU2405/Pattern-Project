'use strict';
/**
 * ПАТТЕРН: Strategy (поведенческий)
 *
 * Семейство взаимозаменяемых алгоритмов сортировки каталога. У всех одинаковый
 * интерфейс — метод orderBy(), который возвращает фрагмент SQL. Контекст
 * (CarQueryBuilder) не знает, какая именно стратегия ему передана, и просто
 * вызывает orderBy(). Стратегия выбирается по ключу из запроса (?sort=price_asc).
 * Заодно это белый список: произвольный текст в ORDER BY попасть не может.
 */
class SortStrategy {
  /** @returns {string} фрагмент SQL для ORDER BY */
  orderBy() { throw new Error('orderBy() не реализован'); }
}

class NewestFirst extends SortStrategy { orderBy() { return 'created_at DESC, id DESC'; } }
class PriceAscending extends SortStrategy { orderBy() { return 'price ASC, id DESC'; } }
class PriceDescending extends SortStrategy { orderBy() { return 'price DESC, id DESC'; } }
class YearNewestFirst extends SortStrategy { orderBy() { return 'year DESC, id DESC'; } }
class LowestMileageFirst extends SortStrategy { orderBy() { return 'mileage ASC, id DESC'; } }

const registry = {
  new: new NewestFirst(),
  price_asc: new PriceAscending(),
  price_desc: new PriceDescending(),
  year_desc: new YearNewestFirst(),
  mileage_asc: new LowestMileageFirst(),
};

/** Возвращает стратегию по ключу (по умолчанию — «сначала новые»). */
function getSortStrategy(key) {
  return registry[key] || registry.new;
}

module.exports = { SortStrategy, NewestFirst, PriceAscending, PriceDescending, YearNewestFirst, LowestMileageFirst, getSortStrategy };
