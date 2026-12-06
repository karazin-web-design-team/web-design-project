/**
 * Єдина точка відбору тайтлів (BR-1).
 *
 *   filterIds(filters, catalog, { limit })          → string[]  (масив ID)
 *   filterIdsDetailed(filters, catalog, { limit })  → { ids, strategy, effectiveQuery }
 *   suggestTitles(query, catalog, limit)            → { items, strategy, effectiveQuery }
 *   safeFilterIds(filters, catalog, limit)          → string[]  (ніколи не кидає виняток)
 *
 * `filterIds` — тонка обгортка над `filterIdsDetailed`, тож шлях виконання один.
 * `limit` обмежує довжину результату (для головної сторінки, де потрібні лише перші картки).
 *
 * Пошук за назвою — каскад від найточнішого до найтолерантнішого:
 *   1. exact  — збіг / початок назви / початок слова / підрядок / усі слова запиту
 *               (без урахування регістру й діакритики);
 *   2. layout — те саме, але запит «перемкнено» між розкладками ЙЦУКЕН ↔ QWERTY;
 *   3. fuzzy  — слова з друкарськими помилками (Дамерау—Левенштейн, поріг залежить від довжини).
 * Кожен наступний крок виконується лише якщо попередній нічого не знайшов — так
 * толерантність не засмічує видачу, коли точні збіги є.
 *
 * Порядок результатів із запитом: релевантність ↓, оцінка ↓ (з точністю 0.1), далі порядок каталогу.
 * Без запиту — порядок каталогу (див. DEFAULT_ORDER у config.js).
 *
 * Продуктивність (≈140 тис. записів, Node 22): запит без fuzzy — 10–40 мс; fuzzy — 30–80 мс
 * (перший fuzzy-запит ще будує словарний індекс, одноразово).
 */
import { GENRE_MATCH_MODE, MAX_QUERY_LENGTH, SUGGESTIONS_LIMIT, TYPE_OPTIONS } from './config.js';
import { sanitizeFilters } from './filters.js';
import { now, SLICE_MS, yieldToMain } from './scheduler.js';
import { boundedEditDistance, normalizeText, swapKeyboardLayout } from './text.js';

const EMPTY_DETAILS = Object.freeze({ ids: Object.freeze([]), strategy: 'none', effectiveQuery: '' });
const EMPTY_INDICES = new Int32Array(0);
const TYPE_IDS = TYPE_OPTIONS.map((option) => option.id);

const isCatalog = (catalog) =>
    Boolean(catalog) && Array.isArray(catalog.items) && Array.isArray(catalog.norms) && catalog.size > 0;

/* --------------------------- структурні фільтри ---------------------------- */

/** Повертає функцію i → чи проходить тайтл №i фільтри типу / жанру / року / оцінки. */
function makeMatcher(catalog, filters) {
    const { typeCodes, years, ratings10, genreMasks, maskWords, genreBit } = catalog;

    const typeCode = filters.type === null ? -1 : TYPE_IDS.indexOf(filters.type);
    const useYear = filters.yearFrom !== null || filters.yearTo !== null;
    const yearLow = filters.yearFrom ?? 1; // рік 0 = «невідомо» ніколи не проходить діапазон
    const yearHigh = filters.yearTo ?? 32767;
    const minRating10 = filters.minRating === null ? 0 : filters.minRating * 10;

    let selected = null;
    let impossible = false;
    if (filters.genres.length > 0) {
        selected = new Uint32Array(maskWords);
        let unknown = 0;
        for (const genre of filters.genres) {
            const bit = genreBit.get(normalizeText(genre));
            if (bit === undefined) unknown += 1;
            else selected[bit >>> 5] |= 1 << (bit & 31);
        }
        const none = selected.every((word) => word === 0);
        // 'all': невідомий жанр робить збіг неможливим; 'any': неможливо лише коли жодного жанру не знайдено
        impossible = GENRE_MATCH_MODE === 'all' ? unknown > 0 : none;
    }
    const requireAll = GENRE_MATCH_MODE === 'all';

    if (impossible) return () => false;

    return (i) => {
        if (typeCode !== -1 && typeCodes[i] !== typeCode) return false;
        if (useYear) {
            const year = years[i];
            if (year < yearLow || year > yearHigh) return false;
        }
        if (minRating10 !== 0 && ratings10[i] < minRating10) return false;
        if (selected !== null) {
            const base = i * maskWords;
            if (requireAll) {
                for (let w = 0; w < maskWords; w += 1) {
                    if (((genreMasks[base + w] & selected[w]) >>> 0) !== selected[w]) return false;
                }
            } else {
                let any = false;
                for (let w = 0; w < maskWords; w += 1) {
                    if ((genreMasks[base + w] & selected[w]) !== 0) {
                        any = true;
                        break;
                    }
                }
                if (!any) return false;
            }
        }
        return true;
    };
}

/* ------------------------------- пошук за назвою ------------------------------- */

function prepareQuery(raw) {
    const norm = normalizeText(raw);
    return { norm, tokens: norm ? norm.split(' ') : [] };
}

