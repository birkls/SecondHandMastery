import type { Locator, Page } from 'playwright';

/**
 * Fælles robusthedsværktøjer til adapterne. Platform-UI'er ændrer sig uden
 * varsel, så hvert felt beskrives med en prioriteret liste af selektorer —
 * første synlige match vinder.
 */

export async function firstVisible(
  page: Page,
  selectors: string[],
  timeoutMs = 4000,
): Promise<Locator | null> {
  const deadline = Date.now() + timeoutMs;
  do {
    for (const selector of selectors) {
      const locator = page.locator(selector).first();
      if (await locator.isVisible().catch(() => false)) return locator;
    }
    await page.waitForTimeout(250);
  } while (Date.now() < deadline);
  return null;
}

export async function requireVisible(
  page: Page,
  selectors: string[],
  fieldName: string,
  timeoutMs = 8000,
): Promise<Locator> {
  const locator = await firstVisible(page, selectors, timeoutMs);
  if (!locator) {
    throw new AdapterFieldError(
      `Kunne ikke finde feltet "${fieldName}" — platformens UI er sandsynligvis ændret`,
    );
  }
  return locator;
}

/** Fejl der betyder "formularen matcher ikke længere adapterens selektorer". */
export class AdapterFieldError extends Error {}

/** Accepter cookie-banner hvis det dukker op (best effort, blokerer ikke). */
export async function dismissCookieBanner(page: Page): Promise<void> {
  const candidates = [
    // Didomi (bruges af bl.a. Gul & Gratis) — mest specifikke først
    '#didomi-notice-agree-button',
    'button#didomi-notice-agree-button',
    'button[aria-label="Accepter alt"]',
    'button:has-text("Accepter alt")',
    'button:has-text("Acceptér alt")',
    // Øvrige CMP'er
    'button:has-text("Accepter alle")',
    'button:has-text("Acceptér alle")',
    'button:has-text("Tillad alle")',
    'button:has-text("Accept all")',
    '#onetrust-accept-btn-handler',
    '[data-testid="uc-accept-all-button"]',
    'button[title="Accepter alle"]',
  ];
  const button = await firstVisible(page, candidates, 2500);
  if (button) {
    await button.click().catch(() => undefined);
    // Vent på at overlay'et forsvinder, så efterfølgende tjek ikke rammer det.
    await page.waitForTimeout(600).catch(() => undefined);
  }
}

/** Upload fotos til et <input type=file> (findes evt. skjult bag en knap). */
export async function uploadPhotos(
  page: Page,
  fileInputSelectors: string[],
  photoPaths: string[],
): Promise<boolean> {
  if (photoPaths.length === 0) return true;
  for (const selector of fileInputSelectors) {
    const input = page.locator(selector).first();
    if ((await input.count()) > 0) {
      await input.setInputFiles(photoPaths);
      return true;
    }
  }
  return false;
}

export interface AwaitPublicationOptions {
  /** URL-mønstre der betyder "annoncen er publiceret". */
  successUrlPatterns: RegExp[];
  /** Ekstra DOM-tjek for succes (fx en kvitteringstekst). */
  successSelector?: string;
  timeoutMs: number;
  onTick?: (elapsedMs: number) => void;
}

export type PublicationWatchResult =
  | { kind: 'published'; url: string }
  | { kind: 'timeout' }
  | { kind: 'closed' };

/**
 * Semi-auto-kernen: formularen er udfyldt, brugeren kigger den igennem og
 * trykker selv publicér. Vi overvåger siden og opdager kvitteringen, så
 * appen kan gemme URL/eksternt id — uanset om brugeren bruger 10 sekunder
 * eller 10 minutter.
 */
export async function awaitPublication(
  page: Page,
  opts: AwaitPublicationOptions,
): Promise<PublicationWatchResult> {
  const started = Date.now();
  while (Date.now() - started < opts.timeoutMs) {
    if (page.isClosed()) return { kind: 'closed' };
    const url = page.url();
    if (opts.successUrlPatterns.some((pattern) => pattern.test(url))) {
      return { kind: 'published', url };
    }
    if (opts.successSelector) {
      const visible = await page
        .locator(opts.successSelector)
        .first()
        .isVisible()
        .catch(() => false);
      if (visible) return { kind: 'published', url: page.url() };
    }
    opts.onTick?.(Date.now() - started);
    await page.waitForTimeout(1000).catch(() => undefined);
  }
  return { kind: 'timeout' };
}

/** Prøv at udtrække et numerisk id fra en annonce-URL. */
export function extractIdFromUrl(url: string, patterns: RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

/** Parse "1.234" / "1 234" / "1234" til tal — dansk talformat i stats. */
export function parseDanishNumber(text: string | null | undefined): number | null {
  if (!text) return null;
  const cleaned = text.replace(/[.\s ]/g, '').replace(',', '.');
  const value = Number.parseFloat(cleaned);
  return Number.isFinite(value) ? Math.round(value) : null;
}
