import { useEffect, type ReactNode } from 'react';
import type { PlatformId } from '@shared/domain';
import { PLATFORMS } from '@shared/platforms';

export function PlatformChip({ id }: { id: PlatformId }): ReactNode {
  const meta = PLATFORMS[id];
  return (
    <span className="pchip">
      <span className="pdot" style={{ background: meta.accent }} />
      {meta.name}
    </span>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  footer?: ReactNode;
}): ReactNode {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className={`modal ${wide ? 'modal-lg' : ''}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 className="modal-title">{title}</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Luk">
            ✕
          </button>
        </div>
        {children}
        {footer && <div className="flex-between mt-24">{footer}</div>}
      </div>
    </div>
  );
}

export function Confirm({
  title,
  message,
  confirmLabel = 'Bekræft',
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}): ReactNode {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Annullér
          </button>
          <button
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="muted" style={{ margin: 0 }}>
        {message}
      </p>
    </Modal>
  );
}

export function Empty({ icon, title, sub }: { icon: string; title: string; sub?: string }): ReactNode {
  return (
    <div className="center-empty">
      <div style={{ fontSize: 42, marginBottom: 10 }}>{icon}</div>
      <div style={{ fontSize: 15, color: 'var(--text-dim)', fontWeight: 600 }}>{title}</div>
      {sub && <div style={{ marginTop: 6 }}>{sub}</div>}
    </div>
  );
}

export function Spinner(): ReactNode {
  return <span className="spinner" />;
}
