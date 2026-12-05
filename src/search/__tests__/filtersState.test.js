import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { filtersReducer, hasPendingChanges, initialFiltersState } from '../filtersState.js';

const run = (state, ...actions) => actions.reduce(filtersReducer, state);
const select = (payload) => ({ kind: 'SELECT_TYPE', payload });
const edit = (payload) => ({ kind: 'EDIT_DRAFT', payload });
const query = (payload) => ({ kind: 'SET_QUERY', payload });
const APPLY = { kind: 'APPLY' };
const RESET = { kind: 'RESET' };

describe('BR-2: пріоритет останнього вибору', () => {
    it('на старті активний «Фільм», без додаткових фільтрів', () => {
        assert.equal(initialFiltersState.applied.type, 'movie');
        assert.equal(initialFiltersState.draft.type, 'movie');
        assert.equal(hasPendingChanges(initialFiltersState), false);
    });

    it('тип із лівого меню застосовується одразу і підставляється у плашку', () => {
        const state = run(initialFiltersState, select('anime'));
        assert.equal(state.applied.type, 'anime');
        assert.equal(state.draft.type, 'anime');
        assert.equal(hasPendingChanges(state), false);
    });

    it('додаткові фільтри накладаються поверх типу з меню (AND) і не губляться при зміні типу', () => {
        let state = run(initialFiltersState, select('series'), edit({ genres: ['Drama'], minRating: '8' }), APPLY);
        assert.equal(state.applied.type, 'series');
        assert.deepEqual(state.applied.genres, ['Drama']);
        assert.equal(state.applied.minRating, 8);

        state = run(state, select('anime'));
        assert.equal(state.applied.type, 'anime');
        assert.deepEqual(state.applied.genres, ['Drama']); // фільтри лишились
        assert.equal(state.applied.minRating, 8);
    });

    it('зміна типу у плашці + Apply перезаписує вибір лівого меню', () => {
        const state = run(initialFiltersState, select('series'), edit({ type: 'anime' }), APPLY);
        assert.equal(state.applied.type, 'anime'); // сайдбар читає applied.type → синхронізується
    });

    it('клік у меню після незастосованої правки плашки перемагає як останній вибір', () => {
        const state = run(initialFiltersState, edit({ type: 'anime' }), select('series'), APPLY);
        assert.equal(state.applied.type, 'series');
    });

    it('Apply із повністю порожньою плашкою → скидання і перша вкладка (Фільм)', () => {
        const state = run(
            initialFiltersState,
            select('anime'),
            edit({ genres: ['Fantasy'], yearFrom: '2000', minRating: '8' }),
            APPLY,
            edit({ type: null, genres: [], yearFrom: '', yearTo: '', minRating: '' }),
            APPLY
        );
        assert.equal(state.applied.type, 'movie');
        assert.deepEqual(state.applied.genres, []);
        assert.equal(state.applied.yearFrom, null);
        assert.equal(state.applied.minRating, null);
        assert.equal(state.draft.type, 'movie'); // плашка теж синхронізована
    });

    it('без типу, але з іншими фільтрами — шукаємо по всіх типах', () => {
        const state = run(initialFiltersState, edit({ type: null, genres: ['Drama'] }), APPLY);
        assert.equal(state.applied.type, null);
    });

    it('невідомий тип у меню ігнорується', () => {
        const state = run(initialFiltersState, select('podcast'));
        assert.equal(state, initialFiltersState);
    });
});

describe('Apply: чернетка → застосовані фільтри', () => {
    it('нічого не застосовується, доки не натиснуто Apply', () => {
        const state = run(initialFiltersState, edit({ genres: ['Drama'], yearFrom: '2010' }), query('dune'));
        assert.deepEqual(state.applied.genres, []);
        assert.equal(state.applied.yearFrom, null);
        assert.equal(state.applied.query, '');
        assert.equal(hasPendingChanges(state), true);
    });

    it('Apply застосовує запит і поля, і знімає «pending»', () => {
        const state = run(initialFiltersState, edit({ yearFrom: '2010', yearTo: '2020' }), query('  dune  '), APPLY);
        assert.equal(state.applied.query, 'dune');
        assert.equal(state.applied.yearFrom, 2010);
        assert.equal(state.applied.yearTo, 2020);
        assert.equal(hasPendingChanges(state), false);
    });

    it('перевернутий діапазон років виправляється, користувач отримує повідомлення', () => {
        const state = run(initialFiltersState, edit({ yearFrom: '2020', yearTo: '2010' }), APPLY);
        assert.equal(state.applied.yearFrom, 2010);
        assert.equal(state.applied.yearTo, 2020);
        assert.equal(state.draft.yearFrom, '2010'); // поля плашки показують виправлене
        assert.match(state.notice, /2010–2020/);
        // повідомлення зникає при наступній правці
        assert.equal(run(state, edit({ minRating: '7' })).notice, '');
    });

    it('сміття в полях плашки не ламає стан', () => {
        const state = run(initialFiltersState, edit({ yearFrom: 'abc', yearTo: '99999', minRating: 'x', genres: null }), APPLY);
        assert.equal(state.applied.yearFrom, null);
        assert.equal(state.applied.minRating, null);
        assert.deepEqual(state.applied.genres, []);
        assert.equal(typeof state.applied.yearTo, 'number');
    });
});

describe('US-2: очищення поля пошуку', () => {
    it('очищення тексту одразу скидає застосований запит (без Apply)', () => {
        let state = run(initialFiltersState, query('dune'), APPLY);
        assert.equal(state.applied.query, 'dune');
        state = run(state, query(''));
        assert.equal(state.applied.query, '');
        assert.equal(hasPendingChanges(state), false);
    });

    it('пробіли замість запиту теж вважаються порожнім запитом', () => {
        const state = run(initialFiltersState, query('dune'), APPLY, query('   '));
        assert.equal(state.applied.query, '');
    });

    it('набір нового тексту не змінює застосований запит до Apply', () => {
        const state = run(initialFiltersState, query('dune'), APPLY, query('dune par'));
        assert.equal(state.applied.query, 'dune');
        assert.equal(hasPendingChanges(state), true);
    });

    it('нестроковий payload не ламає стан', () => {
        const state = run(initialFiltersState, query(undefined));
        assert.equal(state.queryDraft, '');
    });
});

describe('RESET', () => {
    it('повертає все до стану за замовчуванням', () => {
        const state = run(
            initialFiltersState,
            select('anime'),
            edit({ genres: ['Fantasy'], minRating: '9' }),
            query('naruto'),
            APPLY,
            RESET
        );
        assert.deepEqual(state, initialFiltersState);
    });
});
