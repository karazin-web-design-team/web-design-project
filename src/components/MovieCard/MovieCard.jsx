import { memo, useEffect, useRef, useState } from 'react';
import { formatRating } from '../../search/catalog.js';
import styles from './MovieCard.module.scss';
import { getTmdbToken } from '../../services/tmdbToken.js';

const HOVER_OPEN_DELAY_MS = 1500;

const TOKEN = getTmdbToken();
const posterCache = new Map();


export function findPoster(item) {
    const key = `${item.type}|${item.year}|${item.title}`;

    if (!posterCache.has(key)) {
        const kinds = item.type === 'series' ? ['tv'] : item.type === 'anime' ? ['tv', 'movie'] : ['movie'];

        posterCache.set(key, (async () => {
            for (const kind of kinds) {
                for (const year of [item.year, null]) {
                    const params = new URLSearchParams({ query: item.title });
                    if (year) params.set(kind === 'movie' ? 'year' : 'first_air_date_year', year);

                    const res = await fetch(`https://api.themoviedb.org/3/search/${kind}?${params}`, {
                        headers: { Authorization: `Bearer ${TOKEN}` },
                    });

                    if (!res.ok) throw new Error(`TMDB: ${res.status}`);

                    const path = (await res.json()).results?.find((r) => r.poster_path)?.poster_path;
                    if (path) return `https://image.tmdb.org/t/p/w342${path}`;
                }
            }
            return null;
        })().catch((error) => {
            console.error('Ошибка загрузки постера:', item.title, error);
            posterCache.delete(key);
            return '';
        }));
    }

    return posterCache.get(key);
}

export const MovieCard = memo(function MovieCard({
    item,
    isSaved,
    onToggleSave,
    onPreviewOpen,
    onSelectDetails,
}) {
    const hoverTimerRef = useRef(null);
    const pointerTypeRef = useRef('mouse');
    const [tappedOnce, setTappedOnce] = useState(false);

    const ratingLabel = formatRating(item.rating);
    const [poster, setPoster] = useState(null);

    useEffect(() => {
        let alive = true;
        setPoster(null);
       console.log('TMDB TOKEN:', TOKEN ? 'есть' : 'ОТСУТСТВУЕТ');
        if (TOKEN) findPoster(item).then((url) => {
            console.log('POSTER RESULT:', item.title, url);
            if (alive) setPoster(url);
        });
        return () => { alive = false; };
    }, [item.id]);

    const clearHoverTimer = () => {
        if (hoverTimerRef.current !== null) {
            clearTimeout(hoverTimerRef.current);
            hoverTimerRef.current = null;
        }
    };

    useEffect(() => {
        return () => clearHoverTimer();
    }, []);

    useEffect(() => {
        setTappedOnce(false);
    }, [item.id]);

    const handlePointerDown = (event) => {
        pointerTypeRef.current = event.pointerType || 'mouse';
    };

    const handleMouseEnter = () => {
        if (pointerTypeRef.current !== 'mouse') return;
        clearHoverTimer();
        hoverTimerRef.current = setTimeout(() => {
            hoverTimerRef.current = null;
            onPreviewOpen?.(item);
        }, HOVER_OPEN_DELAY_MS);
    };

    const handleMouseLeave = () => {
        clearHoverTimer();
        setTappedOnce(false);
    };

    const handleCardClick = () => {
        clearHoverTimer();

        // Сенсорне керування: 1-й тап -> центральне превью, 2-й тап -> повна сторінка
        if (pointerTypeRef.current === 'touch') {
            if (!tappedOnce) {
                setTappedOnce(true);
                onPreviewOpen?.(item);
                return;
            }
            setTappedOnce(false);
            onSelectDetails?.(item);
            return;
        }

        // Десктоп: клік по картці -> повна сторінка тайтлу
        setTappedOnce(false);
        onSelectDetails?.(item);
    };

    const handleSaveClick = (event) => {
        event.stopPropagation();
        clearHoverTimer();
        setTappedOnce(false);
        onToggleSave(item.id);
    };

    return (
        <article
            className={styles.card}
            onPointerDown={handlePointerDown}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            onClick={handleCardClick}
        >
            <div className={styles.posterBox}>
                {poster ? (
                    <img src={poster} alt={item.title} className={styles.posterImg} />
                ) : (
                    <>
                        <span className={styles.posterStub}>POSTER ЗАГЛУШКА</span>
                        <span className={styles.posterTitle}>{item.title}</span>
                    </>
                )}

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
                    {ratingLabel && <span className={styles.rating}>★ {ratingLabel}</span>}
                    {item.year ? <span>{item.year}</span> : null}
                    {item.genre ? <span>{item.genre}</span> : null}
                </div>
            </div>
        </article>
    );
});