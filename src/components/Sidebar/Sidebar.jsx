import styles from './Sidebar.module.scss';

const TYPE_ITEMS = [
    { id: 'movie', label: 'Фільм' },
    { id: 'series', label: 'Серіал' },
    { id: 'anime', label: 'Аніме' },
];

export function Sidebar({ activeView, activeType, watchlistCount, onSelectType, onSelectWatchlist }) {
    return (
        <aside className={styles.sidebar} aria-label="Навігація">
            <div className={styles.brand}>Watchill</div>

            <nav className={styles.group} aria-label="Тип контенту">
                <div className={styles.groupTitle}>Каталог</div>
                <ul className={styles.list}>
                    {TYPE_ITEMS.map((item) => {
                        const isActive = activeView === 'catalog' && activeType === item.id;
                        return (
                            <li key={item.id}>
                                <button
                                    type="button"
                                    className={`${styles.navBtn} ${isActive ? styles.navBtnActive : ''}`}
                                    onClick={() => onSelectType(item.id)}
                                    aria-current={isActive ? 'page' : undefined}
                                >
                                    {item.label}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </nav>

            <div className={styles.group}>
                <div className={styles.groupTitle}>Бібліотека</div>
                <button
                    type="button"
                    className={`${styles.navBtn} ${activeView === 'watchlist' ? styles.navBtnActive : ''}`}
                    onClick={onSelectWatchlist}
                    aria-current={activeView === 'watchlist' ? 'page' : undefined}
                >
                    <span>Мій список</span>
                    <span className={styles.counter}>{watchlistCount}</span>
                </button>
            </div>
        </aside>
    );
}