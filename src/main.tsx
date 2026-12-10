import { createRoot } from 'react-dom/client';
import '@fontsource/cormorant-garamond/latin-300.css';
import '@fontsource/cormorant-garamond/latin-300-italic.css';
import '@fontsource/cormorant-garamond/latin-400.css';
import '@fontsource/jost/latin-300.css';
import '@fontsource/jost/latin-400.css';
import './styles.css';
import { App } from './App';

if (new URLSearchParams(location.search).has('lab')) {
  // bare scene viewer used while tuning visuals
  void import('./dev/lab').then((m) => m.startLab());
} else {
  createRoot(document.getElementById('root')!).render(<App />);
}
