/**
 * Тести «масштабу»: оптимізований індекс (типізовані масиви, сортування підрахунком,
 * словарний fuzzy) звіряється з наївною еталонною реалізацією на випадкових даних.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { CatalogError, createCatalog, createCatalogAsync } from '../catalog.js';
import { DEFAULT_FILTERS } from '../filters.js';
import { filterIds, filterIdsDetailed, prewarmSearchIndex, suggestTitles } from '../query.js';
import { boundedEditDistance, normalizeText, swapKeyboardLayout } from '../text.js';

/* ---------- детермінований генератор ---------- */
function rng(seed) {
    let state = seed >>> 0;
    return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const SYLLABLES = ['ba', 'ko', 'mi', 'ra', 'ven', 'tor', 'lis', 'dar', 'fel', 'nu', 'sha', 'or', 'el', 'gan', 'ste'];
const GENRES = ['Action', 'Comedy', 'Drama', 'Horror', 'Sci-Fi', 'War', 'Romance', 'Crime'];

function makeRaw(count, seed = 7) {
    const rand = rng(seed);
    const pick = (list) => list[Math.floor(rand() * list.length)];
    const vocabulary = Array.from({ length: 350 }, () => {
        let word = '';
        for (let n = 1 + Math.floor(rand() * 3); n > 0; n -= 1) word += pick(SYLLABLES);
        return word;
    });
    return Array.from({ length: count }, (_, i) => {
        const words = Array.from({ length: 1 + Math.floor(rand() * 4) }, () => pick(vocabulary));
        const genres = new Set();
        for (let n = 1 + Math.floor(rand() * 3); n > 0; n -= 1) genres.add(pick(GENRES));
        const record = {
            id: `t-${i}`,
            type: pick(['movie', 'movie', 'movie', 'series', 'anime']),
            title: words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' '),
            year: 1900 + Math.floor(rand() * 126),
            genre: [...genres].join(', '),
            rating: (1 + rand() * 8.9).toFixed(1),
        };
        const dirty = rand();
        if (dirty < 0.05) delete record.rating;
        if (dirty > 0.96) record.year = null;
        return record;
    });
}

/* ---------- еталон: максимально проста реалізація специфікації ---------- */
const rating10 = (item) => (item.rating === null ? 0 : Math.floor(item.rating * 10 + 1e-9));
const maxEdits = (length) => (length <= 3 ? 0 : length <= 7 ? 1 : 2);

function referenceExactScore(norm, query) {
    const tokens = query.split(' ');
    if (norm === query) return 100;
    if (norm.startsWith(query)) return 90;
    if ((' ' + norm).includes(' ' + query)) return 80;
    if (norm.includes(query)) return 70;
    if (tokens.length > 1 && tokens.every((t) => norm.includes(t))) return 60;
    return 0;
}

function referenceFuzzyScore(norm, query) {
    const words = norm.split(' ').filter(Boolean);
    if (!words.length) return 0;
    let total = 0;
    for (const token of query.split(' ')) {
        const limit = /\d/.test(token) ? 0 : maxEdits(token.length);
        let best = limit + 1;
        for (const word of words) {
            if (word.startsWith(token)) { best = 0; break; }
            if (limit === 0) continue;
            const d = Math.min(
                boundedEditDistance(token, word, limit),
                boundedEditDistance(token, word.slice(0, token.length), limit)
            );
            best = Math.min(best, d);
        }
        if (best > limit) return 0;
        total += best;
    }
    return Math.max(1, 50 - total * 10);
}

function referenceSearch(items, rawQuery, predicate = () => true) {
    const variants = [rawQuery];
    const swapped = swapKeyboardLayout(rawQuery);
    if (swapped && normalizeText(swapped)) variants.push(swapped);
    if (!normalizeText(rawQuery)) return { ids: [], strategy: 'miss' };

    for (const [scorer, kind] of [[referenceExactScore, 'exact'], [referenceFuzzyScore, 'fuzzy']]) {
        for (const [v, text] of variants.entries()) {
            const query = normalizeText(text);
            const rows = [];
            items.forEach((item, index) => {
                if (!predicate(item)) return;
                const score = scorer(normalizeText(item.title), query);
                if (score > 0) rows.push({ item, index, score });
            });
            if (rows.length) {
                rows.sort((a, b) => b.score - a.score || rating10(b.item) - rating10(a.item) || a.index - b.index);
                return { ids: rows.map((r) => r.item.id), strategy: v > 0 ? 'layout' : kind };
            }
        }
    }
    return { ids: [], strategy: 'miss' };
}

