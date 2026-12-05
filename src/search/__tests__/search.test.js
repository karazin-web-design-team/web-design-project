import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createCatalog, CatalogError, formatRating, normalizeItem, parseRating, parseYear } from '../catalog.js';
import { DEFAULT_FILTERS, sanitizeFilters } from '../filters.js';
import { filterIds, filterIdsDetailed, suggestTitles } from '../query.js';
import { boundedEditDistance, LAYOUT_EN, LAYOUT_UK, normalizeText, swapKeyboardLayout } from '../text.js';
import { withTimeout } from '../loaders.js';

/* Каталог для тестів: тестові дані навмисно «брудні». */
const RAW = [
    { id: 'm-1', title: 'Dune: Part Two', type: 'movie', year: 2024, genre: 'Sci-Fi', rating: '8.6' },
    { id: 'm-2', title: 'Past Lives', type: 'movie', year: 2023, genre: 'Drama', rating: '7.9' },
    { id: 'm-3', title: 'The Batman', type: 'movie', year: 2022, genre: 'Thriller', rating: '7.8' },
    { id: 'm-4', title: 'Blade Runner 2049', type: 'movie', year: 2017, genre: 'Sci-Fi', rating: '8.0' },
    { id: 'm-5', title: 'Arrival', type: 'movie', year: 2016, genre: 'Sci-Fi', rating: '7.9' },
    { id: 'm-6', title: 'Amélie', type: 'movie', year: 2001, genres: ['Comedy', 'Romance'], rating: 8.3 },
    { id: 's-1', title: 'Severance', type: 'series', year: 2022, genre: 'Sci-Fi', rating: '8.7' },
    { id: 's-2', title: 'Dark', type: 'series', year: 2017, genre: 'Mystery', rating: '8.7' },
    { id: 's-3', title: 'Shogun', type: 'series', year: 2024, genre: 'Drama', rating: '8.6' },
    { id: 'a-1', title: 'Frieren', type: 'anime', year: 2023, genre: 'Fantasy', rating: '8.9' },
    { id: 'a-2', title: 'Monster', type: 'anime', year: 2004, genre: 'Thriller', rating: '8.7' },
    { id: 'a-3', title: 'Cyberpunk: Edgerunners', type: 'anime', year: 2022, genre: 'Sci-Fi, Action', rating: '8.3' },
    { id: 'a-4', title: 'Mushishi', type: 'anime', year: 2005, genre: 'Fantasy', rating: '8.4' },
    { id: 'a-5', title: 'Naruto', type: 'anime', year: 2002, genre: 'Fantasy', rating: '8.4' },
    // записи без оцінки / року
    { id: 'm-7', title: 'No Meta Movie', type: 'film' },
    // сміття, яке має бути відкинуте
    null,
    'рядок',
    { id: '', title: 'Без id', type: 'movie' },
    { id: 'x-1', title: '   ', type: 'movie' },
    { id: 'x-2', title: 'Bad type', type: 'podcast' },
    { id: 'm-1', title: 'Duplicate of Dune', type: 'movie' },
];
// order: 'file' — тести нижче розраховані на порядок файлу; порядок показу перевіряється окремо (scale.test.js)
const catalog = createCatalog(RAW, { silent: true, order: 'file' });
const ids = (filters) => filterIds({ ...DEFAULT_FILTERS, ...filters }, catalog);

describe('normalizeText', () => {
    it('нижній регістр, діакритика, пунктуація, пробіли', () => {
        assert.equal(normalizeText('  Amélie  '), 'amelie');
        assert.equal(normalizeText('Dune: Part   Two!'), 'dune part two');
        assert.equal(normalizeText('Cyberpunk: Edgerunners'), 'cyberpunk edgerunners');
        assert.equal(normalizeText("П'ять"), 'пять');
        assert.equal(normalizeText('ЇЖАК'), 'іжак'); // ї→і, регістр
    });
    it('не падає на нестроковому вводі', () => {
        for (const value of [null, undefined, 42, {}, [], NaN]) {
            assert.equal(typeof normalizeText(value), 'string');
        }
    });
});

