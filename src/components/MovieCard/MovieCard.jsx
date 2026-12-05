import { memo, useEffect, useRef } from 'react';
import { formatRating } from '../../search/catalog.js';
import styles from './MovieCard.module.scss';

const HOVER_OPEN_DELAY_MS = 2000;

// memo: картка перемальовується, лише якщо змінились її дані (item / isSaved / обробники).
// Без цього кожен символ у полі пошуку перерендерював усі видимі картки.
export const MovieCard = memo(function MovieCard({ item, isSaved, onToggleSave, onHoverOpen }) {
    const hoverTimerRef = useRef(null);
    const ratingLabel = formatRating(item.rating);

    const clearHoverTimer = () => {
        if (hoverTimerRef.current !== null) {
            clearTimeout(hoverTimerRef.current);
            hoverTimerRef.current = null;
        }
    };

    useEffect(() => {
        return () => clearHoverTimer();
    }, []);

    const handleMouseEnter = () => {
        clearHoverTimer();
        hoverTimerRef.current = setTimeout(() => {
            hoverTimerRef.current = null;
            onHoverOpen?.(item);
        }, HOVER_OPEN_DELAY_MS);
    };

    const handleMouseLeave = () => {
        clearHoverTimer();
    };

    const handleSaveClick = (event) => {
        event.stopPropagation();
        clearHoverTimer();
        onToggleSave(item.id);
    };

    return (
        <article
            className={styles.card}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
        >
            <div className={styles.posterBox}>
                <span className={styles.posterStub}>POSTER ЗАГЛУШКА</span>
                <span className={styles.posterTitle}>{item.title}</span>

                <button
                    type="button"
                    className={`${styles.listBtn} ${isSaved ? styles.listBtnActive : ''}`}
                    onClick={handleSaveClick}
                    aria-pressed={isSaved}
                >
                    {isSaved ? '✓ У списку' : '+ Список'}
                </button>
            </div>

            <div className={styles.meta}>
                <h3 className={styles.title}>{item.title}</h3>
                <div className={styles.submeta}>
                    {/* BR-5: відсутні поля не виводимо (ні null, ні undefined, ні порожніх блоків) */}
                    {ratingLabel && <span className={styles.rating}>★ {ratingLabel}</span>}
                    {item.year ? <span>{item.year}</span> : null}
                    {item.genre ? <span>{item.genre}</span> : null}
                </div>
            </div>
        </article>
    );
});
