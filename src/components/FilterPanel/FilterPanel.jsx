import { RATING_MIN_OPTIONS, TYPE_OPTIONS } from '../../search/config.js';
import styles from './FilterPanel.module.scss';

/**
 * Виїзна плашка фільтрів (US-3): Тип · Жанр · Рік (Від — До) · Оцінка.
 *
 * Компонент «глупий»: показує `draft` і повідомляє про зміни через onChange(patch).
 * Нічого не застосовується, доки не буде submit (кнопка «Застосувати» або Enter у будь-якому полі).
 * Esc закриває плашку (фокус повертає App на кнопку «Фільтри»).
 *
 * Тип — одиночний вибір; повторний клік по активному типу знімає вибір.
 * Порожня плашка + «Застосувати» → перша вкладка за замовчуванням (BR-2).
 */
export function FilterPanel({ id, draft, genres, onChange, onApply, onReset, onClose }) {
    const toggleType = (type) => onChange({ type: draft.type === type ? null : type });

    const toggleGenre = (genre) => {
        const next = draft.genres.includes(genre)
            ? draft.genres.filter((item) => item !== genre)
            : [...draft.genres, genre];
        onChange({ genres: next });
    };

    // У полях року лишаємо тільки цифри (до 4), щоб нічого «зайвого» не потрапляло у стан.
    const handleYear = (field) => (event) =>
        onChange({ [field]: event.target.value.replace(/\D/g, '').slice(0, 4) });

    const handleSubmit = (event) => {
        event.preventDefault();
        onApply('panel');
    };

    const handleKeyDown = (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
        }
    };

    return (
        <form
            id={id}
            className={styles.panel}
            aria-label="Фільтри"
            onSubmit={handleSubmit}
            onKeyDown={handleKeyDown}
            noValidate
        >
            <fieldset className={styles.group}>
                <legend className={styles.legend}>Тип</legend>
                <div className={styles.row}>
                    {TYPE_OPTIONS.map((option) => {
                        const isActive = draft.type === option.id;
                        return (
                            <button
                                key={option.id}
                                type="button"
                                className={`${styles.toggle} ${isActive ? styles.toggleActive : ''}`}
                                aria-pressed={isActive}
                                onClick={() => toggleType(option.id)}
                            >
                                {option.singular}
                            </button>
                        );
                    })}
                </div>
            </fieldset>

            <fieldset className={styles.group}>
                <legend className={styles.legend}>Жанр</legend>
                {genres.length === 0 ? (
                    <p className={styles.hint}>Жанри з’являться після завантаження каталогу.</p>
                ) : (
                    <div className={styles.row}>
                        {genres.map((genre) => (
                            <label key={genre} className={styles.chip}>
                                <input
                                    type="checkbox"
                                    className={styles.chipInput}
                                    checked={draft.genres.includes(genre)}
                                    onChange={() => toggleGenre(genre)}
                                />
                                <span className={styles.chipLabel}>{genre}</span>
                            </label>
                        ))}
                    </div>
                )}
            </fieldset>

            <div className={styles.fieldsRow}>
                <fieldset className={styles.group}>
                    <legend className={styles.legend}>Рік</legend>
                    <div className={styles.row}>
                        <label className={styles.field}>
                            <span>Від</span>
                            <input
                                className={styles.input}
                                type="text"
                                inputMode="numeric"
                                autoComplete="off"
                                maxLength={4}
                                placeholder="1990"
                                value={draft.yearFrom}
                                onChange={handleYear('yearFrom')}
                            />
                        </label>
                        <label className={styles.field}>
                            <span>До</span>
                            <input
                                className={styles.input}
                                type="text"
                                inputMode="numeric"
                                autoComplete="off"
                                maxLength={4}
                                placeholder="2025"
                                value={draft.yearTo}
                                onChange={handleYear('yearTo')}
                            />
                        </label>
                    </div>
                </fieldset>

                <label className={`${styles.group} ${styles.field}`}>
                    <span className={styles.legend}>Оцінка</span>
                    <select
                        className={styles.input}
                        value={draft.minRating}
                        onChange={(event) => onChange({ minRating: event.target.value })}
                    >
                        <option value="">Будь-яка</option>
                        {RATING_MIN_OPTIONS.map((rating) => (
                            <option key={rating} value={String(rating)}>
                                {rating}+
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            <div className={styles.actions}>
                <button type="button" className={styles.resetBtn} onClick={onReset}>
                    Скинути
                </button>
                <button type="submit" className={styles.applyBtn}>
                    Застосувати
                </button>
            </div>
        </form>
    );
}