describe('boundedEditDistance / swapKeyboardLayout', () => {
    it('рахує заміни, вставки, видалення і транспозиції', () => {
        assert.equal(boundedEditDistance('dune', 'dune', 2), 0);
        assert.equal(boundedEditDistance('dune', 'dnue', 2), 1); // транспозиція = 1
        assert.equal(boundedEditDistance('dune', 'dine', 2), 1);
        assert.equal(boundedEditDistance('dune', 'dun', 2), 1);
        assert.equal(boundedEditDistance('kitten', 'sitting', 5), 3);
    });
    it('відсікає за порогом', () => {
        assert.equal(boundedEditDistance('abcdef', 'uvwxyz', 1), 2); // max + 1
        assert.equal(boundedEditDistance('a', 'abcdef', 2), 3);
    });
    it('таблиці розкладок мають однакову довжину', () => {
        assert.equal(Array.from(LAYOUT_EN).length, Array.from(LAYOUT_UK).length);
    });
    it('перемикає розкладку в обидва боки', () => {
        assert.equal(swapKeyboardLayout('вгту'), 'dune');
        assert.equal(swapKeyboardLayout('dune'), 'вгту');
        assert.equal(swapKeyboardLayout('[nj'), 'хто');
        assert.equal(swapKeyboardLayout('змішаний mix'), null);
        assert.equal(swapKeyboardLayout('1234'), null);
    });
});

