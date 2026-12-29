import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {applyThemeToDocument, loadSavedThemeId} from './lib/themeEngine';
import './index.css';

applyThemeToDocument(loadSavedThemeId());

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore registration failures in restricted embedded frames.
    });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
