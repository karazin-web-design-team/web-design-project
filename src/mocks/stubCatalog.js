export const STUB_ITEMS = [
    { id: 'm-1', title: 'Dune: Part Two', type: 'movie', year: 2024, genre: 'Sci-Fi', rating: '8.6' },
    { id: 'm-2', title: 'Past Lives', type: 'movie', year: 2023, genre: 'Drama', rating: '7.9' },
    { id: 'm-3', title: 'The Batman', type: 'movie', year: 2022, genre: 'Thriller', rating: '7.8' },
    { id: 'm-4', title: 'Blade Runner 2049', type: 'movie', year: 2017, genre: 'Sci-Fi', rating: '8.0' },
    { id: 'm-5', title: 'Arrival', type: 'movie', year: 2016, genre: 'Sci-Fi', rating: '7.9' },
    { id: 'm-6', title: 'Drive My Car', type: 'movie', year: 2021, genre: 'Drama', rating: '7.5' },

    { id: 's-1', title: 'Severance', type: 'series', year: 2022, genre: 'Sci-Fi', rating: '8.7' },
    { id: 's-2', title: 'Dark', type: 'series', year: 2017, genre: 'Mystery', rating: '8.7' },
    { id: 's-3', title: 'Shogun', type: 'series', year: 2024, genre: 'Drama', rating: '8.6' },
    { id: 's-4', title: 'Andor', type: 'series', year: 2022, genre: 'Sci-Fi', rating: '8.4' },

    { id: 'a-1', title: 'Frieren', type: 'anime', year: 2023, genre: 'Fantasy', rating: '8.9' },
    { id: 'a-2', title: 'Monster', type: 'anime', year: 2004, genre: 'Thriller', rating: '8.7' },
    { id: 'a-3', title: 'Cyberpunk: Edgerunners', type: 'anime', year: 2022, genre: 'Sci-Fi', rating: '8.3' },
    { id: 'a-4', title: 'Mushishi', type: 'anime', year: 2005, genre: 'Fantasy', rating: '8.4' },
    { id: 'a-5', title: 'Naruto', type: 'anime', year: 2002, genre: 'Fantasy', rating: '8.4' }
];

export const STUB_RECENTLY_VIEWED = [
    STUB_ITEMS[0],
    STUB_ITEMS[6],
    STUB_ITEMS[10],
    STUB_ITEMS[1],
    STUB_ITEMS[2],
    STUB_ITEMS[7],
];


export function stubFilterIds({ type = 'movie', query = '' }) {
    const normalizedQuery = query.trim().toLowerCase();

    return STUB_ITEMS
        .filter((item) => {
            const matchesType = type === 'all' ? true : item.type === type;
            const matchesQuery = !normalizedQuery || item.title.toLowerCase().includes(normalizedQuery);
            return matchesType && matchesQuery;
        })
        .map((item) => item.id);
}