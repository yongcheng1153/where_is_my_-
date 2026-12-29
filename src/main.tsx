import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {applyThemeToDocument, loadSavedThemeId} from './lib/themeEngine';
import './index.css';

applyThemeToDocument(loadSavedThemeId());

createRoot(document.getElementById('root')!).render(<App />);
