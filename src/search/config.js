/**
 * Єдине місце для всіх констант пошуку та фільтрації.
 * Хочете змінити поведінку (debounce, ліміт підказок, режим жанрів) — міняйте тут.
 */

/** Типи контенту. `label` — для лівого меню, `singular` — для плашки фільтрів і тегів. */
export const TYPE_OPTIONS = Object.freeze([
    Object.freeze({ id: 'movie', label: 'Фільми', singular: 'Фільм' }),
    Object.freeze({ id: 'series', label: 'Серіали', singular: 'Серіал' }),
    Object.freeze({ id: 'anime', label: 'Аніме', singular: 'Аніме' }),
]);

/** Вкладка за замовчуванням (BR-2): перша в списку — «Фільм». */
export const DEFAULT_TYPE = TYPE_OPTIONS[0].id;

export const TYPE_LABELS = Object.freeze(
    Object.fromEntries(TYPE_OPTIONS.map((type) => [type.id, type.singular]))
);

/** Пошук (US-2). */
export const SEARCH_DEBOUNCE_MS = 300;
export const SUGGESTIONS_LIMIT = 5;
export const MAX_QUERY_LENGTH = 100;

/**
 * Як поєднуються кілька обраних жанрів (BR-3 це не уточнює):
 *  - 'any' — тайтл має хоча б один із жанрів (OR);
 *  - 'all' — тайтл має всі обрані жанри (AND).
 */
export const GENRE_MATCH_MODE = 'any';
export const MAX_GENRES_SELECTED = 30;

/** Межі для року та оцінки. Усе за межами виправляється (clamp) або відкидається. */
export const YEAR_MIN = 1888;
export const YEAR_MAX = new Date().getFullYear() + 5;
export const RATING_MAX = 10;
/** Варіанти «мінімальної оцінки» у плашці фільтрів. */
export const RATING_MIN_OPTIONS = Object.freeze([5, 6, 7, 8, 9]);

/**
 * Скільки чекати на завантаження каталогу (мережа + розбір JSON + побудова індексу),
 * перш ніж показати помилку. Файл на ~140 тис. записів — десятки МБ, на повільному
 * мобільному з'єднанні 10 секунд замало.
 */
export const CATALOG_LOAD_TIMEOUT_MS = 60000;

/**
 * Порядок тайтлів за замовчуванням (коли немає пошукового запиту):
 *  - 'newest' — спочатку новіші, при однаковому році вища оцінка;
 *  - 'rating' — спочатку з вищою оцінкою, при рівній — новіші;
 *  - 'file'   — як у catalog.json.
 * Тайтли без року / оцінки завжди в кінці. Порядок обчислюється один раз при побудові каталогу.
 */
export const DEFAULT_ORDER = 'newest';

/** Каталог показується порціями: DOM не витримає 100+ тисяч карток. */
export const PAGE_SIZE = 48;

/** Скільки тайтлів на секцію головної (з запасом для широких екранів). */
export const HOME_ROW_LIMIT = 8;
