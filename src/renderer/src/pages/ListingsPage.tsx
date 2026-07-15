import { useMemo, useState, type ReactNode } from 'react';
import type { ListingLifecycle, ListingWithPosts, PlatformId } from '@shared/domain';
import { PLATFORM_IDS } from '@shared/domain';
import { PLATFORMS } from '@shared/platforms';
import { useStore } from '../store';
import { dkk, fileUrl, POST_STATUS_LABELS, postBadgeClass, relativeDate } from '../lib/format';
import { Empty, Confirm } from '../components/ui';
import { ListingEditor } from './ListingEditor';

type Filter = 'all' | ListingLifecycle;

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'Alle' },
  { id: 'draft', label: 'Kladder' },
  { id: 'active', label: 'Aktive' },
  { id: 'sold', label: 'Solgt' },
  { id: 'archived', label: 'Arkiv' },
];

export function ListingsPage(): ReactNode {
  const listings = useStore((s) => s.listings);
  const settings = useStore((s) => s.settings);
  const toast = useStore((s) => s.toast);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [editorId, setEditorId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return listings.filter((l) => {
      if (filter !== 'all' && l.listing.status !== filter) return false;
      if (q && !l.listing.title.toLowerCase().includes(q) && !(l.listing.brand ?? '').toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [listings, filter, query]);

  const createNew = async (): Promise<void> => {
    setCreating(true);
    try {
      const created = await window.api.invoke('listings:create', {
        title: '',
        description: '',
        priceDkk: 0,
        condition: 'good',
        brand: null,
        color: null,
        size: null,
        categoryPath: null,
        tags: [],
        postalCode: settings?.defaults.postalCode ?? '',
        city: settings?.defaults.city ?? null,
        notes: null,
      });
      setEditorId(created.listing.id);
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Annoncer</h1>
          <p className="page-sub">Opret én gang, slå op alle steder</p>
        </div>
        <button className="btn btn-primary" onClick={createNew} disabled={creating}>
          + Ny annonce
        </button>
      </div>

      <div className="flex-between" style={{ marginBottom: 16, gap: 12 }}>
        <div className="flex gap-8">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              className={`btn btn-sm ${filter === f.id ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <input
          style={{ maxWidth: 260 }}
          placeholder="Søg titel eller mærke…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {filtered.length === 0 ? (
        <Empty
          icon="▤"
          title={listings.length === 0 ? 'Ingen annoncer endnu' : 'Ingen match'}
          sub={listings.length === 0 ? 'Klik "Ny annonce" for at komme i gang.' : 'Prøv et andet filter eller søgeord.'}
        />
      ) : (
        <div className="grid" style={{ gap: 10 }}>
          {filtered.map((item) => (
            <ListingRow
              key={item.listing.id}
              item={item}
              onOpen={() => setEditorId(item.listing.id)}
              onDelete={() => setConfirmDelete(item.listing.id)}
              onSold={async () => {
                await window.api.invoke('listings:markSold', item.listing.id, null);
                toast('success', 'Markeret som solgt — husk at afmelde på platformene');
              }}
            />
          ))}
        </div>
      )}

      {editorId && <ListingEditor listingId={editorId} onClose={() => setEditorId(null)} />}
      {confirmDelete && (
        <Confirm
          title="Slet annonce?"
          message="Annoncen og dens fotos slettes lokalt. Eventuelle opslag på platformene fjernes IKKE automatisk."
          confirmLabel="Slet"
          danger
          onConfirm={async () => {
            await window.api.invoke('listings:delete', confirmDelete);
            toast('info', 'Annonce slettet');
          }}
          onClose={() => setConfirmDelete(null)}
        />
      )}
    </>
  );
}

function ListingRow({
  item,
  onOpen,
  onDelete,
  onSold,
}: {
  item: ListingWithPosts;
  onOpen: () => void;
  onDelete: () => void;
  onSold: () => void;
}): ReactNode {
  const { listing, posts } = item;
  const cover = listing.photos[0];
  const postByPlatform = new Map(posts.map((p) => [p.platform, p]));

  return (
    <div className="list-row">
      {cover ? (
        <img className="thumb" src={fileUrl(cover.filePath)} alt="" />
      ) : (
        <div className="thumb thumb-empty">▤</div>
      )}

      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="flex gap-8" style={{ alignItems: 'center' }}>
          <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {listing.title || <span className="faint">Uden titel</span>}
          </strong>
          <span className={`badge ${statusBadge(listing.status)}`}>{lifecycleLabel(listing.status)}</span>
        </div>
        <div className="flex gap-8 mt-8" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <strong style={{ color: 'var(--text)' }}>{dkk(listing.priceDkk)}</strong>
          {PLATFORM_IDS.map((id) => {
            const post = postByPlatform.get(id);
            const active = post && post.status !== 'not_posted';
            return (
              <span
                key={id}
                title={`${PLATFORMS[id].name}: ${post ? POST_STATUS_LABELS[post.status] : 'ikke slået op'}`}
                className="pchip"
                style={{ opacity: active ? 1 : 0.4 }}
              >
                <span className="pdot" style={{ background: PLATFORMS[id].accent }} />
                {post && post.status !== 'not_posted' ? (
                  <span className={`badge ${postBadgeClass(post.status)}`} style={{ padding: '0 6px' }}>
                    {POST_STATUS_LABELS[post.status]}
                  </span>
                ) : (
                  PLATFORMS[id].name
                )}
              </span>
            );
          })}
        </div>
      </div>

      <ExpiryHint posts={posts} />

      <div className="flex gap-8">
        {listing.status !== 'sold' && (
          <button className="btn btn-sm btn-ghost" onClick={onSold} title="Markér som solgt">
            ✓ Solgt
          </button>
        )}
        <button className="btn btn-sm" onClick={onOpen}>
          Redigér
        </button>
        <button className="btn btn-sm btn-danger btn-icon" onClick={onDelete} title="Slet">
          🗑
        </button>
      </div>
    </div>
  );
}

function ExpiryHint({ posts }: { posts: ListingWithPosts['posts'] }): ReactNode {
  const soonest = posts
    .filter((p) => p.status === 'active' && p.expiresAt)
    .map((p) => p.expiresAt!)
    .sort()[0];
  if (!soonest) return null;
  return (
    <span className="faint" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
      udløber {relativeDate(soonest)}
    </span>
  );
}

function statusBadge(status: ListingLifecycle): string {
  return status === 'active'
    ? 'badge-active'
    : status === 'sold'
      ? 'badge-sold'
      : status === 'archived'
        ? 'badge-draft'
        : 'badge-draft';
}

function lifecycleLabel(status: ListingLifecycle): string {
  return { draft: 'Kladde', active: 'Aktiv', sold: 'Solgt', archived: 'Arkiveret' }[status];
}
