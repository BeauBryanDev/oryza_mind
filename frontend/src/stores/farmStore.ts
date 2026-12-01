import { create } from 'zustand';
import type { Collaborator, CycleSummary, Plot, ProductiveCycle } from '../types/farm';
import * as data from '../services/farmDataService';
import { OryzaApiError } from '../services/api';
import { useAuthStore } from './authStore';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';
export type DetailStatus = 'loading' | 'ready' | 'missing' | 'error';

interface FarmState {
  status: LoadStatus;
  error: string | null;
  plots: Plot[];
  cycles: CycleSummary[];
  collaborators: Collaborator[];
  // Full booklets, fetched only when a cycle page opens.
  details: Record<string, ProductiveCycle>;
  detailStatus: Record<string, DetailStatus>;
  load: () => Promise<void>;
  loadCycle: (id: string) => Promise<void>;
  reset: () => void;
}

const EMPTY = {
  status: 'idle' as LoadStatus,
  error: null,
  plots: [],
  cycles: [],
  collaborators: [],
  details: {},
  detailStatus: {},
};

const message = (err: unknown) =>
  err instanceof OryzaApiError ? err.message : 'No se pudieron cargar tus datos.';

// Bumped on reset, so a request still in flight at logout cannot write one
// farmer's records into the next session.
let generation = 0;

// In memory only, like the access token: farm records never reach localStorage.
export const useFarmStore = create<FarmState>()((set, get) => ({
  ...EMPTY,

  load: async () => {
    const gen = generation;
    set({ status: 'loading', error: null });
    try {
      const [plots, cycles, collaborators] = await Promise.all([
        data.listPlots(), data.listCycles(), data.listCollaborators(),
      ]);
      if (gen === generation) set({ status: 'ready', plots, cycles, collaborators });
    } catch (err) {
      if (gen === generation) set({ status: 'error', error: message(err) });
    }
  },

  loadCycle: async (id) => {
    const gen = generation;
    if (get().detailStatus[id] === 'loading') return;
    set((s) => ({ detailStatus: { ...s.detailStatus, [id]: 'loading' } }));
    try {
      const cycle = await data.getCycle(id);
      if (gen !== generation) return;
      set((s) => ({
        details: { ...s.details, [id]: cycle },
        detailStatus: { ...s.detailStatus, [id]: 'ready' },
      }));
    } catch (err) {
      if (gen !== generation) return;
      // Another farmer's cycle is a 404 too, so both read as "not found".
      const status: DetailStatus = err instanceof OryzaApiError && err.status === 404 ? 'missing' : 'error';
      set((s) => ({ detailStatus: { ...s.detailStatus, [id]: status } }));
    }
  },

  reset: () => {
    generation += 1;
    set({ ...EMPTY });
  },
}));

// Logout or a different farmer: drop everything held for the previous one.
useAuthStore.subscribe((s, prev) => {
  if (s.farmer?.id !== prev.farmer?.id) useFarmStore.getState().reset();
});
