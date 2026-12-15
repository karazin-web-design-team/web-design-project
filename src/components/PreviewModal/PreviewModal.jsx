import { useEffect, useState } from 'react';
import { findPoster } from '../MovieCard/MovieCard.jsx';
import { fetchOverview } from '../../services/tmdb.js';
import { formatRating } from '../../search/catalog.js';
import { TYPE_LABELS } from '../../search/config.js';
import styles from './PreviewModal.module.scss';

function pickText(item, keys) {
    for (const key of keys) {
        const value = item?.[key];
        if (typeof value === 'string' && value.trim()) {
            return value.trim();
        }
    }
    return '';
}

export function PreviewModal({ item, isSaved, onClose, onToggleSave, onOpenDetails }) {
    const [poster, setPoster] = useState('');
    const [overview, setOverview] = useState('');

    useEffect(() => {
        let alive = true;
        setPoster('');
        setOverview('');

        if (!item) return () => { alive = false; };

        findPoster(item).then((url) => {
            if (alive) setPoster(url ? url.replace('/w342/', '/w500/') : '');
        });

        const hasLocalDescription = Boolean(
            pickText(item, ['logline', 'tagline', 'shortDescription', 'overview', 'description'])
        );
        if (!hasLocalDescription) {
            fetchOverview(item).then((text) => {
                if (alive && text) setOverview(text);
            });
        }

        return () => { alive = false; };
    }, [item]);

    useEffect(() => {
        if (!item) return;

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [item, onClose]);

    if (!item) return null;

    const ratingLabel = formatRating(item.rating);
    const posterUrl = poster || pickText(item, ['poster', 'posterUrl', 'image', 'img']);
    const descriptionText =
        pickText(item, ['logline', 'tagline', 'shortDescription', 'overview', 'description']) ||
        overview;
    const typeLabel = TYPE_LABELS[item.type] ?? item.type;

    const handleDetailsClick = () => {
        onOpenDetails?.(item);
    };

    return (
        <div
            className={styles.backdrop}
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-labelledby="preview-modal-title"
        >
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                <button
                    type="button"
                    className={styles.closeBtn}
                    onClick={onClose}
                    aria-label="Закрити вікно"
                >
                    ✕
                </button>

                <div className={styles.poster}>
                    {posterUrl ? (
                        <img src={posterUrl} alt={item.title} className={styles.posterImg} />
                    ) : (
                        <>
                            <span className={styles.posterBadge}>POSTER ЗАГЛУШКА</span>
                            <span className={styles.posterTitle}>{item.title}</span>
                        </>
                    )}
                </div>

                <div className={styles.content}>
                    <h2 id="preview-modal-title" className={styles.title}>
                        {item.title}
                    </h2>

                    <div className={styles.meta}>
                        {ratingLabel && <span className={styles.rating}>★ {ratingLabel}</span>}
                        {item.year ? <span>{item.year}</span> : null}
                        {item.genre ? <span>{item.genre}</span> : null}
                        {typeLabel ? <span className={styles.typeTag}>{typeLabel}</span> : null}
                    </div>

                    <p
                        className={styles.description}
                        style={{
                            display: '-webkit-box',
                            WebkitLineClamp: 5,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                        }}
                    >
                        {descriptionText || 'Опис відсутній.'}
                    </p>

                    <div className={styles.actions}>
                        <button
                            type="button"
                            className={styles.detailsBtn}
                            onClick={handleDetailsClick}
                        >
                            Детальніше
                        </button>

                        <button
                            type="button"
                            className={`${styles.saveBtn} ${isSaved ? styles.saveBtnActive : ''}`}
                            onClick={() => onToggleSave(item.id)}
                        >
                            {isSaved ? '✓ У списку' : '+ Додати до списку'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}