/* ---------- генерація запитів ---------- */
function makeQueries(items, seed, count) {
    const rand = rng(seed);
    const pick = (list) => list[Math.floor(rand() * list.length)];
    const typo = (word) => {
        if (word.length < 2) return word;
        const i = Math.floor(rand() * (word.length - 1));
        switch (Math.floor(rand() * 4)) {
            case 0: return word.slice(0, i) + word.slice(i + 1);                       // пропуск
            case 1: return word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2); // транспозиція
            case 2: return word.slice(0, i) + 'q' + word.slice(i);                      // вставка
            default: return word.slice(0, i) + 'z' + word.slice(i + 1);                 // заміна
        }
    };
    const toUk = (text) => swapKeyboardLayout(text.toLowerCase()) ?? text;
    const queries = [];
    for (let n = 0; n < count; n += 1) {
        const title = pick(items).title;
        const words = title.split(' ');
        switch (n % 8) {
            case 0: queries.push(title); break;
            case 1: queries.push(title.slice(0, 1 + Math.floor(rand() * title.length))); break;
            case 2: queries.push(pick(words)); break;
            case 3: queries.push(`${pick(words)} ${pick(pick(items).title.split(' '))}`); break;
            case 4: queries.push(words.map(typo).join(' ')); break;
            case 5: queries.push(typo(pick(words))); break;
            case 6: queries.push(toUk(title)); break;
            default: queries.push(Array.from({ length: 3 + Math.floor(rand() * 6) }, () => 'qxzjkw'[Math.floor(rand() * 6)]).join(''));
        }
    }
    return queries;
}

describe('оптимізований пошук = еталонна реалізація', () => {
    const raw = makeRaw(3000);
    const catalog = createCatalog(raw, { silent: true, order: 'file' });
    const items = catalog.items; // порядок файлу = порядок каталогу
    const queries = makeQueries(items, 11, 480);

    it('той самий результат, порядок і стратегія на сотнях випадкових запитів (без фільтрів)', () => {
        const strategies = new Set();
        for (const query of queries) {
            const expected = referenceSearch(items, query);
            const actual = filterIdsDetailed({ ...DEFAULT_FILTERS, type: null, query }, catalog);
            assert.deepEqual(actual.ids, expected.ids, `запит «${query}»`);
            assert.equal(actual.strategy, expected.strategy, `стратегія для «${query}»`);
            strategies.add(actual.strategy);
        }
        // тест не «порожній»: були і точні, і нечіткі, і розкладка, і промахи
        assert.deepEqual([...strategies].sort(), ['exact', 'fuzzy', 'layout', 'miss']);
    });

    it('з фільтрами тип + жанр + рік + оцінка', () => {
        const filters = { type: 'movie', genres: ['Drama', 'Sci-Fi'], yearFrom: 1950, yearTo: 2010, minRating: 5 };
        const predicate = (item) =>
            item.type === 'movie' &&
            item.genres.some((g) => ['Drama', 'Sci-Fi'].includes(g)) &&
            item.year !== null && item.year >= 1950 && item.year <= 2010 &&
            rating10(item) >= 50;
        for (const query of queries.slice(0, 200)) {
            assert.deepEqual(
                filterIds({ ...DEFAULT_FILTERS, ...filters, query }, catalog),
                referenceSearch(items, query, predicate).ids,
                `запит «${query}»`
            );
        }
        // без запиту — лише структурні фільтри, порядок каталогу
        assert.deepEqual(
            filterIds({ ...DEFAULT_FILTERS, ...filters }, catalog),
            items.filter(predicate).map((i) => i.id)
        );
    });

    it('підказки = перші 5 результатів еталона', () => {
        for (const query of queries.slice(0, 160)) {
            assert.deepEqual(
                suggestTitles(query, catalog, 5).items.map((i) => i.id),
                referenceSearch(items, query).ids.slice(0, 5),
                `запит «${query}»`
            );
        }
    });

    it('повторні виклики дають той самий результат (кеш словника не псує стан)', () => {
        const first = filterIds({ ...DEFAULT_FILTERS, type: null, query: 'korx' }, catalog);
        const second = filterIds({ ...DEFAULT_FILTERS, type: null, query: 'korx' }, catalog);
        assert.deepEqual(first, second);
    });
});

