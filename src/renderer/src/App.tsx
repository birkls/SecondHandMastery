import { useEffect, type ReactNode } from 'react';
import { useStore, wireEvents, type Route } from './store';
import { DashboardPage } from './pages/DashboardPage';
import { ListingsPage } from './pages/ListingsPage';
import { PlatformsPage } from './pages/PlatformsPage';
import { SettingsPage } from './pages/SettingsPage';

const NAV: Array<{ route: Route; icon: string; label: string }> = [
  { route: 'dashboard', icon: '◎', label: 'Dashboard' },
  { route: 'listings', icon: '▤', label: 'Annoncer' },
  { route: 'platforms', icon: '⚡', label: 'Platforme' },
  { route: 'settings', icon: '⚙', label: 'Indstillinger' },
];

export function App(): ReactNode {
  const route = useStore((s) => s.route);
  const setRoute = useStore((s) => s.setRoute);
  const refreshAll = useStore((s) => s.refreshAll);
  const listings = useStore((s) => s.listings);
  const sessions = useStore((s) => s.sessions);

  useEffect(() => {
    refreshAll();
    const unwire = wireEvents();
    return unwire;
  }, [refreshAll]);

  const activeCount = listings.filter((l) => l.listing.status === 'active').length;
  const loggedIn = sessions.filter((s) => s.state === 'logged_in').length;

  const badges: Partial<Record<Route, string>> = {
    listings: activeCount > 0 ? String(activeCount) : undefined,
    platforms: `${loggedIn}/${sessions.length || 4}`,
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">S</div>
          <div>
            <div className="brand-name">SecondHand</div>
            <div className="brand-sub">Mastery</div>
          </div>
        </div>
        {NAV.map((item) => (
          <button
            key={item.route}
            className={`nav-item ${route === item.route ? 'active' : ''}`}
            onClick={() => setRoute(item.route)}
          >
            <span className="icon">{item.icon}</span>
            {item.label}
            {badges[item.route] && <span className="nav-badge">{badges[item.route]}</span>}
          </button>
        ))}
        <div className="sidebar-footer">
          Sælg brugt smart — ét sted for
          <br />
          DBA, Gul & Gratis, Vinted & Facebook.
        </div>
      </aside>

      <main className="main">
        {route === 'dashboard' && <DashboardPage />}
        {route === 'listings' && <ListingsPage />}
        {route === 'platforms' && <PlatformsPage />}
        {route === 'settings' && <SettingsPage />}
      </main>

      <Toasts />
    </div>
  );
}

function Toasts(): ReactNode {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`} onClick={() => dismiss(t.id)}>
          {t.message}
        </div>
      ))}
    </div>
  );
}
