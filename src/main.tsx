import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './index.css';
import './elite.css';
import "./arena.css";
import "./next-era.css";
import { MotionDirector } from './components/MotionDirector';
import { MobileExperience } from './components/pwa/MobileExperience';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <MotionDirector />
      <App />
      <MobileExperience />
    </BrowserRouter>
  </React.StrictMode>
);

import "./standings049.css";
