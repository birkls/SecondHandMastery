import type { Page } from 'playwright';
import type { EffectivePost, PlatformPost } from '@shared/domain';
import { EMPTY_STATS } from '@shared/domain';
import { PLATFORMS } from '@shared/platforms';
import type { AdapterContext, CreateResult, PlatformAdapter, RemoteListing } from './types';
import {
  awaitPublication,
  dismissCookieBanner,
  extractIdFromUrl,
  firstVisible,
  parseDanishNumber,
  requireVisible,
  uploadPhotos,
} from './helpers';

const META = PLATFORMS.dba;

/**
 * DBA (Schibsted). NB: Profilen skal være MitID-valideret én gang manuelt før
 * annoncer kan oprettes — det håndteres i login-flowet, ikke her.
 * Visse kategorier (biler, både, MC...) koster penge; appen publicerer ALDRIG
 * selv hvis der vises et betalingstrin (kræver menneskeligt samtykke).
 */
const SEL = {
  loggedInMarker: ['a[href*="/mine-annoncer"]', '[data-testid="profile-menu"]', 'button[aria-label*="rofil"]'],
  loggedOutMarker: ['a:has-text("Log ind")', 'button:has-text("Log ind")'],

  title: ['input[name="heading"]', 'input[name="title"]', 'input#heading', 'input[placeholder*="verskrift"]'],
  description: ['textarea[name="description"]', 'textarea#description', 'textarea[placeholder*="eskriv"]'],
  price: ['input[name="price"]', 'input#price', 'input[placeholder*="ris"]'],
  postalCode: ['input[name="zipCode"]', 'input[name="postalCode"]', 'input[placeholder*="ostnummer"]'],
  fileInput: ['input[type="file"]'],
  submit: [
    'button[type="submit"]:has-text("Indryk")',
    'button:has-text("Indryk annonce")',
    'button:has-text("Opret annonce")',
    'button:has-text("Videre")',
  ],
  /** Markører for at DBA viser et betalings-/pakkevalg-trin. */
  paymentMarker: [
    'text=/betaling|Vælg pakke|Premium|kr\\./i >> visible=true',
    '[data-testid*="payment"]',
    '[data-testid*="package"]',
  ],

  myListingsItem: ['[data-testid="my-ad"]', 'article:has(a[href*="/id-"])', 'tr:has(a[href*="/id-"])', 'li:has(a[href*="/id-"])'],
};

const SUCCESS_URL_PATTERNS = [/dba\.dk\/.*(kvittering|tak|success)/i, /dba\.dk\/[^/]+\/id-\d+/i];
const ID_PATTERNS = [/dba\.dk\/[^/]*\/id-(\d+)/i, /[?&]adId=(\d+)/i];

export class DbaAdapter implements PlatformAdapter {
  readonly id = META.id;

  async isLoggedIn(page: Page): Promise<boolean> {
    if (!page.url().includes('dba.dk')) {
      await page.goto(META.baseUrl, { waitUntil: 'domcontentloaded' });
    }
    await dismissCookieBanner(page);
    if (await firstVisible(page, SEL.loggedInMarker, 5000)) return true;
    return !(await firstVisible(page, SEL.loggedOutMarker, 2000));
  }

  async readAccountLabel(page: Page): Promise<string | null> {
    const el = await firstVisible(page, SEL.loggedInMarker, 2000);
    const text = el ? (await el.textContent().catch(() => null))?.trim() : null;
    return text && text.length <= 60 ? text : null;
  }

