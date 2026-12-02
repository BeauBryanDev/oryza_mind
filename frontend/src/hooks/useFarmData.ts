import { useEffect, useState } from 'react';
import { getBenchmark } from '../services/farmDataService';
import { OryzaApiError } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { useFarmStore, type DetailStatus } from '../stores/farmStore';
import { useFarmChatStore } from '../stores/farmChatStore';
import { toSummary } from '../types/farm';
import type { Collaborator, 
              Conversation,
              CostBenchmark, 
              CycleSummary, 
              Diagnosis,
              Farmer, FollowUp,
              Plot, ProductiveCycle } from '../types/farm';
import {
  SAMPLE_BENCHMARK,
  SAMPLE_COLLABORATORS,
  SAMPLE_CONVERSATIONS,
  SAMPLE_CYCLES,
  SAMPLE_DIAGNOSES,
  SAMPLE_FARMER,
  SAMPLE_FOLLOW_UPS,
  SAMPLE_PLOTS,
} from '../utils/farmSample';


export interface FarmData {
  // True when this is a real farmer's account, false for the preview sample.
  live: boolean;
  // True until the first load lands, so pages do not flash an empty state.
  loading: boolean;
  error: string | null;
  reload: () => void;
  farmer: Farmer;
  plots: Plot[];
  cycles: CycleSummary[];
  diagnoses: Diagnosis[];
  followUps: FollowUp[];
  collaborators: Collaborator[];
  conversations: Conversation[];
}

const SAMPLE_SUMMARIES = SAMPLE_CYCLES.map(toSummary);
const noop = () => {};

// A logged-in farmer never sees sample data, not even mixed in. Follow-ups
// stay empty until their own step lands.
export function useFarmData(): FarmData {
  const farmer = useAuthStore((s) => s.farmer);
  const { status, error, plots, cycles, collaborators, diagnoses, load } = useFarmStore();
  const conversations = useFarmChatStore((s) => s.conversations);
  const conversationsStatus = useFarmChatStore((s) => s.conversationsStatus);
  const loadConversations = useFarmChatStore((s) => s.loadConversations);

  useEffect(() => {
    if (farmer && status === 'idle') void load();
  }, [farmer, status, load]);

  useEffect(() => {
    if (farmer && conversationsStatus === 'idle') void loadConversations();
  }, [farmer, conversationsStatus, loadConversations]);

  if (farmer) {
    return {
      live: true,
      loading: status === 'idle' || status === 'loading',
      error,
      reload: () => void load(),
      farmer,
      plots,
      cycles,
      diagnoses,
      followUps: [],
      collaborators,
      conversations,
    };
  }

  return {
    live: false,
    loading: false,
    error: null,
    reload: noop,
    farmer: SAMPLE_FARMER,
    plots: SAMPLE_PLOTS,
    cycles: SAMPLE_SUMMARIES,
    diagnoses: SAMPLE_DIAGNOSES,
    followUps: SAMPLE_FOLLOW_UPS,
    collaborators: SAMPLE_COLLABORATORS,
    conversations: SAMPLE_CONVERSATIONS,
  };
}

export interface CycleDetail {
  cycle: ProductiveCycle | null;
  status: DetailStatus;
  reload: () => void;
}

// The full booklet for the cycle page. Lists only carry summaries.
export function useCycleDetail(id: string): CycleDetail {
  const farmer = useAuthStore((s) => s.farmer);
  const cycle = useFarmStore((s) => s.details[id]) ?? null;
  const status = useFarmStore((s) => s.detailStatus[id]);
  const loadCycle = useFarmStore((s) => s.loadCycle);

  useEffect(() => {
    if (farmer && !status) void loadCycle(id);
  }, [farmer, id, status, loadCycle]);

  if (!farmer) {
    const sample = SAMPLE_CYCLES.find((c) => c.id === id) ?? null;
    return { cycle: sample, status: sample ? 'ready' : 'missing', reload: noop };
  }
  return { cycle, status: status ?? 'loading', reload: () => void loadCycle(id) };
}

export interface BenchmarkState {
  benchmark: CostBenchmark | null;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  reload: () => void;
}

// Fetched per cycle version, so a saved section re-reads the comparison.
// The figures are the server's; nothing is computed here.
export function useCycleBenchmark(cycle: ProductiveCycle): BenchmarkState {
  const farmer = useAuthStore((s) => s.farmer);
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<Omit<BenchmarkState, 'reload'>>({ benchmark: null, status: 'loading', error: null });

  useEffect(() => {
    if (!farmer) return;
    let cancelled = false;
    setState((s) => ({ ...s, status: 'loading', error: null }));
    getBenchmark(cycle.id).then(
      (benchmark) => { if (!cancelled) setState({ benchmark, status: 'ready', error: null }); },
      (err) => {
        if (cancelled) return;
        const error = err instanceof OryzaApiError && err.code === 'benchmark_unavailable'
          ? 'Las cifras nacionales de FEDEARROZ no están disponibles ahora.'
          : 'No se pudo cargar la comparación nacional.';
        setState({ benchmark: null, status: 'error', error });
      },
    );
    return () => { cancelled = true; };
  }, [farmer, cycle.id, cycle.version, tick]);

  if (!farmer) {
    const sample = SAMPLE_BENCHMARK.cycleId === cycle.id ? SAMPLE_BENCHMARK : null;
    return { benchmark: sample, status: 'ready', error: null, reload: noop };
  }
  return { ...state, reload: () => setTick((t) => t + 1) };
}
