import { create } from 'zustand';
import { toSummary } from '../types/farm';
import type { Collaborator, CycleSummary, Diagnosis, Plot, ProductiveCycle } from '../types/farm';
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
  // Newest first, every cycle, as GET /diagnoses returns them.
  diagnoses: Diagnosis[];
  // Full booklets, fetched only when a cycle page opens.
  details: Record<string, ProductiveCycle>;
  detailStatus: Record<string, DetailStatus>;
  load: () => Promise<void>;
  loadCycle: (id: string) => Promise<void>;
  // Writes throw an OryzaApiError with a Spanish message for the form to show.
  // The server's response replaces local state: totals are never computed here.
  createPlot: (body: data.PlotInput) => Promise<Plot>;
  updatePlot: (id: string, body: Partial<data.PlotInput>) => Promise<Plot>;
  createCycle: (body: data.CycleInput) => Promise<ProductiveCycle>;
  saveSection: (id: string, section: string, body: unknown, version: number) => Promise<ProductiveCycle>;
  setClosed: (id: string, closed: boolean, version: number) => Promise<ProductiveCycle>;
  runPhoto: (cycleId: string, kind: data.PhotoKind, files: File[]) => Promise<data.PhotoRun>;
  reviewDiagnosis: (id: string, verdict: 'confirmed' | 'disputed', note: string | null) => Promise<Diagnosis>;
  reset: () => void;
}

const EMPTY = {
  status: 'idle' as LoadStatus,
  error: null,
  plots: [],
  cycles: [],
  collaborators: [],
  diagnoses: [],
  details: {},
  detailStatus: {},
};

const message = (err: unknown) =>
  err instanceof OryzaApiError ? err.message : 'No se pudieron cargar tus datos.';

// Newest season first, the order GET /cycles returns.
const bySeason = (a: CycleSummary, b: CycleSummary) =>
  b.info.year - a.info.year || b.info.semester.localeCompare(a.info.semester);

// Bumped on reset, so a request still in flight at logout cannot write one
// farmer's records into the next session.
let generation = 0;

// In memory only, like the access token: farm records never reach localStorage.
export const useFarmStore = create<FarmState>()((set, get) => {

  // One saved cycle refreshes both its booklet and its list row.
  const putCycle = (gen: number, cycle: ProductiveCycle) => {
    if (gen !== generation) return cycle;
    set((s) => ({
      details: { ...s.details, [cycle.id]: cycle },
      detailStatus: { ...s.detailStatus, [cycle.id]: 'ready' },
      cycles: [...s.cycles.filter((c) => c.id !== cycle.id), toSummary(cycle)].sort(bySeason),
    }));
    return cycle;
  };

  return {
    ...EMPTY,

    load: async () => {
      const gen = generation;
      set({ status: 'loading', error: null });
      try {
        const [plots, cycles, collaborators, diagnoses] = await Promise.all([
          data.listPlots(), data.listCycles(), data.listCollaborators(), data.listDiagnoses(),
        ]);
        if (gen === generation) set({ status: 'ready', plots, cycles, collaborators, diagnoses });
      } catch (err) {
        if (gen === generation) set({ status: 'error', error: message(err) });
      }
    },

    loadCycle: async (id) => {
      const gen = generation;
      if (get().detailStatus[id] === 'loading') return;
      set((s) => ({ detailStatus: { ...s.detailStatus, [id]: 'loading' } }));
      try {
        putCycle(gen, await data.getCycle(id));
      } catch (err) {
        if (gen !== generation) return;
        // Another farmer's cycle is a 404 too, so both read as "not found".
        const status: DetailStatus = err instanceof OryzaApiError && err.status === 404 ? 'missing' : 'error';
        set((s) => ({ detailStatus: { ...s.detailStatus, [id]: status } }));
      }
    },

    createPlot: async (body) => {
      const gen = generation;
      const plot = await data.createPlot(body);
      if (gen === generation) set((s) => ({ plots: [...s.plots, plot] }));
      return plot;
    },

    updatePlot: async (id, body) => {
      const gen = generation;
      const plot = await data.updatePlot(id, body);
      if (gen === generation) set((s) => ({ plots: s.plots.map((p) => (p.id === id ? plot : p)) }));
      return plot;
    },

    createCycle: async (body) => putCycle(generation, await data.createCycle(body)),

    saveSection: async (id, section, body, version) => {
      const gen = generation;
      return putCycle(gen, await data.saveSection(id, section, body, version));
    },

    setClosed: async (id, closed, version) => {
      const gen = generation;
      return putCycle(gen, await data.setClosed(id, closed, version));
    },

    runPhoto: async (cycleId, kind, files) => {
      const gen = generation;
      const run = await data.runPhoto(cycleId, kind, files);
      // The stored record is numbers the server derived; re-read rather than rebuild it here.
      if (run.diagnosisId) {
        try {
          const diagnoses = await data.listDiagnoses();
          if (gen === generation) set({ diagnoses });
        } catch {
          // The run itself succeeded; the list catches up on the next load.
        }
      }
      return run;
    },

    reviewDiagnosis: async (id, verdict, note) => {
      const gen = generation;
      const d = await data.reviewDiagnosis(id, verdict, note);
      if (gen === generation) set((s) => ({ diagnoses: s.diagnoses.map((x) => (x.id === id ? d : x)) }));
      return d;
    },

    reset: () => {
      generation += 1;
      set({ ...EMPTY });
    },
  };
});

// Logout or a different farmer: drop everything held for the previous one.
useAuthStore.subscribe((s, prev) => {
  if (s.farmer?.id !== prev.farmer?.id) useFarmStore.getState().reset();
});
