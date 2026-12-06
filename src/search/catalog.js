/**
 * Шар даних: перетворює «сирий» JSON на безпечний каталог та індекс для пошуку.
 *
 * Принцип 1 (стійкість): жоден запис JSON не може зламати застосунок. Некоректні записи
 * відкидаються (причини — у `report`), а відсутні другорядні поля отримують безпечні
 * значення (null / [] / '') — undefined у UI не потрапляє.
 *
 * Принцип 2 (масштаб): каталог розрахований на сотні тисяч записів (перевірено на ~140 тис.).
 * Тому пошуковий індекс — це «структура масивів», а не об'єкт на кожен тайтл:
 *   norms[i]       нормалізована назва (рядок)
 *   typeCodes[i]   код типу (індекс у TYPE_OPTIONS)
 *   years[i]       рік або 0, якщо невідомий
 *   ratings10[i]   оцінка × 10 (округлена вниз) або 0, якщо невідома
 *   genreMasks     бітові маски жанрів, `maskWords` 32-бітних слів на тайтл
 * Усі масиви йдуть у тому самому порядку, що й `items` (порядок показу за замовчуванням).
 */
import { DEFAULT_ORDER, RATING_MAX, TYPE_OPTIONS, YEAR_MAX, YEAR_MIN } from './config.js';
import { now, SLICE_MS, yieldToMain } from './scheduler.js';
import { normalizeText } from './text.js';

export class CatalogError extends Error {
    constructor(message) {
        super(message);
        this.name = 'CatalogError';
    }
}

const TYPE_ALIASES = new Map(
    Object.entries({
        movie: 'movie',
        movies: 'movie',
        film: 'movie',
        films: 'movie',
        фільм: 'movie',
        фільми: 'movie',
        series: 'series',
        serial: 'series',
        serials: 'series',
        tv: 'series',
        show: 'series',
        'tv show': 'series',
        'tv series': 'series',
        серіал: 'series',
        серіали: 'series',
        anime: 'anime',
        аніме: 'anime',
    }).map(([alias, type]) => [normalizeText(alias), type])
);

// Різних значень type у файлі лише кілька — кешуємо, щоб не нормалізувати рядок 140 тис. разів.
const typeCache = new Map();

/** 'Movie' | 'фільм' | 'TV' → 'movie' | 'series' | 'anime'; невідоме → null. */
export function normalizeType(value) {
    if (typeof value !== 'string') return TYPE_ALIASES.get(normalizeText(value)) ?? null;
    let type = typeCache.get(value);
    if (type === undefined) {
        type = TYPE_ALIASES.get(normalizeText(value)) ?? null;
        if (typeCache.size < 500) typeCache.set(value, type); // обмеження: ввід користувача не має роздувати кеш
    }
    return type;
}

/** 2024 | '2024' | '2019–2023' → 2024 | 2024 | 2019; сміття → null. */
export function parseYear(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number' && Number.isInteger(value)) {
        return value >= YEAR_MIN && value <= YEAR_MAX ? value : null;
    }
    const match = String(value).match(/\b\d{4}\b/);
    const year = match ? Number(match[0]) : NaN;
    return Number.isInteger(year) && year >= YEAR_MIN && year <= YEAR_MAX ? year : null;
}

/** 8.6 | '8.6' | '8,6' → 8.6; поза (0, 10] або не число → null (0 вважається «немає оцінки»). */
export function parseRating(value) {
    if (value === null || value === undefined || value === '') return null;
    let number = typeof value === 'number' ? value : Number(value); // Number() сам ігнорує пробіли по краях
    if (Number.isNaN(number) && typeof value === 'string') number = Number(value.trim().replace(',', '.'));
    return Number.isFinite(number) && number > 0 && number <= RATING_MAX ? number : null;
}

/** Рядок для відображення оцінки; порожній рядок, якщо оцінки немає. */
export function formatRating(value) {
    const rating = parseRating(value);
    return rating === null ? '' : rating.toFixed(1);
}

/** Оцінка × 10 цілим числом (округлення вниз: 7.96 → 79, тож «≥ 8» його не пропустить). */
function toRating10(rating) {
    return rating === null ? 0 : Math.floor(rating * 10 + 1e-9);
}

function toStringList(value) {
    if (Array.isArray(value)) return value.filter((entry) => typeof entry === 'string');
    if (typeof value === 'string') return value.split(/[,;|]/);
    return [];
}

/** { genres: ['Drama', 'War'], genre: 'Drama, War', keys: ['drama', 'war'] } для одного запису. */
function parseGenres(raw) {
    const seen = new Set();
    const genres = [];
    const keys = [];
    for (const entry of [...toStringList(raw.genres), ...toStringList(raw.genre)]) {
        const genre = entry.replace(/\s+/g, ' ').trim().slice(0, 40);
        const key = normalizeText(genre);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        genres.push(genre);
        keys.push(key);
    }
    return { genres: Object.freeze(genres), genre: genres.slice(0, 2).join(', '), keys, bits: null };
}

