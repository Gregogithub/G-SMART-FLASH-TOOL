import React from 'react';
import ReactDOM from 'react-dom/client';
import { ensureBridgeFallback } from './lib/browser-fallback';
import { App } from './App';
import './index.css';

ensureBridgeFallback();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
