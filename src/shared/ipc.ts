/**
 * Typet IPC-kontrakt mellem main og renderer.
 *
 * `IpcSchema` er den ene sandhedskilde: main registrerer handlers mod den,
 * preload genererer bridge-API'et fra den, og renderer får fuld typesikkerhed.
 */
import type {
  ActivityEvent,
  DashboardSummary,
  ListingInput,
  ListingWithPosts,
  PlatformId,
  PlatformPost,
  PostOverrides,
} from './domain';
import type { AiListingDraft, AiPlatformOptimization, AiStatus, RewriteStyle } from './ai';
import type { AiProviderId, AppSettings, SessionInfo } from './settings';

export interface PublishRequest {
  listingId: string;
  platforms: PlatformId[];
}

export interface PublishOutcome {
  platform: PlatformId;
  status: 'published' | 'awaiting_user' | 'error';
  url: string | null;
  message: string | null;
}

/** Kanal → [argumenter, resultat]. */
export interface IpcSchema {
  'listings:list': { args: []; result: ListingWithPosts[] };
  'listings:get': { args: [id: string]; result: ListingWithPosts | null };
  'listings:create': { args: [input: ListingInput]; result: ListingWithPosts };
  'listings:update': { args: [id: string, input: Partial<ListingInput>]; result: ListingWithPosts };
  'listings:delete': { args: [id: string]; result: void };
  'listings:markSold': { args: [id: string, soldOn: PlatformId | null]; result: ListingWithPosts };
  'listings:archive': { args: [id: string]; result: ListingWithPosts };
  'listings:addPhotos': { args: [id: string]; result: ListingWithPosts }; // åbner fil-dialog i main
  'listings:removePhoto': { args: [id: string, photoId: string]; result: ListingWithPosts };
  'listings:reorderPhotos': { args: [id: string, photoIdsInOrder: string[]]; result: ListingWithPosts };
  'listings:setOverrides': {
    args: [id: string, platform: PlatformId, overrides: PostOverrides];
    result: ListingWithPosts;
  };

  'posts:publish': { args: [req: PublishRequest]; result: PublishOutcome[] };
  'posts:delist': { args: [listingId: string, platform: PlatformId]; result: PlatformPost };
  'posts:bump': { args: [listingId: string, platform: PlatformId]; result: PublishOutcome };
  'posts:markPostedManually': {
    args: [listingId: string, platform: PlatformId, url: string | null];
    result: PlatformPost;
  };
  'posts:refreshStats': { args: [platform: PlatformId | null]; result: void };

  'sessions:status': { args: []; result: SessionInfo[] };
  'sessions:login': { args: [platform: PlatformId]; result: SessionInfo };
  'sessions:logout': { args: [platform: PlatformId]; result: SessionInfo };
  'sessions:check': { args: [platform: PlatformId]; result: SessionInfo };

  'ai:status': { args: []; result: AiStatus };
  'ai:draftFromPhotos': { args: [listingId: string, userHints: string | null]; result: AiListingDraft };
  'ai:optimizeForPlatform': {
    args: [listingId: string, platform: PlatformId];
    result: AiPlatformOptimization;
  };
  'ai:rewrite': {
    args: [field: 'title' | 'description', text: string, style: RewriteStyle, context: string | null];
    result: string;
  };
  'ai:testKey': { args: [provider: AiProviderId]; result: { ok: boolean; message: string } };

  'settings:get': { args: []; result: AppSettings };
  'settings:update': { args: [patch: DeepPartial<AppSettings>]; result: AppSettings };
  'settings:setApiKey': { args: [provider: AiProviderId, key: string]; result: AppSettings };
  'settings:clearApiKey': { args: [provider: AiProviderId]; result: AppSettings };

  'dashboard:summary': { args: []; result: DashboardSummary };
  'activity:recent': { args: [limit: number]; result: ActivityEvent[] };

  'app:openExternal': { args: [url: string]; result: void };
  'app:version': { args: []; result: string };
}

export type IpcChannel = keyof IpcSchema;

/** Events pushet fra main → renderer. */
export interface IpcEvents {
  'evt:activity': ActivityEvent;
  'evt:listings-changed': { listingId: string | null };
  'evt:sessions-changed': SessionInfo[];
  'evt:publish-progress': {
    listingId: string;
    platform: PlatformId;
    step: string;
    message: string;
  };
  'evt:stats-refreshed': { platform: PlatformId };
}

export type IpcEventChannel = keyof IpcEvents;

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends Record<string, unknown> ? DeepPartial<T[K]> : T[K];
};

/** Det API preload eksponerer på window.api. */
export type RendererApi = {
  invoke<C extends IpcChannel>(
    channel: C,
    ...args: IpcSchema[C]['args']
  ): Promise<IpcSchema[C]['result']>;
  on<C extends IpcEventChannel>(channel: C, listener: (payload: IpcEvents[C]) => void): () => void;
};