describe('порядок показу (DEFAULT_ORDER)', () => {
    const raw = [
        { id: 'a', title: 'A', type: 'movie', year: 2000, rating: 5 },
        { id: 'b', title: 'B', type: 'movie', year: 2020, rating: 6 },
        { id: 'c', title: 'C', type: 'movie', year: 2020, rating: 9 },
        { id: 'd', title: 'D', type: 'movie' }, // без року й оцінки
        { id: 'e', title: 'E', type: 'movie', year: 2020, rating: 9 }, // так само, як c — порядок файлу
        { id: 'f', title: 'F', type: 'movie', year: 1990, rating: 9.9 },
    ];
    const ids = (order) => filterIds({ ...DEFAULT_FILTERS }, createCatalog(raw, { silent: true, order }));

    it("'file' — як у файлі", () => assert.deepEqual(ids('file'), ['a', 'b', 'c', 'd', 'e', 'f']));
    it("'newest' — рік ↓, потім оцінка ↓, потім порядок файлу; без року — в кінці", () =>
        assert.deepEqual(ids('newest'), ['c', 'e', 'b', 'a', 'f', 'd']));
    it("'rating' — оцінка ↓, потім рік ↓; без оцінки — в кінці", () =>
        assert.deepEqual(ids('rating'), ['f', 'c', 'e', 'b', 'a', 'd']));
    it('за замовчуванням — newest', () => {
        assert.deepEqual(filterIds({ ...DEFAULT_FILTERS }, createCatalog(raw, { silent: true })), ids('newest'));
    });
    it('report.counts і byId не залежать від порядку', () => {
        const a = createCatalog(raw, { silent: true, order: 'file' });
        const b = createCatalog(raw, { silent: true, order: 'rating' });
        assert.deepEqual(a.report.counts, b.report.counts);
        assert.equal(a.byId.get('f'), a.items[5]);
        assert.equal(b.byId.get('f'), b.items[0]);
    });
});

describe('limit', () => {
    const catalog = createCatalog(makeRaw(2000, 3), { silent: true });
    it('без запиту — перші N за порядком каталогу', () => {
        const all = filterIds({ ...DEFAULT_FILTERS }, catalog);
        assert.deepEqual(filterIds({ ...DEFAULT_FILTERS }, catalog, { limit: 8 }), all.slice(0, 8));
        assert.equal(filterIds({ ...DEFAULT_FILTERS }, catalog, { limit: 0 }).length, 0);
    });
    it('із запитом — перші N за релевантністю', () => {
        const filters = { ...DEFAULT_FILTERS, type: null, query: 'ba' };
        const all = filterIds(filters, catalog);
        assert.ok(all.length > 8);
        assert.deepEqual(filterIds(filters, catalog, { limit: 8 }), all.slice(0, 8));
    });
});

describe('жанри: бітові маски', () => {
    // 40 різних жанрів → два 32-бітних слова на тайтл
    const raw = Array.from({ length: 40 }, (_, i) => ({
        id: `g${i}`, title: `Title ${i}`, type: 'movie', year: 2000, genre: `Genre${i}, Genre${(i + 1) % 40}`,
    }));
    const catalog = createCatalog(raw, { silent: true, order: 'file' });

    it('понад 32 жанри працюють коректно', () => {
        assert.equal(catalog.maskWords, 2);
        assert.deepEqual(filterIds({ ...DEFAULT_FILTERS, genres: ['Genre35'] }, catalog).sort(), ['g34', 'g35'].sort());
        assert.deepEqual(filterIds({ ...DEFAULT_FILTERS, genres: ['Genre0', 'Genre39'] }, catalog).sort(), ['g0', 'g38', 'g39'].sort());
    });
    it('жанр, якого немає в каталозі, не дає збігів і не ламає пошук', () => {
        assert.deepEqual(filterIds({ ...DEFAULT_FILTERS, genres: ['Нема такого'] }, catalog), []);
        // серед відомих + невідомий: 'any' — відомі працюють
        assert.deepEqual(filterIds({ ...DEFAULT_FILTERS, genres: ['Genre5', 'Нема такого'] }, catalog).sort(), ['g4', 'g5']);
    });
});

