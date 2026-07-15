import type { Page } from 'playwright';
import type { EffectivePost, PlatformId, PlatformPost, PostStats } from '@shared/domain';
import type { PostingMode } from '@shared/settings';
import type { Human } from '../automation/human';

/** Kontekst en adapter får for hver opgave. */
export interface AdapterContext {
  page: Page;
  human: Human;
  mode: PostingMode;
  /** Rapportér fremdrift til UI'et ("udfylder titel", "uploader fotos", ...). */
  progress: (step: string, message: string) => void;
}

export interface CreateResult {
  outcome: 'published' | 'awaiting_user' | 'error';
  url: string | null;
  externalId: string | null;
  message: string | null;
}

export interface RemoteListing {
  externalId: string | null;
  url: string | null;
  title: string;
  status: 'active' | 'expired' | 'sold' | 'unknown';
  expiresAt: string | null;
  stats: PostStats;
}

/**
 * Én adapter pr. platform. Adapterne er det ENESTE sted platform-specifik
 * viden (URL'er, selektorer, felt-mapping) må bo — når en platform ændrer
 * sit UI, er det kun dens adapter der skal rettes.
 */
export interface PlatformAdapter {
  readonly id: PlatformId;

  /** Er den aktuelle browser-session logget ind? */
  isLoggedIn(page: Page): Promise<boolean>;

  /**
   * Åbn platformens login-flow (fx klik "Log ind"-knappen der åbner en modal).
   * Valgfri — hvis udeladt navigeres blot til loginUrl. Skal IKKE selv
   * indtaste credentials; brugeren logger manuelt ind.
   */
  openLogin?(page: Page): Promise<void>;

  /** Prøv at aflæse et kontonavn/-label til visning i UI (best effort). */
  readAccountLabel(page: Page): Promise<string | null>;

  /**
   * Udfyld opret-annonce-formularen med payload'en.
   * mode='semi': lad formularen stå åben og afvent brugerens publicér-klik.
   * mode='full': klik selv publicér.
   */
  createListing(ctx: AdapterContext, post: EffectivePost): Promise<CreateResult>;

  /** Scrape "mine annoncer" — status, stats og udløb. */
  fetchMyListings(ctx: AdapterContext): Promise<RemoteListing[]>;

  /** Fjern/afslut en aktiv annonce. */
  delist(ctx: AdapterContext, post: PlatformPost): Promise<void>;
}
