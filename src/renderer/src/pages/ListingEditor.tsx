import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  Condition,
  ListingInput,
  ListingWithPosts,
  PlatformId,
} from '@shared/domain';
import { CONDITION_LABELS } from '@shared/domain';
import type { RewriteStyle } from '@shared/ai';
import { REWRITE_STYLE_LABELS } from '@shared/ai';
import { useStore } from '../store';
import { fileUrl } from '../lib/format';
import { Modal, Spinner } from '../components/ui';
import { TagInput } from '../components/TagInput';
import { PlatformPanel } from './PlatformPanel';

const CONDITIONS = Object.keys(CONDITION_LABELS) as Condition[];

function toInput(l: ListingWithPosts['listing']): ListingInput {
  return {
    title: l.title,
    description: l.description,
    priceDkk: l.priceDkk,
    condition: l.condition,
    brand: l.brand,
    color: l.color,
    size: l.size,
    categoryPath: l.categoryPath,
    tags: l.tags,
    postalCode: l.postalCode,
    city: l.city,
    notes: l.notes,
  };
}

export function ListingEditor({
  listingId,
  onClose,
}: {
  listingId: string;
  onClose: () => void;
}): ReactNode {
  const aiStatus = useStore((s) => s.aiStatus);
  const toast = useStore((s) => s.toast);
  const [data, setData] = useState<ListingWithPosts | null>(null);
  const [form, setForm] = useState<ListingInput | null>(null);
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const dirtyRef = useRef(false);

  const reload = useCallback(async () => {
    const fresh = await window.api.invoke('listings:get', listingId);
    setData(fresh);
    if (fresh && !dirtyRef.current) setForm(toInput(fresh.listing));
  }, [listingId]);

  useEffect(() => {
    reload();
  }, [reload]);

  const patch = <K extends keyof ListingInput>(key: K, value: ListingInput[K]): void => {
    dirtyRef.current = true;
    setForm((f) => (f ? { ...f, [key]: value } : f));
  };

  const save = useCallback(async (): Promise<void> => {
    if (!form || !dirtyRef.current) return;
    await window.api.invoke('listings:update', listingId, form);
    dirtyRef.current = false;
  }, [form, listingId]);

  const close = async (): Promise<void> => {
    await save();
    onClose();
  };

  const addPhotos = async (): Promise<void> => {
    await save();
    const updated = await window.api.invoke('listings:addPhotos', listingId);
    setData(updated);
  };

  const removePhoto = async (photoId: string): Promise<void> => {
    const updated = await window.api.invoke('listings:removePhoto', listingId, photoId);
    setData(updated);
  };

  const draftFromPhotos = async (): Promise<void> => {
    await save();
    setAiBusy('draft');
    try {
      const draft = await window.api.invoke('ai:draftFromPhotos', listingId, form?.notes ?? null);
      setForm((f) =>
        f
          ? {
              ...f,
              title: draft.title,
              description: draft.description,
              categoryPath: draft.categoryPath,
              condition: draft.condition,
              priceDkk: draft.suggestedPriceDkk,
              brand: draft.brand,
              color: draft.color,
              size: draft.size,
              tags: draft.tags,
            }
          : f,
      );
      dirtyRef.current = true;
      toast('success', `AI-udkast klar — foreslået pris ${draft.suggestedPriceDkk} kr. (${draft.priceReasoning})`);
    } catch (err) {
      toast('error', `AI fejlede: ${(err as Error).message}`);
    } finally {
      setAiBusy(null);
    }
  };

  const rewrite = async (field: 'title' | 'description', style: RewriteStyle): Promise<void> => {
    if (!form) return;
    setAiBusy(`rewrite-${field}`);
    try {
      const context = `${form.title} — ${form.description}`.slice(0, 500);
      const result = await window.api.invoke('ai:rewrite', field, form[field], style, context);
      patch(field, result);
      toast('success', `${field === 'title' ? 'Titel' : 'Beskrivelse'} omskrevet`);
    } catch (err) {
      toast('error', `AI fejlede: ${(err as Error).message}`);
    } finally {
      setAiBusy(null);
    }
  };

  if (!data || !form) {
    return (
      <Modal title="Indlæser…" onClose={onClose} wide>
        <div className="center-empty">
          <Spinner />
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title={form.title || 'Ny annonce'}
      onClose={close}
      wide
      footer={
        <>
          <span className="faint" style={{ fontSize: 12 }}>
            Ændringer gemmes automatisk
          </span>
          <button className="btn btn-primary" onClick={close}>
            Færdig
          </button>
        </>
      }
    >
      <div className="grid grid-2" style={{ gap: 22, alignItems: 'start' }}>
        {/* venstre: detaljer */}
        <div>
          <PhotoStrip photos={data.listing.photos} onAdd={addPhotos} onRemove={removePhoto} />

          {aiStatus.configured && (
            <button
              className="btn btn-primary mt-16"
              style={{ width: '100%' }}
              onClick={draftFromPhotos}
              disabled={aiBusy !== null || data.listing.photos.length === 0}
            >
              {aiBusy === 'draft' ? <Spinner /> : '✨'} Lav udkast fra fotos med AI
            </button>
          )}

          <div className="divider" />

          <div className="field">
            <label>Titel</label>
            <input value={form.title} onChange={(e) => patch('title', e.target.value)} placeholder="fx Fjällräven Kånken rygsæk, grå" />
            {aiStatus.configured && (
              <AiActions busy={aiBusy === 'rewrite-title'} onPick={(style) => rewrite('title', style)} />
            )}
          </div>

          <div className="field">
            <label>Beskrivelse</label>
            <textarea
              value={form.description}
              onChange={(e) => patch('description', e.target.value)}
              placeholder="Beskriv varen: stand, mål, mærke, hvorfor køberen skal slå til…"
              style={{ minHeight: 130 }}
            />
            {aiStatus.configured && (
              <AiActions busy={aiBusy === 'rewrite-description'} onPick={(style) => rewrite('description', style)} />
            )}
          </div>

          <div className="row">
            <div className="field">
              <label>Pris (kr.)</label>
              <input
                type="number"
                min={0}
                value={form.priceDkk || ''}
                onChange={(e) => patch('priceDkk', Number(e.target.value) || 0)}
              />
            </div>
            <div className="field">
              <label>Stand</label>
              <select value={form.condition} onChange={(e) => patch('condition', e.target.value as Condition)}>
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {CONDITION_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="row">
            <div className="field">
              <label>Mærke</label>
              <input value={form.brand ?? ''} onChange={(e) => patch('brand', e.target.value || null)} />
            </div>
            <div className="field">
              <label>Farve</label>
              <input value={form.color ?? ''} onChange={(e) => patch('color', e.target.value || null)} />
            </div>
            <div className="field">
              <label>Størrelse</label>
              <input value={form.size ?? ''} onChange={(e) => patch('size', e.target.value || null)} />
            </div>
          </div>

          <div className="field">
            <label>Kategori</label>
            <input
              value={form.categoryPath ?? ''}
              onChange={(e) => patch('categoryPath', e.target.value || null)}
              placeholder="fx Tøj og mode > Herretøj > Jakker"
            />
          </div>

          <div className="field">
            <label>Søgeord / tags</label>
            <TagInput tags={form.tags} onChange={(tags) => patch('tags', tags)} />
            <div className="hint">Bruges direkte som tags på Facebook Marketplace; hjælper AI på øvrige platforme.</div>
          </div>

          <div className="row">
            <div className="field">
              <label>Postnummer</label>
              <input value={form.postalCode} onChange={(e) => patch('postalCode', e.target.value)} />
            </div>
            <div className="field">
              <label>By</label>
              <input value={form.city ?? ''} onChange={(e) => patch('city', e.target.value || null)} />
            </div>
          </div>

          <div className="field">
            <label>Interne noter (bruges også som stikord til AI)</label>
            <textarea
              value={form.notes ?? ''}
              onChange={(e) => patch('notes', e.target.value || null)}
              placeholder="fx: Kvittering haves, købt 2023, nypris 900 kr."
              style={{ minHeight: 60 }}
            />
          </div>
        </div>

        {/* højre: platforme */}
        <PlatformPanel data={data} onBeforeAction={save} onChanged={reload} />
      </div>
    </Modal>
  );
}

function PhotoStrip({
  photos,
  onAdd,
  onRemove,
}: {
  photos: ListingWithPosts['listing']['photos'];
  onAdd: () => void;
  onRemove: (id: string) => void;
}): ReactNode {
  return (
    <div>
      <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-dim)' }}>Fotos</label>
      <div className="flex gap-8 mt-8" style={{ flexWrap: 'wrap' }}>
        {photos.map((p, i) => (
          <div key={p.id} style={{ position: 'relative' }}>
            <img
              className="thumb"
              style={{ width: 72, height: 72, border: i === 0 ? '2px solid var(--accent)' : undefined }}
              src={fileUrl(p.filePath)}
              alt=""
            />
            <button
              onClick={() => onRemove(p.id)}
              title="Fjern"
              style={{
                position: 'absolute',
                top: -6,
                right: -6,
                width: 20,
                height: 20,
                borderRadius: '50%',
                border: 'none',
                background: 'var(--danger)',
                color: '#fff',
                fontSize: 11,
                lineHeight: 1,
              }}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          className="thumb thumb-empty"
          onClick={onAdd}
          style={{ width: 72, height: 72, border: '1px dashed var(--border-strong)', background: 'var(--bg-elev-2)' }}
          title="Tilføj fotos"
        >
          +
        </button>
      </div>
      {photos.length > 0 && <div className="hint">Første foto (blå kant) bruges som cover.</div>}
    </div>
  );
}

function AiActions({ busy, onPick }: { busy: boolean; onPick: (style: RewriteStyle) => void }): ReactNode {
  return (
    <div className="flex gap-8 mt-8" style={{ flexWrap: 'wrap' }}>
      {busy ? (
        <span className="faint" style={{ fontSize: 12 }}>
          <Spinner /> AI arbejder…
        </span>
      ) : (
        (Object.keys(REWRITE_STYLE_LABELS) as RewriteStyle[]).map((style) => (
          <button key={style} className="btn btn-sm btn-ghost" style={{ fontSize: 11.5 }} onClick={() => onPick(style)}>
            ✨ {REWRITE_STYLE_LABELS[style]}
          </button>
        ))
      )}
    </div>
  );
}
