import type { PlatformId } from './domain';

export type AiProviderId = 'anthropic' | 'openai' | 'gemini';

export const AI_PROVIDER_LABELS: Record<AiProviderId, string> = {
  anthropic: 'Anthropic (Claude)',
  openai: 'OpenAI (GPT)',
  gemini: 'Google (Gemini)',
};

/** Standardmodeller pr. provider — kan overstyres i indstillinger. */
export const DEFAULT_MODELS: Record<AiProviderId, string> = {
  anthropic: 'claude-opus-4-8',
  openai: 'gpt-5.1',
  gemini: 'gemini-2.5-pro',
};

export type PostingMode = 'semi' | 'full';
export type BrowserChannel = 'msedge' | 'chrome' | 'chromium';

export interface AppSettings {
  ai: {
    /** Aktiv provider; null = AI-features deaktiveret. */
    provider: AiProviderId | null;
    /** Model-id pr. provider (default hvis null). */
    modelByProvider: Partial<Record<AiProviderId, string>>;
    /** Om der er gemt en (krypteret) nøgle pr. provider — selve nøglen forlader aldrig main. */
    hasKey: Record<AiProviderId, boolean>;
  };
  automation: {
    /** semi = appen udfylder, brugeren trykker publicér. full = appen publicerer selv. */
    modeByPlatform: Record<PlatformId, PostingMode>;
    browserChannel: BrowserChannel;
    /** Ekstra ro i automatiseringen (længere menneskelige pauser). */
    humanSpeed: 'calm' | 'normal';
    statsAutoRefresh: boolean;
    statsRefreshMinutes: number;
  };
  defaults: {
    postalCode: string;
    city: string;
  };
}

export const DEFAULT_SETTINGS: AppSettings = {
  ai: {
    provider: null,
    modelByProvider: {},
    hasKey: { anthropic: false, openai: false, gemini: false },
  },
  automation: {
    modeByPlatform: { gulgratis: 'semi', vinted: 'semi', dba: 'semi', facebook: 'semi' },
    browserChannel: 'msedge',
    humanSpeed: 'normal',
    statsAutoRefresh: true,
    statsRefreshMinutes: 60,
  },
  defaults: {
    postalCode: '',
    city: '',
  },
};

/** Sessionstilstand pr. platform, som UI'et viser. */
export interface SessionInfo {
  platform: PlatformId;
  state: 'unknown' | 'logged_out' | 'logged_in' | 'checking';
  accountLabel: string | null;
  lastCheckedAt: string | null;
}
