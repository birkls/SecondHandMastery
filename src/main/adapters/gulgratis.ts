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

const META = PLATFORMS.gulgratis;

/**
 * Selektor-kandidater for guloggratis.dk. Første synlige match vinder.
 * NB: Kalibreres mod det live site ved første kørsel — ret KUN her.
 */
const SEL = {
  // Logget IND: headeren viser "Opret annonce" + notifikations-klokke + profil.
  loggedInMarker: [
    'header button:has-text("Opret annonce")',
    'header a:has-text("Opret annonce")',
    'button:has-text("Opret annonce")',
    'a:has-text("Opret annonce")',
    'a[href*="mine-annoncer"]',
    'a[href*="minside"]',
    'a[href*="min-side"]',
  ],
  // IKKE logget ind: headeren viser knappen "Opret / log ind" (se screenshot).
  // Dét er det definitive signal — er den væk, er brugeren logget ind.
  loggedOutMarker: ['button:has-text("Opret / log ind")', 'a:has-text("Opret / log ind")'],
  // Knap i headeren der åbner login-modalen.
  openLoginButton: [
    'button:has-text("Opret / log ind")',
    'a:has-text("Opret / log ind")',
    'header button:has-text("Log ind")',
    'header a:has-text("Log ind")',
  ],
  // Selve modalens felter — bekræfter at login-flowet er åbnet.
  loginModal: ['input[type="email"]', 'input[placeholder*="mail" i]', 'text=/Indtast din e-mailadresse/i'],
  accountLabel: ['[data-testid="user-menu"]', 'a[href*="/minside"]', 'a[href*="/mine-annoncer"]'],

  title: ['input[name="headline"]', 'input[name="title"]', 'input#headline', 'input[placeholder*="verskrift"]'],
  description: ['textarea[name="description"]', 'textarea#description', 'textarea[placeholder*="eskriv"]'],
  price: ['input[name="price"]', 'input#price', 'input[inputmode="numeric"][name*="pris" i]', 'input[placeholder*="ris"]'],
  postalCode: ['input[name="zipcode"]', 'input[name="postal_code"]', 'input[placeholder*="ostnummer"]'],
  fileInput: ['input[type="file"]'],
  submit: [
    'button[type="submit"]:has-text("Opret")',
    'button:has-text("Opret annonce")',
    'button:has-text("Indryk annonce")',
    'button:has-text("Videre")',
  ],

  myListingsItem: ['[data-testid="my-listing"]', 'article:has(a[href*="/annonce"])', 'li:has(a[href*="/annonce"])'],
};

