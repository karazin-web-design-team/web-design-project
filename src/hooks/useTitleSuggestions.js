import { useMemo } from 'react';
import { SEARCH_DEBOUNCE_MS, SUGGESTIONS_LIMIT } from '../search/config.js';
import { suggestTitles } from '../search/query.js';
import { useDebouncedValue } from './useDebouncedValue.js';

const NOTHING = Object.freeze({ items: [], strategy: 'none', effectiveQuery: '', error: null });

/**
 * Підказки назв для рядка пошуку: debounce + до 5 найближчих варіантів.
 *
 * Повертає { items, strategy, effectiveQuery, error, isPending }.
 *  - порожнє поле → одразу порожній результат і без спінера (стандартний стан);
 *  - поки триває debounce (isPending), items порожній: підказки від попереднього тексту
 *    не показуються, інакше користувач міг би вибрати варіант, що не відповідає набраному;
 *  - збій у пошуку не пробивається в UI: error заповнюється, items порожній.
 */
export function useTitleSuggestions(query, catalog) {
    const [debouncedQuery, isDebouncing] = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
    const hasQuery = query.trim() !== '';

    const result = useMemo(() => {
        const text = debouncedQuery.trim();
        if (!hasQuery || !text || !catalog) return NOTHING;
        try {
            return { ...suggestTitles(text, catalog, SUGGESTIONS_LIMIT), error: null };
        } catch (error) {
            console.error('[search] suggestions failed', error);
            return { ...NOTHING, error };
        }
    }, [debouncedQuery, hasQuery, catalog]);

    const isPending = hasQuery && isDebouncing;
    return { ...(isPending ? NOTHING : result), isPending };
}