describe('normalizeItem / createCatalog (стійкість до «брудного» JSON)', () => {
    it('відкидає непридатні записи з причиною і не падає', () => {
        const reasons = catalog.report.skipped.map((row) => row.reason).sort();
        assert.deepEqual(reasons, ['bad-type', 'duplicate-id', 'no-id', 'no-title', 'not-an-object', 'not-an-object']);
        assert.equal(catalog.items.length, RAW.length - 6);
    });
    it('приводить типи, роки, оцінки, жанри до безпечних значень', () => {
        const dune = catalog.byId.get('m-1');
        assert.equal(dune.rating, 8.6);
        assert.deepEqual(dune.genres, ['Sci-Fi']);
        const bare = catalog.byId.get('m-7');
        assert.equal(bare.type, 'movie'); // 'film' → 'movie'
        assert.equal(bare.year, null);
        assert.equal(bare.rating, null);
        assert.deepEqual(bare.genres, []);
        assert.equal(bare.genre, '');
        assert.deepEqual(catalog.byId.get('a-3').genres, ['Sci-Fi', 'Action']);
    });
    it('report: лічильники, причини, кількість за типами', () => {
        assert.equal(catalog.report.total, RAW.length);
        assert.equal(catalog.report.accepted, 15);
        assert.equal(catalog.report.skippedCount, 6);
        assert.deepEqual(catalog.report.reasons, {
            'not-an-object': 2, 'no-id': 1, 'no-title': 1, 'bad-type': 1, 'duplicate-id': 1,
        });
        assert.deepEqual(catalog.report.counts, { movie: 7, series: 3, anime: 5 });
    });
    it('жанри каталогу унікальні й відсортовані', () => {
        assert.deepEqual(catalog.genres, ['Action', 'Comedy', 'Drama', 'Fantasy', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller']);
    });
    it('парсери', () => {
        assert.equal(parseYear('2019–2023'), 2019);
        assert.equal(parseYear('20245'), null);
        assert.equal(parseYear('abc'), null);
        assert.equal(parseYear(1500), null);
        assert.equal(parseRating('8,6'), 8.6);
        assert.equal(parseRating(0), null);
        assert.equal(parseRating(11), null);
        assert.equal(parseRating('n/a'), null);
        assert.equal(formatRating(8), '8.0');
        assert.equal(formatRating(null), '');
        assert.equal(formatRating(undefined), '');
    });
    it('кидає CatalogError, якщо дані непридатні взагалі', () => {
        assert.throws(() => createCatalog({}), CatalogError);
        assert.throws(() => createCatalog('oops'), CatalogError);
        assert.throws(() => createCatalog([]), CatalogError);
        assert.throws(() => createCatalog([null, 1, {}], { silent: true }), CatalogError);
        assert.equal(createCatalog({ items: [RAW[0]] }, { silent: true }).items.length, 1);
    });
    it('normalizeItem зберігає додаткові поля', () => {
        const { item } = normalizeItem({ id: 1, title: 'X', type: 'anime', director: 'Y' });
        assert.equal(item.director, 'Y');
        assert.equal(item.id, '1');
    });
});

describe('sanitizeFilters', () => {
    it('повертає значення за замовчуванням для сміття', () => {
        for (const raw of [undefined, null, 'x', 42, [], {}]) {
            assert.deepEqual(sanitizeFilters(raw), { ...DEFAULT_FILTERS, genres: [] });
        }
    });
    it('виправляє перевернутий діапазон років і виходи за межі', () => {
        const swapped = sanitizeFilters({ yearFrom: '2010', yearTo: '2000' });
        assert.deepEqual([swapped.yearFrom, swapped.yearTo], [2000, 2010]);
        assert.equal(sanitizeFilters({ yearFrom: 1200 }).yearFrom, 1888);
        assert.equal(sanitizeFilters({ yearFrom: 'abc' }).yearFrom, null);
        assert.equal(sanitizeFilters({ minRating: 99 }).minRating, 10);
        assert.equal(sanitizeFilters({ minRating: '' }).minRating, null);
        assert.equal(sanitizeFilters({ minRating: 0 }).minRating, null);
    });
    it('тип: null = усі типи, невідомий = за замовчуванням, aliases працюють', () => {
        assert.equal(sanitizeFilters({ type: null }).type, null);
        assert.equal(sanitizeFilters({ type: 'xxx' }).type, 'movie');
        assert.equal(sanitizeFilters({ type: 'Аніме' }).type, 'anime');
    });
    it('чистить запит і жанри', () => {
        assert.equal(sanitizeFilters({ query: '  a   b ' }).query, 'a b');
        assert.equal(sanitizeFilters({ query: 'x'.repeat(500) }).query.length, 100);
        assert.deepEqual(sanitizeFilters({ genres: ['Drama', 'drama', '', 5, ' Sci-Fi '] }).genres, ['Drama', 'Sci-Fi']);
        assert.deepEqual(sanitizeFilters({ genres: 'Drama' }).genres, []);
    });
});

describe('filterIds: тип, жанр, рік, оцінка (US-3, BR-3)', () => {
    it('за замовчуванням повертає лише фільми', () => {
        assert.deepEqual(ids({}), ['m-1', 'm-2', 'm-3', 'm-4', 'm-5', 'm-6', 'm-7']);
    });
    it('одиночний тип', () => {
        assert.deepEqual(ids({ type: 'series' }), ['s-1', 's-2', 's-3']);
    });
    it('type: null — усі типи', () => {
        assert.equal(ids({ type: null }).length, catalog.items.length);
    });
    it('множинний жанр = OR; регістр не важливий', () => {
        assert.deepEqual(ids({ type: null, genres: ['drama', 'MYSTERY'] }).sort(), ['m-2', 's-2', 's-3']);
        assert.deepEqual(ids({ type: null, genres: ['Action'] }), ['a-3']); // жанр із CSV-рядка
    });
    it('рік: діапазон включно, лише «від», лише «до»', () => {
        assert.deepEqual(ids({ yearFrom: 2022, yearTo: 2023 }), ['m-2', 'm-3']);
        assert.deepEqual(ids({ yearFrom: 2023 }), ['m-1', 'm-2']);
        assert.deepEqual(ids({ yearTo: 2001 }), ['m-6']);
    });
    it('перевернутий діапазон років не дає порожню видачу', () => {
        assert.deepEqual(ids({ yearFrom: 2023, yearTo: 2022 }), ['m-2', 'm-3']);
    });
    it('записи без року/оцінки не проходять відповідні фільтри, але проходять без них', () => {
        assert.ok(ids({}).includes('m-7'));
        assert.ok(!ids({ yearFrom: 1900 }).includes('m-7'));
        assert.ok(!ids({ minRating: 1 }).includes('m-7'));
    });
    it('оцінка: усе, що нижче порогу, відсікається (7.9 < 8)', () => {
        assert.deepEqual(ids({ minRating: 8 }), ['m-1', 'm-4', 'm-6']);
        assert.deepEqual(ids({ minRating: 9 }), []);
        assert.ok(ids({ minRating: 7 }).includes('m-2'));
    });
    it('усе комбінується через AND', () => {
        // Sci-Fi ∧ рік ≥ 2020 ∧ оцінка ≥ 8: Dune (2024), Severance (2022), Edgerunners (2022)
        assert.deepEqual(ids({ type: null, genres: ['Sci-Fi'], yearFrom: 2020, minRating: 8 }), ['m-1', 's-1', 'a-3']);
        assert.deepEqual(ids({ type: 'anime', genres: ['Fantasy'], yearFrom: 2003, minRating: 8 }), ['a-1', 'a-4']);
    });
    it('не падає на зіпсованих фільтрах і порожньому каталозі', () => {
        assert.doesNotThrow(() => filterIds(undefined, catalog));
        assert.doesNotThrow(() => filterIds({ genres: null, yearFrom: {}, query: 42 }, catalog));
        assert.deepEqual(filterIds({}, null), []);
        assert.deepEqual(filterIds({}, {}), []);
    });
});

describe('filterIds: пошук за назвою (US-2, BR-3)', () => {
    it('без урахування регістру й діакритики', () => {
        assert.deepEqual(ids({ query: 'DUNE' }), ['m-1']);
        assert.deepEqual(ids({ query: 'amelie' }), ['m-6']);
        assert.deepEqual(ids({ query: 'AMÉLIE' }), ['m-6']);
    });
    it('пошук іде лише за назвою, а не за жанром чи роком', () => {
        assert.deepEqual(ids({ type: null, query: 'drama' }), []); // жанр Drama є, у назвах — ні
        assert.deepEqual(ids({ query: '2024' }), []); // у назві фільму 2024 немає
        assert.deepEqual(ids({ query: '2049' }), ['m-4']); // а в назві є
    });
    it('пунктуація не заважає', () => {
        assert.deepEqual(ids({ query: 'dune part two' }), ['m-1']);
        assert.deepEqual(ids({ query: 'dune: part' }), ['m-1']);
    });
    it('слова в довільному порядку', () => {
        assert.deepEqual(ids({ query: 'two dune' }), ['m-1']);
    });
    it('комбінується з типом (AND)', () => {
        assert.deepEqual(ids({ type: 'series', query: 'dune' }), []);
        assert.deepEqual(ids({ type: null, query: 'dark' }), ['s-2']);
    });
    it('ранжування: збіг > початок > початок слова > підрядок', () => {
        const c = createCatalog([
            { id: '1', title: 'Cat Sitter', type: 'movie' },
            { id: '2', title: 'The Cat', type: 'movie' },
            { id: '3', title: 'Concatenate', type: 'movie' },
            { id: '4', title: 'Cat', type: 'movie' },
        ], { silent: true });
        assert.deepEqual(filterIds({ query: 'cat' }, c), ['4', '1', '2', '3']);
    });
    it('при однаковій релевантності — вища оцінка першою', () => {
        const c = createCatalog([
            { id: '1', title: 'Star A', type: 'movie', rating: 6 },
            { id: '2', title: 'Star B', type: 'movie', rating: 9 },
            { id: '3', title: 'Star C', type: 'movie' },
        ], { silent: true });
        assert.deepEqual(filterIds({ query: 'star' }, c), ['2', '1', '3']);
    });
    it('сміттєвий запит не ламає і дає порожню видачу', () => {
        assert.deepEqual(ids({ query: '???' }), []);
        assert.deepEqual(ids({ query: '<script>alert(1)</script>' }), []);
        assert.deepEqual(ids({ query: '(' }), []); // не RegExp
        assert.deepEqual(ids({ query: '.*' }), []);
    });
});

describe('відмовостійкість пошуку: друкарські помилки та розкладка', () => {
    it('друкарська помилка: транспозиція, заміна, пропуск літери', () => {
        for (const typo of ['dnue', 'dine', 'dun']) {
            // 'dun' — це префікс, тож exact; два інших — fuzzy
            assert.deepEqual(ids({ query: typo }), ['m-1'], typo);
        }
        assert.equal(filterIdsDetailed({ ...DEFAULT_FILTERS, query: 'dnue' }, catalog).strategy, 'fuzzy');
        assert.deepEqual(ids({ query: 'blde runer' }), ['m-4']);
        assert.deepEqual(ids({ type: null, query: 'severence' }), ['s-1']);
    });
    it('fuzzy не вмикається, якщо є точні збіги', () => {
        const details = filterIdsDetailed({ ...DEFAULT_FILTERS, query: 'dune' }, catalog);
        assert.equal(details.strategy, 'exact');
        assert.deepEqual(details.ids, ['m-1']);
    });
    it('числа не збігаються нечітко (2048 ≠ 2049)', () => {
        assert.deepEqual(ids({ query: '2048' }), []);
        assert.deepEqual(ids({ query: 'blade runner 2048' }), []);
    });
    it('короткі запити не отримують хибних fuzzy-збігів', () => {
        assert.deepEqual(ids({ type: null, query: 'xyz' }), []);
        assert.deepEqual(ids({ type: null, query: 'dxk' }), []);
    });
    it('далекі від будь-чого запити дають порожню видачу', () => {
        assert.deepEqual(ids({ type: null, query: 'qwertyuiop' }), []);
        assert.equal(filterIdsDetailed({ ...DEFAULT_FILTERS, query: 'zzzzzz' }, catalog).strategy, 'miss');
    });
    it('неправильна розкладка: «вгту» знаходить Dune', () => {
        const details = filterIdsDetailed({ ...DEFAULT_FILTERS, query: 'вгту' }, catalog);
        assert.deepEqual(details.ids, ['m-1']);
        assert.equal(details.strategy, 'layout');
        assert.equal(details.effectiveQuery, 'dune');
    });
    it('кириличні назви шукаються і в зворотній розкладці', () => {
        const c = createCatalog([{ id: '1', title: 'Хто там', type: 'movie' }], { silent: true });
        assert.deepEqual(filterIds({ query: '[nj nfv' }, c), ['1']);
        assert.deepEqual(filterIds({ query: 'хто' }, c), ['1']);
    });
    it('структурні фільтри діють і для fuzzy-результатів', () => {
        assert.deepEqual(ids({ query: 'dnue', yearFrom: 2025 }), []);
    });
});

describe('suggestTitles (US-2)', () => {
    it('повертає не більше 5 варіантів', () => {
        const big = createCatalog(
            Array.from({ length: 30 }, (_, i) => ({ id: `id${i}`, title: `Star ${i}`, type: 'movie' })),
            { silent: true }
        );
        const { items } = suggestTitles('star', big);
        assert.equal(items.length, 5);
        assert.equal(suggestTitles('star', big, 3).items.length, 3);
    });
    it('шукає по всьому каталогу, незалежно від типу', () => {
        // 'mo': початок назви (Monster) вище, ніж початок слова (No Meta Movie); типи різні
        assert.deepEqual(suggestTitles('mo', catalog).items.map((item) => item.id), ['a-2', 'm-7']);
    });
    it('порожній запит і відсутній каталог — порожній результат', () => {
        assert.deepEqual(suggestTitles('', catalog).items, []);
        assert.deepEqual(suggestTitles('   ', catalog).items, []);
        assert.deepEqual(suggestTitles('dune', null).items, []);
        assert.deepEqual(suggestTitles(undefined, catalog).items, []);
    });
    it('толерантні до помилок', () => {
        assert.equal(suggestTitles('narto', catalog).items[0].id, 'a-5');
        assert.equal(suggestTitles('вгту', catalog).items[0].id, 'm-1');
    });
    it('дуже довгий запит не вішає пошук', () => {
        const started = Date.now();
        suggestTitles('a'.repeat(100000), catalog);
        assert.ok(Date.now() - started < 500);
    });
});

describe('withTimeout', () => {
    it('резолвиться, якщо встигає', async () => {
        assert.equal(await withTimeout(() => 'ok', 100), 'ok');
    });
    it('відхиляє і скасовує controller при таймауті', async () => {
        const controller = new AbortController();
        await assert.rejects(
            withTimeout(() => new Promise(() => {}), 20, controller),
            CatalogError
        );
        assert.equal(controller.signal.aborted, true);
    });
    it('пробрасує помилку завантажувача', async () => {
        await assert.rejects(withTimeout(() => Promise.reject(new Error('boom')), 100), /boom/);
    });
});
