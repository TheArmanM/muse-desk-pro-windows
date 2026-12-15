import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './i18n';
import './styles/index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Elemen root renderer tidak ditemukan');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