const SUCCESS_URL_PATTERNS = [/guloggratis\.dk\/.*(kvittering|tak|success)/i, /guloggratis\.dk\/annonce\//i];
const ID_PATTERNS = [/guloggratis\.dk\/annonce\/[^/]*?(\d{5,})/i, /[?&]id=(\d+)/i];

export class GulGratisAdapter implements PlatformAdapter {
  readonly id = META.id;

  async isLoggedIn(page: Page): Promise<boolean> {
    if (!page.url().includes('guloggratis.dk') || page.url().includes('/login')) {
      await page.goto(META.baseUrl, { waitUntil: 'domcontentloaded' });
    }
    await dismissCookieBanner(page);
    // "Opret / log ind"-knappen findes → IKKE logget ind (mest pålidelige signal).
    if (await firstVisible(page, SEL.loggedOutMarker, 3000)) return false;
    // Bekræft positivt at headeren er indlæst (undgå falsk positiv på tom side).
    return (await firstVisible(page, SEL.loggedInMarker, 4000)) !== null;
  }

  async openLogin(page: Page): Promise<void> {
    if (!page.url().includes('guloggratis.dk')) {
      await page.goto(META.baseUrl, { waitUntil: 'domcontentloaded' });
    }
    await dismissCookieBanner(page);
    // Allerede åben modal? Gør ingenting.
    if (await firstVisible(page, SEL.loginModal, 1500)) return;
    const button = await firstVisible(page, SEL.openLoginButton, 5000);
    if (button) {
      await button.click().catch(() => undefined);
      await firstVisible(page, SEL.loginModal, 4000);
    }
  }

  async readAccountLabel(page: Page): Promise<string | null> {
    const el = await firstVisible(page, SEL.accountLabel, 2000);
    if (!el) return null;
    const text = (await el.textContent().catch(() => null))?.trim();
    return text && text.length <= 60 ? text : null;
  }

  async createListing(ctx: AdapterContext, post: EffectivePost): Promise<CreateResult> {
    const { page, human, progress } = ctx;

    progress('navigation', 'Åbner opret annonce-siden');
    await page.goto(META.createListingUrl, { waitUntil: 'domcontentloaded' });
    await dismissCookieBanner(page);
    await human.medium(page);

    progress('title', 'Udfylder overskrift');
    const title = await requireVisible(page, SEL.title, 'overskrift');
    await human.type(title, post.title);

    // Kategori er typisk et flertrins-valg der reagerer på titlen; på semi-auto
    // vælger brugeren selv hvis vi ikke kan. Prøv ikke at gætte forkert.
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

    if (ctx.mode === 'full') {
      progress('publish', 'Publicerer annoncen');
      const submit = await requireVisible(page, SEL.submit, 'publicér-knap');
      await human.click(submit);
    } else {
      progress('review', 'Formularen er klar — gennemgå og tryk selv Opret i browservinduet');
      await page.bringToFront().catch(() => undefined);
    }

    const watch = await awaitPublication(page, {
      successUrlPatterns: SUCCESS_URL_PATTERNS,
      timeoutMs: ctx.mode === 'full' ? 60_000 : 15 * 60_000,
    });

    if (watch.kind === 'published') {
      return {
        outcome: 'published',
        url: watch.url,
        externalId: extractIdFromUrl(watch.url, ID_PATTERNS),
        message: null,
      };
    }
    if (ctx.mode === 'full') {
      return { outcome: 'error', url: null, externalId: null, message: 'Publicering blev ikke bekræftet — tjek browservinduet' };
    }
    return {
      outcome: 'awaiting_user',
      url: null,
      externalId: null,
      message: watch.kind === 'closed' ? 'Browservinduet blev lukket før publicering' : 'Afventer dit publicér-klik i browseren',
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
      const link = item.locator('a[href*="/annonce"]').first();
      const url = await link.getAttribute('href').catch(() => null);
      const title = (await link.textContent().catch(() => null))?.trim() ?? '';
      if (!title) continue;
      const bodyText = (await item.textContent().catch(() => null)) ?? '';
      const viewsMatch = bodyText.match(/(\d[\d.\s]*)\s*(visninger|views)/i);
      const absoluteUrl = url ? new URL(url, META.baseUrl).toString() : null;
      results.push({
        externalId: absoluteUrl ? extractIdFromUrl(absoluteUrl, ID_PATTERNS) : null,
        url: absoluteUrl,
        title,
        status: /udløbet|inaktiv/i.test(bodyText) ? 'expired' : /solgt/i.test(bodyText) ? 'sold' : 'active',
        expiresAt: null,
        stats: { ...EMPTY_STATS, views: parseDanishNumber(viewsMatch?.[1] ?? null) },
      });
    }
    return results;
  }

  async delist(ctx: AdapterContext, post: PlatformPost): Promise<void> {
    const { page, human, progress } = ctx;
    if (!post.url) throw new Error('Ingen annonce-URL gemt — kan ikke afmelde automatisk');
    progress('delist', 'Åbner annoncen for at afmelde den');
    await page.goto(post.url, { waitUntil: 'domcontentloaded' });
    await dismissCookieBanner(page);
    const deleteButton = await firstVisible(
      page,
      ['button:has-text("Slet")', 'a:has-text("Slet")', 'button:has-text("Afmeld")', 'button:has-text("Luk annonce")'],
      6000,
    );
    if (!deleteButton) throw new Error('Fandt ikke slet-knappen — afmeld manuelt i browseren');
    await human.click(deleteButton);
    const confirm = await firstVisible(
      page,
      ['button:has-text("Ja")', 'button:has-text("Bekræft")', 'button:has-text("Slet annonce")'],
      4000,
    );
    if (confirm) await human.click(confirm);
  }
}