  async createListing(ctx: AdapterContext, post: EffectivePost): Promise<CreateResult> {
    const { page, human, progress } = ctx;

    progress('navigation', 'Åbner DBAs indryk annonce-side');
    await page.goto(META.createListingUrl, { waitUntil: 'domcontentloaded' });
    await dismissCookieBanner(page);
    await human.medium(page);

    progress('title', 'Udfylder overskrift');
    const title = await requireVisible(page, SEL.title, 'overskrift');
    await human.type(title, post.title);
    await human.medium(page); // DBA foreslår ofte kategori ud fra overskriften

    progress('description', 'Udfylder beskrivelse');
    const description = await requireVisible(page, SEL.description, 'beskrivelse');
    await human.paste(description, post.description);

    progress('price', 'Udfylder pris');
    const price = await requireVisible(page, SEL.price, 'pris');
    await human.type(price, String(post.priceDkk));

    const postal = await firstVisible(page, SEL.postalCode, 2000);
    if (postal) {
      progress('location', 'Udfylder postnummer');
      await human.type(postal, post.postalCode);
    }

    progress('photos', `Uploader ${post.photoPaths.length} foto(s)`);
    const uploaded = await uploadPhotos(page, SEL.fileInput, post.photoPaths.slice(0, META.maxPhotos));
    if (!uploaded && post.photoPaths.length > 0) {
      progress('photos', 'Fandt ikke foto-upload — tilføj fotos manuelt i browseren');
    }
    await human.long(page);

    // Sikkerhedsregel: opdages et betalingstrin, falder vi ALTID tilbage til
    // semi-auto — appen godkender aldrig køb på egen hånd.
    const paymentVisible = await firstVisible(page, SEL.paymentMarker, 1500);
    const effectiveMode = paymentVisible ? 'semi' : ctx.mode;
    if (paymentVisible) {
      progress('payment', 'DBA viser pakke-/betalingsvalg — gennemfør selv de sidste trin');
    }

    if (effectiveMode === 'full') {
      progress('publish', 'Publicerer annoncen');
      const submit = await requireVisible(page, SEL.submit, 'indryk-knap');
      await human.click(submit);
    } else {
      progress('review', 'Formularen er klar — vælg kategori/pakke og tryk selv Indryk');
      await page.bringToFront().catch(() => undefined);
    }

    const watch = await awaitPublication(page, {
      successUrlPatterns: SUCCESS_URL_PATTERNS,
      timeoutMs: effectiveMode === 'full' ? 90_000 : 15 * 60_000,
    });

    if (watch.kind === 'published') {
      const expiresAt = new Date(Date.now() + (META.defaultLifetimeDays ?? 60) * 86_400_000).toISOString();
      return {
        outcome: 'published',
        url: watch.url,
        externalId: extractIdFromUrl(watch.url, ID_PATTERNS),
        message: `Udløber om ${META.defaultLifetimeDays} dage (${expiresAt.slice(0, 10)})`,
      };
    }
    if (effectiveMode === 'full') {
      return { outcome: 'error', url: null, externalId: null, message: 'Publicering blev ikke bekræftet — tjek browservinduet' };
    }
    return {
      outcome: 'awaiting_user',
      url: null,
      externalId: null,
      message: watch.kind === 'closed' ? 'Browservinduet blev lukket før publicering' : 'Afventer dit Indryk-klik i browseren',
    };
  }

  async fetchMyListings(ctx: AdapterContext): Promise<RemoteListing[]> {
    const { page } = ctx;
    await page.goto(META.myListingsUrl, { waitUntil: 'domcontentloaded' });
    await dismissCookieBanner(page);
    await page.waitForTimeout(2000);

    const items = page.locator(SEL.myListingsItem.join(', '));
    const count = await items.count();
    const results: RemoteListing[] = [];
    for (let i = 0; i < count; i++) {
      const item = items.nth(i);
      const link = item.locator('a[href*="/id-"]').first();
      const href = await link.getAttribute('href').catch(() => null);
      const title = (await link.textContent().catch(() => null))?.trim() ?? '';
      if (!title) continue;
      const bodyText = (await item.textContent().catch(() => null)) ?? '';
      const viewsMatch = bodyText.match(/(\d[\d.\s]*)\s*(visninger|views|klik)/i);
      const expiresMatch = bodyText.match(/udløber\s+(?:om\s+)?(\d+)\s*dag/i);
      const expiresAt = expiresMatch?.[1]
        ? new Date(Date.now() + Number(expiresMatch[1]) * 86_400_000).toISOString()
        : null;
      results.push({
        externalId: href ? extractIdFromUrl(new URL(href, META.baseUrl).toString(), ID_PATTERNS) : null,
        url: href ? new URL(href, META.baseUrl).toString() : null,
        title,
        status: /udløbet/i.test(bodyText) ? 'expired' : /solgt/i.test(bodyText) ? 'sold' : 'active',
        expiresAt,
        stats: { ...EMPTY_STATS, views: parseDanishNumber(viewsMatch?.[1] ?? null) },
      });
    }
    return results;
  }

  async delist(ctx: AdapterContext, post: PlatformPost): Promise<void> {
    const { page, human, progress } = ctx;
    progress('delist', 'Åbner Mine annoncer for at slette');
    await page.goto(META.myListingsUrl, { waitUntil: 'domcontentloaded' });
    await dismissCookieBanner(page);
    await page.waitForTimeout(1500);

    const row = post.externalId
      ? page.locator(`a[href*="id-${post.externalId}"]`).first().locator('xpath=ancestor::*[self::article or self::tr or self::li][1]')
      : null;
    const scope = row ?? page;
    const deleteButton = await firstVisible(
      scope === page ? page : page, // firstVisible arbejder på page; brug fuld side som fallback
      ['button:has-text("Slet")', 'a:has-text("Slet")', 'button[aria-label*="let"]'],
      6000,
    );
    if (!deleteButton) throw new Error('Fandt ikke slet-knappen — slet manuelt i browseren');
    await human.click(deleteButton);
    const confirm = await firstVisible(page, ['button:has-text("Ja")', 'button:has-text("Bekræft")', 'button:has-text("Slet")'], 4000);
    if (confirm) await human.click(confirm);
  }
}
