import { describe, expect, it } from 'vitest';
import { resolveEffectivePost, type Listing } from '../src/shared/domain';

const listing: Listing = {
  id: 'l1',
  title: 'Kanonisk titel',
  description: 'Kanonisk beskrivelse',
  priceDkk: 500,
  condition: 'good',
  brand: 'Nike',
  color: 'sort',
  size: '42',
  categoryPath: 'Sko > Sneakers',
  tags: ['sneakers', 'nike'],
  postalCode: '5000',
  city: 'Odense',
  photos: [
    { id: 'p2', filePath: 'C:/b.jpg', sortOrder: 1 },
    { id: 'p1', filePath: 'C:/a.jpg', sortOrder: 0 },
  ],
  status: 'draft',
  notes: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  soldAt: null,
  soldOn: null,
};

describe('resolveEffectivePost', () => {
  it('bruger kanoniske værdier uden overrides', () => {
    const post = resolveEffectivePost(listing, {});
    expect(post.title).toBe('Kanonisk titel');
    expect(post.priceDkk).toBe(500);
    expect(post.tags).toEqual(['sneakers', 'nike']);
  });

  it('overrides vinder over kanoniske værdier', () => {
    const post = resolveEffectivePost(listing, {
      title: 'FB-titel',
      tags: ['a'],
      priceDkk: 450,
    });
    expect(post.title).toBe('FB-titel');
    expect(post.priceDkk).toBe(450);
    expect(post.tags).toEqual(['a']);
    // ikke-overstyrede felter bevares
    expect(post.description).toBe('Kanonisk beskrivelse');
    expect(post.brand).toBe('Nike');
  });

  it('sorterer fotos efter sortOrder', () => {
    const post = resolveEffectivePost(listing, {});
    expect(post.photoPaths).toEqual(['C:/a.jpg', 'C:/b.jpg']);
  });
});
