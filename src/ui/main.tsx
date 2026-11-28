import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import demoSeries from '../../data/demo/demo-series.json';
import type { SeriesRecord } from '../ingest/parse-feed';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App demoRecords={demoSeries as SeriesRecord[]} />
  </StrictMode>,
);
