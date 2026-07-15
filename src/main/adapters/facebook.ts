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
  requireVisible,
  uploadPhotos,
} from './helpers';

const META = PLATFORMS.facebook;

/**
 * Facebook Marketplace — HØJESTE ban-risiko af de fire platforme.
 * Politik i denne adapter:
 *  - Fuld-auto er bevidst IKKE understøttet: uanset indstilling publicerer
 *    appen aldrig selv her; brugeren trykker altid selv "Slå op".
 *  - Alt kører i synlig browser i menneskeligt tempo.
 * FB's UI er React-genereret uden stabile klasser — vi navigerer via
 * aria-labels (dansk + engelsk fallback).
 */
const SEL = {
  loggedInMarker: ['[aria-label="Din profil"]', '[aria-label="Your profile"]', 'div[role="banner"] image'],
  loggedOutMarker: ['input[name="email"]', 'button[name="login"]', '[data-testid="royal_login_button"]'],

  title: [
    'label:has-text("Titel") input',
    'input[aria-label="Titel"]',
    'label:has-text("Title") input',
    'input[aria-label="Title"]',
  ],
  price: [
    'label:has-text("Pris") input',
    'input[aria-label="Pris"]',
    'label:has-text("Price") input',
    'input[aria-label="Price"]',
  ],
  description: [
    'label:has-text("Beskrivelse") textarea',
    'textarea[aria-label="Beskrivelse"]',
    'label:has-text("Description") textarea',
    'textarea[aria-label="Description"]',
  ],
  category: ['label[aria-label="Kategori"]', 'label:has-text("Kategori")', 'label[aria-label="Category"]'],
  condition: ['label[aria-label="Stand"]', 'label:has-text("Stand")', 'label[aria-label="Condition"]'],
  tags: [
    'label:has-text("Produkttags") input',
    'input[aria-label*="tags" i]',
    'label:has-text("Product tags") input',
  ],
  location: ['label:has-text("Lokation") input', 'input[aria-label="Lokation"]', 'input[aria-label="Location"]'],
  fileInput: ['input[type="file"][accept*="image"]', 'input[type="file"]'],
  publishButton: ['div[aria-label="Slå op"]', 'div[aria-label="Publish"]', 'div[aria-label="Opslå"]'],
};

const SUCCESS_URL_PATTERNS = [/facebook\.com\/marketplace\/item\/\d+/i, /facebook\.com\/marketplace\/you\/selling/i];
const ID_PATTERNS = [/marketplace\/item\/(\d+)/i];

const CONDITION_TEXT: Record<Condition, string> = {
  new_with_tags: 'Ny',
  new_without_tags: 'Ny',
  very_good: 'Brugt – som ny',
  good: 'Brugt – god stand',
  fair: 'Brugt – rimelig stand',
};

export class FacebookAdapter implements PlatformAdapter {
  readonly id = META.id;

  async isLoggedIn(page: Page): Promise<boolean> {
    if (!page.url().includes('facebook.com')) {
      await page.goto(META.baseUrl, { waitUntil: 'domcontentloaded' });
    }
    await dismissCookieBanner(page);
    if (await firstVisible(page, SEL.loggedInMarker, 6000)) return true;
    return !(await firstVisible(page, SEL.loggedOutMarker, 2500));
  }

  async readAccountLabel(page: Page): Promise<string | null> {
    const el = await firstVisible(page, ['[aria-label="Din profil"]', '[aria-label="Your profile"]'], 2000);
    return el ? ((await el.getAttribute('aria-label').catch(() => null)) ?? null) : null;
  }

