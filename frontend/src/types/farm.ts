// Farmer area contracts.-> app/models/* and app/schemas/benchmark.py
// (camelCase on the wire). The backend is the source of truth.
import type { Citation, DiseaseClass, SeverityLevel } from './index';

export interface Consent {
  accepted: true;
  policyVersion: string;
  acceptedAt?: string | null;
}

export interface Farmer {
  id: string;
  phoneE164: string;
  firstName: string;
  lastName: string;
  email: string | null;
  address: string | null;
  municipality: string | null;
  department: string | null;
  consent: Consent;
  status: 'active' | 'locked' | 'deleted';
  lastLoginAt: string | null;
}

export interface Plot {
  id: string;
  farmerId: string;
  farmName: string;
  lotName: string;
  municipality: string | null;
  department: string | null;
  vereda: string | null;
  areaHectares: number;
  archived: boolean;
}

export interface Collaborator {
  id: string;
  name: string;
  phoneE164: string | null;
  role: string | null;
  note: string | null;
}

export type CycleStatus = 'planning' | 'active' | 'harvested' | 'closed';
export type Semester = 'I' | 'II';
export type CropSystem = 'riego' | 'secano_mecanizado' | 'secano_manual';
export type PhytoCategory = 'herbicida' | 'insecticida' | 'fungicida' | 'foliar';

// The shared row of nearly every Cartilla table (§3.0). Totals are server-written.
export interface CostLine {
  lineId: string;
  date: string | null;
  concept: string;
  mode: 'rate' | 'flat';
  unit: string | null;
  quantityPerHa: number | null;
  quantityPerLot: number | null;
  unitValueCop: number | null;
  amountPerHaCop: number | null;
  amountPerLotCop: number | null;
  totalPerHaCop: number | null;
  totalPerLotCop: number;
  note: string | null;
  // Section-specific extras.
  passesPerHa?: number | null;
  labourType?: 'jornal' | 'contrato' | null;
  method?: string | null;
  chargeType?: string | null;
  dose?: number | null;
}

export interface CycleInfo {
  year: number;
  semester: Semester;
  system: CropSystem;
  irrigationDistrict: string | null;
  previousCrop: string | null;
  areaHectares: number;
}

export interface Application {
  applicationNumber: number;
  date: string | null;
  products: CostLine[];
  application: CostLine[];
  category?: PhytoCategory;
  target?: string | null;
}

export interface SectionTotal {
  perHaCop: number;
  perLotCop: number;
}

export interface Totals {
  sections: Record<string, SectionTotal>;
  labourCostCop: number;
  otherExpensesCop: number;
  totalLotCostCop: number;
  costPerHectareCop: number;
  costPerTonCop: number | null;
  grossIncomeCop: number | null;
  netProfitCop: number | null;
  computedAt: string | null;
}

export interface ProductiveCycle {
  id: string;
  farmerId: string;
  plotId: string;
  version: number;
  status: CycleStatus;
  info: CycleInfo;
  planning: { checklist: Record<string, boolean>; 
              lines: CostLine[] };
  soilPreparation: { machinery: CostLine[]; 
                    labour: CostLine[] };
  sowing: {
    sowingDate: string | null;
    germinationDate: string | null;
    certifiedSeed: boolean | null;
    variety: string | null;
    seed: CostLine[];
    methods: CostLine[];
  };
  irrigation: { charges: CostLine[]; 
                labour: CostLine[] };
  fertilization: Application[];
  phytosanitary: Application[];
  otherActivities: CostLine[];
  harvest: { activities: CostLine[]; 
              feedingFuel: CostLine[] };
  otherExpenses: CostLine[];
  sale: { tonsPerLot: number | null; 
          salePricePerTonCop: number | null };
  totals: Totals;
  notes: { date: string | null; 
          text: string }[];
}

export interface BenchmarkRow {
  category: string;
  cartillaSections: string[];
  farmerPerHaCop: number;
  nationalPerHaCop: number | null;
  differenceCop: number | null;
  differencePct: number | null;
}

export interface CostBenchmark {
  cycleId: string;
  benchmarkYear: number;
  benchmarkSystem: string;
  benchmarkPeriod: string;
  benchmarkScope: string;
  comparable: boolean;
  comparabilityNote: string | null;
  rows: BenchmarkRow[];
  total: BenchmarkRow;
  usageConditions: string;
  disclaimer: string;
  source: string | null;
}

export type Verdict = 'unreviewed' | 'confirmed' | 'disputed';

export interface Diagnosis {
  id: string;
  cycleId: string | null;
  kind: 'leaf' | 'panicle';
  takenAt: string;
  daysAfterSowing: number | null;
  imageCount: number;
  model: string;
  leaf: {
    findings: { name: DiseaseClass; 
                confidence: number; 
                lesionCount: number; 
                affectedRatio: number; 
                severity: SeverityLevel }[];
    imageRatios: number[];
    maxImageRatio: number;
    severity: SeverityLevel;
  } | null;
  panicle: { overallLabel: 'HEALTHY' | 'UNHEALTHY'; 
    unhealthyScores: number[]; 
    uncertainCount: number } | null;
  farmerVerdict: Verdict;
  farmerNote: string | null;
}

export interface FollowUp {
  id: string;
  cycleId: string;
  disease: DiseaseClass | null;
  reason: 'recheck_after_detection' | 'recheck_after_treatment';
  dueAt: string;
  status: 'pending' | 'done' | 'dismissed';
  isDue: boolean;
}

export interface Conversation {
  id: string;
  cycleId: string | null;
  title: string;
  lastMessageAt: string;
}

export interface StoredMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  createdAt: string;
}

// GET /cycles row: no line items. sowingDate is lifted from sowing.sowingDate.
export interface CycleSummary {
  id: string;
  plotId: string;
  version: number;
  status: CycleStatus;
  info: CycleInfo;
  totals: Totals;
  sowingDate: string | null;
}

export function toSummary(c: ProductiveCycle): CycleSummary {
  return {
    id: c.id,
    plotId: c.plotId,
    version: c.version,
    status: c.status,
    info: c.info,
    totals: c.totals,
    sowingDate: c.sowing.sowingDate,
  };
}

// GET /fedearroz/offices, public. Department is the official spelling.
export interface FedearrozOffice {
  name: string;
  kind: 'seccional' | 'centro_experimental';
  place: string | null;
  town: string;
  department: string;
  address: string;
  phones: string[];
}
