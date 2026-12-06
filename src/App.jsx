import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Sidebar } from './components/Sidebar/Sidebar';
import { SearchBar } from './components/SearchBar/SearchBar';
import { MovieCard } from './components/MovieCard/MovieCard';
import { PreviewModal } from './components/PreviewModal/PreviewModal';
import { FilterPanel } from './components/FilterPanel/FilterPanel.jsx';
import { ErrorBoundary } from './components/ErrorBoundary/ErrorBoundary.jsx';
import { CatalogSkeleton, EmptyState, ErrorState } from './components/ResultsState/ResultsState.jsx';
import { useCatalog } from './hooks/useCatalog.js';
import { useCatalogFilters, useCatalogResults } from './hooks/useCatalogFilters.js';
import { CatalogError } from './search/catalog.js';
import { HOME_ROW_LIMIT, PAGE_SIZE, TYPE_OPTIONS } from './search/config.js';
import { createJsonLoader } from './search/loaders.js';
import { safeFilterIds } from './search/query.js';
import styles from './App.module.scss';

// Каталог лежить у public/data/catalog.json і вантажиться окремим запитом (він не потрапляє в JS-бандл).
// BASE_URL враховує налаштування `base` у vite.config. Завантажувач оголошено на рівні модуля — це важливо.
const catalogLoader = createJsonLoader(`${import.meta.env.BASE_URL}data/catalog.json`);

const formatCount = (value) => value.toLocaleString('uk-UA');

const CARD_MIN_WIDTH = 215;
const GRID_GAP = 16;

/** Пояснення для користувача, коли показано не точні збіги (толерантність пошуку має бути прозорою). */
function describeSearchStrategy({ strategy, effectiveQuery }, query) {
    if (!query) return '';
    if (strategy === 'fuzzy') return `Точних збігів немає — показано схожі назви для «${query}».`;
    if (strategy === 'layout') return `Показано результати для «${effectiveQuery}» (запит набрано в іншій розкладці).`;
    return '';
}

