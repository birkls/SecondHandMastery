import { create } from 'zustand';
import type { ActivityEvent, DashboardSummary, ListingWithPosts } from '@shared/domain';
import type { AiStatus } from '@shared/ai';
import type { AppSettings, SessionInfo } from '@shared/settings';

export type Route = 'dashboard' | 'listings' | 'platforms' | 'settings';

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error' | 'warn';
  message: string;
}

interface AppState {
  route: Route;
  listings: ListingWithPosts[];
  dashboard: DashboardSummary | null;
  sessions: SessionInfo[];
  settings: AppSettings | null;
  aiStatus: AiStatus;
  activity: ActivityEvent[];
  toasts: Toast[];
  loading: boolean;

  setRoute: (route: Route) => void;
  refreshAll: () => Promise<void>;
  refreshListings: () => Promise<void>;
  refreshDashboard: () => Promise<void>;
  refreshSessions: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshAiStatus: () => Promise<void>;
  refreshActivity: () => Promise<void>;
  toast: (kind: Toast['kind'], message: string) => void;
  dismissToast: (id: number) => void;
}

let toastSeq = 0;

export const useStore = create<AppState>((set, get) => ({
  route: 'dashboard',
  listings: [],
  dashboard: null,
  sessions: [],
  settings: null,
  aiStatus: { configured: false, provider: null, model: null },
  activity: [],
  toasts: [],
  loading: true,

  setRoute: (route) => set({ route }),

  refreshAll: async () => {
    set({ loading: true });
    await Promise.all([
      get().refreshListings(),
      get().refreshDashboard(),
      get().refreshSessions(),
      get().refreshSettings(),
      get().refreshAiStatus(),
      get().refreshActivity(),
    ]);
    set({ loading: false });
  },

  refreshListings: async () => set({ listings: await window.api.invoke('listings:list') }),
  refreshDashboard: async () => set({ dashboard: await window.api.invoke('dashboard:summary') }),
  refreshSessions: async () => set({ sessions: await window.api.invoke('sessions:status') }),
  refreshSettings: async () => set({ settings: await window.api.invoke('settings:get') }),
  refreshAiStatus: async () => set({ aiStatus: await window.api.invoke('ai:status') }),
  refreshActivity: async () => set({ activity: await window.api.invoke('activity:recent', 40) }),

  toast: (kind, message) => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts, { id, kind, message }] }));
    setTimeout(() => get().dismissToast(id), kind === 'error' ? 8000 : 4500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

/** Kobler main→renderer events op mod store'et. Kaldes én gang ved opstart. */
export function wireEvents(): () => void {
  const store = useStore.getState;
  const unsub: Array<() => void> = [];

  unsub.push(
    window.api.on('evt:listings-changed', () => {
      store().refreshListings();
      store().refreshDashboard();
    }),
  );
  unsub.push(window.api.on('evt:sessions-changed', (sessions) => useStore.setState({ sessions })));
  unsub.push(
    window.api.on('evt:activity', (event) =>
      useStore.setState((s) => ({ activity: [event, ...s.activity].slice(0, 40) })),
    ),
  );
  unsub.push(
    window.api.on('evt:stats-refreshed', () => {
      store().refreshListings();
      store().refreshDashboard();
    }),
  );

  return () => unsub.forEach((u) => u());
}
