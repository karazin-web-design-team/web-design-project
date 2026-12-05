import { useMemo, useReducer } from 'react';
import { filtersReducer, hasPendingChanges, initialFiltersState } from '../search/filtersState.js';
import { filterIdsDetailed } from '../search/query.js';

/**
 * Стан фільтрів (ліве меню + плашка + рядок пошуку). Уся логіка — у search/filtersState.js.
 *
 * Повертає: applied, draft, queryDraft, notice, hasPendingChanges
 * і стабільні дії: selectType, editDraft, setQuery, apply, reset.
 */
export function useCatalogFilters() {
    const [state, dispatch] = useReducer(filtersReducer, initialFiltersState);

    const actions = useMemo(
        () => ({
            selectType: (type) => dispatch({ kind: 'SELECT_TYPE', payload: type }),
            editDraft: (patch) => dispatch({ kind: 'EDIT_DRAFT', payload: patch }),
            setQuery: (value) => dispatch({ kind: 'SET_QUERY', payload: value }),
            apply: () => dispatch({ kind: 'APPLY' }),
            reset: () => dispatch({ kind: 'RESET' }),
        }),
        []
    );

    const pending = useMemo(() => hasPendingChanges(state), [state]);

    return {
        applied: state.applied,
        draft: state.draft,
        queryDraft: state.queryDraft,
        notice: state.notice,
        hasPendingChanges: pending,
        ...actions,
    };
}

const NO_RESULTS = Object.freeze({ ids: [], strategy: 'none', effectiveQuery: '', error: null });

/**
 * Результат відбору для застосованих фільтрів: { ids, strategy, effectiveQuery, error }.
 * Виклик filterIds обгорнутий у try/catch: збій дає error (екран «Скинути фільтри»), а не крах застосунку.
 */
export function useCatalogResults(applied, catalog) {
    return useMemo(() => {
        if (!catalog) return NO_RESULTS;
        try {
            return { ...filterIdsDetailed(applied, catalog), error: null };
        } catch (error) {
            console.error('[search] filtering failed', error);
            return { ...NO_RESULTS, error };
        }
    }, [applied, catalog]);
}
