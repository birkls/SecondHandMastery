import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/main/db/database';
import { ListingsRepo } from '../src/main/db/listings-repo';
import { DashboardService } from '../src/main/services/dashboard-service';
import type { ListingInput } from '../src/shared/domain';

const baseInput: ListingInput = {
  title: 'Testvare',
  description: '',
  priceDkk: 100,
  condition: 'good',
  brand: null,
  color: null,
  size: null,
  categoryPath: null,
  tags: [],
  postalCode: '5000',
  city: null,
  notes: null,
};

describe('DashboardService', () => {
  it('aggregerer korrekt på tværs af listings og platforme', () => {
    const repo = new ListingsRepo(openDatabase(':memory:'));
    const dashboard = new DashboardService(repo);

    // Aktiv listing med posts på to platforme
    const a = repo.create({ ...baseInput, title: 'Aktiv vare' });
    repo.setStatus(a.listing.id, 'active');
    repo.updatePost(a.listing.id, 'dba', {
      status: 'active',
      postedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3 * 86_400_000).toISOString(), // udløber om 3 dage
      stats: { views: 100, favorites: 5, messages: 2, comments: null },
    });
    repo.updatePost(a.listing.id, 'vinted', {
      status: 'active',
      postedAt: new Date(Date.now() - 30 * 86_400_000).toISOString(), // 30 dage gammel → stale
      stats: { views: 50, favorites: 3, messages: null, comments: null },
    });

    // Solgt listing
    const b = repo.create({ ...baseInput, title: 'Solgt vare' });
    repo.setStatus(b.listing.id, 'sold', 'dba');

    // Kladde
    repo.create({ ...baseInput, title: 'Kladde' });

    const s = dashboard.summary();
    expect(s.totalListings).toBe(3);
    expect(s.activeListings).toBe(1);
    expect(s.soldListings).toBe(1);
    expect(s.draftListings).toBe(1);
    expect(s.activePostsByPlatform.dba).toBe(1);
    expect(s.activePostsByPlatform.vinted).toBe(1);
    expect(s.activePostsByPlatform.facebook).toBe(0);
    expect(s.totals.views).toBe(150);
    expect(s.totals.favorites).toBe(8);
    expect(s.totals.messages).toBe(2);

    // Udløber om 3 dage → med i expiringSoon
    expect(s.expiringSoon).toHaveLength(1);
    expect(s.expiringSoon[0]?.platform).toBe('dba');

    // Nyeste post er fra i dag, så listing er IKKE stale (staleness måles på nyeste post)
    expect(s.staleActive).toHaveLength(0);
  });

  it('markerer længe aktive annoncer som stale', () => {
    const repo = new ListingsRepo(openDatabase(':memory:'));
    const dashboard = new DashboardService(repo);
    const a = repo.create({ ...baseInput, title: 'Gammel annonce' });
    repo.setStatus(a.listing.id, 'active');
    repo.updatePost(a.listing.id, 'gulgratis', {
      status: 'active',
      postedAt: new Date(Date.now() - 40 * 86_400_000).toISOString(),
    });

    const s = dashboard.summary();
    expect(s.staleActive).toHaveLength(1);
    expect(s.staleActive[0]?.daysActive).toBeGreaterThanOrEqual(39);
  });
});
