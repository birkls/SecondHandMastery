import type { Page } from 'playwright';
import type { Condition, EffectivePost, PlatformPost } from '@shared/domain';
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

const META = PLATFORMS.vinted;

/** Vinteds upload-formular bruger data-testid-attributter — mest stabile valg. */
const SEL = {
  loggedInMarker: ['[data-testid="header-avatar"]', 'a[href*="/member/"] img', '[data-testid="user-menu-button"]'],
  loggedOutMarker: ['a:has-text("Log ind")', 'button:has-text("Log ind")', '[data-testid="header--login-button"]'],

  title: ['[data-testid="title--input"]', 'input[name="title"]', '#title'],
  description: ['[data-testid="description--input"]', 'textarea[name="description"]', '#description'],
  price: ['[data-testid="price-input--input"]', 'input[name="price"]', '#price'],
  fileInput: ['input[type="file"]'],
  categoryOpener: ['[data-testid="catalog-select-dropdown-input"]', 'input[data-testid*="catalog"]', '#catalog_id'],
  brandInput: ['[data-testid="brand-select-dropdown-input"]', 'input[data-testid*="brand"]', '#brand_id'],
  conditionOpener: ['[data-testid="condition-select-dropdown-input"]', 'input[data-testid*="status"]', '#status_id'],
  submit: [
    'button[data-testid="upload-form-save-button"]',
    'button[type="submit"]:has-text("Upload")',
    'button:has-text("Tilføj")',
  ],

  closetItem: ['[data-testid="grid-item"]', '.feed-grid__item'],
};

const SUCCESS_URL_PATTERNS = [/vinted\.dk\/items\/\d+/i];
const ID_PATTERNS = [/vinted\.dk\/items\/(\d+)/i];

/** Kanonisk stand → Vinteds danske stand-tekster. */
const CONDITION_TEXT: Record<Condition, string> = {
  new_with_tags: 'Nyt med prismærke',
  new_without_tags: 'Nyt uden prismærke',
  very_good: 'Rigtig god',
  good: 'God',
  fair: 'Tilfredsstillende',
};

export class VintedAdapter implements PlatformAdapter {
  readonly id = META.id;

  async isLoggedIn(page: Page): Promise<boolean> {
    if (!page.url().includes('vinted.dk')) {
      await page.goto(META.baseUrl, { waitUntil: 'domcontentloaded' });
    }
    await dismissCookieBanner(page);
    if (await firstVisible(page, SEL.loggedOutMarker, 3000)) return false;
    return (await firstVisible(page, SEL.loggedInMarker, 3000)) !== null;
  }

  async openLogin(page: Page): Promise<void> {
    if (!page.url().includes('vinted.dk')) {
      await page.goto(META.baseUrl, { waitUntil: 'domcontentloaded' });
    }
    await dismissCookieBanner(page);
    const loginButton = await firstVisible(page, SEL.loggedOutMarker, 5000);
    if (loginButton) {
      await loginButton.click().catch(() => undefined);
      // Vinted åbner ofte en auth-modal; giv den et øjeblik.
      await page.waitForTimeout(1500).catch(() => undefined);
    }
  }

  async readAccountLabel(page: Page): Promise<string | null> {
    const avatar = await firstVisible(page, SEL.loggedInMarker, 2000);
    if (!avatar) return null;
    const alt = await avatar.getAttribute('alt').catch(() => null);
    return alt?.trim() || null;
  }