/**
 * Різних рядків жанрів у файлі лише кілька сотень («Drama, War», «Comedy»…), а записів — 140 тис.
 * Тому розбір жанрів кешується за сирим рядком, а масив `genres` розділяється між записами.
 */
function genreInfoFor(raw, cache) {
    if (cache && typeof raw.genre === 'string' && raw.genres === undefined) {
        let info = cache.get(raw.genre);
        if (info === undefined) {
            info = parseGenres(raw);
            if (cache.size < 5000) cache.set(raw.genre, info);
        }
        return info;
    }
    return parseGenres(raw);
}

const WHITESPACE_RUN = /\s\s|[^\S ]/;

/**
 * Один запис JSON → безпечний тайтл або причина відмови.
 * Додаткові поля (режисер, актори, постер…) зберігаються як є — вони знадобляться повній картці.
 * Повертає також `genreInfo` (внутрішнє — для побудови індексу).
 */
export function normalizeItem(raw, genreCache = null) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        return { item: null, reason: 'not-an-object' };
    }

    let rawId = raw.id;
    if (typeof rawId === 'string') rawId = rawId.trim();
    else if (typeof rawId === 'number') rawId = String(rawId);
    else rawId = '';
    if (!rawId) return { item: null, reason: 'no-id' };

    let title = raw.title;
    if (typeof title === 'number') title = String(title);
    if (typeof title !== 'string') return { item: null, reason: 'no-title' };
    title = title.trim();
    if (WHITESPACE_RUN.test(title)) title = title.replace(/\s+/g, ' '); // зайві/нестандартні пробіли — рідкість
    if (!title) return { item: null, reason: 'no-title' };

    const type = normalizeType(raw.type);
    if (!type) return { item: null, reason: 'bad-type' };

    const genreInfo = genreInfoFor(raw, genreCache);

    return {
        item: {
            ...raw,
            id: rawId,
            title,
            type,
            year: parseYear(raw.year),
            rating: parseRating(raw.rating),
            genres: genreInfo.genres,
            genre: genreInfo.genre,
        },
        reason: null,
        genreInfo,
    };
}

const MAX_SKIPPED_SAMPLE = 50;
/**
 * Перестановка індексів для порядку показу. null = «як у файлі».
 *
 * Сортування підрахунком за цілим ключем (O(n + K), без компаратора, стабільне):
 *   'newest': ключ = рік × 128 + оцінка×10;  'rating': ключ = оцінка×10 × 4096 + рік.
 * Старший ключ — першим; при рівних ключах зберігається порядок файлу.
 */
function computeOrder(mode, years, ratings10, count) {
    if (mode === 'file') return null;

    const byRating = mode === 'rating';
    const maxKey = 524287; // 4095 × 128 + 127 = 127 × 4096 + 4095
    const keys = new Int32Array(count);
    for (let i = 0; i < count; i += 1) {
        keys[i] = byRating ? ratings10[i] * 4096 + years[i] : years[i] * 128 + ratings10[i];
    }

    const offsets = new Uint32Array(maxKey + 2);
    for (let i = 0; i < count; i += 1) offsets[maxKey - keys[i] + 1] += 1;
    for (let b = 1; b < offsets.length; b += 1) offsets[b] += offsets[b - 1];

    const order = new Int32Array(count);
    for (let i = 0; i < count; i += 1) order[offsets[maxKey - keys[i]]++] = i;
    return order;
}

/**
 * Побудова каталогу як генератор: після кожної порції (~SLICE_MS мс роботи) робить `yield`.
 * Один код — два способи запуску:
 *   createCatalog       — синхронно, до кінця (тести, скрипти, невеликі каталоги);
 *   createCatalogAsync  — порціями з віддачею керування браузеру (UI не «замерзає»).
 */
