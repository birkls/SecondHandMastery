import type { PlatformId } from '@shared/domain';
import { PLATFORM_IDS } from '@shared/domain';
import { PLATFORMS } from '@shared/platforms';
import type { PlatformAdapter, AdapterContext, RemoteListing } from '../adapters/types';
import type { BrowserManager } from '../automation/browser-manager';
import { Human } from '../automation/human';
import type { ListingsRepo } from '../db/listings-repo';
import type { SettingsService } from './settings-service';
import type { ActivityLog } from './activity-log';
import type { EventBroadcaster } from '../ipc/broadcaster';

/**
 * Henter stats/status fra platformenes "mine annoncer"-sider og synker dem
 * ind i platform_posts. Matcher på externalId først, dernæst titel.
 */
export class StatsService {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly repo: ListingsRepo,
    private readonly adapters: Record<PlatformId, PlatformAdapter>,
    private readonly browser: BrowserManager,
    private readonly settings: SettingsService,
    private readonly log: ActivityLog,
    private readonly broadcast: EventBroadcaster,
  ) {}

  /** (Gen)starter den automatiske opdatering ud fra settings. */
  reschedule(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const { statsAutoRefresh, statsRefreshMinutes } = this.settings.get().automation;
    if (!statsAutoRefresh || statsRefreshMinutes <= 0) return;
    this.timer = setInterval(
      () => {
        this.refresh(null).catch((err) => this.log.warn('stats', (err as Error).message));
      },
      statsRefreshMinutes * 60_000,
    );
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Opdater én platform, eller alle platforme med aktive posts (null). */
  async refresh(platform: PlatformId | null): Promise<void> {
    const targets = platform ? [platform] : this.platformsWithActivePosts();
    for (const target of targets) {
      await this.refreshPlatform(target).catch((err) => {
        this.log.warn(target, `Stats-opdatering fejlede: ${(err as Error).message}`);
      });
    }
  }

  private platformsWithActivePosts(): PlatformId[] {
    const active = new Set(
      this.repo
        .allPosts()
        .filter((p) => p.status === 'active' || p.status === 'awaiting_user')
        .map((p) => p.platform),
    );
    return PLATFORM_IDS.filter((id) => active.has(id));
  }

  private async refreshPlatform(platform: PlatformId): Promise<void> {
    const adapter = this.adapters[platform];
    const settings = this.settings.get();

    await this.browser.runExclusive(async () => {
      const page = await this.browser.getPage(platform);
      if (!(await adapter.isLoggedIn(page).catch(() => false))) {
        this.log.warn(platform, 'Ikke logget ind — springer stats-opdatering over');
        return;
      }
      const ctx: AdapterContext = {
        page,
        human: new Human(settings.automation.humanSpeed),
        mode: 'semi',
        progress: () => undefined,
      };
      const remote = await adapter.fetchMyListings(ctx);
      this.applyRemote(platform, remote);
    });

    this.broadcast('evt:stats-refreshed', { platform });
  }

  private applyRemote(platform: PlatformId, remote: RemoteListing[]): void {
    const posts = this.repo.allPosts().filter((p) => p.platform === platform);
    const byExternalId = new Map(remote.filter((r) => r.externalId).map((r) => [r.externalId!, r]));
    const byTitle = new Map(remote.map((r) => [normalize(r.title), r]));
    let updated = 0;

    for (const post of posts) {
      const listing = this.repo.get(post.listingId);
      if (!listing) continue;
      const match =
        (post.externalId ? byExternalId.get(post.externalId) : undefined) ??
        byTitle.get(normalize(listing.listing.title));
      if (!match) {
        // Post vi troede var aktiv findes ikke længere på platformen
        if (post.status === 'active') {
          this.repo.updatePost(post.listingId, platform, { status: 'expired' });
          this.log.warn(platform, `"${listing.listing.title}" er væk fra platformen — markeret som udløbet`);
        }
        continue;
      }

      const statusPatch =
        match.status === 'sold' && post.status !== 'sold'
          ? ('sold' as const)
          : match.status === 'expired' && post.status === 'active'
            ? ('expired' as const)
            : post.status === 'awaiting_user' && match.status === 'active'
              ? ('active' as const) // brugeren fik publiceret manuelt
              : undefined;

      this.repo.updatePost(post.listingId, platform, {
        ...(statusPatch ? { status: statusPatch } : {}),
        externalId: post.externalId ?? match.externalId,
        url: post.url ?? match.url,
        expiresAt: match.expiresAt ?? post.expiresAt,
        stats: { ...post.stats, ...definedStats(match) },
        statsUpdatedAt: new Date().toISOString(),
        ...(statusPatch === 'active' && !post.postedAt ? { postedAt: new Date().toISOString() } : {}),
      });
      updated++;

      if (statusPatch === 'sold') {
        this.log.warn(
          platform,
          `"${listing.listing.title}" ser ud til at være SOLGT på ${PLATFORMS[platform].name} — husk at afmelde på de andre platforme!`,
        );
      }
    }

    this.log.info(platform, `Stats opdateret (${updated} annoncer matchet af ${remote.length} fundet)`);
    this.broadcast('evt:listings-changed', { listingId: null });
  }
}

function normalize(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

function definedStats(remote: RemoteListing): Partial<RemoteListing['stats']> {
  return Object.fromEntries(Object.entries(remote.stats).filter(([, v]) => v !== null));
}