/** Скільки помилок допускаємо в слові: короткі слова — жодної, довгі — до двох. */
function maxEdits(length) {
    if (length <= 3) return 0;
    if (length <= 7) return 1;
    return 2;
}

const MAX_KEY = 100 * 128 + 127; // ключ = релевантність (≤100) × 128 + оцінка×10 (≤100)

/**
 * Стабільне сортування підрахунком за ключем (за спаданням): O(n + K) замість O(n log n),
 * без компаратора. `hit` має йти за зростанням індексу — тоді при рівних ключах зберігається порядок каталогу.
 */
function sortByKeyDescending(hit, keys, n) {
    if (n === 0) return EMPTY_INDICES;
    const offsets = new Uint32Array(MAX_KEY + 2);
    for (let j = 0; j < n; j += 1) offsets[MAX_KEY - keys[j] + 1] += 1;
    for (let b = 1; b < offsets.length; b += 1) offsets[b] += offsets[b - 1];
    const sorted = new Int32Array(n);
    for (let j = 0; j < n; j += 1) sorted[offsets[MAX_KEY - keys[j]]++] = hit[j];
    return sorted;
}

/** Крок 1: точні збіги за один прохід. */
function exactIndices(catalog, match, query) {
    const { norms, ratings10, size } = catalog;
    const hit = new Int32Array(size);
    const keys = new Uint16Array(size);
    const needle = query.norm;
    const { tokens } = query;
    const multiWord = tokens.length > 1;
    let n = 0;

    for (let i = 0; i < size; i += 1) {
        if (!match(i)) continue;
        const norm = norms[i];
        const at = norm.indexOf(needle);

        let tier = 0;
        if (at === 0) {
            tier = norm.length === needle.length ? 100 : 90; // збіг / початок назви
        } else if (at > 0) {
            tier = 70; // підрядок
            // збіг, що починається з нового слова, вищий за збіг усередині слова
            for (let p = at; p !== -1; p = norm.indexOf(needle, p + 1)) {
                if (norm.charCodeAt(p - 1) === 32) {
                    tier = 80;
                    break;
                }
            }
        } else if (multiWord && tokens.every((token) => norm.includes(token))) {
            tier = 60; // усі слова запиту є, але в іншому порядку / не підряд
        }
        if (tier === 0) continue;

        hit[n] = i;
        keys[n] = tier * 128 + ratings10[i];
        n += 1;
    }
    return sortByKeyDescending(hit, keys, n);
}

/*
 * Словарний індекс для fuzzy: слово → номери тайтлів, де воно є.
 * Будується порціями (генератор). Виклик `prewarmSearchIndex` після завантаження каталогу
 * робить це у фоні, тож перший «нечіткий» запит користувача не чекає. Якщо словник ще не готовий,
 * `getVocabulary` добудовує його синхронно (результат однаковий).
 */
const vocabularyState = new WeakMap();

function* vocabularySteps(catalog, state) {
    const postings = new Map();
    const { norms, size } = catalog;
    let sliceStart = now();
    for (let i = 0; i < size; i += 1) {
        if ((i & 1023) === 0 && now() - sliceStart > SLICE_MS) {
            yield;
            sliceStart = now();
        }
        const norm = norms[i];
        if (!norm) continue;
        for (const word of norm.split(' ')) {
            const list = postings.get(word);
            if (list === undefined) postings.set(word, [i]);
            else if (list[list.length - 1] !== i) list.push(i);
        }
    }
    state.vocabulary = { postings, words: [...postings.keys()] };
}

function vocabularyStateFor(catalog) {
    let state = vocabularyState.get(catalog);
    if (!state) {
        state = { vocabulary: null, steps: null };
        state.steps = vocabularySteps(catalog, state);
        vocabularyState.set(catalog, state);
    }
    return state;
}

function getVocabulary(catalog) {
    const state = vocabularyStateFor(catalog);
    while (state.vocabulary === null) state.steps.next();
    return state.vocabulary;
}

/** Фоново будує словник для нечіткого пошуку. Безпечно викликати повторно й одночасно з пошуком. */
export async function prewarmSearchIndex(catalog, isCancelled) {
    if (!isCatalog(catalog)) return;
    const state = vocabularyStateFor(catalog);
    while (state.vocabulary === null) {
        state.steps.next();
        if (state.vocabulary !== null) return;
        await yieldToMain();
        if (isCancelled?.()) return;
    }
}

