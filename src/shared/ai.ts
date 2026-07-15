import type { Condition, PlatformId, PostOverrides } from './domain';

/** AI-genereret udkast fra fotos + evt. brugerens stikord. */
export interface AiListingDraft {
  title: string;
  description: string;
  categoryPath: string;
  condition: Condition;
  suggestedPriceDkk: number;
  priceReasoning: string;
  brand: string | null;
  color: string | null;
  size: string | null;
  tags: string[];
}

/** AI-optimering af en listing til én bestemt platform. */
export interface AiPlatformOptimization {
  platform: PlatformId;
  overrides: PostOverrides;
  reasoning: string;
}

export type RewriteStyle = 'catchy' | 'trustworthy' | 'short' | 'detailed';

export const REWRITE_STYLE_LABELS: Record<RewriteStyle, string> = {
  catchy: 'Mere fængende',
  trustworthy: 'Mere troværdig',
  short: 'Kortere',
  detailed: 'Mere detaljeret',
};

export interface AiStatus {
  configured: boolean;
  provider: string | null;
  model: string | null;
}
