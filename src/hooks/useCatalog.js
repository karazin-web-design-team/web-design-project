import { useCallback, useEffect, useState } from 'react';
import { createCatalogAsync } from '../search/catalog.js';
import { CATALOG_LOAD_TIMEOUT_MS } from '../search/config.js';
import { withTimeout } from '../search/loaders.js';
import { prewarmSearchIndex } from '../search/query.js';

/**
 * Завантажує та нормалізує каталог.
 *
 * Повертає { status: 'loading' | 'ready' | 'error', catalog, error, reload }.
 *  - будь-яка помилка (мережа, парсинг JSON, порожній каталог, таймаут) → status 'error',
 *    а не білий екран; `reload()` запускає завантаження ще раз;
 *  - застарілі відповіді ігноруються (розмонтування, швидкий reload, StrictMode).
 *
 * `loader` має бути стабільним (оголошеним на рівні модуля) — див. search/loaders.js.
 */
export function useCatalog(loader) {
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState({ status: 'loading', catalog: null, error: null });

    useEffect(() => {
        const controller = new AbortController();
        let isCurrent = true;

        setState((previous) =>
            previous.status === 'loading' ? previous : { status: 'loading', catalog: null, error: null }
        );

        const startedAt = performance.now();

        const load = async () => {
            const raw = await withTimeout(
                () => loader({ signal: controller.signal }),
                CATALOG_LOAD_TIMEOUT_MS,
                controller
            );
            if (!isCurrent) return; // побудова індексу для великого каталогу — сотні мілісекунд, не марнуємо

            const loadedAt = performance.now();
            // Порціями, з віддачею керування браузеру: сторінка лишається чуйною, поки будується індекс.
            const catalog = await createCatalogAsync(raw, undefined, () => !isCurrent);
            if (!isCurrent) return;

            console.info(
                `[catalog] ${catalog.items.length} тайтлів: завантаження і розбір JSON ${Math.round(loadedAt - startedAt)} мс, ` +
                    `побудова індексу ${Math.round(performance.now() - loadedAt)} мс (порціями, UI не блокується)`
            );
            setState({ status: 'ready', catalog, error: null });

            // Словник для пошуку з опечатками добудовуємо у фоні, щоб перший такий запит не підвисав.
            prewarmSearchIndex(catalog, () => !isCurrent).catch(() => {});
        };

        load().catch((error) => {
            if (!isCurrent) return;
            console.error('[catalog] load failed', error);
            setState({ status: 'error', catalog: null, error });
        });

        return () => {
            isCurrent = false;
            controller.abort();
        };
    }, [loader, attempt]);

    const reload = useCallback(() => setAttempt((count) => count + 1), []);

    return { ...state, reload };
}
