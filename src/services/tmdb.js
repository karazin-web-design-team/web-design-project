const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const overviewCache = new Map();

function getReadToken() {
    const token = import.meta.env.VITE_TMDB_READ_TOKEN;
    return typeof token === 'string' ? token.trim() : '';
}

async function requestOverview(item, token, language) {
    const isTv = item.type === 'series' || item.type === 'anime';
    const endpoint = isTv ? '/search/tv' : '/search/movie';
    const yearParam = isTv ? 'first_air_date_year' : 'year';
    const dateKey = isTv ? 'first_air_date' : 'release_date';

    const params = new URLSearchParams({
        query: item.title,
        language,
        include_adult: 'false',
    });
    if (item.year) {
        params.set(yearParam, String(item.year));
    }

    const response = await fetch(`${TMDB_BASE_URL}${endpoint}?${params}`, {
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
        },
    });
    if (!response.ok) return '';

    const data = await response.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    if (results.length === 0) return '';

    const exactYear = item.year
        ? results.find((entry) => Number(String(entry?.[dateKey] ?? '').slice(0, 4)) === Number(item.year))
        : null;

    const bestMatch = exactYear ?? results.find((entry) => entry?.overview?.trim()) ?? results[0];
    return typeof bestMatch?.overview === 'string' ? bestMatch.overview.trim() : '';
}

export async function fetchOverview(item) {
    if (!item?.title) return '';

    const cacheKey = `${item.type || 'movie'}::${item.title}::${item.year || ''}`;
    if (overviewCache.has(cacheKey)) {
        return overviewCache.get(cacheKey);
    }

    const token = getReadToken();
    if (!token) return '';

    try {
        let overview = await requestOverview(item, token, 'uk-UA');
        if (!overview) {
            overview = await requestOverview(item, token, 'en-US');
        }
        overviewCache.set(cacheKey, overview);
        return overview;
    } catch {
        return '';
    }
}