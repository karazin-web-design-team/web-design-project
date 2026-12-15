import { useEffect, useState } from 'react';
import { formatRating } from '../../search/catalog.js';
import { findPoster } from '../MovieCard/MovieCard.jsx';
import { fetchOverview } from '../../services/tmdb.js';
import { TYPE_LABELS } from '../../search/config.js';
import styles from './MovieDetails.module.scss';

function pickText(item, keys) {
    for (const key of keys) {
        const value = item?.[key];
        if (typeof value === 'string' && value.trim()) {
            return value.trim();
        }
    }
    return '';
}

function pickList(item, keys) {
    for (const key of keys) {
        const value = item?.[key];
        if (Array.isArray(value)) {
            const list = value
                .map((entry) => {
                    if (typeof entry === 'string') return entry.trim();
                    if (entry && typeof entry === 'object') {
                        return String(entry.name ?? entry.title ?? '').trim();
                    }
                    return '';
                })
                .filter(Boolean);
            if (list.length > 0) return list;
        } else if (typeof value === 'string' && value.trim()) {
            const list = value
                .split(/[,;|]/)
                .map((entry) => entry.trim())
                .filter(Boolean);
            if (list.length > 0) return list;
        }
    }
    return [];
}

function formatExtraValue(value) {
    if (value === null || value === undefined || typeof value === 'boolean') return '';
    if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
    if (typeof value === 'string') return value.trim();
    if (Array.isArray(value)) {
        return value
            .map((entry) => formatExtraValue(entry))
            .filter(Boolean)
            .join(', ');
    }
    if (typeof value === 'object') {
        return Object.entries(value)
            .map(([, val]) => {
                const formatted = formatExtraValue(val);
                return formatted || '';
            })
            .filter(Boolean)
            .join(', ');
    }
    return '';
}

const KNOWN_KEYS = new Set([
    'id',
    'title',
    'type',
    'year',
    'rating',
    'genre',
    'genres',
    'poster',
    'posterUrl',
    'image',
    'img',
    'logline',
    'tagline',
    'shortDescription',
    'description',
    'fullDescription',
    'plot',
    'synopsis',
    'overview',
    'director',
    'directors',
    'creator',
    'creators',
    'cast',
    'actors',
    'stars',
    'awards',
    'award',
]);

export function MovieDetails({ item, isSaved, onBack, onToggleSave }) {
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
            pickText(item, ['fullDescription', 'plot', 'synopsis', 'description', 'overview'])
        );
        if (!hasLocalDescription) {
            fetchOverview(item).then((text) => {
                if (alive && text) setOverview(text);
            });
        }

        return () => { alive = false; };
    }, [item]);

    if (!item) return null;

    const ratingLabel = formatRating(item.rating);
    const typeLabel = TYPE_LABELS[item.type] ?? item.type;
    const posterUrl = poster || pickText(item, ['poster', 'posterUrl', 'image', 'img']);
    const genresList = item.genres?.length ? item.genres : pickList(item, ['genres', 'genre']);

    const directors = pickList(item, ['director', 'directors', 'creator', 'creators']);
    const cast = pickList(item, ['cast', 'actors', 'stars']);
    const awards = pickList(item, ['awards', 'award']);

    const fullDescription =
        pickText(item, [
            'fullDescription',
            'plot',
            'synopsis',
            'description',
            'overview',
        ]) || overview;
    const logline = pickText(item, ['logline', 'tagline', 'shortDescription']);

    const extraEntries = Object.entries(item)
        .filter(([key]) => !KNOWN_KEYS.has(key) && !key.startsWith('_'))
        .map(([key, value]) => ({
            key,
            label: key
                .replace(/([A-Z])/g, ' $1')
                .replace(/[_-]+/g, ' ')
                .replace(/^./, (ch) => ch.toUpperCase())
                .trim(),
            value: formatExtraValue(value),
        }))
        .filter((entry) => entry.value.length > 0);

    return (
        <article className={styles.details} aria-labelledby="movie-details-title">
            <div className={styles.topBar}>
                <button type="button" className={styles.backBtn} onClick={onBack}>
                    ← Назад
                </button>

                <button
                    type="button"
                    className={`${styles.saveBtn} ${isSaved ? styles.saveBtnActive : ''}`}
                    onClick={() => onToggleSave(item.id)}
                >
                    {isSaved ? '✓ У списку' : '+ Додати до списку'}
                </button>
            </div>

            <div className={styles.grid}>
                <div className={styles.posterBox}>
                    {posterUrl ? (
                        <img src={posterUrl} alt={item.title} className={styles.posterImg} />
                    ) : (
                        <div className={styles.posterStub}>
                            <span>POSTER ЗАГЛУШКА</span>
                            <strong>{item.title}</strong>
                        </div>
                    )}
                </div>

                <div className={styles.info}>
                    <h1 id="movie-details-title" className={styles.title}>
                        {item.title}
                    </h1>

                    {(ratingLabel || item.year || typeLabel || genresList.length > 0) && (
                        <div className={styles.meta}>
                            {ratingLabel && <span className={styles.rating}>★ {ratingLabel}</span>}
                            {item.year ? <span>{item.year}</span> : null}
                            {typeLabel ? <span className={styles.typeTag}>{typeLabel}</span> : null}
                            {genresList.length > 0 && <span>{genresList.join(', ')}</span>}
                        </div>
                    )}

                    {logline && <p className={styles.logline}>{logline}</p>}

                    <section className={`${styles.block} ${styles.overviewBlock}`}>
                        <h2 className={styles.blockTitle}>Опис</h2>
                        <p className={`${styles.text} ${styles.overviewText}`}>
                            {fullDescription || 'Опис відсутній.'}
                        </p>
                    </section>

                    {directors.length > 0 && (
                        <section className={styles.block}>
                            <h2 className={styles.blockTitle}>Режисер / Творець</h2>
                            <p className={styles.text}>{directors.join(', ')}</p>
                        </section>
                    )}

                    {cast.length > 0 && (
                        <section className={styles.block}>
                            <h2 className={styles.blockTitle}>У головних ролях</h2>
                            <p className={styles.text}>{cast.join(', ')}</p>
                        </section>
                    )}

                    {awards.length > 0 && (
                        <section className={styles.block}>
                            <h2 className={styles.blockTitle}>Нагороди</h2>
                            <ul className={styles.list}>
                                {awards.map((award) => (
                                    <li key={award}>{award}</li>
                                ))}
                            </ul>
                        </section>
                    )}

                    {extraEntries.length > 0 && (
                        <section className={styles.block}>
                            <h2 className={styles.blockTitle}>Додаткова інформація</h2>
                            <dl className={styles.extraList}>
                                {extraEntries.map((entry) => (
                                    <div key={entry.key} className={styles.extraRow}>
                                        <dt>{entry.label}</dt>
                                        <dd>{entry.value}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    )}
                </div>
            </div>
        </article>
    );
}