import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/_tokens.scss';
import './styles/global.scss';
import App from './App.jsx';
import { ErrorBoundary } from './components/ErrorBoundary/ErrorBoundary.jsx';
import { ErrorState } from './components/ResultsState/ResultsState.jsx';

// Останній рубіж: якщо щось упало під час рендеру, користувач бачить повідомлення
// і кнопку «Спробувати ще раз», а не білий екран.
createRoot(document.getElementById('root')).render(
    <StrictMode>
        <ErrorBoundary
            fallback={({ reset }) => (
                <ErrorState
                    title="Щось пішло не так"
                    message="Сталася неочікувана помилка інтерфейсу. Спробуйте ще раз або оновіть сторінку."
                    actionLabel="Спробувати ще раз"
                    onAction={reset}
                />
            )}
        >
            <App />
        </ErrorBoundary>
    </StrictMode>
);
