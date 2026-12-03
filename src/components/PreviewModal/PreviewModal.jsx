import { useEffect } from 'react';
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
                        <span className={styles.rating}>★ {item.rating}</span>
                        <span>{item.year}</span>
                        <span>{item.genre}</span>
                        <span className={styles.typeTag}>{item.type}</span>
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