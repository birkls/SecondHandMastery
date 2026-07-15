import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type {
  Condition,
  Listing,
  ListingInput,
  ListingLifecycle,
  ListingPhoto,
  ListingWithPosts,
  PlatformId,
  PlatformPost,
  PostOverrides,
  PostStats,
  PostStatus,
} from '@shared/domain';
import { EMPTY_STATS } from '@shared/domain';

interface ListingRow {
  id: string;
  title: string;
  description: string;
  price_dkk: number;
  condition: string;
  brand: string | null;
  color: string | null;
  size: string | null;
  category_path: string | null;
  tags: string;
  postal_code: string;
  city: string | null;
  status: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  sold_at: string | null;
  sold_on: string | null;
}

interface PhotoRow {
  id: string;
  listing_id: string;
  file_path: string;
  sort_order: number;
}

interface PostRow {
  listing_id: string;
  platform: string;
  status: string;
  external_id: string | null;
  url: string | null;
  posted_at: string | null;
  expires_at: string | null;
  last_error: string | null;
  overrides: string;
  stats: string;
  stats_updated_at: string | null;
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toListing(row: ListingRow, photos: ListingPhoto[]): Listing {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    priceDkk: row.price_dkk,
    condition: row.condition as Condition,
    brand: row.brand,
    color: row.color,
    size: row.size,
    categoryPath: row.category_path,
    tags: parseJson<string[]>(row.tags, []),
    postalCode: row.postal_code,
    city: row.city,
    photos,
    status: row.status as ListingLifecycle,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    soldAt: row.sold_at,
    soldOn: row.sold_on as PlatformId | null,
  };
}

function toPost(row: PostRow): PlatformPost {
  return {
    listingId: row.listing_id,
    platform: row.platform as PlatformId,
    status: row.status as PostStatus,
    externalId: row.external_id,
    url: row.url,
    postedAt: row.posted_at,
    expiresAt: row.expires_at,
    lastError: row.last_error,
    overrides: parseJson<PostOverrides>(row.overrides, {}),
    stats: { ...EMPTY_STATS, ...parseJson<Partial<PostStats>>(row.stats, {}) },
    statsUpdatedAt: row.stats_updated_at,
  };
}

export class ListingsRepo {
  constructor(private readonly db: DatabaseSync) {}

  list(): ListingWithPosts[] {
    const rows = this.db
      .prepare('SELECT * FROM listings ORDER BY updated_at DESC')
      .all() as unknown as ListingRow[];
    return rows.map((row) => ({
      listing: toListing(row, this.photosFor(row.id)),
      posts: this.postsFor(row.id),
    }));
  }

  get(id: string): ListingWithPosts | null {
    const row = this.db.prepare('SELECT * FROM listings WHERE id = ?').get(id) as
      | ListingRow
      | undefined;
    if (!row) return null;
    return { listing: toListing(row, this.photosFor(id)), posts: this.postsFor(id) };
  }

  create(input: ListingInput): ListingWithPosts {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO listings
           (id, title, description, price_dkk, condition, brand, color, size,
            category_path, tags, postal_code, city, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
      )
      .run(
        id,
        input.title,
        input.description,
        Math.round(input.priceDkk),
        input.condition,
        input.brand,
        input.color,
        input.size,
        input.categoryPath,
        JSON.stringify(input.tags),
        input.postalCode,
        input.city,
        input.notes,
        now,
        now,
      );
    return this.get(id)!;
  }

  update(id: string, patch: Partial<ListingInput>): ListingWithPosts {
    const existing = this.get(id);
    if (!existing) throw new Error(`Listing ${id} findes ikke`);
    const merged = { ...toInput(existing.listing), ...patch };
    this.db
      .prepare(
        `UPDATE listings SET
           title = ?, description = ?, price_dkk = ?, condition = ?, brand = ?, color = ?,
           size = ?, category_path = ?, tags = ?, postal_code = ?, city = ?, notes = ?,
           updated_at = ?
         WHERE id = ?`,
      )
      .run(
        merged.title,
        merged.description,
        Math.round(merged.priceDkk),
        merged.condition,
        merged.brand,
        merged.color,
        merged.size,
        merged.categoryPath,
        JSON.stringify(merged.tags),
        merged.postalCode,
        merged.city,
        merged.notes,
        new Date().toISOString(),
        id,
      );
    return this.get(id)!;
  }

  setStatus(id: string, status: ListingLifecycle, soldOn?: PlatformId | null): ListingWithPosts {
    const soldAt = status === 'sold' ? new Date().toISOString() : null;
    this.db
      .prepare('UPDATE listings SET status = ?, sold_at = ?, sold_on = ?, updated_at = ? WHERE id = ?')
      .run(status, soldAt, soldOn ?? null, new Date().toISOString(), id);
    const result = this.get(id);
    if (!result) throw new Error(`Listing ${id} findes ikke`);
    return result;
  }

