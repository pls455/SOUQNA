import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installErrorReporting } from './lib/errorReporting';
import './index.css';

installErrorReporting();

// Deploy stamp: `souqna version` in the console proves which commit is live.
// eslint-disable-next-line no-console
console.info(`SOUQNA build ${import.meta.env.VITE_APP_VERSION || 'unknown'}`);
(window as unknown as {__SOUQNA_VERSION__?: string}).__SOUQNA_VERSION__ =
  import.meta.env.VITE_APP_VERSION || 'unknown';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
