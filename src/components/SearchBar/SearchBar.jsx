import styles from './SearchBar.module.scss';

export function SearchBar({
                              value,
                              onChange,
                              onApply,
                              onToggleFilters,
                              isFiltersOpen = false,
                              hasPendingChanges = false,
                          }) {
    const handleSubmit = (event) => {
        event.preventDefault();
        onApply?.();
    };

    return (
        <div className={styles.wrapper}>
            <form className={styles.bar} onSubmit={handleSubmit}>
                <span className={styles.icon} aria-hidden="true">⌕</span>

                <input
                    type="search"
                    className={styles.input}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder="Пошук за назвою..."
                    aria-label="Пошук за назвою"
                />

                <button
                    type="button"
                    className={`${styles.secondaryBtn} ${isFiltersOpen ? styles.secondaryBtnActive : ''}`}
                    onClick={onToggleFilters}
                    aria-expanded={isFiltersOpen}
                >
                    Фільтри
                </button>

                <button
                    type="submit"
                    className={`${styles.applyBtn} ${hasPendingChanges ? styles.applyBtnHighlight : ''}`}
                >
                    Застосувати
                </button>
            </form>
        </div>
    );
}