function* buildCatalog(raw, { silent = false, order: orderMode = DEFAULT_ORDER } = {}) {
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : null;
    if (!list) throw new CatalogError('Дані каталогу мають бути масивом тайтлів.');

    const typeIds = TYPE_OPTIONS.map((option) => option.id);

    // ---- Прохід 1: нормалізація, відсів, збір колонок у порядку файлу ----
    const genreCache = new Map();
    const genreBit = new Map(); // нормалізований жанр → номер біта
    const genreDisplay = [];
    const byId = new Map();
    const staged = [];
    const stagedInfo = [];
    const skipped = [];
    const reasons = {};
    let skippedCount = 0;

    const skip = (index, reason) => {
        skippedCount += 1;
        reasons[reason] = (reasons[reason] ?? 0) + 1;
        if (skipped.length < MAX_SKIPPED_SAMPLE) skipped.push({ index, reason });
    };

    let sliceStart = now();
    for (let index = 0; index < list.length; index += 1) {
        if ((index & 255) === 0 && now() - sliceStart > SLICE_MS) {
            yield;
            sliceStart = now();
        }
        const { item, reason, genreInfo } = normalizeItem(list[index], genreCache);
        if (!item) {
            skip(index, reason);
            continue;
        }
        if (byId.has(item.id)) {
            skip(index, 'duplicate-id');
            continue;
        }
        byId.set(item.id, item);

        if (genreInfo.bits === null) {
            genreInfo.bits = genreInfo.keys.map((key, k) => {
                let bit = genreBit.get(key);
                if (bit === undefined) {
                    bit = genreBit.size;
                    genreBit.set(key, bit);
                    genreDisplay[bit] = genreInfo.genres[k];
                }
                return bit;
            });
        }
        staged.push(item);
        stagedInfo.push(genreInfo);
    }

    const count = staged.length;
    if (count === 0) {
        throw new CatalogError(
            list.length === 0 ? 'Каталог порожній.' : 'У каталозі немає жодного коректного запису.'
        );
    }

    // ---- Колонки у порядку файлу → порядок показу ----
    const fileYears = new Int16Array(count);
    const fileRatings10 = new Uint8Array(count);
    for (let i = 0; i < count; i += 1) {
        fileYears[i] = staged[i].year ?? 0;
        fileRatings10[i] = toRating10(staged[i].rating);
    }
    const order = computeOrder(orderMode, fileYears, fileRatings10, count);

    // ---- Прохід 2: фінальні масиви в порядку показу ----
    const maskWords = Math.max(1, Math.ceil(genreBit.size / 32));
    const items = new Array(count);
    const norms = new Array(count);
    const typeCodes = new Uint8Array(count);
    const years = new Int16Array(count);
    const ratings10 = new Uint8Array(count);
    const genreMasks = new Uint32Array(count * maskWords);
    const counts = Object.fromEntries(typeIds.map((id) => [id, 0]));

    sliceStart = now();
    for (let position = 0; position < count; position += 1) {
        if ((position & 255) === 0 && now() - sliceStart > SLICE_MS) {
            yield;
            sliceStart = now();
        }
        const source = order === null ? position : order[position];
        const item = staged[source];
        items[position] = item;
        norms[position] = normalizeText(item.title);
        typeCodes[position] = typeIds.indexOf(item.type);
        counts[item.type] += 1;
        years[position] = fileYears[source];
        ratings10[position] = fileRatings10[source];
        for (const bit of stagedInfo[source].bits) {
            genreMasks[position * maskWords + (bit >>> 5)] |= 1 << (bit & 31);
        }
    }

    if (skippedCount > 0 && !silent && typeof console !== 'undefined') {
        console.warn(`[catalog] пропущено ${skippedCount} з ${list.length} записів`, reasons, skipped.slice(0, 10));
    }

    const uniqueGenres = [...new Set(genreDisplay)].sort((a, b) => a.localeCompare(b, 'uk'));

    // Важкі поля (140 тис. записів) — НЕперечислювані: React у dev-режимі та DevTools обходять
    // enumerable-властивості пропсів/стану, і з `catalog` у пропсах це давало багатосекундні лаги.
    // Звертатися до `catalog.items`, `catalog.byId` тощо це не заважає.
    const catalog = {
        genres: uniqueGenres,
        size: count,
        report: Object.freeze({
            total: list.length,
            accepted: count,
            skippedCount,
            skipped, // перші записи-приклади (не більше 50)
            reasons,
            counts,
            order: orderMode,
        }),
    };
    Object.defineProperties(catalog, {
        // публічне
        items: { value: items },
        byId: { value: byId },
        // індекс пошуку (внутрішнє, використовується search/query.js)
        norms: { value: norms },
        typeCodes: { value: typeCodes },
        years: { value: years },
        ratings10: { value: ratings10 },
        genreMasks: { value: genreMasks },
        maskWords: { value: maskWords },
        genreBit: { value: genreBit },
    });
    return Object.freeze(catalog);
}

/** Синхронна побудова. Кидає CatalogError, якщо дані непридатні (не масив / жодного коректного запису). */
export function createCatalog(raw, options) {
    const steps = buildCatalog(raw, options);
    for (;;) {
        const step = steps.next();
        if (step.done) return step.value;
    }
}

/**
 * Асинхронна побудова: те саме, але порціями, з віддачею керування між ними.
 * `isCancelled()` перевіряється між порціями — застарілу побудову можна обірвати.
 */
export async function createCatalogAsync(raw, options, isCancelled) {
    const steps = buildCatalog(raw, options);
    for (;;) {
        const step = steps.next();
        if (step.done) return step.value;
        await yieldToMain();
        if (isCancelled?.()) throw new CatalogError('Побудову каталогу скасовано.');
    }
}
