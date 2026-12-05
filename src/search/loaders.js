/**
 * Завантажувачі каталогу. Завантажувач — це функція `({ signal }) => Promise<сирі дані>`.
 *
 * ВАЖЛИВО: передавайте в useCatalog завантажувач, оголошений на рівні модуля
 * (як `stubLoader` нижче), а не створений прямо в тілі компонента — інакше
 * кожен рендер вважатиметься «новим завантажувачем» і почнеться нескінченне перезавантаження.
 */
import { CatalogError } from './catalog.js';

/** Тимчасове джерело: моки з mocks/stubCatalog.js. Підвантажується динамічно, як справжній JSON. */
export const stubLoader = async () => {
    const module = await import('../mocks/stubCatalog.js');
    return module.STUB_ITEMS;
};

/**
 * Джерело «локальний JSON-файл» (з public/ або будь-який URL).
 *   const jsonLoader = createJsonLoader('/data/catalog.json');   // оголосити на рівні модуля
 */
export function createJsonLoader(url) {
    return async ({ signal } = {}) => {
        const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
        if (!response.ok) {
            throw new CatalogError(`Не вдалося завантажити каталог (HTTP ${response.status}).`);
        }
        // Dev-сервер Vite для неіснуючого файлу віддає index.html зі статусом 200 — розпізнаємо це окремо.
        if ((response.headers.get('content-type') ?? '').includes('text/html')) {
            throw new CatalogError(`Файл каталогу не знайдено: ${url}. Покладіть catalog.json у public/data/.`);
        }
        try {
            return await response.json();
        } catch {
            throw new CatalogError('Файл каталогу пошкоджений: некоректний JSON.');
        }
    };
}

/**
 * Виконує `run` із обмеженням за часом. Після таймауту скасовує `controller`
 * (щоб fetch реально обірвався) і відхиляє проміс.
 */
export function withTimeout(run, ms, controller) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            controller?.abort();
            reject(new CatalogError(`Час очікування вичерпано (${Math.round(ms / 1000)} с).`));
        }, ms);

        Promise.resolve()
            .then(run)
            .then(resolve, reject)
            .finally(() => clearTimeout(timer));
    });
}
