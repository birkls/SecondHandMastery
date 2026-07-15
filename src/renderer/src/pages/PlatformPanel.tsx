import { useEffect, useState, type ReactNode } from 'react';
import type { ListingWithPosts, PlatformId, PlatformPost } from '@shared/domain';
import { PLATFORM_IDS } from '@shared/domain';
import { PLATFORMS } from '@shared/platforms';
import { useStore } from '../store';
import { num, POST_STATUS_LABELS, postBadgeClass, relativeDate } from '../lib/format';
import { Confirm, Spinner } from '../components/ui';

interface Busy {
  platform: PlatformId;
  action: 'publish' | 'optimize' | 'delist' | 'bump';
}

/**
 * Højre side af editoren: én sektion pr. platform med status, stats,
 * publicering og quick-actions. Live publish-progress vises pr. platform.
 */
export function PlatformPanel({
  data,
  onBeforeAction,
  onChanged,
}: {
  data: ListingWithPosts;
  onBeforeAction: () => Promise<void>;
  onChanged: () => Promise<void>;
}): ReactNode {
  const aiStatus = useStore((s) => s.aiStatus);
  const sessions = useStore((s) => s.sessions);
  const settings = useStore((s) => s.settings);
  const toast = useStore((s) => s.toast);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [progress, setProgress] = useState<Partial<Record<PlatformId, string>>>({});
  const [selected, setSelected] = useState<Set<PlatformId>>(new Set());
  const [confirmDelist, setConfirmDelist] = useState<PlatformId | null>(null);

  const listingId = data.listing.id;
  const postBy = new Map(data.posts.map((p) => [p.platform, p]));

  useEffect(() => {
    return window.api.on('evt:publish-progress', (e) => {
      if (e.listingId !== listingId) return;
      setProgress((prev) => ({ ...prev, [e.platform]: e.message }));
    });
  }, [listingId]);

  const run = async (b: Busy, fn: () => Promise<void>): Promise<void> => {
    setBusy(b);
    try {
      await onBeforeAction();
      await fn();
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setBusy(null);
      setProgress((prev) => ({ ...prev, [b.platform]: undefined }));
      await onChanged();
    }
  };

  const publishOne = (platform: PlatformId): Promise<void> =>
    run({ platform, action: 'publish' }, async () => {
      const [outcome] = await window.api.invoke('posts:publish', { listingId, platforms: [platform] });
      reportOutcome(platform, outcome?.status, outcome?.message, toast);
    });

  const publishSelected = async (): Promise<void> => {
    const targets = PLATFORM_IDS.filter((id) => selected.has(id));
    if (targets.length === 0) return;
    await onBeforeAction();
    for (const platform of targets) {
      setBusy({ platform, action: 'publish' });
      try {
        const [outcome] = await window.api.invoke('posts:publish', { listingId, platforms: [platform] });
        reportOutcome(platform, outcome?.status, outcome?.message, toast);
      } catch (err) {
        toast('error', `${PLATFORMS[platform].name}: ${(err as Error).message}`);
      }
    }
    setBusy(null);
    setProgress({});
    setSelected(new Set());
    await onChanged();
  };

  const optimize = (platform: PlatformId): Promise<void> =>
    run({ platform, action: 'optimize' }, async () => {
      const result = await window.api.invoke('ai:optimizeForPlatform', listingId, platform);
      await window.api.invoke('listings:setOverrides', listingId, platform, result.overrides);
      toast('success', `${PLATFORMS[platform].name}-optimering gemt: ${result.reasoning}`);
    });

  const notPosted = (post: PlatformPost | undefined): boolean =>
    !post || post.status === 'not_posted' || post.status === 'removed' || post.status === 'expired' || post.status === 'error';

  const selectable = PLATFORM_IDS.filter((id) => notPosted(postBy.get(id)));

  return (
    <div>
      <div className="flex-between" style={{ marginBottom: 12 }}>
        <h3 className="card-title" style={{ margin: 0 }}>
          Platforme
        </h3>
        {selectable.length > 1 && (
          <div className="flex gap-8">
            <button
              className="btn btn-sm btn-ghost"
              onClick={() =>
                setSelected((s) => (s.size === selectable.length ? new Set() : new Set(selectable)))
              }
            >
              {selected.size === selectable.length ? 'Fravælg alle' : 'Vælg alle'}
            </button>
            <button
              className="btn btn-sm btn-primary"
              disabled={selected.size === 0 || busy !== null}
              onClick={publishSelected}
            >
              Slå op på {selected.size || '…'} valgte
            </button>
          </div>
        )}
      </div>

      <div className="grid" style={{ gap: 10 }}>
        {PLATFORM_IDS.map((platform) => {
          const meta = PLATFORMS[platform];
          const post = postBy.get(platform);
          const session = sessions.find((s) => s.platform === platform);
          const mode = settings?.automation.modeByPlatform[platform] ?? 'semi';
          const isBusy = busy?.platform === platform;
          const canPost = notPosted(post);
          const hasOverrides = post && Object.keys(post.overrides).length > 0;

          return (
            <div key={platform} className="card" style={{ padding: 14, borderLeft: `3px solid ${meta.accent}` }}>
              <div className="flex-between">
                <div className="flex gap-8" style={{ alignItems: 'center' }}>
                  {canPost && selectable.includes(platform) && (
                    <input
                      type="checkbox"
                      style={{ width: 16, height: 16 }}
                      checked={selected.has(platform)}
                      onChange={(e) => {
                        setSelected((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(platform);
                          else next.delete(platform);
                          return next;
                        });
                      }}
                    />
                  )}
                  <strong>{meta.name}</strong>
                  <span className={`badge ${postBadgeClass(post?.status ?? 'not_posted')}`}>
                    {POST_STATUS_LABELS[post?.status ?? 'not_posted']}
                  </span>
                  {hasOverrides && (
                    <span className="badge badge-sold" title="Platform-specifikke AI-overrides er gemt">
                      ✨ optimeret
                    </span>
                  )}
                </div>
                <span className="faint" style={{ fontSize: 11 }}>
                  {platform === 'facebook' ? 'manuelt publicér-klik' : mode === 'semi' ? 'semi-auto' : 'fuld auto'}
                </span>
              </div>

              {/* stats-linje */}
              {post && post.status !== 'not_posted' && (
                <div className="flex gap-12 mt-8" style={{ fontSize: 12.5, color: 'var(--text-dim)' }}>
                  <span>👁 {num(post.stats.views)}</span>
                  <span>♡ {num(post.stats.favorites)}</span>
                  <span>✉ {num(post.stats.messages)}</span>
                  {post.expiresAt && post.status === 'active' && (
                    <span className={Date.parse(post.expiresAt) - Date.now() < 7 * 86_400_000 ? 'badge badge-warn' : ''}>
                      udløber {relativeDate(post.expiresAt)}
                    </span>
                  )}
                  {post.url && (
                    <button
                      className="btn btn-sm btn-ghost"
                      style={{ padding: '0 6px', fontSize: 12 }}
                      onClick={() => window.api.invoke('app:openExternal', post.url!)}
                    >
                      Åbn ↗
                    </button>
                  )}
                </div>
              )}

              {post?.lastError && (
                <div className="mt-8" style={{ fontSize: 12, color: 'var(--danger)' }}>
                  {post.lastError}
                </div>
              )}

              {isBusy && progress[platform] && (
                <div className="mt-8 flex gap-8" style={{ fontSize: 12, color: 'var(--accent)', alignItems: 'center' }}>
                  <Spinner /> {progress[platform]}
                </div>
              )}

              <div className="flex gap-8 mt-8" style={{ flexWrap: 'wrap' }}>
                {canPost ? (
                  <>
                    <button
                      className="btn btn-sm btn-primary"
                      disabled={busy !== null || session?.state !== 'logged_in'}
                      title={session?.state !== 'logged_in' ? 'Log ind under Platforme først' : undefined}
                      onClick={() => publishOne(platform)}
                    >
                      {isBusy && busy.action === 'publish' ? <Spinner /> : '▶'} Slå op
                    </button>
                    {aiStatus.configured && (
                      <button
                        className="btn btn-sm"
                        disabled={busy !== null}
                        onClick={() => optimize(platform)}
                        title="AI tilpasser titel/beskrivelse/tags til denne platform"
                      >
                        {isBusy && busy.action === 'optimize' ? <Spinner /> : '✨'} Optimér
                      </button>
                    )}
                    <button
                      className="btn btn-sm btn-ghost"
                      disabled={busy !== null}
                      onClick={async () => {
                        const url = window.prompt(`Indsæt link til opslaget på ${meta.name} (valgfrit):`);
                        await window.api.invoke('posts:markPostedManually', listingId, platform, url || null);
                        await onChanged();
                        toast('info', `Markeret som slået op på ${meta.name}`);
                      }}
                      title="Hvis du selv har slået den op udenom appen"
                    >
                      Allerede slået op
                    </button>
                  </>
                ) : post?.status === 'awaiting_user' ? (
                  <>
                    <span className="faint" style={{ fontSize: 12, alignSelf: 'center' }}>
                      Formularen står klar i browservinduet — tryk selv publicér.
                    </span>
                    <button
                      className="btn btn-sm"
                      onClick={async () => {
                        await window.api.invoke('posts:markPostedManually', listingId, platform, post.url);
                        await onChanged();
                      }}
                    >
                      ✓ Jeg har publiceret
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="btn btn-sm"
                      disabled={busy !== null || session?.state !== 'logged_in' || post?.status === 'sold'}
                      onClick={() =>
                        run({ platform, action: 'bump' }, async () => {
                          const outcome = await window.api.invoke('posts:bump', listingId, platform);
                          reportOutcome(platform, outcome.status, outcome.message, toast);
                        })
                      }
                      title="Afmeld + genindryk så annoncen ryger til toppen"
                    >
                      {isBusy && busy.action === 'bump' ? <Spinner /> : '↟'} Bump
                    </button>
                    <button
                      className="btn btn-sm btn-danger"
                      disabled={busy !== null || session?.state !== 'logged_in'}
                      onClick={() => setConfirmDelist(platform)}
                    >
                      {isBusy && busy.action === 'delist' ? <Spinner /> : '✕'} Afmeld
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {confirmDelist && (
        <Confirm
          title={`Afmeld på ${PLATFORMS[confirmDelist].name}?`}
          message="Annoncen fjernes fra platformen via browseren. Handlingen kan kræve at du bekræfter i browservinduet."
          confirmLabel="Afmeld"
          danger
          onConfirm={() => {
            const platform = confirmDelist;
            run({ platform, action: 'delist' }, async () => {
              await window.api.invoke('posts:delist', listingId, platform);
              toast('success', `Afmeldt på ${PLATFORMS[platform].name}`);
            });
          }}
          onClose={() => setConfirmDelist(null)}
        />
      )}
    </div>
  );
}

function reportOutcome(
  platform: PlatformId,
  status: 'published' | 'awaiting_user' | 'error' | undefined,
  message: string | null | undefined,
  toast: (kind: 'info' | 'success' | 'error' | 'warn', msg: string) => void,
): void {
  const name = PLATFORMS[platform].name;
  if (status === 'published') toast('success', `Publiceret på ${name} 🎉`);
  else if (status === 'awaiting_user') toast('warn', `${name}: ${message ?? 'formularen er klar — tryk selv publicér i browseren'}`);
  else toast('error', `${name}: ${message ?? 'ukendt fejl'}`);
}
