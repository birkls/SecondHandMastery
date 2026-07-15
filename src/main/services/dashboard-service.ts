import type { DashboardSummary, PlatformId } from '@shared/domain';
import { PLATFORM_IDS } from '@shared/domain';
import type { ListingsRepo } from '../db/listings-repo';

const EXPIRING_SOON_DAYS = 7;
const STALE_ACTIVE_DAYS = 21;
const DAY_MS = 86_400_000;

/** Aggregerer tal fra DB til dashboardets overblik. */
export class DashboardService {
  constructor(private readonly repo: ListingsRepo) {}

  summary(): DashboardSummary {
    const all = this.repo.list();
    const now = Date.now();

    const activePostsByPlatform = emptyPlatformCounts();
    const totals = { views: 0, favorites: 0, messages: 0, comments: 0 };
    const expiringSoon: DashboardSummary['expiringSoon'] = [];
    const staleActive: DashboardSummary['staleActive'] = [];

    let activeListings = 0;
    let soldListings = 0;
    let draftListings = 0;

    for (const { listing, posts } of all) {
      if (listing.status === 'active') activeListings++;
      else if (listing.status === 'sold') soldListings++;
      else if (listing.status === 'draft') draftListings++;

      let hasActivePost = false;
      let latestPostedAt: number | null = null;

      for (const post of posts) {
        if (post.status === 'active') {
          activePostsByPlatform[post.platform]++;
          hasActivePost = true;
        }
        totals.views += post.stats.views ?? 0;
        totals.favorites += post.stats.favorites ?? 0;
        totals.messages += post.stats.messages ?? 0;
        totals.comments += post.stats.comments ?? 0;

        if (post.postedAt) {
          const ts = Date.parse(post.postedAt);
          if (!Number.isNaN(ts)) latestPostedAt = Math.max(latestPostedAt ?? 0, ts);
        }

        if (post.status === 'active' && post.expiresAt) {
          const expTs = Date.parse(post.expiresAt);
          if (!Number.isNaN(expTs) && expTs - now <= EXPIRING_SOON_DAYS * DAY_MS) {
            expiringSoon.push({
              listingId: listing.id,
              title: listing.title,
              platform: post.platform,
              expiresAt: post.expiresAt,
            });
          }
        }
      }

      if (hasActivePost && latestPostedAt !== null) {
        const daysActive = Math.floor((now - latestPostedAt) / DAY_MS);
        if (daysActive >= STALE_ACTIVE_DAYS) {
          staleActive.push({ listingId: listing.id, title: listing.title, daysActive });
        }
      }
    }

    expiringSoon.sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
    staleActive.sort((a, b) => b.daysActive - a.daysActive);

    return {
      totalListings: all.length,
      activeListings,
      soldListings,
      draftListings,
      activePostsByPlatform,
      totals,
      expiringSoon: expiringSoon.slice(0, 10),
      staleActive: staleActive.slice(0, 10),
    };
  }
}

function emptyPlatformCounts(): Record<PlatformId, number> {
  return PLATFORM_IDS.reduce(
    (acc, id) => {
      acc[id] = 0;
      return acc;
    },
    {} as Record<PlatformId, number>,
  );
}