  remove(id: string): void {
    this.db.prepare('DELETE FROM listings WHERE id = ?').run(id);
  }

  // --- Fotos ---

  photosFor(listingId: string): ListingPhoto[] {
    const rows = this.db
      .prepare('SELECT * FROM photos WHERE listing_id = ? ORDER BY sort_order')
      .all(listingId) as unknown as PhotoRow[];
    return rows.map((r) => ({ id: r.id, filePath: r.file_path, sortOrder: r.sort_order }));
  }

  addPhoto(listingId: string, filePath: string): ListingPhoto {
    const id = randomUUID();
    const maxRow = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM photos WHERE listing_id = ?')
      .get(listingId) as { m: number };
    const sortOrder = maxRow.m + 1;
    this.db
      .prepare('INSERT INTO photos (id, listing_id, file_path, sort_order) VALUES (?, ?, ?, ?)')
      .run(id, listingId, filePath, sortOrder);
    this.touch(listingId);
    return { id, filePath, sortOrder };
  }

  getPhoto(photoId: string): (ListingPhoto & { listingId: string }) | null {
    const row = this.db.prepare('SELECT * FROM photos WHERE id = ?').get(photoId) as
      | PhotoRow
      | undefined;
    if (!row) return null;
    return { id: row.id, filePath: row.file_path, sortOrder: row.sort_order, listingId: row.listing_id };
  }

  removePhoto(photoId: string): void {
    this.db.prepare('DELETE FROM photos WHERE id = ?').run(photoId);
  }

  reorderPhotos(listingId: string, photoIdsInOrder: string[]): void {
    const stmt = this.db.prepare('UPDATE photos SET sort_order = ? WHERE id = ? AND listing_id = ?');
    photoIdsInOrder.forEach((photoId, index) => {
      stmt.run(index, photoId, listingId);
    });
    this.touch(listingId);
  }

  // --- Platform-posts ---

  postsFor(listingId: string): PlatformPost[] {
    const rows = this.db
      .prepare('SELECT * FROM platform_posts WHERE listing_id = ?')
      .all(listingId) as unknown as PostRow[];
    return rows.map(toPost);
  }

  getPost(listingId: string, platform: PlatformId): PlatformPost | null {
    const row = this.db
      .prepare('SELECT * FROM platform_posts WHERE listing_id = ? AND platform = ?')
      .get(listingId, platform) as PostRow | undefined;
    return row ? toPost(row) : null;
  }

  allPosts(): PlatformPost[] {
    const rows = this.db.prepare('SELECT * FROM platform_posts').all() as unknown as PostRow[];
    return rows.map(toPost);
  }

  ensurePost(listingId: string, platform: PlatformId): PlatformPost {
    const existing = this.getPost(listingId, platform);
    if (existing) return existing;
    this.db
      .prepare('INSERT INTO platform_posts (listing_id, platform) VALUES (?, ?)')
      .run(listingId, platform);
    return this.getPost(listingId, platform)!;
  }

  updatePost(
    listingId: string,
    platform: PlatformId,
    patch: Partial<Omit<PlatformPost, 'listingId' | 'platform'>>,
  ): PlatformPost {
    const current = this.ensurePost(listingId, platform);
    const next: PlatformPost = { ...current, ...patch };
    this.db
      .prepare(
        `UPDATE platform_posts SET
           status = ?, external_id = ?, url = ?, posted_at = ?, expires_at = ?,
           last_error = ?, overrides = ?, stats = ?, stats_updated_at = ?
         WHERE listing_id = ? AND platform = ?`,
      )
      .run(
        next.status,
        next.externalId,
        next.url,
        next.postedAt,
        next.expiresAt,
        next.lastError,
        JSON.stringify(next.overrides),
        JSON.stringify(next.stats),
        next.statsUpdatedAt,
        listingId,
        platform,
      );
    this.touch(listingId);
    return this.getPost(listingId, platform)!;
  }

  private touch(listingId: string): void {
    this.db
      .prepare('UPDATE listings SET updated_at = ? WHERE id = ?')
      .run(new Date().toISOString(), listingId);
  }
}

export function toInput(listing: Listing): ListingInput {
  return {
    title: listing.title,
    description: listing.description,
    priceDkk: listing.priceDkk,
    condition: listing.condition,
    brand: listing.brand,
    color: listing.color,
    size: listing.size,
    categoryPath: listing.categoryPath,
    tags: listing.tags,
    postalCode: listing.postalCode,
    city: listing.city,
    notes: listing.notes,
  };
}
