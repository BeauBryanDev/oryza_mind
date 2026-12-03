import { create } from 'zustand';
import type { GrainResult } from '../types';

// Not persisted: the annotated image runs up to ~1 MB and localStorage is
// already near its limit with the leaf overlays. A refresh drops the result.
interface GrainsState {
  running: boolean;
  progress: number;
  result: GrainResult | null;
  error: string | null;
  setRunning: (v: boolean) => void;
  setProgress: (p: number) => void;
  setResult: (r: GrainResult | null) => void;
  setError: (e: string | null) => void;
}

export const useGrainsStore = create<GrainsState>()((set) => ({
  running: false,
  progress: 0,
  result: null,
  error: null,
  setRunning: (running) => set({ running }),
  setProgress: (progress) => set({ progress }),
  setResult: (result) => set({ result }),
  setError: (error) => set({ error }),
}));
