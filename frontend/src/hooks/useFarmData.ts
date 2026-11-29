import { useAuthStore } from '../stores/authStore';
import type { Collaborator, Conversation, 
              CostBenchmark, Diagnosis, 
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
  farmer: Farmer;
  plots: Plot[];
  cycles: ProductiveCycle[];
  diagnoses: Diagnosis[];
  followUps: FollowUp[];
  collaborators: Collaborator[];
  conversations: Conversation[];
  benchmarkFor: (cycleId: string) => CostBenchmark | null;
}

// A logged-in farmer never sees sample data, not even mixed in: their own
// account with empty lists until phase 3 loads lots and cycles from the API.
export function useFarmData(): FarmData {
  const farmer = useAuthStore((s) => s.farmer);

  if (farmer) {
    return {
      live: true, 
      farmer, plots: [], 
      cycles: [],
      diagnoses: [], 
      followUps: [],
      collaborators: [], 
      conversations: [], 
      benchmarkFor: () => null,
    };
  }

  return {
    live: false,
    farmer: SAMPLE_FARMER,
    plots: SAMPLE_PLOTS,
    cycles: SAMPLE_CYCLES,
    diagnoses: SAMPLE_DIAGNOSES,
    followUps: SAMPLE_FOLLOW_UPS,
    collaborators: SAMPLE_COLLABORATORS,
    conversations: SAMPLE_CONVERSATIONS,
    benchmarkFor: (cycleId: string) => (SAMPLE_BENCHMARK.cycleId === cycleId ? SAMPLE_BENCHMARK : null),
  };
}
