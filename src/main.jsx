import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/_tokens.scss';
import './styles/global.scss';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
    <StrictMode>
        <App />
    </StrictMode>
);