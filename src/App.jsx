import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Sidebar } from './components/Sidebar/Sidebar';
import { SearchBar } from './components/SearchBar/SearchBar';
import { MovieCard, findPoster } from './components/MovieCard/MovieCard';
import { PreviewModal } from './components/PreviewModal/PreviewModal';
import { MovieDetails } from './components/MovieDetails/MovieDetails';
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

const catalogLoader = createJsonLoader(`${import.meta.env.BASE_URL}data/catalog.json`);
const WATCHLIST_STORAGE_KEY = 'watchill-watchlist';

const formatCount = (value) => value.toLocaleString('uk-UA');

const CARD_MIN_WIDTH = 215;
const GRID_GAP = 16;

function loadWatchlistIds() {
    if (typeof window === 'undefined') return [];

    try {
        const storedIds = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
        if (storedIds === null) return [];

        const parsedIds = JSON.parse(storedIds);
        if (!Array.isArray(parsedIds)) {
            console.error('[watchlist] stored data is not an array');
            return [];
        }

        return [...new Set(parsedIds.filter((id) => typeof id === 'string'))];
    } catch (error) {
        console.error('[watchlist] failed to load from localStorage', error);
        return [];
    }
}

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
    const [detailsItem, setDetailsItem] = useState(null);
    const [returnView, setReturnView] = useState('home');
    const [watchlistIds, setWatchlistIds] = useState(loadWatchlistIds);
    const [recentIds, setRecentIds] = useState([]);
    const [activePreviewItem, setActivePreviewItem] = useState(null);
    const [columns, setColumns] = useState(4);
    const [page, setPage] = useState({ key: null, count: PAGE_SIZE });
    const [isFiltersOpen, setIsFiltersOpen] = useState(false);

    const homeRef = useRef(null);
    const filtersButtonRef = useRef(null);
    const filtersPanelId = useId();

    useEffect(() => {
        try {
            window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlistIds));
        } catch (error) {
            console.error('[watchlist] failed to save to localStorage', error);
        }
    }, [watchlistIds]);

    const results = useCatalogResults(applied, isReady && activeView === 'catalog' && !detailsItem ? catalog : null);
    const watchlistSet = useMemo(() => new Set(watchlistIds), [watchlistIds]);

    // id -> url постера | null (на TMDB постера немає) | '' (помилка запиту, показуємо із заглушкою)
    const [posters, setPosters] = useState({});
    const askedRef = useRef(new Set());

    // Бере з items перші `need` тайтлів з постером, тайтли без постера пропускає (на їх місце йдуть наступні)
    const pickWithPosters = useCallback(
        (items, need) => {
            const shown = [];
            let blocked = false;
            let budget = need + 8; // скільки тайтлів перевіряємо наперед
            let i = 0;
            for (; i < items.length && shown.length < need && budget > 0; i += 1) {
                const item = items[i];
                const poster = posters[item.id];
                if (poster === null) continue;
                budget -= 1;
                if (poster === undefined) {
                    blocked = true; // порядок не ламаємо: чекаємо відповіді TMDB
                    if (!askedRef.current.has(item.id)) {
                        askedRef.current.add(item.id);
                        findPoster(item).then((url) => setPosters((prev) => ({ ...prev, [item.id]: url })));
                    }
                } else if (!blocked) {
                    shown.push(item);
                }
            }
            return { shown, hasMore: i < items.length };
        },
        [posters]
    );

    const toItems = useCallback(
        (ids) => ids.map((id) => catalog?.byId.get(id)).filter(Boolean),
        [catalog]
    );

    const isWatchlist = activeView === 'watchlist';
    const pageKey = isWatchlist ? 'watchlist' : applied;
    const visibleCount = page.key === pageKey ? page.count : PAGE_SIZE;

    const sourceIds = useMemo(() => {
        if (!isReady) return [];
        return isWatchlist ? watchlistIds.filter((id) => catalog.byId.has(id)) : results.ids;
    }, [isReady, isWatchlist, watchlistIds, results.ids, catalog]);

    const totalCount = sourceIds.length;
    const { shown: catalogItems, hasMore } = useMemo(
        () =>
            isWatchlist
                ? { shown: toItems(sourceIds.slice(0, visibleCount)), hasMore: totalCount > visibleCount }
                : pickWithPosters(toItems(sourceIds), visibleCount),
        [isWatchlist, sourceIds, visibleCount, totalCount, toItems, pickWithPosters]
    );

    const recentItems = useMemo(() => (isReady ? toItems(recentIds) : []), [isReady, recentIds, toItems]);
    const visibleRecentItems = recentItems.slice(0, columns);

    const homePools = useMemo(() => {
        if (!isReady || activeView !== 'home') return [];
        return TYPE_OPTIONS.map((option) => ({
            type: option.id,
            title: option.label,
            items: toItems(safeFilterIds({ ...applied, type: option.id }, catalog, HOME_ROW_LIMIT * 8)),
        }));
    }, [isReady, activeView, catalog, applied, toItems]);

    const homeSections = useMemo(
        () => homePools.map((section) => ({ ...section, items: pickWithPosters(section.items, columns).shown })),
        [homePools, columns, pickWithPosters]
    );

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
    }, [activeView, isReady, detailsItem]);

    const handleApply = useCallback(
        (source) => {
            apply();
            setDetailsItem(null);
            setIsFiltersOpen(false);
            setActiveView('catalog');
            if (source === 'panel') requestAnimationFrame(() => filtersButtonRef.current?.focus());
        },
        [apply]
    );

    const handleCloseFilters = useCallback(() => {
        setIsFiltersOpen(false);
        filtersButtonRef.current?.focus();
    }, []);

    const handleSelectType = (type) => {
        setDetailsItem(null);
        selectType(type);
        setActiveView('catalog');
    };

    const handleShowMore = () => setPage({ key: pageKey, count: visibleCount + PAGE_SIZE });

    const handleReset = () => {
        setDetailsItem(null);
        reset();
        setActiveView('catalog');
    };

    const handleToggleSave = useCallback((id) => {
        setWatchlistIds((prev) =>
            prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
        );
    }, []);

    // Відкриття центрального превью (після 1.5 с наведення на десктопі або по 1-му тапу на тач-екрані)
    const handlePreviewOpen = useCallback((item) => {
        setActivePreviewItem(item);
    }, []);

    // Відкриття повної сторінки тайтлу (клік по картці, 2-й тап, «Детальніше» в превью або підказка пошуку)
    const handleOpenDetails = useCallback((item) => {
        if (!item) return;
        setActivePreviewItem(null);
        setReturnView((prevView) => (detailsItem ? prevView : activeView));
        setDetailsItem(item);
        setRecentIds((prev) => [item.id, ...prev.filter((id) => id !== item.id)]);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }, [activeView, detailsItem]);

    const handleBackFromDetails = useCallback(() => {
        setDetailsItem(null);
        setActiveView(returnView);
    }, [returnView]);

    const renderCard = (item) => (
        <MovieCard
            key={item.id}
            item={item}
            isSaved={watchlistSet.has(item.id)}
            onToggleSave={handleToggleSave}
            onPreviewOpen={handlePreviewOpen}
            onSelectDetails={handleOpenDetails}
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
            body = (
                <>
                    <div className={styles.catalogGrid}>{catalogItems.map(renderCard)}</div>
                    {hasMore && (
                        <div className={styles.moreRow}>
                            <p className={styles.moreInfo}>Показано {formatCount(catalogItems.length)}</p>
                            <button type="button" className={styles.moreBtn} onClick={handleShowMore}>
                                Показати ще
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
                    {isWatchlist && totalCount > 0 && (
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
    } else if (detailsItem) {
        content = (
            <MovieDetails
                item={detailsItem}
                isSaved={watchlistSet.has(detailsItem.id)}
                onBack={handleBackFromDetails}
                onToggleSave={handleToggleSave}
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
                onSelectHome={() => {
                    setDetailsItem(null);
                    setActiveView('home');
                }}
                onSelectType={handleSelectType}
                onSelectWatchlist={() => {
                    setDetailsItem(null);
                    setActiveView('watchlist');
                }}
            />

            <main className={styles.main}>
                <header className={styles.topArea}>
                    <div className={styles.searchBlock}>
                        <SearchBar
                            value={queryDraft}
                            onChange={setQuery}
                            onApply={handleApply}
                            onToggleFilters={() => setIsFiltersOpen((prev) => !prev)}
                            onSelectSuggestion={handleOpenDetails}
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

                    <div className={styles.notices} role="status" aria-live="polite">
                        {notice && <p className={styles.notice}>{notice}</p>}
                        {searchNote && <p className={styles.notice}>{searchNote}</p>}
                    </div>
                </header>

                <ErrorBoundary
                    resetKeys={[applied, activeView, detailsItem, status]}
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
                onOpenDetails={handleOpenDetails}
            />
        </div>
    );
}