/** Крок 3: друкарські помилки. Порівнюємо з унікальними словами словника, а не з усіма назвами. */
function fuzzyIndices(catalog, match, query) {
    const { ratings10 } = catalog;
    const { postings, words } = getVocabulary(catalog);
    let totals = null; // Map<номер тайтлу, сума відстаней по всіх словах запиту>

    for (const token of query.tokens) {
        // числа ("2049") шукаємо лише точно: 2048 — це вже інший тайтл, а не друкарська помилка
        const limit = /\d/.test(token) ? 0 : maxEdits(token.length);
        const found = new Map(); // тайтл → найкраща відстань для цього слова

        for (const word of words) {
            let distance;
            if (word.startsWith(token)) {
                distance = 0;
            } else if (limit === 0) {
                continue;
            } else {
                distance = boundedEditDistance(token, word, limit);
                // запит ще набирається: порівнюємо також із початком слова тієї ж довжини
                if (distance > 0 && word.length > token.length) {
                    distance = Math.min(distance, boundedEditDistance(token, word.slice(0, token.length), limit));
                }
                if (distance > limit) continue;
            }
            for (const i of postings.get(word)) {
                if (!match(i)) continue;
                const previous = found.get(i);
                if (previous === undefined || distance < previous) found.set(i, distance);
            }
        }

        if (found.size === 0) return EMPTY_INDICES;
        if (totals === null) {
            totals = found;
        } else {
            const next = new Map();
            for (const [i, distance] of found) {
                const sum = totals.get(i);
                if (sum !== undefined) next.set(i, sum + distance);
            }
            totals = next;
            if (totals.size === 0) return EMPTY_INDICES;
        }
    }

    const hit = Int32Array.from(totals.keys()).sort(); // за зростанням індексу → стабільний порядок
    const keys = new Uint16Array(hit.length);
    for (let j = 0; j < hit.length; j += 1) {
        const score = Math.max(1, 50 - totals.get(hit[j]) * 10);
        keys[j] = score * 128 + ratings10[hit[j]];
    }
    return sortByKeyDescending(hit, keys, hit.length);
}

/** Каскад exact → layout → fuzzy. Повертає індекси тайтлів у порядку релевантності. */
function searchIndices(catalog, match, rawQuery) {
    const raw = typeof rawQuery === 'string' ? rawQuery : String(rawQuery ?? '');
    const query = prepareQuery(raw);
    if (!query.norm) return { indices: EMPTY_INDICES, strategy: 'miss', effectiveQuery: raw.trim() };

    const variants = [{ text: raw, query, isLayout: false }];
    const swapped = swapKeyboardLayout(raw);
    if (swapped) {
        const swappedQuery = prepareQuery(swapped);
        if (swappedQuery.norm) variants.push({ text: swapped, query: swappedQuery, isLayout: true });
    }

    for (const [find, kind] of [[exactIndices, 'exact'], [fuzzyIndices, 'fuzzy']]) {
        for (const variant of variants) {
            const indices = find(catalog, match, variant.query);
            if (indices.length > 0) {
                return {
                    indices,
                    strategy: variant.isLayout ? 'layout' : kind,
                    effectiveQuery: variant.text.trim(),
                };
            }
        }
    }
    return { indices: EMPTY_INDICES, strategy: 'miss', effectiveQuery: raw.trim() };
}

/* -------------------------------- публічний API -------------------------------- */

export function filterIdsDetailed(rawFilters, catalog, { limit = Infinity } = {}) {
    if (!isCatalog(catalog)) return EMPTY_DETAILS;

    const filters = sanitizeFilters(rawFilters);
    const match = makeMatcher(catalog, filters);
    const { items, size } = catalog;

    if (!filters.query) {
        const ids = [];
        for (let i = 0; i < size && ids.length < limit; i += 1) {
            if (match(i)) ids.push(items[i].id);
        }
        return { ids, strategy: 'none', effectiveQuery: '' };
    }

    const { indices, strategy, effectiveQuery } = searchIndices(catalog, match, filters.query);
    const count = Math.min(indices.length, limit);
    const ids = new Array(count);
    for (let j = 0; j < count; j += 1) ids[j] = items[indices[j]].id;
    return { ids, strategy, effectiveQuery };
}

/** BR-1: приймає об'єкт фільтрів, повертає масив ID. */
export function filterIds(filters, catalog, options) {
    const { ids } = filterIdsDetailed(filters, catalog, options);
    return ids === EMPTY_DETAILS.ids ? [] : ids;
}

/** Те саме, але ніколи не кидає виняток (для довільних місць UI, де падати не можна). */
export function safeFilterIds(filters, catalog, limit = Infinity) {
    try {
        return filterIds(filters, catalog, { limit });
    } catch (error) {
        console.error('[search] safeFilterIds failed', error);
        return [];
    }
}

const ANY_TITLE = () => true;

/**
 * Підказки під рядком пошуку (US-2): до `limit` найближчих назв.
 * Шукає лише за назвою і по всьому каталогу — незалежно від активних фільтрів.
 */
export function suggestTitles(rawQuery, catalog, limit = SUGGESTIONS_LIMIT) {
    const query = typeof rawQuery === 'string' ? rawQuery.slice(0, MAX_QUERY_LENGTH) : '';
    if (!query.trim() || !isCatalog(catalog)) {
        return { items: [], strategy: 'none', effectiveQuery: '' };
    }

    const { indices, strategy, effectiveQuery } = searchIndices(catalog, ANY_TITLE, query);
    const count = Math.min(indices.length, Math.max(0, limit));
    const items = new Array(count);
    for (let j = 0; j < count; j += 1) items[j] = catalog.items[indices[j]];
    return { items, strategy, effectiveQuery };
}
