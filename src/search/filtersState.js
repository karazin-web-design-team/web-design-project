/**
 * Стан фільтрів та правила BR-2 «пріоритет останнього вибору» — чистий reducer без React.
 *
 * state = {
 *   applied:    фільтри, за якими зараз побудований каталог (йдуть у filterIds),
 *   draft:      чернетка полів плашки (рядки з інпутів, ще не застосована),
 *   queryDraft: текст у рядку пошуку (ще не застосований),
 *   notice:     коротке повідомлення користувачу (напр. «межі років поміняно місцями»),
 * }
 *
 * Дії:
 *   SELECT_TYPE  — клік у лівому меню: тип одразу застосовується і підставляється у плашку;
 *   EDIT_DRAFT   — зміна полів плашки (нічого не застосовує);
 *   SET_QUERY    — набір тексту; очищення поля одразу скидає застосований пошук;
 *   APPLY        — кнопка «Застосувати» / Enter: чернетка стає застосованою;
 *   RESET        — повернення до стану за замовчуванням.
 */
import { DEFAULT_TYPE, MAX_QUERY_LENGTH } from './config.js';
import { normalizeType } from './catalog.js';
import {
    DEFAULT_FILTERS,
    cleanQuery,
    hasExtraFilters,
    isReversedYearRange,
    sanitizeFilters,
} from './filters.js';
import { normalizeText } from './text.js';

/** Застосовані фільтри → значення полів плашки (рядки, як в інпутах). */
export function toDraft(filters) {
    return {
        type: filters.type,
        genres: [...filters.genres],
        yearFrom: filters.yearFrom === null ? '' : String(filters.yearFrom),
        yearTo: filters.yearTo === null ? '' : String(filters.yearTo),
        minRating: filters.minRating === null ? '' : String(filters.minRating),
    };
}

export const initialFiltersState = Object.freeze({
    applied: DEFAULT_FILTERS,
    draft: toDraft(DEFAULT_FILTERS),
    queryDraft: '',
    notice: '',
});

function sameGenres(a, b) {
    if (a.length !== b.length) return false;
    const keys = new Set(a.map(normalizeText));
    return b.every((genre) => keys.has(normalizeText(genre)));
}

/** Є незастосовані зміни (підсвічує кнопку «Застосувати»). */
export function hasPendingChanges(state) {
    const applied = toDraft(state.applied);
    const { draft } = state;
    return (
        cleanQuery(state.queryDraft) !== state.applied.query ||
        draft.type !== applied.type ||
        draft.yearFrom !== applied.yearFrom ||
        draft.yearTo !== applied.yearTo ||
        draft.minRating !== applied.minRating ||
        !sameGenres(draft.genres, applied.genres)
    );
}

export function filtersReducer(state, action) {
    switch (action.kind) {
        case 'SELECT_TYPE': {
            const type = normalizeType(action.payload);
            if (!type) return state; // невідомий тип ігноруємо, а не ламаємо стан
            return {
                ...state,
                applied: { ...state.applied, type },
                draft: { ...state.draft, type },
                notice: '',
            };
        }

        case 'EDIT_DRAFT':
            return { ...state, draft: { ...state.draft, ...action.payload }, notice: '' };

        case 'SET_QUERY': {
            const queryDraft = typeof action.payload === 'string' ? action.payload.slice(0, MAX_QUERY_LENGTH) : '';
            // US-2: очищення поля повертає стандартний стан без додаткового натискання «Застосувати»
            const applied =
                queryDraft.trim() === '' && state.applied.query !== ''
                    ? { ...state.applied, query: '' }
                    : state.applied;
            return { ...state, queryDraft, applied };
        }

        case 'APPLY': {
            const raw = { ...state.draft, query: state.queryDraft };
            const wasReversed = isReversedYearRange(raw);
            let applied = sanitizeFilters(raw);

            // BR-2: порожня плашка (без типу й додаткових обмежень) → перша вкладка за замовчуванням
            if (applied.type === null && !hasExtraFilters(applied)) {
                applied = { ...applied, type: DEFAULT_TYPE };
            }

            return {
                applied,
                draft: toDraft(applied),
                queryDraft: applied.query,
                notice: wasReversed
                    ? `Межі років поміняно місцями: ${applied.yearFrom}–${applied.yearTo}.`
                    : '',
            };
        }

        case 'RESET':
            return initialFiltersState;

        default:
            return state;
    }
}
