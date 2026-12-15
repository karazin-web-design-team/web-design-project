export function getTmdbToken() {
    const raw = import.meta.env.VITE_TMDB_READ_TOKEN;
    if (typeof raw !== 'string') return '';
    return raw
        .trim()
        .replace(/^["']+|["']+$/g, '')
        .replace(/^Bearer\s+/i, '')
        .trim();
}
