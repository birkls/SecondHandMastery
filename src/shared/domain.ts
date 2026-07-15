/**
 * Kanonisk domænemodel. Alt i appen kredser om `Listing` (platformsuafhængig)
 * og `PlatformPost` (én pr. platform en listing er/har været på).
 */

export type PlatformId = 'gulgratis' | 'vinted' | 'dba' | 'facebook';

export const PLATFORM_IDS: readonly PlatformId[] = ['gulgratis', 'vinted', 'dba', 'facebook'];

/** Kanonisk stand-skala; hver adapter mapper til platformens egne værdier. */
export type Condition =
  | 'new_with_tags'
  | 'new_without_tags'
  | 'very_good'
  | 'good'
  | 'fair';

export const CONDITION_LABELS: Record<Condition, string> = {
  new_with_tags: 'Ny med prismærke',
  new_without_tags: 'Ny uden prismærke',
  very_good: 'Rigtig god stand',
  good: 'God stand',
  fair: 'Slidt, men brugbar',
};

export type ListingLifecycle = 'draft' | 'active' | 'sold' | 'archived';

export interface ListingPhoto {
  id: string;
  /** Absolut sti til appens egen kopi af fotoet (userData/photos/...). */
  filePath: string;
  sortOrder: number;
}

export interface Listing {
  id: string;
  title: string;
  description: string;
  /** Pris i hele DKK. */
  priceDkk: number;
  condition: Condition;
  brand: string | null;
  color: string | null;
  size: string | null;
  /** Kanonisk kategoristi, fx "Tøj og mode > Herretøj > Jakker". */
  categoryPath: string | null;
  /** Kanoniske søgeord; bruges direkte som tags på platforme der har dem. */
  tags: string[];
  postalCode: string;
  city: string | null;
  photos: ListingPhoto[];
  status: ListingLifecycle;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  soldAt: string | null;
  soldOn: PlatformId | null;
}

/** Brugerinput ved oprettelse/redigering — resten er systemfelter. */
export type ListingInput = Omit<
  Listing,
  'id' | 'photos' | 'status' | 'createdAt' | 'updatedAt' | 'soldAt' | 'soldOn'
>;

export type PostStatus =
  | 'not_posted'
  | 'filling' // automation er i gang med at udfylde formularen
  | 'awaiting_user' // semi-auto: formular udfyldt, venter på brugerens publicér-klik
  | 'active'
  | 'expired'
  | 'removed'
  | 'sold'
  | 'error';

export interface PostStats {
  views: number | null;
  favorites: number | null;
  messages: number | null;
  comments: number | null;
}

export const EMPTY_STATS: PostStats = { views: null, favorites: null, messages: null, comments: null };

/** Platformspecifikke felt-overrides oven på den kanoniske listing. */
export interface PostOverrides {
  title?: string;
  description?: string;
  categoryPath?: string;
  tags?: string[];
  priceDkk?: number;
}

export interface PlatformPost {
  listingId: string;
  platform: PlatformId;
  status: PostStatus;
  externalId: string | null;
  url: string | null;
  postedAt: string | null;
  expiresAt: string | null;
  lastError: string | null;
  overrides: PostOverrides;
  stats: PostStats;
  statsUpdatedAt: string | null;
}

export interface ListingWithPosts {
  listing: Listing;
  posts: PlatformPost[];
}

/** Den effektive payload en adapter skal poste: kanonisk model + overrides fladet ud. */
export interface EffectivePost {
  title: string;
  description: string;
  priceDkk: number;
  condition: Condition;
  brand: string | null;
  color: string | null;
  size: string | null;
  categoryPath: string | null;
  tags: string[];
  postalCode: string;
  city: string | null;
  photoPaths: string[];
}

export function resolveEffectivePost(listing: Listing, overrides: PostOverrides): EffectivePost {
  return {
    title: overrides.title ?? listing.title,
    description: overrides.description ?? listing.description,
    priceDkk: overrides.priceDkk ?? listing.priceDkk,
    condition: listing.condition,
    brand: listing.brand,
    color: listing.color,
    size: listing.size,
    categoryPath: overrides.categoryPath ?? listing.categoryPath,
    tags: overrides.tags ?? listing.tags,
    postalCode: listing.postalCode,
    city: listing.city,
    photoPaths: [...listing.photos].sort((a, b) => a.sortOrder - b.sortOrder).map((p) => p.filePath),
  };
}

export interface ActivityEvent {
  id: number;
  ts: string;
  level: 'info' | 'warn' | 'error';
  source: string; // fx "gulgratis", "ai", "system"
  message: string;
}

export interface DashboardSummary {
  totalListings: number;
  activeListings: number;
  soldListings: number;
  draftListings: number;
  activePostsByPlatform: Record<PlatformId, number>;
  totals: { views: number; favorites: number; messages: number; comments: number };
  expiringSoon: Array<{ listingId: string; title: string; platform: PlatformId; expiresAt: string }>;
  staleActive: Array<{ listingId: string; title: string; daysActive: number }>;
}
