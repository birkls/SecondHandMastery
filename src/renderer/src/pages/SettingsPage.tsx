import { useState, type ReactNode } from 'react';
import type { AiProviderId, BrowserChannel } from '@shared/settings';
import { AI_PROVIDER_LABELS, DEFAULT_MODELS } from '@shared/settings';
import { useStore } from '../store';
import { Spinner } from '../components/ui';

const PROVIDERS: AiProviderId[] = ['anthropic', 'openai', 'gemini'];

export function SettingsPage(): ReactNode {
  const settings = useStore((s) => s.settings);
  const refreshSettings = useStore((s) => s.refreshSettings);
  const refreshAiStatus = useStore((s) => s.refreshAiStatus);
  const toast = useStore((s) => s.toast);

  if (!settings) return null;

  const update = async (patch: Parameters<typeof window.api.invoke<'settings:update'>>[1]): Promise<void> => {
    await window.api.invoke('settings:update', patch);
    await Promise.all([refreshSettings(), refreshAiStatus()]);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Indstillinger</h1>
          <p className="page-sub">AI-providers, automatisering og standardværdier</p>
        </div>
      </div>

      <div className="card">
        <h3 className="card-title">AI (valgfrit — appen virker uden)</h3>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
          Indsæt din egen API-nøgle for at aktivere AI-features: udkast fra fotos, platform-optimering og
          omskrivning. Nøgler krypteres med Windows' nøglelager (DPAPI) og forlader aldrig din maskine — de bruges
          kun til direkte kald mod den valgte udbyder.
        </p>

        <div className="field" style={{ maxWidth: 340 }}>
          <label>Aktiv provider</label>
          <select
            value={settings.ai.provider ?? ''}
            onChange={(e) => update({ ai: { provider: (e.target.value || null) as AiProviderId | null } })}
          >
            <option value="">AI deaktiveret</option>
            {PROVIDERS.map((p) => (
              <option key={p} value={p} disabled={!settings.ai.hasKey[p]}>
                {AI_PROVIDER_LABELS[p]} {settings.ai.hasKey[p] ? '' : '(ingen nøgle)'}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-3 mt-16">
          {PROVIDERS.map((provider) => (
            <ProviderCard key={provider} provider={provider} />
          ))}
        </div>
      </div>

      <div className="card mt-24">
        <h3 className="card-title">Automatisering</h3>
        <div className="grid grid-3">
          <div className="field">
            <label>Browser</label>
            <select
              value={settings.automation.browserChannel}
              onChange={(e) => update({ automation: { browserChannel: e.target.value as BrowserChannel } })}
            >
              <option value="msedge">Microsoft Edge (anbefalet)</option>
              <option value="chrome">Google Chrome</option>
              <option value="chromium">Bundled Chromium</option>
            </select>
            <div className="hint">Edge/Chrome ligner almindelig browsing mest og kræver ingen ekstra download.</div>
          </div>

          <div className="field">
            <label>Tempo</label>
            <select
              value={settings.automation.humanSpeed}
              onChange={(e) => update({ automation: { humanSpeed: e.target.value as 'calm' | 'normal' } })}
            >
              <option value="normal">Normalt (menneskelige pauser)</option>
              <option value="calm">Roligt (ekstra lange pauser)</option>
            </select>
            <div className="hint">Roligt tempo sænker risikoen yderligere, men tager længere tid.</div>
          </div>

          <div className="field">
            <label>Statistik-opdatering</label>
            <div className="flex gap-8" style={{ alignItems: 'center' }}>
              <input
                type="checkbox"
                style={{ width: 16, height: 16, flex: 'none' }}
                checked={settings.automation.statsAutoRefresh}
                onChange={(e) => update({ automation: { statsAutoRefresh: e.target.checked } })}
              />
              <span style={{ fontSize: 13, color: 'var(--text-dim)', flex: 'none' }}>hver</span>
              <input
                type="number"
                min={15}
                max={1440}
                style={{ width: 80 }}
                value={settings.automation.statsRefreshMinutes}
                onChange={(e) =>
                  update({ automation: { statsRefreshMinutes: Math.max(15, Number(e.target.value) || 60) } })
                }
              />
              <span style={{ fontSize: 13, color: 'var(--text-dim)', flex: 'none' }}>min.</span>
            </div>
            <div className="hint">Åbner platformene i baggrunden og aflæser visninger/likes/status.</div>
          </div>
        </div>
      </div>

      <div className="card mt-24">
        <h3 className="card-title">Standardværdier for nye annoncer</h3>
        <div className="row" style={{ maxWidth: 480 }}>
          <div className="field">
            <label>Postnummer</label>
            <input
              defaultValue={settings.defaults.postalCode}
              onBlur={(e) => update({ defaults: { postalCode: e.target.value } })}
              placeholder="fx 5000"
            />
          </div>
          <div className="field">
            <label>By</label>
            <input
              defaultValue={settings.defaults.city}
              onBlur={(e) => update({ defaults: { city: e.target.value } })}
              placeholder="fx Odense"
            />
          </div>
        </div>
      </div>
    </>
  );
}

function ProviderCard({ provider }: { provider: AiProviderId }): ReactNode {
  const settings = useStore((s) => s.settings)!;
  const refreshSettings = useStore((s) => s.refreshSettings);
  const refreshAiStatus = useStore((s) => s.refreshAiStatus);
  const toast = useStore((s) => s.toast);
  const [key, setKey] = useState('');
  const [testing, setTesting] = useState(false);

  const hasKey = settings.ai.hasKey[provider];
  const model = settings.ai.modelByProvider[provider] ?? '';

  const saveKey = async (): Promise<void> => {
    if (!key.trim()) return;
    await window.api.invoke('settings:setApiKey', provider, key.trim());
    setKey('');
    await Promise.all([refreshSettings(), refreshAiStatus()]);
    toast('success', `${AI_PROVIDER_LABELS[provider]}-nøgle gemt (krypteret)`);
  };

  const test = async (): Promise<void> => {
    setTesting(true);
    try {
      const result = await window.api.invoke('ai:testKey', provider);
      toast(result.ok ? 'success' : 'error', result.message);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="card" style={{ background: 'var(--bg)', padding: 14 }}>
      <div className="flex-between">
        <strong style={{ fontSize: 13.5 }}>{AI_PROVIDER_LABELS[provider]}</strong>
        {hasKey ? (
          <span className="badge badge-active">nøgle gemt</span>
        ) : (
          <span className="badge badge-draft">ingen nøgle</span>
        )}
      </div>

      <div className="field mt-8" style={{ marginBottom: 8 }}>
        <input
          type="password"
          placeholder={hasKey ? '•••••••• (erstat nøgle)' : 'Indsæt API-nøgle'}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && saveKey()}
        />
      </div>

      <div className="field" style={{ marginBottom: 8 }}>
        <input
          placeholder={`Model (default: ${DEFAULT_MODELS[provider]})`}
          defaultValue={model}
          onBlur={async (e) => {
            const value = e.target.value.trim();
            await window.api.invoke('settings:update', {
              ai: { modelByProvider: { ...settings.ai.modelByProvider, [provider]: value || undefined } },
            });
            await refreshSettings();
          }}
        />
      </div>

      <div className="flex gap-8">
        {key.trim() && (
          <button className="btn btn-sm btn-primary" onClick={saveKey}>
            Gem nøgle
          </button>
        )}
        {hasKey && (
          <>
            <button className="btn btn-sm" onClick={test} disabled={testing}>
              {testing ? <Spinner /> : '⚡'} Test
            </button>
            <button
              className="btn btn-sm btn-danger"
              onClick={async () => {
                await window.api.invoke('settings:clearApiKey', provider);
                await Promise.all([refreshSettings(), refreshAiStatus()]);
                toast('info', 'Nøgle fjernet');
              }}
            >
              Fjern
            </button>
          </>
        )}
      </div>
    </div>
  );
}
