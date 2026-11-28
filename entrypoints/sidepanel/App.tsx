import { useState } from 'react';
import TabBar, { type Tab } from './components/TabBar';
import FavoriteSites from './pages/FavoriteSites';
import TmpPanel from './pages/TmpPanel';

export default function App() {
  const [tab, setTab] = useState<Tab>('sites');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <TabBar tab={tab} onChange={setTab} />
      <main style={{ flex: 1, minWidth: 0, overflowY: 'auto' }}>
        {tab === 'sites' ? <FavoriteSites /> : <TmpPanel />}
      </main>
    </div>
  );
}