describe('нормалізація: швидкий шлях = повний шлях', () => {
    const slow = (value) =>
        String(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
            .replace(/[’ʼ'`´]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

    it('збігаються на випадкових ASCII-рядках', () => {
        const rand = rng(99);
        const alphabet = "abcXYZ019 '`-_.,:;!?()[]{}<>/\\|\t\n\"&*";
        for (let n = 0; n < 3000; n += 1) {
            const text = Array.from({ length: Math.floor(rand() * 40) }, () => alphabet[Math.floor(rand() * alphabet.length)]).join('');
            assert.equal(normalizeText(text), slow(text), JSON.stringify(text));
        }
    });
    it('неASCII іде повним шляхом', () => {
        for (const text of ['Amélie', 'Мій друг', "П'ять", '東京物語', 'Zażółć gęślą jaźń', 'ЇЖАК', 'Ёлки']) {
            assert.equal(normalizeText(text), slow(text));
        }
    });
});

describe('стійкість при великому обсязі «брудних» даних', () => {
    it('report обмежує розмір вибірки skipped, але рахує все', () => {
        const garbage = Array.from({ length: 5000 }, (_, i) => (i % 2 ? null : { id: '', title: 'x', type: 'movie' }));
        const raw = [{ id: 'ok', title: 'Fine', type: 'movie' }, ...garbage];
        const { report } = createCatalog(raw, { silent: true });
        assert.equal(report.skippedCount, 5000);
        assert.equal(report.skipped.length, 50);
        assert.equal(report.accepted, 1);
        assert.equal(report.reasons['not-an-object'] + report.reasons['no-id'], 5000);
    });
    it('великий каталог будується й шукається без винятків', () => {
        const catalog = createCatalog(makeRaw(30000, 5), { silent: true });
        assert.equal(catalog.items.length, 30000);
        assert.doesNotThrow(() => filterIds({ ...DEFAULT_FILTERS, type: null, query: 'korx' }, catalog));
        assert.doesNotThrow(() => suggestTitles('a', catalog));
    });
});

describe('асинхронна побудова та фоновий прогрів', () => {
    const raw = makeRaw(6000, 21);

    it('createCatalogAsync дає той самий каталог, що й createCatalog', async () => {
        const sync = createCatalog(raw, { silent: true });
        const async_ = await createCatalogAsync(raw, { silent: true });
        assert.deepEqual(async_.items.map((i) => i.id), sync.items.map((i) => i.id));
        assert.deepEqual(async_.report, sync.report);
        assert.deepEqual(async_.genres, sync.genres);
        assert.deepEqual([...async_.norms], [...sync.norms]);
        assert.deepEqual(Array.from(async_.genreMasks), Array.from(sync.genreMasks));
        for (const query of ['korx', 'ba ko', 'mivenx', 'ыщь']) {
            const f = { ...DEFAULT_FILTERS, type: null, query };
            assert.deepEqual(filterIds(f, async_), filterIds(f, sync), query);
        }
    });

    it('справді віддає керування між порціями (подієвий цикл не блокується)', async () => {
        const big = makeRaw(60000, 4);
        let ticks = 0;
        const timer = setInterval(() => { ticks += 1; }, 1);
        await createCatalogAsync(big, { silent: true });
        clearInterval(timer);
        assert.ok(ticks >= 3, 'таймер не встиг спрацювати під час побудови: ' + ticks);
    });

    it('побудову можна скасувати між порціями', async () => {
        let polls = 0;
        await assert.rejects(
            createCatalogAsync(makeRaw(60000, 4), { silent: true }, () => ++polls >= 1),
            CatalogError
        );
    });

    it('непридатні дані дають CatalogError і в асинхронному режимі', async () => {
        await assert.rejects(createCatalogAsync('oops'), CatalogError);
        await assert.rejects(createCatalogAsync([null, 1], { silent: true }), CatalogError);
    });

    it('prewarmSearchIndex не змінює результати пошуку й безпечний до повторних викликів', async () => {
        const catalog = createCatalog(raw, { silent: true });
        const f = { ...DEFAULT_FILTERS, type: null, query: 'korxx' }; // опечатка → потрібен словник
        const cold = filterIds(f, createCatalog(raw, { silent: true }));
        await Promise.all([prewarmSearchIndex(catalog), prewarmSearchIndex(catalog)]);
        assert.deepEqual(filterIds(f, catalog), cold);
        await prewarmSearchIndex(catalog); // уже готовий
        await prewarmSearchIndex(null);    // не каталог — тихо ігнорується
    });

    it('пошук посеред фонового прогріву добудовує словник і дає правильний результат', async () => {
        const catalog = createCatalog(makeRaw(40000, 8), { silent: true });
        const f = { ...DEFAULT_FILTERS, type: null, query: 'korxx' };
        const reference = filterIds(f, createCatalog(makeRaw(40000, 8), { silent: true }));
        const warming = prewarmSearchIndex(catalog);           // стартує, але не завершена
        const during = filterIds(f, catalog);                  // синхронний пошук «перебиває» прогрів
        await warming;
        assert.deepEqual(during, reference);
        assert.deepEqual(filterIds(f, catalog), reference);
    });

    it('важкі поля неперечислювані (React/DevTools не обходять 140 тис. записів)', () => {
        const catalog = createCatalog(raw, { silent: true });
        assert.deepEqual(Object.keys(catalog).sort(), ['genres', 'report', 'size']);
        assert.ok(Array.isArray(catalog.items) && catalog.byId instanceof Map && catalog.norms.length === 6000);
        assert.ok(Object.isFrozen(catalog));
        // і JSON.stringify/structuredClone видимого шару не тягне за собою каталог
        assert.ok(JSON.stringify(catalog).length < 2000);
    });
});
