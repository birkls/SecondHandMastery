import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ListingInput, ListingWithPosts, PlatformId, PostOverrides } from '@shared/domain';
import type { ListingsRepo } from '../db/listings-repo';
import type { ActivityLog } from './activity-log';
import type { EventBroadcaster } from '../ipc/broadcaster';

const PHOTO_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

/**
 * Orkestrerer listing-CRUD og ejer foto-filerne: importerede fotos kopieres
 * ind i appens eget photo-bibliotek, så originalerne frit kan flyttes/slettes.
 */
export class ListingService {
  constructor(
    private readonly repo: ListingsRepo,
    private readonly photosDir: string,
    private readonly log: ActivityLog,
    private readonly broadcast: EventBroadcaster,
  ) {}

  list(): ListingWithPosts[] {
    return this.repo.list();
  }

  get(id: string): ListingWithPosts | null {
    return this.repo.get(id);
  }

  create(input: ListingInput): ListingWithPosts {
    const created = this.repo.create(input);
    this.log.info('listings', `Oprettede "${created.listing.title || 'Uden titel'}"`);
    this.changed(created.listing.id);
    return created;
  }

  update(id: string, patch: Partial<ListingInput>): ListingWithPosts {
    const updated = this.repo.update(id, patch);
    this.changed(id);
    return updated;
  }

  remove(id: string): void {
    const existing = this.repo.get(id);
    this.repo.remove(id);
    rmSync(join(this.photosDir, id), { recursive: true, force: true });
    if (existing) this.log.info('listings', `Slettede "${existing.listing.title}"`);
    this.changed(null);
  }

  markSold(id: string, soldOn: PlatformId | null): ListingWithPosts {
    const result = this.repo.setStatus(id, 'sold', soldOn);
    this.log.info('listings', `Markerede "${result.listing.title}" som solgt`);
    this.changed(id);
    return result;
  }

  archive(id: string): ListingWithPosts {
    const result = this.repo.setStatus(id, 'archived');
    this.changed(id);
    return result;
  }

  importPhotos(id: string, sourcePaths: string[]): ListingWithPosts {
    const listing = this.repo.get(id);
    if (!listing) throw new Error(`Listing ${id} findes ikke`);
    const dir = join(this.photosDir, id);
    mkdirSync(dir, { recursive: true });
    let imported = 0;
    for (const source of sourcePaths) {
      const ext = extname(source).toLowerCase();
      if (!PHOTO_EXTENSIONS.has(ext)) continue;
      const target = join(dir, `${randomUUID()}${ext}`);
      try {
        copyFileSync(source, target);
        this.repo.addPhoto(id, target);
        imported++;
      } catch (err) {
        this.log.warn('listings', `Kunne ikke importere ${basename(source)}: ${(err as Error).message}`);
      }
    }
    if (imported > 0) this.log.info('listings', `Importerede ${imported} foto(s)`);
    this.changed(id);
    return this.repo.get(id)!;
  }

  removePhoto(id: string, photoId: string): ListingWithPosts {
    const photo = this.repo.getPhoto(photoId);
    if (photo && photo.listingId === id) {
      this.repo.removePhoto(photoId);
      rmSync(photo.filePath, { force: true });
    }
    this.changed(id);
    return this.repo.get(id)!;
  }

  reorderPhotos(id: string, photoIdsInOrder: string[]): ListingWithPosts {
    this.repo.reorderPhotos(id, photoIdsInOrder);
    this.changed(id);
    return this.repo.get(id)!;
  }

  setOverrides(id: string, platform: PlatformId, overrides: PostOverrides): ListingWithPosts {
    this.repo.updatePost(id, platform, { overrides });
    this.changed(id);
    return this.repo.get(id)!;
  }

  private changed(listingId: string | null): void {
    this.broadcast('evt:listings-changed', { listingId });
  }
}
