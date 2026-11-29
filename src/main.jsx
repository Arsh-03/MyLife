import React from 'react';
import ReactDOM from 'react-dom/client';
import { loadContent } from './content';
import './styles.css';

// Load the editable story first, then build the world from it.
loadContent().then(async () => {
  const { default: App } = await import('./App');
  ReactDOM.createRoot(document.getElementById('root')).render(<App />);
});
