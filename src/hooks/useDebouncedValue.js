import { useEffect, useState } from 'react';

/**
 * Debounce значення. Повертає [затримане значення, чи триває очікування].
 *
 * `isPending === true` — користувач ще набирає: саме тоді в полі пошуку
 * показується спінер (US-2). Таймер очищається при кожній зміні значення
 * та при розмонтуванні компонента — «висячих» таймерів не лишається.
 */
export function useDebouncedValue(value, delay = 300) {
    const [debounced, setDebounced] = useState(value);

    useEffect(() => {
        if (Object.is(value, debounced)) return undefined;
        const timerId = setTimeout(() => setDebounced(value), delay);
        return () => clearTimeout(timerId);
    }, [value, delay, debounced]);

    return [debounced, !Object.is(value, debounced)];
}
