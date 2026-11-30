import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { clearAuthReturnLocation, discardLegacyCredentials } from './services/authSession';

clearAuthReturnLocation();
discardLegacyCredentials();

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);