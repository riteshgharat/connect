import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';

// Root bootstrap: editing this module triggers a full reload so hook-signature
// changes in components never linger in a Fast Refresh tree. (static liquid glass everywhere)
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
