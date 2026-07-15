import type { PlatformId, PlatformPost } from '@shared/domain';
import { resolveEffectivePost } from '@shared/domain';
import { PLATFORMS } from '@shared/platforms';
import type { PublishOutcome, PublishRequest } from '@shared/ipc';
import type { PlatformAdapter, AdapterContext } from '../adapters/types';
import { AdapterFieldError } from '../adapters/helpers';
import type { BrowserManager } from '../automation/browser-manager';
import { Human } from '../automation/human';
import type { ListingsRepo } from '../db/listings-repo';
import type { SettingsService } from './settings-service';
import type { ActivityLog } from './activity-log';
import type { EventBroadcaster } from '../ipc/broadcaster';

/**
 * Orkestrerer al posting/afmelding. Kører altid én platform ad gangen
 * (serialiseret via BrowserManager) og opdaterer platform_posts undervejs.
 */
export class PublishService {
  constructor(
    private readonly repo: ListingsRepo,
    private readonly adapters: Record<PlatformId, PlatformAdapter>,
    private readonly browser: BrowserManager,
    private readonly settings: SettingsService,
    private readonly log: ActivityLog,
    private readonly broadcast: EventBroadcaster,
  ) {}

  async publish(req: PublishRequest): Promise<PublishOutcome[]> {
    const outcomes: PublishOutcome[] = [];
    for (const platform of req.platforms) {
      outcomes.push(await this.publishOne(req.listingId, platform));
    }
    return outcomes;
  }

  private async publishOne(listingId: string, platform: PlatformId): Promise<PublishOutcome> {
    const data = this.repo.get(listingId);
    if (!data) throw new Error(`Listing ${listingId} findes ikke`);
    const adapter = this.adapters[platform];
    const meta = PLATFORMS[platform];
    const settings = this.settings.get();
    const mode = settings.automation.modeByPlatform[platform];
    const post = this.repo.ensurePost(listingId, platform);
    const payload = resolveEffectivePost(data.listing, post.overrides);

    if (!payload.title.trim()) {
      return this.fail(listingId, platform, 'Titlen er tom — udfyld annoncen først');
    }

    this.updatePost(listingId, platform, { status: 'filling', lastError: null });

    return this.browser.runExclusive(async () => {
      try {
        const page = await this.browser.getPage(platform);
        const ctx: AdapterContext = {
          page,
          human: new Human(settings.automation.humanSpeed),
          mode,
          progress: (step, message) => {
            this.broadcast('evt:publish-progress', { listingId, platform, step, message });
          },
        };

        if (!(await adapter.isLoggedIn(page).catch(() => false))) {
          return this.fail(listingId, platform, `Ikke logget ind på ${meta.name} — log ind under Platforme`);
        }

        const result = await adapter.createListing(ctx, payload);

        if (result.outcome === 'published') {
          const expiresAt = meta.defaultLifetimeDays
            ? new Date(Date.now() + meta.defaultLifetimeDays * 86_400_000).toISOString()
            : null;
          this.updatePost(listingId, platform, {
            status: 'active',
            url: result.url,
            externalId: result.externalId,
            postedAt: new Date().toISOString(),
            expiresAt,
            lastError: null,
          });
          if (data.listing.status === 'draft') this.repo.setStatus(listingId, 'active');
          this.log.info(platform, `Publicerede "${payload.title}"`);
          return { platform, status: 'published', url: result.url, message: result.message } as PublishOutcome;
        }

        if (result.outcome === 'awaiting_user') {
          this.updatePost(listingId, platform, { status: 'awaiting_user', lastError: null });
          this.log.info(platform, `"${payload.title}" er klar i browseren — afventer dit publicér-klik`);
          return { platform, status: 'awaiting_user', url: null, message: result.message } as PublishOutcome;
        }

        return this.fail(listingId, platform, result.message ?? 'Ukendt fejl under publicering');
      } catch (err) {
        const message =
          err instanceof AdapterFieldError
            ? `${err.message}. Formularen står åben — udfyld resten manuelt, eller vent på en adapter-opdatering.`
            : (err as Error).message;
        return this.fail(listingId, platform, message);
      }
    });
  }

  async delist(listingId: string, platform: PlatformId): Promise<PlatformPost> {
    const data = this.repo.get(listingId);
    if (!data) throw new Error(`Listing ${listingId} findes ikke`);
    const post = this.repo.getPost(listingId, platform);
    if (!post) throw new Error('Ingen post at afmelde');
    const settings = this.settings.get();

    return this.browser.runExclusive(async () => {
      const page = await this.browser.getPage(platform);
      const ctx: AdapterContext = {
        page,
        human: new Human(settings.automation.humanSpeed),
        mode: settings.automation.modeByPlatform[platform],
        progress: (step, message) =>
          this.broadcast('evt:publish-progress', { listingId, platform, step, message }),
      };
      try {
        await this.adapters[platform].delist(ctx, post);
        this.log.info(platform, `Afmeldte "${data.listing.title}"`);
        return this.updatePost(listingId, platform, { status: 'removed' });
      } catch (err) {
        this.log.warn(platform, (err as Error).message);
        throw err;
      }
    });
  }

  async bump(listingId: string, platform: PlatformId): Promise<PublishOutcome> {
    // Bump = afmeld + genindryk, så annoncen ryger til toppen af søgninger.
    try {
      await this.delist(listingId, platform);
    } catch {
      // Selv hvis afmelding fejler (fx allerede udløbet) forsøger vi genindryk.
    }
    return this.publishOne(listingId, platform);
  }

  markPostedManually(listingId: string, platform: PlatformId, url: string | null): PlatformPost {
    const meta = PLATFORMS[platform];
    const expiresAt = meta.defaultLifetimeDays
      ? new Date(Date.now() + meta.defaultLifetimeDays * 86_400_000).toISOString()
      : null;
    const post = this.updatePost(listingId, platform, {
      status: 'active',
      url,
      postedAt: new Date().toISOString(),
      expiresAt,
      lastError: null,
    });
    const data = this.repo.get(listingId);
    if (data?.listing.status === 'draft') this.repo.setStatus(listingId, 'active');
    this.broadcast('evt:listings-changed', { listingId });
    return post;
  }

  private fail(listingId: string, platform: PlatformId, message: string): PublishOutcome {
    this.updatePost(listingId, platform, { status: 'error', lastError: message });
    this.log.error(platform, message);
    return { platform, status: 'error', url: null, message };
  }

  private updatePost(
    listingId: string,
    platform: PlatformId,
    patch: Partial<Omit<PlatformPost, 'listingId' | 'platform'>>,
  ): PlatformPost {
    const post = this.repo.updatePost(listingId, platform, patch);
    this.broadcast('evt:listings-changed', { listingId });
    return post;
  }
}
