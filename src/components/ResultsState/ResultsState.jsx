import styles from './ResultsState.module.scss';

/** Скелетон сітки на час завантаження каталогу (NFR: показуємо стан, а не порожнечу). */
export function CatalogSkeleton({ count = 8 }) {
    return (
        <div className={styles.skeletonGrid} role="status" aria-busy="true">
            <span className={styles.srOnly}>Завантаження каталогу…</span>
            {Array.from({ length: count }, (_, index) => (
                <div key={index} className={styles.skeletonCard} aria-hidden="true" />
            ))}
        </div>
    );
}

/** Помилка з можливістю повторити дію (BR / NFR: «м'яка» обробка помилок). */
export function ErrorState({ title, message, actionLabel, onAction }) {
    return (
        <div className={styles.state} role="alert">
            <h2 className={styles.title}>{title}</h2>
            {message && <p className={styles.message}>{message}</p>}
            {onAction && (
                <button type="button" className={styles.action} onClick={onAction}>
                    {actionLabel}
                </button>
            )}
        </div>
    );
}

/**
 * Порожній результат фільтрації. Пропонує скинути фільтри і, якщо в інших розділах
 * є збіги (hints = [{ id, label, count }]), дає швидкий перехід до них.
 */
export function EmptyState({ message, hints = [], onPickHint, onReset }) {
    return (
        <div className={styles.state} role="status">
            <p className={styles.message}>{message}</p>

            {hints.length > 0 && (
                <p className={styles.hints}>
                    <span>Є збіги в інших розділах:</span>
                    {hints.map((hint) => (
                        <button
                            key={hint.id}
                            type="button"
                            className={styles.hintBtn}
                            onClick={() => onPickHint(hint.id)}
                        >
                            {hint.label} ({hint.count})
                        </button>
                    ))}
                </p>
            )}

            {onReset && (
                <button type="button" className={styles.action} onClick={onReset}>
                    Скинути фільтри
                </button>
            )}
        </div>
    );
}
