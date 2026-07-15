import type { ReactNode } from 'react';
import { useStore } from '../store';
import { PLATFORM_IDS } from '@shared/domain';
import { PLATFORMS } from '@shared/platforms';
import { num, relativeDate, time } from '../lib/format';
import { PlatformChip, Empty } from '../components/ui';

export function DashboardPage(): ReactNode {
  const dashboard = useStore((s) => s.dashboard);
  const activity = useStore((s) => s.activity);
  const setRoute = useStore((s) => s.setRoute);
  const refreshStats = useStore((s) => s.refreshDashboard);

  if (!dashboard) {
    return <Empty icon="◎" title="Indlæser overblik…" />;
  }

  const t = dashboard.totals;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-sub">Dit samlede overblik på tværs af alle markedspladser</p>
        </div>
        <div className="flex gap-8">
          <button
            className="btn"
            onClick={async () => {
              await window.api.invoke('posts:refreshStats', null);
              await refreshStats();
              useStore.getState().toast('info', 'Opdaterer statistik i baggrunden…');
            }}
          >
            ↻ Opdatér statistik
          </button>
          <button className="btn btn-primary" onClick={() => setRoute('listings')}>
            + Ny annonce
          </button>
        </div>
      </div>

      <div className="grid grid-4">
        <Stat label="Aktive annoncer" value={num(dashboard.activeListings)} hint={`${num(dashboard.totalListings)} i alt`} />
        <Stat label="Visninger" value={num(t.views)} hint="sum på tværs af platforme" />
        <Stat label="Favoritter / likes" value={num(t.favorites)} />
        <Stat label="Solgt" value={num(dashboard.soldListings)} hint={`${num(dashboard.draftListings)} kladder`} />
      </div>

      <div className="grid grid-2 mt-24" style={{ alignItems: 'start' }}>
        <div className="card">
          <h3 className="card-title">Aktive opslag pr. platform</h3>
          {PLATFORM_IDS.map((id) => {
            const count = dashboard.activePostsByPlatform[id];
            return (
              <div className="flex-between" key={id} style={{ padding: '9px 0' }}>
                <PlatformChip id={id} />
                <div className="flex gap-8" style={{ alignItems: 'center' }}>
                  <div
                    style={{
                      width: 120,
                      height: 6,
                      borderRadius: 4,
                      background: 'var(--bg-elev-2)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${barWidth(count, dashboard.activePostsByPlatform)}%`,
                        height: '100%',
                        background: PLATFORMS[id].accent,
                      }}
                    />
                  </div>
                  <strong style={{ minWidth: 24, textAlign: 'right' }}>{count}</strong>
                </div>
              </div>
            );
          })}
        </div>

        <div className="card">
          <h3 className="card-title">Kræver handling</h3>
          {dashboard.expiringSoon.length === 0 && dashboard.staleActive.length === 0 ? (
            <p className="faint" style={{ margin: 0 }}>
              Alt ser godt ud — ingen annoncer udløber snart, og intet er gået i stå. 👍
            </p>
          ) : (
            <div className="grid" style={{ gap: 8 }}>
              {dashboard.expiringSoon.map((e) => (
                <div className="list-row" key={`${e.listingId}-${e.platform}`} style={{ padding: '9px 12px' }}>
                  <span className="badge badge-warn">Udløber {relativeDate(e.expiresAt)}</span>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {e.title}
                  </span>
                  <PlatformChip id={e.platform} />
                </div>
              ))}
              {dashboard.staleActive.map((s) => (
                <div className="list-row" key={`stale-${s.listingId}`} style={{ padding: '9px 12px' }}>
                  <span className="badge badge-draft">{s.daysActive} dage</span>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {s.title}
                  </span>
                  <span className="faint" style={{ fontSize: 12 }}>
                    overvej bump/omskriv
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card mt-24">
        <h3 className="card-title">Seneste aktivitet</h3>
        {activity.length === 0 ? (
          <p className="faint" style={{ margin: 0 }}>
            Ingen aktivitet endnu.
          </p>
        ) : (
          <div className="grid" style={{ gap: 2 }}>
            {activity.slice(0, 12).map((e) => (
              <div
                key={e.id}
                className="flex gap-12"
                style={{ padding: '6px 0', fontSize: 13, alignItems: 'baseline' }}
              >
                <span className="faint" style={{ minWidth: 46, fontVariantNumeric: 'tabular-nums' }}>
                  {time(e.ts)}
                </span>
                <span
                  className={`badge ${e.level === 'error' ? 'badge-error' : e.level === 'warn' ? 'badge-warn' : 'badge-draft'}`}
                  style={{ minWidth: 66, justifyContent: 'center' }}
                >
                  {e.source}
                </span>
                <span style={{ color: e.level === 'error' ? 'var(--danger)' : 'var(--text)' }}>{e.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }): ReactNode {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

function barWidth(count: number, all: Record<string, number>): number {
  const max = Math.max(1, ...Object.values(all));
  return Math.round((count / max) * 100);
}
