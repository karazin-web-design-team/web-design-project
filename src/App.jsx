import { useEffect, useMemo, useRef, useState } from 'react';
import { Sidebar } from './components/Sidebar/Sidebar';
import { SearchBar } from './components/SearchBar/SearchBar';
import { MovieCard } from './components/MovieCard/MovieCard';
import { PreviewModal } from './components/PreviewModal/PreviewModal';
import { STUB_ITEMS, STUB_RECENTLY_VIEWED, stubFilterIds } from './mocks/stubCatalog';
import styles from './App.module.scss';

const CARD_MIN_WIDTH = 215;
const GRID_GAP = 16;

function catalogItemsForType(type, itemsById, query, genre) {
  return stubFilterIds({ type, query })
      .map((id) => itemsById[id])
      .filter((item) => item && (genre === 'all' || item.genre === genre));
}

export default function App() {
  const [activeView, setActiveView] = useState('home'); // 'home' | 'catalog' | 'watchlist'
  const [activeType, setActiveType] = useState('movie'); // 'movie' | 'series' | 'anime'
  const [watchlistIds, setWatchlistIds] = useState([]);
  const [recentList, setRecentList] = useState(STUB_RECENTLY_VIEWED);
  const [activePreviewItem, setActivePreviewItem] = useState(null);
  const [visibleRecentCount, setVisibleRecentCount] = useState(4);
  const [draftQuery, setDraftQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const recentRowRef = useRef(null);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [draftGenre, setDraftGenre] = useState('all');
  const [appliedGenre, setAppliedGenre] = useState('all');

  const hasPendingChanges =
      draftQuery.trim() !== appliedQuery.trim() || draftGenre !== appliedGenre;

  const handleApplySearchAndFilters = () => {
    setAppliedQuery(draftQuery.trim());
    setAppliedGenre(draftGenre);
    if (activeView !== 'catalog') {
      setActiveView('catalog');
    }
  };


  useEffect(() => {
    const el = recentRowRef.current;
    if (!el) return;

    const updateCount = () => {
      const width = el.clientWidth;
      if (!width) return;
      const count = Math.max(1, Math.floor((width + GRID_GAP) / (CARD_MIN_WIDTH + GRID_GAP)));
      setVisibleRecentCount(count);
    };

    updateCount();
    const observer = new ResizeObserver(updateCount);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeView]);

  const handleSelectType = (type) => {
    setActiveView('catalog');
    setActiveType(type);
  };

  const handleToggleSave = (id) => {
    setWatchlistIds((prev) =>
        prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  };

  const handleHoverOpen = (item) => {
    setActivePreviewItem(item);
    setRecentList((prev) => [item, ...prev.filter((entry) => entry.id !== item.id)]);
  };

  const itemsById = useMemo(
      () => Object.fromEntries(STUB_ITEMS.map((item) => [item.id, item])),
      []
  );

  const catalogItems = useMemo(() => {
    if (activeView === 'watchlist') {
      return watchlistIds.map((id) => itemsById[id]).filter(Boolean);
    }

    const ids = stubFilterIds({ type: activeType, query: appliedQuery });
    return ids
        .map((id) => itemsById[id])
        .filter((item) => {
          if (!item) return false;
          if (appliedGenre !== 'all' && item.genre !== appliedGenre) return false;
          return true;
        });
  }, [activeView, activeType, appliedQuery, appliedGenre, watchlistIds, itemsById]);

  const visibleRecentItems = recentList.slice(0, visibleRecentCount);
  const homeSections = useMemo(() => [
    {
      type: 'movie',
      title: 'Фільми',
      items: catalogItemsForType('movie', itemsById, appliedQuery, appliedGenre),
    },
    {
      type: 'series',
      title: 'Серіали',
      items: catalogItemsForType('series', itemsById, appliedQuery, appliedGenre),
    },
    {
      type: 'anime',
      title: 'Аніме',
      items: catalogItemsForType('anime', itemsById, appliedQuery, appliedGenre),
    },
  ], [itemsById, appliedQuery, appliedGenre]);

  return (
      <div className={styles.shell}>
        <Sidebar
            activeView={activeView}
            activeType={activeType}
            watchlistCount={watchlistIds.length}
            onSelectHome={() => setActiveView('home')}
            onSelectType={handleSelectType}
            onSelectWatchlist={() => setActiveView('watchlist')}
        />

        <main className={styles.main}>
          <header className={styles.topArea}>
            <SearchBar
                value={draftQuery}
                onChange={setDraftQuery}
                onApply={handleApplySearchAndFilters}
                onToggleFilters={() => setIsFiltersOpen((prev) => !prev)}
                isFiltersOpen={isFiltersOpen}
                hasPendingChanges={hasPendingChanges}
            />

            {isFiltersOpen && (
                <div className={styles.filtersPanel} role="region" aria-label="Фільтри">
                  <label className={styles.filterLabel}>
                    <span>Жанр</span>
                    <select
                        className={styles.filterSelect}
                        value={draftGenre}
                        onChange={(e) => setDraftGenre(e.target.value)}
                    >
                      <option value="all">Усі жанри</option>
                      <option value="Sci-Fi">Sci-Fi</option>
                      <option value="Drama">Drama</option>
                      <option value="Thriller">Thriller</option>
                      <option value="Fantasy">Fantasy</option>
                      <option value="Mystery">Mystery</option>
                    </select>
                  </label>

                  <button
                      type="button"
                      className={styles.resetFiltersBtn}
                      onClick={() => {
                        setDraftGenre('all');
                        setAppliedGenre('all');
                        setDraftQuery('');
                        setAppliedQuery('');
                      }}
                  >
                    Скинути
                  </button>
                </div>
            )}
          </header>

          {activeView === 'home' && (
              <section className={styles.section} aria-label="Нещодавно переглянуті">
                <h2 className={styles.sectionTitle}>Нещодавно переглянуті</h2>
                <div
                    className={styles.recentRow}
                    ref={recentRowRef}
                    style={{ '--recent-cols': visibleRecentCount }}
                >
                  {visibleRecentItems.map((item) => (
                      <MovieCard
                          key={item.id}
                          item={item}
                          isSaved={watchlistIds.includes(item.id)}
                          onToggleSave={handleToggleSave}
                          onHoverOpen={handleHoverOpen}
                      />
                  ))}
                </div>
              </section>
          )}

          {activeView === 'home' ? (
              <>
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
                          <div
                              className={styles.homeRow}
                              style={{ '--home-cols': visibleRecentCount }}
                          >
                            {section.items.slice(0, visibleRecentCount).map((item) => (
                                <MovieCard
                                    key={item.id}
                                    item={item}
                                    isSaved={watchlistIds.includes(item.id)}
                                    onToggleSave={handleToggleSave}
                                    onHoverOpen={handleHoverOpen}
                                />
                            ))}
                          </div>
                      )}
                    </section>
                ))}
              </>
          ) : (
              <section className={styles.section} aria-label="Каталог">
                <h2 className={styles.sectionTitle}>
                  {activeView === 'watchlist' ? 'Мій список' : 'Каталог'}
                </h2>

                {catalogItems.length === 0 ? (
                    <div className={styles.empty}>Поки немає елементів для відображення.</div>
                ) : (
                    <div className={styles.catalogGrid}>
                      {catalogItems.map((item) => (
                          <MovieCard
                              key={item.id}
                              item={item}
                              isSaved={watchlistIds.includes(item.id)}
                              onToggleSave={handleToggleSave}
                              onHoverOpen={handleHoverOpen}
                          />
                      ))}
                    </div>
                )}
              </section>
          )}
        </main>

        <PreviewModal
            item={activePreviewItem}
            isSaved={activePreviewItem ? watchlistIds.includes(activePreviewItem.id) : false}
            onClose={() => setActivePreviewItem(null)}
            onToggleSave={handleToggleSave}
        />
      </div>
  );
}