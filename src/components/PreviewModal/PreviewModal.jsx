import { useEffect } from 'react';
import { formatRating } from '../../search/catalog.js';
import { TYPE_LABELS } from '../../search/config.js';
import styles from './PreviewModal.module.scss';

export function PreviewModal({ item, isSaved, onClose, onToggleSave }) {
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
                    <span className={styles.posterBadge}>POSTER ЗАГЛУШКА</span>
                    <span className={styles.posterTitle}>{item.title}</span>
                </div>

                <div className={styles.content}>
                    <h2 id="preview-modal-title" className={styles.title}>
                        {item.title}
                    </h2>

                    <div className={styles.meta}>
                        {ratingLabel && <span className={styles.rating}>★ {ratingLabel}</span>}
                        {item.year ? <span>{item.year}</span> : null}
                        {item.genre ? <span>{item.genre}</span> : null}
                        <span className={styles.typeTag}>{TYPE_LABELS[item.type] ?? item.type}</span>
                    </div>

                    <p className={styles.description}>
                        Попередній перегляд позиції відкрився автоматично після 2 секунд наведення.
                        Пізніше сюди підключимо повний опис, тривалість, акторський склад і плеєр/трейлер.
                    </p>

                    <div className={styles.actions}>
                        <button
                            type="button"
                            className={`${styles.saveBtn} ${isSaved ? styles.saveBtnActive : ''}`}
                            onClick={() => onToggleSave(item.id)}
                        >
                            {isSaved ? '✓ У моєму списку' : '+ Додати до списку'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}