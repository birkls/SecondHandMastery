import { safeStorage } from 'electron';
import type { KvRepo } from '../db/kv-repo';
import type { AiProviderId, AppSettings } from '@shared/settings';
import { DEFAULT_SETTINGS } from '@shared/settings';
import type { DeepPartial } from '@shared/ipc';
import { deepMerge } from '@shared/merge';

const SETTINGS_KEY = 'app_settings';
const apiKeyKey = (provider: AiProviderId): string => `api_key_${provider}`;

/**
 * Settings gemmes som JSON i SQLite; API-nøgler gemmes separat, krypteret med
 * OS-nøglelageret (DPAPI på Windows) via Electron safeStorage. Rå nøgler
 * forlader aldrig main-processen.
 */
export class SettingsService {
  constructor(private readonly kv: KvRepo) {}

  get(): AppSettings {
    const raw = this.kv.get(SETTINGS_KEY);
    const stored = raw ? (JSON.parse(raw) as DeepPartial<AppSettings>) : {};
    const merged = deepMerge(DEFAULT_SETTINGS, stored);
    merged.ai.hasKey = {
      anthropic: this.kv.get(apiKeyKey('anthropic')) !== null,
      openai: this.kv.get(apiKeyKey('openai')) !== null,
      gemini: this.kv.get(apiKeyKey('gemini')) !== null,
    };
    return merged;
  }

  update(patch: DeepPartial<AppSettings>): AppSettings {
    // hasKey er afledt tilstand — må ikke persisteres fra renderer-patches.
    if (patch.ai) delete (patch.ai as Record<string, unknown>).hasKey;
    const merged = deepMerge(this.get(), patch);
    this.persist(merged);
    return this.get();
  }

  setApiKey(provider: AiProviderId, key: string): AppSettings {
    const trimmed = key.trim();
    if (!trimmed) throw new Error('API-nøglen er tom');
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('OS-kryptering (DPAPI) er ikke tilgængelig — nøglen gemmes ikke');
    }
    const encrypted = safeStorage.encryptString(trimmed);
    this.kv.set(apiKeyKey(provider), encrypted.toString('base64'));
    // Første gemte nøgle bliver automatisk aktiv provider.
    const settings = this.get();
    if (settings.ai.provider === null) {
      this.update({ ai: { provider } });
    }
    return this.get();
  }

  clearApiKey(provider: AiProviderId): AppSettings {
    this.kv.delete(apiKeyKey(provider));
    const settings = this.get();
    if (settings.ai.provider === provider) {
      const fallback = (['anthropic', 'openai', 'gemini'] as AiProviderId[]).find(
        (p) => settings.ai.hasKey[p],
      );
      this.update({ ai: { provider: fallback ?? null } });
    }
    return this.get();
  }

  /** Kun til brug i main (AI-providers). Returnerer null hvis ingen nøgle. */
  getApiKey(provider: AiProviderId): string | null {
    const stored = this.kv.get(apiKeyKey(provider));
    if (!stored) return null;
    try {
      return safeStorage.decryptString(Buffer.from(stored, 'base64'));
    } catch {
      return null;
    }
  }

  private persist(settings: AppSettings): void {
    const { ai, ...rest } = settings;
    const { hasKey: _hasKey, ...aiRest } = ai;
    this.kv.set(SETTINGS_KEY, JSON.stringify({ ...rest, ai: aiRest }));
  }
}
