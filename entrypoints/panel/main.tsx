import { createRoot } from 'react-dom/client';
import PanelRoot from '../float-panel.content/PanelRoot';
import './panel.css';

createRoot(document.getElementById('root')!).render(<PanelRoot mode="page" />);