  async createListing(ctx: AdapterContext, post: EffectivePost): Promise<CreateResult> {
    const { page, human, progress } = ctx;

    progress('navigation', 'Åbner Marketplace-opretteren');
    await page.goto(META.createListingUrl, { waitUntil: 'domcontentloaded' });
    await dismissCookieBanner(page);
    await human.long(page); // FB loader tungt — giv den tid

    progress('photos', `Uploader ${post.photoPaths.length} foto(s)`);
    const uploaded = await uploadPhotos(page, SEL.fileInput, post.photoPaths.slice(0, META.maxPhotos));
    if (!uploaded && post.photoPaths.length > 0) {
      progress('photos', 'Fandt ikke foto-upload — tilføj fotos manuelt i browseren');
    }
    await human.long(page);

    progress('title', 'Udfylder titel');
    const title = await requireVisible(page, SEL.title, 'titel', 10_000);
    await human.type(title, post.title);

    progress('price', 'Udfylder pris');
    const price = await requireVisible(page, SEL.price, 'pris');
    await human.type(price, String(post.priceDkk));

    // Kategori og stand er dropdowns med dialog-lister
    const category = await firstVisible(page, SEL.category, 3000);
    if (category) {
      progress('category', 'Åbner kategorivælger — vælg selv den rette');
      await human.click(category);
      await human.short(page);
      await page.keyboard.press('Escape').catch(() => undefined);
    }

    const condition = await firstVisible(page, SEL.condition, 3000);
    if (condition) {
      progress('condition', 'Vælger stand');
      await human.click(condition);
      await human.short(page);
      const wanted = CONDITION_TEXT[post.condition];
      const option = await firstVisible(
        page,
        [`[role="option"]:has-text("${wanted}")`, `div[role="listbox"] div:has-text("${wanted}")`],
        3000,
      );
      if (option) await human.click(option);
      else await page.keyboard.press('Escape').catch(() => undefined);
    }

    progress('description', 'Udfylder beskrivelse');
    const description = await firstVisible(page, SEL.description, 5000);
    if (description) await human.paste(description, post.description);

    if (post.tags.length > 0) {
      const tagsInput = await firstVisible(page, SEL.tags, 2500);
      if (tagsInput) {
        progress('tags', `Tilføjer ${post.tags.length} produkttags`);
        for (const tag of post.tags.slice(0, 20)) {
          await human.type(tagsInput, tag);
          await page.keyboard.press('Enter').catch(() => undefined);
          await human.micro(page);
        }
      }
    }

    // FB-politik: ALDRIG auto-publicér — brugeren trykker selv "Slå op".
    progress('review', 'Alt er udfyldt — gennemgå og tryk selv "Slå op" i browservinduet');
    await page.bringToFront().catch(() => undefined);

    const watch = await awaitPublication(page, {
      successUrlPatterns: SUCCESS_URL_PATTERNS,
      timeoutMs: 15 * 60_000,
    });

    if (watch.kind === 'published') {
      return {
        outcome: 'published',
        url: watch.url,
        externalId: extractIdFromUrl(watch.url, ID_PATTERNS),
        message: null,
      };
    }
    return {
      outcome: 'awaiting_user',
      url: null,
      externalId: null,
      message:
        watch.kind === 'closed'
          ? 'Browservinduet blev lukket før opslag'
          : 'Afventer dit "Slå op"-klik i browseren',
    };
  }

  async fetchMyListings(ctx: AdapterContext): Promise<RemoteListing[]> {
    const { page } = ctx;
    await page.goto(META.myListingsUrl, { waitUntil: 'domcontentloaded' });
    await dismissCookieBanner(page);
    await page.waitForTimeout(3000);

    // FB's selling-side er stærkt dynamisk; vi høster links til items og titler.
    const links = page.locator('a[href*="/marketplace/item/"]');
    const count = await links.count();
    const seen = new Set<string>();
    const results: RemoteListing[] = [];
    for (let i = 0; i < Math.min(count, 100); i++) {
      const link = links.nth(i);
      const href = await link.getAttribute('href').catch(() => null);
      if (!href) continue;
      const url = new URL(href, META.baseUrl).toString();
      const externalId = extractIdFromUrl(url, ID_PATTERNS);
      if (!externalId || seen.has(externalId)) continue;
      seen.add(externalId);
      const text = ((await link.textContent().catch(() => null)) ?? '').trim();
      results.push({
        externalId,
        url,
        title: text.split('\n')[0]?.trim() ?? '',
        status: /solgt|sold/i.test(text) ? 'sold' : 'active',
        expiresAt: null,
        stats: { ...EMPTY_STATS },
      });
    }
    return results;
  }

  async delist(ctx: AdapterContext, post: PlatformPost): Promise<void> {
    const { page, progress } = ctx;
    progress('delist', 'Åbner dine Marketplace-opslag — slet annoncen manuelt');
    await page.goto(META.myListingsUrl, { waitUntil: 'domcontentloaded' });
    await page.bringToFront().catch(() => undefined);
    // Bevidst manuel: automatiske slette-klik på FB er unødig ban-risiko.
    throw new Error(
      'Facebook-annoncer slettes manuelt (siden er åbnet i browseren) — markér den derefter som fjernet her i appen',
    );
  }
}
