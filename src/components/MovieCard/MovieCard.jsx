import { useEffect, useRef } from 'react';
import styles from './MovieCard.module.scss';

const HOVER_OPEN_DELAY_MS = 2000;

export function MovieCard({ item, isSaved, onToggleSave, onHoverOpen }) {
    const hoverTimerRef = useRef(null);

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
                    <span className={styles.rating}>★ {item.rating}</span>
                    <span>{item.year}</span>
                    <span>{item.genre}</span>
                </div>
            </div>
        </article>
    );
}