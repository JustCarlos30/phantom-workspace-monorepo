import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@ds/styles/global.css';
import '@ds/foundations/fonts.css';
import '@ds/foundations/tokens.css';
import './app.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