  async createListing(ctx: AdapterContext, post: EffectivePost): Promise<CreateResult> {
    const { page, human, progress } = ctx;

    progress('navigation', 'Åbner Vinteds upload-formular');
    await page.goto(META.createListingUrl, { waitUntil: 'domcontentloaded' });
    await dismissCookieBanner(page);
    await human.medium(page);

    // Fotos først — Vinted åbner resten af formularen når der er billeder.
    progress('photos', `Uploader ${post.photoPaths.length} foto(s)`);
    const uploaded = await uploadPhotos(page, SEL.fileInput, post.photoPaths.slice(0, META.maxPhotos));
    if (!uploaded && post.photoPaths.length > 0) {
      progress('photos', 'Fandt ikke foto-upload — tilføj fotos manuelt i browseren');
    }
    await human.long(page);

    progress('title', 'Udfylder titel');
    const title = await requireVisible(page, SEL.title, 'titel');
    await human.type(title, post.title);

    progress('description', 'Udfylder beskrivelse');
    const description = await requireVisible(page, SEL.description, 'beskrivelse');
    await human.paste(description, post.description);

    // Kategori: Vinted foreslår selv ud fra titlen. Vi åbner dropdown'en og
    // vælger første forslag hvis muligt — ellers vælger brugeren (semi-auto).
    const categoryOpener = await firstVisible(page, SEL.categoryOpener, 3000);
    if (categoryOpener) {
      progress('category', 'Åbner kategorivælger');
      await human.click(categoryOpener);
      await human.short(page);
      const suggestion = await firstVisible(
        page,
        ['[data-testid*="suggestion"] li, [data-testid*="suggestion"] [role="option"]', '.web_ui__Cell__cell[role="button"]'],
        3000,
      );
      if (suggestion && post.categoryPath === null) {
        await human.click(suggestion);
      } else {
        // luk dropdown igen og lad bruger/AI-kategorien stå til manuelt valg
        await page.keyboard.press('Escape').catch(() => undefined);
        progress('category', 'Vælg kategori manuelt i formularen');
      }
    }

    if (post.brand) {
      const brand = await firstVisible(page, SEL.brandInput, 2500);
      if (brand) {
        progress('brand', `Udfylder brand: ${post.brand}`);
        await human.type(brand, post.brand);
        await human.short(page);
        const option = await firstVisible(page, ['[role="option"]', '[data-testid*="brand"] li'], 2500);
        if (option) await human.click(option);
        else await page.keyboard.press('Escape').catch(() => undefined);
      }
    }

    const conditionOpener = await firstVisible(page, SEL.conditionOpener, 2500);
    if (conditionOpener) {
      progress('condition', 'Vælger stand');
      await human.click(conditionOpener);
      await human.short(page);
      const wanted = CONDITION_TEXT[post.condition];
      const option = await firstVisible(page, [`[role="option"]:has-text("${wanted}")`, `li:has-text("${wanted}")`], 3000);
      if (option) await human.click(option);
      else await page.keyboard.press('Escape').catch(() => undefined);
    }

    progress('price', 'Udfylder pris');
    const price = await requireVisible(page, SEL.price, 'pris');
    await human.type(price, String(post.priceDkk));
    await human.medium(page);

    if (ctx.mode === 'full') {
      progress('publish', 'Publicerer annoncen');
      const submit = await requireVisible(page, SEL.submit, 'upload-knap');
      await human.click(submit);
    } else {
      progress('review', 'Formularen er klar — gennemgå kategori/størrelse og tryk selv Upload');
      await page.bringToFront().catch(() => undefined);
    }

    const watch = await awaitPublication(page, {
      successUrlPatterns: SUCCESS_URL_PATTERNS,
      timeoutMs: ctx.mode === 'full' ? 90_000 : 15 * 60_000,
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
      return { outcome: 'error', url: null, externalId: null, message: 'Publicering blev ikke bekræftet — Vinted kan have afvist felter (tjek browseren)' };
    }
    return {
      outcome: 'awaiting_user',
      url: null,
      externalId: null,
      message: watch.kind === 'closed' ? 'Browservinduet blev lukket før publicering' : 'Afventer dit Upload-klik i browseren',
    };
  }

  async fetchMyListings(ctx: AdapterContext): Promise<RemoteListing[]> {
    const { page } = ctx;
    await page.goto(META.myListingsUrl, { waitUntil: 'domcontentloaded' });
    await dismissCookieBanner(page);
    await page.waitForTimeout(2500);

    const items = page.locator(SEL.closetItem.join(', '));
    const count = await items.count();
    const results: RemoteListing[] = [];
    for (let i = 0; i < Math.min(count, 100); i++) {
      const item = items.nth(i);
      const link = item.locator('a[href*="/items/"]').first();
      const href = await link.getAttribute('href').catch(() => null);
      if (!href) continue;
      const url = new URL(href, META.baseUrl).toString();
      const title =
        (await link.getAttribute('title').catch(() => null)) ??
        (await item.locator('[data-testid*="title"], h3, .web_ui__Text__title').first().textContent().catch(() => null)) ??
        '';
      const bodyText = (await item.textContent().catch(() => null)) ?? '';
      const favMatch = bodyText.match(/(\d[\d.\s]*)\s*(favorit|❤)/i);
      results.push({
        externalId: extractIdFromUrl(url, ID_PATTERNS),
        url,
        title: title.trim(),
        status: /solgt|sold/i.test(bodyText) ? 'sold' : 'active',
        expiresAt: null, // Vinted-annoncer udløber ikke
        stats: { ...EMPTY_STATS, favorites: parseDanishNumber(favMatch?.[1] ?? null) },
      });
    }
    return results;
  }

  async delist(ctx: AdapterContext, post: PlatformPost): Promise<void> {
    const { page, human, progress } = ctx;
    if (!post.url) throw new Error('Ingen annonce-URL gemt — kan ikke skjule automatisk');
    progress('delist', 'Åbner annoncen for at skjule/slette den');
    await page.goto(post.url, { waitUntil: 'domcontentloaded' });
    await dismissCookieBanner(page);
    const menu = await firstVisible(
      page,
      ['[data-testid="item-menu-button"]', 'button[aria-label*="uligheder"]', 'button:has-text("…")'],
      5000,
    );
    if (menu) {
      await human.click(menu);
      await human.short(page);
    }
    const action = await firstVisible(
      page,
      ['button:has-text("Slet")', '[role="menuitem"]:has-text("Slet")', 'button:has-text("Skjul")'],
      4000,
    );
    if (!action) throw new Error('Fandt ikke slet/skjul-knappen — fjern manuelt i browseren');
    await human.click(action);
    const confirm = await firstVisible(page, ['button:has-text("Ja")', 'button:has-text("Bekræft")'], 3000);
    if (confirm) await human.click(confirm);
  }
}
