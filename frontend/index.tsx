import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './style.css';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
      // Non-fatal if browser restricts service workers
    });
  });
}

const root = document.getElementById('root');
if (!root) throw new Error('App root not found.');
ReactDOM.createRoot(root).render(<React.StrictMode><App /></React.StrictMode>);