export default function App() {
    const { status, catalog, error: loadError, reload } = useCatalog(catalogLoader);
    const isReady = status === 'ready';

    const {
        applied,
        draft,
        queryDraft,
        notice,
        hasPendingChanges,
        selectType,
        editDraft,
        setQuery,
        apply,
        reset,
    } = useCatalogFilters();

    const [activeView, setActiveView] = useState('home'); // 'home' | 'catalog' | 'watchlist'
    const [watchlistIds, setWatchlistIds] = useState([]);
    // «Нещодавно переглянуті» зберігаємо як id і щоразу дістаємо з каталогу: якщо тайтл зник із JSON, він просто не показується.
    // Стартує порожнім: демо-id із моків у справжньому каталозі вказували б на випадкові фільми (збереження — US-6).
    const [recentIds, setRecentIds] = useState([]);
    const [activePreviewItem, setActivePreviewItem] = useState(null);
    const [columns, setColumns] = useState(4); // скільки карток вміщується в рядок головної
    const [page, setPage] = useState({ key: null, count: PAGE_SIZE }); // пагінація каталогу
    const [isFiltersOpen, setIsFiltersOpen] = useState(false);

    const homeRef = useRef(null);
    const filtersButtonRef = useRef(null);
    const filtersPanelId = useId();

    /* ---------------------------- похідні дані ---------------------------- */

    // Відбір рахуємо лише коли він потрібен (вид «Каталог»); на головній секції рахуються окремо нижче.
    const results = useCatalogResults(applied, isReady && activeView === 'catalog' ? catalog : null);
    const watchlistSet = useMemo(() => new Set(watchlistIds), [watchlistIds]);

    const toItems = useCallback(
        (ids) => ids.map((id) => catalog?.byId.get(id)).filter(Boolean),
        [catalog]
    );

    // Каталог показується порціями (PAGE_SIZE): у DOM лише видимі картки, навіть якщо знайдено 100+ тисяч.
    // Лічильник прив'язаний до `applied`: будь-яке застосування фільтрів починає з першої сторінки.
    const isWatchlist = activeView === 'watchlist';
    const pageKey = isWatchlist ? 'watchlist' : applied;
    const visibleCount = page.key === pageKey ? page.count : PAGE_SIZE;

    const sourceIds = useMemo(() => {
        if (!isReady) return [];
        return isWatchlist ? watchlistIds.filter((id) => catalog.byId.has(id)) : results.ids;
    }, [isReady, isWatchlist, watchlistIds, results.ids, catalog]);

    const totalCount = sourceIds.length;
    const catalogItems = useMemo(
        () => toItems(sourceIds.slice(0, visibleCount)),
        [sourceIds, visibleCount, toItems]
    );

    const recentItems = useMemo(() => (isReady ? toItems(recentIds) : []), [isReady, recentIds, toItems]);
    const visibleRecentItems = recentItems.slice(0, columns);

    // Головна: кожна секція — це та сама filterIds, але з типом секції поверх застосованих фільтрів.
    // limit: з 110 тисяч фільмів на головній потрібні лише перші картки рядка.
    const homeSections = useMemo(() => {
        if (!isReady || activeView !== 'home') return [];
        return TYPE_OPTIONS.map((option) => ({
            type: option.id,
            title: option.label,
            items: toItems(safeFilterIds({ ...applied, type: option.id }, catalog, HOME_ROW_LIMIT)),
        }));
    }, [isReady, activeView, catalog, applied, toItems]);

    // Порожній каталог: підказуємо, в яких інших розділах за цими ж умовами щось є.
    const crossTypeHints = useMemo(() => {
        if (!isReady || activeView !== 'catalog' || results.error || results.ids.length > 0) return [];
        if (applied.type === null) return [];
        return TYPE_OPTIONS.filter((option) => option.id !== applied.type)
            .map((option) => ({
                id: option.id,
                label: option.label,
                count: safeFilterIds({ ...applied, type: option.id }, catalog).length,
            }))
            .filter((hint) => hint.count > 0);
    }, [isReady, activeView, results.error, results.ids, applied, catalog]);

    const searchNote =
        activeView === 'catalog' && results.ids.length > 0
            ? describeSearchStrategy(results, applied.query)
            : '';

    /* -------------------------------- ефекти ------------------------------- */

    // Скільки карток вміщується в один рядок головної. Міряємо весь блок головної (а не секцію
    // «Нещодавно переглянуті», яка може бути порожньою). isReady у залежностях: поки каталог
    // вантажиться, блоку в DOM немає і ref порожній.
    useEffect(() => {
        const element = homeRef.current;
        if (!element) return undefined;

        const updateCount = () => {
            const width = element.clientWidth;
            if (!width) return;
            const count = Math.max(1, Math.floor((width + GRID_GAP) / (CARD_MIN_WIDTH + GRID_GAP)));
            setColumns(count);
        };

        updateCount();
        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', updateCount);
            return () => window.removeEventListener('resize', updateCount);
        }
        const observer = new ResizeObserver(updateCount);
        observer.observe(element);
        return () => observer.disconnect();
    }, [activeView, isReady]);

    /* ------------------------------- обробники ------------------------------ */

    // US-3: Apply / Enter — застосувати, закрити плашку, показати каталог.
    const handleApply = useCallback(
        (source) => {
            apply();
            setIsFiltersOpen(false);
            setActiveView('catalog');
            // кнопка Apply у плашці зникає з DOM — повертаємо фокус на «Фільтри», щоб він не загубився
            if (source === 'panel') requestAnimationFrame(() => filtersButtonRef.current?.focus());
        },
        [apply]
    );

    const handleCloseFilters = useCallback(() => {
        setIsFiltersOpen(false);
        filtersButtonRef.current?.focus();
    }, []);

    // BR-2: клік у лівому меню → тип підставляється у фільтри й одразу перемальовується каталог.
    const handleSelectType = (type) => {
        selectType(type);
        setActiveView('catalog');
    };

    const handleShowMore = () => setPage({ key: pageKey, count: visibleCount + PAGE_SIZE });

    const handleReset = () => {
        reset();
        setActiveView('catalog');
    };

    // Обробники стабільні (useCallback), інакше React.memo у MovieCard не спрацює.
    const handleToggleSave = useCallback((id) => {
        setWatchlistIds((prev) =>
            prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
        );
    }, []);

    // Відкриття тайтлу (наведення на картку АБО клік по підказці пошуку).
    // Поки повної картки (MovieDetails, US-4) немає, відкриваємо наявне превью.
    const handleOpenItem = useCallback((item) => {
        setActivePreviewItem(item);
        setRecentIds((prev) => [item.id, ...prev.filter((id) => id !== item.id)]);
    }, []);

    /* -------------------------------- рендер -------------------------------- */

    const renderCard = (item) => (
        <MovieCard
            key={item.id}
            item={item}
            isSaved={watchlistSet.has(item.id)}
            onToggleSave={handleToggleSave}
            onHoverOpen={handleOpenItem}
        />
    );

    const renderHome = () => (
        <div className={styles.homeStack} ref={homeRef}>
            {visibleRecentItems.length > 0 && (
                <section className={styles.section} aria-label="Нещодавно переглянуті">
                    <h2 className={styles.sectionTitle}>Нещодавно переглянуті</h2>
                    <div className={styles.recentRow} style={{ '--recent-cols': columns }}>
                        {visibleRecentItems.map(renderCard)}
                    </div>
                </section>
            )}

            {homeSections.map((section) => (
                <section key={section.type} className={styles.section} aria-label={section.title}>
                    <div className={styles.sectionHeader}>
                        <h2 className={styles.sectionTitle}>{section.title}</h2>
                        <button
                            type="button"
                            className={styles.seeMoreBtn}
                            onClick={() => handleSelectType(section.type)}
                        >
                            Дивитися ще
                        </button>
                    </div>
                    {section.items.length === 0 ? (
                        <div className={styles.empty}>Поки немає елементів для відображення.</div>
                    ) : (
                        <div className={styles.homeRow} style={{ '--home-cols': columns }}>
                            {section.items.slice(0, columns).map(renderCard)}
                        </div>
                    )}
                </section>
            ))}
        </div>
    );

    const renderCatalog = () => {
        const typeLabel = TYPE_OPTIONS.find((option) => option.id === applied.type)?.label ?? 'усі типи';

        let body;
        if (!isWatchlist && results.error) {
            body = (
                <ErrorState
                    title="Не вдалося виконати пошук"
                    message="Сталася помилка під час відбору тайтлів. Спробуйте скинути фільтри."
                    actionLabel="Скинути фільтри"
                    onAction={handleReset}
                />
            );
        } else if (totalCount === 0) {
            body = isWatchlist ? (
                <div className={styles.empty}>Поки немає елементів для відображення.</div>
            ) : (
                <EmptyState
                    message="За вибраними умовами нічого не знайдено."
                    hints={crossTypeHints}
                    onPickHint={handleSelectType}
                    onReset={handleReset}
                />
            );
        } else {
            const remaining = totalCount - catalogItems.length;
            body = (
                <>
                    <div className={styles.catalogGrid}>{catalogItems.map(renderCard)}</div>
                    {remaining > 0 && (
                        <div className={styles.moreRow}>
                            <p className={styles.moreInfo}>
                                Показано {formatCount(catalogItems.length)} з {formatCount(totalCount)}
                            </p>
                            <button type="button" className={styles.moreBtn} onClick={handleShowMore}>
                                Показати ще {formatCount(Math.min(PAGE_SIZE, remaining))}
                            </button>
                        </div>
                    )}
                </>
            );
        }

        return (
            <section className={styles.section} aria-label="Каталог">
                <h2 className={styles.sectionTitle}>
                    {isWatchlist ? 'Мій список' : `Каталог: ${typeLabel}`}
                    {!(results.error && !isWatchlist) && totalCount > 0 && (
                        <span className={styles.sectionCount}> · {formatCount(totalCount)}</span>
                    )}
                </h2>
                {body}
            </section>
        );
    };

    let content;
    if (status === 'loading') {
        content = <CatalogSkeleton />;
    } else if (status === 'error') {
        content = (
            <ErrorState
                title="Не вдалося завантажити каталог"
                message={
                    loadError instanceof CatalogError
                        ? loadError.message
                        : 'Не вдалося прочитати дані каталогу. Перевірте з’єднання та спробуйте ще раз.'
                }
                actionLabel="Спробувати ще раз"
                onAction={reload}
            />
        );
    } else {
        content = activeView === 'home' ? renderHome() : renderCatalog();
    }

    return (
        <div className={styles.shell}>
            <Sidebar
                activeView={activeView}
                activeType={applied.type}
                watchlistCount={watchlistIds.length}
                onSelectHome={() => setActiveView('home')}
                onSelectType={handleSelectType}
                onSelectWatchlist={() => setActiveView('watchlist')}
            />

            <main className={styles.main}>
                <header className={styles.topArea}>
                    <div className={styles.searchBlock}>
                        <SearchBar
                            value={queryDraft}
                            onChange={setQuery}
                            onApply={handleApply}
                            onToggleFilters={() => setIsFiltersOpen((prev) => !prev)}
                            onSelectSuggestion={handleOpenItem}
                            catalog={isReady ? catalog : null}
                            isFiltersOpen={isFiltersOpen}
                            filtersPanelId={filtersPanelId}
                            filtersButtonRef={filtersButtonRef}
                            hasPendingChanges={hasPendingChanges}
                        />

                        {isFiltersOpen && (
                            <FilterPanel
                                id={filtersPanelId}
                                draft={draft}
                                genres={catalog?.genres ?? []}
                                onChange={editDraft}
                                onApply={handleApply}
                                onReset={handleReset}
                                onClose={handleCloseFilters}
                            />
                        )}
                    </div>

                    {/* live-регіон: допоміжні повідомлення читаються скрінрідером */}
                    <div className={styles.notices} role="status" aria-live="polite">
                        {notice && <p className={styles.notice}>{notice}</p>}
                        {searchNote && <p className={styles.notice}>{searchNote}</p>}
                    </div>
                </header>

                {/* Помилка рендеру в каталозі не валить застосунок; зміна фільтрів/розділу її скидає */}
                <ErrorBoundary
                    resetKeys={[applied, activeView, status]}
                    fallback={({ reset: resetBoundary }) => (
                        <ErrorState
                            title="Не вдалося показати каталог"
                            message="Під час відображення сталася помилка."
                            actionLabel="Спробувати ще раз"
                            onAction={resetBoundary}
                        />
                    )}
                >
                    {content}
                </ErrorBoundary>
            </main>

            <PreviewModal
                item={activePreviewItem}
                isSaved={activePreviewItem ? watchlistSet.has(activePreviewItem.id) : false}
                onClose={() => setActivePreviewItem(null)}
                onToggleSave={handleToggleSave}
            />
        </div>
    );
}
