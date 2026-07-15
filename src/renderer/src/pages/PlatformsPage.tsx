import { useState, type ReactNode } from 'react';
import type { PlatformId } from '@shared/domain';
import { PLATFORM_IDS } from '@shared/domain';
import { PLATFORMS } from '@shared/platforms';
import type { PostingMode } from '@shared/settings';
import { useStore } from '../store';
import { Confirm, Spinner } from '../components/ui';

export function PlatformsPage(): ReactNode {
  const sessions = useStore((s) => s.sessions);
  const settings = useStore((s) => s.settings);
  const refreshSettings = useStore((s) => s.refreshSettings);
  const toast = useStore((s) => s.toast);
  const [busy, setBusy] = useState<PlatformId | null>(null);
  const [confirmLogout, setConfirmLogout] = useState<PlatformId | null>(null);

  const act = async (platform: PlatformId, fn: () => Promise<unknown>): Promise<void> => {
    setBusy(platform);
    try {
      await fn();
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const setMode = async (platform: PlatformId, mode: PostingMode): Promise<void> => {
    await window.api.invoke('settings:update', {
      automation: { modeByPlatform: { ...settings?.automation.modeByPlatform, [platform]: mode } },
    });
    await refreshSettings();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Platforme</h1>
          <p className="page-sub">
            Log ind én gang pr. platform i en synlig browser — appen gemmer aldrig dine passwords, kun
            browsersessionen (krypteret lokalt).
          </p>
        </div>
      </div>

      <div className="grid grid-2">
        {PLATFORM_IDS.map((platform) => {
          const meta = PLATFORMS[platform];
          const session = sessions.find((s) => s.platform === platform);
          const state = session?.state ?? 'unknown';
          const mode = settings?.automation.modeByPlatform[platform] ?? 'semi';
          const isBusy = busy === platform;

          return (
            <div key={platform} className="card" style={{ borderTop: `3px solid ${meta.accent}` }}>
              <div className="flex-between">
                <div>
                  <strong style={{ fontSize: 16 }}>{meta.name}</strong>
                  <div className="faint" style={{ fontSize: 12, marginTop: 2 }}>
                    {meta.baseUrl.replace('https://www.', '')}
                  </div>
                </div>
                <StateBadge state={state} />
              </div>

              {session?.accountLabel && (
                <div className="muted mt-8" style={{ fontSize: 13 }}>
                  Konto: <strong>{session.accountLabel}</strong>
                </div>
              )}

              <div className="mt-16" style={{ fontSize: 12.5, color: 'var(--text-faint)', lineHeight: 1.6 }}>
                {platformNotes(platform)}
              </div>

              <div className="divider" />

              <div className="flex-between">
                <div className="flex gap-8">
                  {state === 'logged_in' ? (
                    <>
                      <button
                        className="btn btn-sm"
                        disabled={isBusy}
                        onClick={() => act(platform, () => window.api.invoke('sessions:check', platform))}
                      >
                        {isBusy ? <Spinner /> : '↻'} Tjek
                      </button>
                      <button
                        className="btn btn-sm btn-danger"
                        disabled={isBusy}
                        onClick={() => setConfirmLogout(platform)}
                      >
                        Log ud
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="btn btn-sm btn-primary"
                        disabled={isBusy}
                        onClick={() =>
                          act(platform, async () => {
                            toast('info', `Browservindue åbner — log ind på ${meta.name} dér`);
                            const info = await window.api.invoke('sessions:login', platform);
                            if (info.state === 'logged_in') toast('success', `Logget ind på ${meta.name}`);
                            else toast('warn', `Login på ${meta.name} blev ikke registreret`);
                          })
                        }
                      >
                        {isBusy ? <Spinner /> : '→'} {isBusy ? 'Venter på login…' : 'Log ind'}
                      </button>
                      {state === 'unknown' && (
                        <button
                          className="btn btn-sm btn-ghost"
                          disabled={isBusy}
                          onClick={() => act(platform, () => window.api.invoke('sessions:check', platform))}
                        >
                          Tjek session
                        </button>
                      )}
                    </>
                  )}
                </div>

                {platform === 'facebook' ? (
                  <span className="faint" style={{ fontSize: 11.5 }} title="Af sikkerhedshensyn publicerer appen aldrig selv på Facebook">
                    altid manuelt publicér-klik
                  </span>
                ) : (
                  <label className="flex gap-8" style={{ alignItems: 'center', fontSize: 12.5, color: 'var(--text-dim)' }}>
                    Fuld auto
                    <input
                      type="checkbox"
                      style={{ width: 16, height: 16 }}
                      checked={mode === 'full'}
                      onChange={(e) => setMode(platform, e.target.checked ? 'full' : 'semi')}
                    />
                  </label>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="card mt-24" style={{ borderLeft: '3px solid var(--warn)' }}>
        <h3 className="card-title">Sådan virker det — og hvad du skal vide</h3>
        <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-dim)', fontSize: 13, lineHeight: 1.8 }}>
          <li>
            <strong>Semi-auto (anbefalet):</strong> appen udfylder hele formularen i en synlig browser, og du trykker
            selv på publicér. Det holder dig i kontrol og minimerer risikoen for platform-bans.
          </li>
          <li>
            <strong>Fuld auto:</strong> appen trykker også publicér. Slå kun til på platforme hvor du er tryg ved det.
            Facebook er altid semi-auto.
          </li>
          <li>
            Automatisering strider mod platformenes vilkår. Brug værktøjet til din egen konto, i roligt tempo — appen
            skriver med menneskelige pauser og publicerer aldrig uden dit samtykke på højrisiko-platforme.
          </li>
          <li>
            <strong>DBA + MitID:</strong> kræver DBA MitID-validering, klarer du det én gang i login-vinduet — derefter
            genbruges sessionen.
          </li>
        </ul>
      </div>

      {confirmLogout && (
        <Confirm
          title={`Log ud af ${PLATFORMS[confirmLogout].name}?`}
          message="Browserprofilen med din session slettes lokalt. Du skal logge ind igen næste gang."
          confirmLabel="Log ud"
          danger
          onConfirm={() => {
            const platform = confirmLogout;
            act(platform, () => window.api.invoke('sessions:logout', platform));
          }}
          onClose={() => setConfirmLogout(null)}
        />
      )}
    </>
  );
}

function StateBadge({ state }: { state: string }): ReactNode {
  switch (state) {
    case 'logged_in':
      return <span className="badge badge-active">● Logget ind</span>;
    case 'checking':
      return <span className="badge badge-warn">Tjekker…</span>;
    case 'logged_out':
      return <span className="badge badge-draft">Ikke logget ind</span>;
    default:
      return <span className="badge badge-draft">Ukendt</span>;
  }
}

function platformNotes(platform: PlatformId): string {
  switch (platform) {
    case 'gulgratis':
      return 'Gratis standard-annoncer, intet MitID-krav. Det nemmeste sted at starte. Annoncer krydspostes delvist til Facebook af platformen selv.';
    case 'vinted':
      return 'Gratis for private sælgere. Mode-fokuseret: fotos først, så udfyldes resten. Kategori og størrelse skal ofte bekræftes manuelt.';
    case 'dba':
      return 'Kræver MitID-validering af profilen (én gang). Annoncer udløber efter ca. 60 dage. Visse kategorier (bil, båd, MC) koster gebyr — appen godkender ALDRIG betaling selv.';
    case 'facebook':
      return 'Højeste ban-risiko ved automatisering. Appen udfylder alt, men du trykker altid selv "Slå op". Tags udfyldes automatisk fra dine søgeord.';
  }
}
