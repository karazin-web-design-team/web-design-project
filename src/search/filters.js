/**
 * Модель фільтрів та їх санітизація.
 *
 * Фільтри — це простий об'єкт:
 *   {
 *     query:     string,              // пошук за назвою
 *     type:      'movie'|'series'|'anime'|null,   // null = «усі типи»
 *     genres:    string[],            // множинний вибір
 *     yearFrom:  number|null,         // включно
 *     yearTo:    number|null,         // включно
 *     minRating: number|null,         // мінімальний цілий бал
 *   }
 *
 * `sanitizeFilters` приймає що завгодно і завжди повертає коректний об'єкт.
 */
import {
    DEFAULT_TYPE,
    MAX_GENRES_SELECTED,
    MAX_QUERY_LENGTH,
    RATING_MAX,
    YEAR_MAX,
    YEAR_MIN,
} from './config.js';
import { normalizeType } from './catalog.js';
import { normalizeText } from './text.js';

export const DEFAULT_FILTERS = Object.freeze({
    query: '',
    type: DEFAULT_TYPE,
    genres: Object.freeze([]),
    yearFrom: null,
    yearTo: null,
    minRating: null,
});

function toBoundedInteger(value, min, max) {
    if (value === null || value === undefined || value === '') return null;
    const number = typeof value === 'number' ? value : Number(String(value).trim());
    if (!Number.isFinite(number)) return null;
    return Math.min(max, Math.max(min, Math.trunc(number)));
}

/** Прибирає зайві пробіли та обрізає занадто довгий запит. */
export function cleanQuery(value) {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LENGTH) : '';
}

function cleanGenres(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const result = [];
    for (const entry of value) {
        if (typeof entry !== 'string') continue;
        const genre = entry.trim();
        const key = normalizeText(genre);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        result.push(genre);
        if (result.length >= MAX_GENRES_SELECTED) break;
    }
    return result;
}

/** true, якщо «Від» > «До» (до виправлення). */
export function isReversedYearRange(filters) {
    const from = toBoundedInteger(filters?.yearFrom, YEAR_MIN, YEAR_MAX);
    const to = toBoundedInteger(filters?.yearTo, YEAR_MIN, YEAR_MAX);
    return from !== null && to !== null && from > to;
}

export function sanitizeFilters(raw) {
    const source = raw !== null && typeof raw === 'object' ? raw : {};

    let type;
    if (source.type === null || source.type === '') type = null;
    else if (source.type === undefined) type = DEFAULT_TYPE;
    else type = normalizeType(source.type) ?? DEFAULT_TYPE;

    let yearFrom = toBoundedInteger(source.yearFrom, YEAR_MIN, YEAR_MAX);
    let yearTo = toBoundedInteger(source.yearTo, YEAR_MIN, YEAR_MAX);
    if (yearFrom !== null && yearTo !== null && yearFrom > yearTo) {
        [yearFrom, yearTo] = [yearTo, yearFrom];
    }

    let minRating = toBoundedInteger(source.minRating, 0, RATING_MAX);
    if (minRating !== null && minRating <= 0) minRating = null;

    return {
        query: cleanQuery(source.query),
        type,
        genres: cleanGenres(source.genres),
        yearFrom,
        yearTo,
        minRating,
    };
}

/** Чи накладені додаткові обмеження поверх типу (жанр / рік / оцінка). */
export function hasExtraFilters(filters) {
    return (
        filters.genres.length > 0 ||
        filters.yearFrom !== null ||
        filters.yearTo !== null ||
        filters.minRating !== null
    );
}
