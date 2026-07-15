import type { PlatformId, PostStatus } from '@shared/domain';
import { PLATFORMS } from '@shared/platforms';

export function dkk(amount: number): string {
  return `${amount.toLocaleString('da-DK')} kr.`;
}

export function num(value: number | null | undefined): string {
  return value == null ? '–' : value.toLocaleString('da-DK');
}

export function relativeDate(iso: string | null): string {
  if (!iso) return '–';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '–';
  const diff = ts - Date.now();
  const days = Math.round(diff / 86_400_000);
  if (days === 0) return 'i dag';
  if (days === 1) return 'i morgen';
  if (days === -1) return 'i går';
  if (days > 0) return `om ${days} dage`;
  return `for ${Math.abs(days)} dage siden`;
}

export function shortDate(iso: string | null): string {
  if (!iso) return '–';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? '–'
    : d.toLocaleDateString('da-DK', { day: 'numeric', month: 'short' });
}

export function time(iso: string): string {
  return new Date(iso).toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' });
}

export function platformColor(id: PlatformId): string {
  return PLATFORMS[id].accent;
}

export const POST_STATUS_LABELS: Record<PostStatus, string> = {
  not_posted: 'Ikke slået op',
  filling: 'Udfylder…',
  awaiting_user: 'Afventer dig',
  active: 'Aktiv',
  expired: 'Udløbet',
  removed: 'Fjernet',
  sold: 'Solgt',
  error: 'Fejl',
};

export function postBadgeClass(status: PostStatus): string {
  switch (status) {
    case 'active':
      return 'badge-active';
    case 'sold':
      return 'badge-sold';
    case 'error':
      return 'badge-error';
    case 'awaiting_user':
    case 'filling':
      return 'badge-warn';
    default:
      return 'badge-draft';
  }
}

/**
 * URL til et lokalt foto via appens egen `shmphoto`-protokol. Renderer læser
 * aldrig disk direkte; main-processen serverer filen (og validerer stien).
 */
export function fileUrl(path: string): string {
  return `shmphoto://local/?p=${encodeURIComponent(path)}`;
}
