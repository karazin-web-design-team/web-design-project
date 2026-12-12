# Watchill

A desktop-first client-side web catalog for browsing movies, TV series, and anime in a dark cinematic glassmorphism interface. Built without external databases or video streaming—all catalog data is powered by a local JSON file and a unified ID-filtering engine.

## Key Features

- **Unified Local Catalog:** Content is loaded from a local JSON dataset and queried through a single filtering function returning matching title IDs.
- **Category & Advanced Filtering:** Switch between *Movies*, *Series*, and *Anime* via the sidebar, or combine filters (*Type*, *Genre*, *Release Year range*, and *Minimum Rating*) in the expandable filter bar using `Apply` or `Enter`.
- **Debounced Search:** Case-insensitive title search with a loading indicator and up to 5 live autocomplete suggestions.
- **Two-Stage Title Inspection:**
  - **Quick Preview ("Passport" Modal):** Triggered after hovering over a card for 2 seconds, displaying the poster, metadata, logline, and watchlist toggle.
  - **Full Details View:** Expanded title page with cast, director, awards, and full synopsis.
- **Personal Lists (`localStorage`):**
  - **My List (Watchlist):** Add or remove titles in one click with persistent state and sidebar counter.
  - **Recently Viewed:** Single-row strip on catalog tabs dynamically sized to fit the viewport width without scrolling, tracking fully opened titles.

## Tech Stack

- **Framework:** React (Vite)
- **Styling:** SCSS Modules (`*.module.scss`), CSS Custom Properties, Glassmorphism mixins
- **Persistence:** Browser `localStorage` with safe fallback handling
- **Data Layer:** Local JSON dataset + pure ID-based filtering logic

## Project Structure

```text
src/
├── components/        # UI components with isolated SCSS modules (Sidebar, SearchBar, MovieCard, PreviewModal, etc.)
├── hooks/             # Custom hooks (debounce, hover preview timer, ResizeObserver row fit, localStorage)
├── mocks/             # Local JSON catalog & unified ID filter function
├── styles/            # Design tokens (_tokens.scss), mixins (_mixins.scss), and global styles
├── App.jsx            # Main layout and state coordination
└── main.jsx           # Application entry point
```

## Getting Started

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start the development server:**
   ```bash
   npm run dev
   ```

3. **Build for production:**
   ```bash
   npm run build
   ```

## Team

- Rodion Ostapenko
- Oleksandra Uskova
- Bohdan Moshnenko
- Denys Reva
- Yelyzaveta Pohorelets
