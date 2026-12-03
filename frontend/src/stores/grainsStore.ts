import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { GrainResult, GrainSummary } from '../types';

interface GrainsState {
  running: boolean;
  progress: number;
  result: GrainResult | null;
  // Numbers only, sent with every chat turn so the agent knows the counts.
  summary: GrainSummary | null;
  error: string | null;
  setRunning: (v: boolean) => void;
  setProgress: (p: number) => void;
  setResult: (r: GrainResult | null) => void;
  setError: (e: string | null) => void;
}

const toSummary = (r: GrainResult): GrainSummary => ({
  totalGrains: r.totalGrains,
  saturated: r.saturated,
  maxDetections: r.maxDetections,
  classes: r.classes,
});

// Only the summary is persisted: the annotated image runs up to ~1 MB and
// localStorage is already near its limit with the leaf overlays. A refresh
// drops the photo view, but the agent keeps the counts, as with `analysis`.
export const useGrainsStore = create<GrainsState>()(
  persist(
    (set) => ({
      running: false,
      progress: 0,
      result: null,
      summary: null,
      error: null,
      setRunning: (running) => set({ running }),
      setProgress: (progress) => set({ progress }),
      // A new run starts with setResult(null): the old summary stays until a
      // new result replaces it, so a failed check keeps the previous counts.
      setResult: (result) => set(result ? { result, summary: toSummary(result) } : { result }),
      setError: (error) => set({ error }),
    }),
    {
      name: 'oryza-grains',
      storage: createJSONStorage(() => localStorage),
      version: 1,
      partialize: (state) => ({ summary: state.summary }),
    }
  )
);
