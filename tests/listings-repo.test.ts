import { beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../src/main/db/database';
import { ListingsRepo } from '../src/main/db/listings-repo';
import type { ListingInput } from '../src/shared/domain';

const input: ListingInput = {
  title: 'Fjällräven Kånken rygsæk',
  description: 'Grå, brugt én sæson, ingen huller.',
  priceDkk: 350,
  condition: 'very_good',
  brand: 'Fjällräven',
  color: 'grå',
  size: null,
  categoryPath: 'Tasker > Rygsække',
  tags: ['rygsæk', 'fjällräven'],
  postalCode: '5000',
  city: 'Odense',
  notes: null,
};

describe('ListingsRepo', () => {
  let repo: ListingsRepo;

  beforeEach(() => {
    repo = new ListingsRepo(openDatabase(':memory:'));
  });

  it('opretter og henter en listing med alle felter', () => {
    const created = repo.create(input);
    expect(created.listing.id).toBeTruthy();
    expect(created.listing.title).toBe(input.title);
    expect(created.listing.tags).toEqual(input.tags);
    expect(created.listing.status).toBe('draft');
    expect(created.posts).toEqual([]);
  });

  it('opdaterer delvist uden at miste øvrige felter', () => {
    const { listing } = repo.create(input);
    const updated = repo.update(listing.id, { priceDkk: 299 });
    expect(updated.listing.priceDkk).toBe(299);
    expect(updated.listing.title).toBe(input.title);
    expect(updated.listing.brand).toBe('Fjällräven');
  });

  it('håndterer fotos: tilføj, sortér, fjern', () => {
    const { listing } = repo.create(input);
    const p1 = repo.addPhoto(listing.id, 'C:/fotos/a.jpg');
    const p2 = repo.addPhoto(listing.id, 'C:/fotos/b.jpg');
    expect(repo.photosFor(listing.id).map((p) => p.id)).toEqual([p1.id, p2.id]);

    repo.reorderPhotos(listing.id, [p2.id, p1.id]);
    expect(repo.photosFor(listing.id).map((p) => p.id)).toEqual([p2.id, p1.id]);

    repo.removePhoto(p1.id);
    expect(repo.photosFor(listing.id)).toHaveLength(1);
  });

  it('ensurePost er idempotent og updatePost merger korrekt', () => {
    const { listing } = repo.create(input);
    const post1 = repo.ensurePost(listing.id, 'dba');
    const post2 = repo.ensurePost(listing.id, 'dba');
    expect(post1.status).toBe('not_posted');
    expect(post2).toEqual(post1);

    const updated = repo.updatePost(listing.id, 'dba', {
      status: 'active',
      url: 'https://www.dba.dk/x/id-123',
      externalId: '123',
      stats: { views: 42, favorites: null, messages: null, comments: null },
    });
    expect(updated.status).toBe('active');
    expect(updated.stats.views).toBe(42);

    // patch uden stats må ikke nulstille stats
    const patched = repo.updatePost(listing.id, 'dba', { lastError: null });
    expect(patched.stats.views).toBe(42);
    expect(patched.url).toBe('https://www.dba.dk/x/id-123');
  });

  it('overrides gemmes og hentes som JSON', () => {
    const { listing } = repo.create(input);
    repo.updatePost(listing.id, 'facebook', {
      overrides: { title: 'FB-titel', tags: ['a', 'b'] },
    });
    const post = repo.getPost(listing.id, 'facebook');
    expect(post?.overrides).toEqual({ title: 'FB-titel', tags: ['a', 'b'] });
  });

  it('markerer solgt med platform og tidsstempel', () => {
    const { listing } = repo.create(input);
    const sold = repo.setStatus(listing.id, 'sold', 'vinted');
    expect(sold.listing.status).toBe('sold');
    expect(sold.listing.soldOn).toBe('vinted');
    expect(sold.listing.soldAt).toBeTruthy();
  });

  it('sletning kaskaderer til fotos og posts', () => {
    const { listing } = repo.create(input);
    repo.addPhoto(listing.id, 'C:/fotos/a.jpg');
    repo.ensurePost(listing.id, 'gulgratis');
    repo.remove(listing.id);
    expect(repo.get(listing.id)).toBeNull();
    expect(repo.allPosts()).toHaveLength(0);
  });
});
