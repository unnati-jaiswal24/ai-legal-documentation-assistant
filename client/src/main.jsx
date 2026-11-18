import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import './index.css';

const savedTheme = localStorage.getItem('saraldocs-theme');
if (savedTheme) {
  document.documentElement.classList.toggle('dark', savedTheme === 'dark' || savedTheme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);