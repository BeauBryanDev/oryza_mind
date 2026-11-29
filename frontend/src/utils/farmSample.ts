// PREVIEW ONLY. A sample farm so the farmer screens can be seen before the
// auth wiring exists.
import type {
  Application, BenchmarkRow, 
  Collaborator, CostBenchmark, 
  CostLine, Diagnosis, Farmer,
  FollowUp, Conversation, 
  Plot, ProductiveCycle,
} from '../types/farm';

const AREA = 3.2;
let seq = 0;

function line(concept: string, p: Partial<CostLine>): CostLine {

  const mode = p.mode ?? (p.unitValueCop != null ? 'rate' : 'flat');
  let perHa: number;
  let perLot: number;

  if (mode === 'rate') {
    const v = p.unitValueCop ?? 0;
    perLot = (p.quantityPerLot ?? (p.quantityPerHa ?? 0) * AREA) * v;
    perHa = p.quantityPerHa != null ? p.quantityPerHa * v : perLot / AREA;
  } else {
    perLot = p.amountPerLotCop ?? (p.amountPerHaCop ?? 0) * AREA;
    perHa = p.amountPerHaCop ?? perLot / AREA;
  }
  seq += 1;

  return {
    lineId: `sample-${seq}`,
    date: null, 
    concept, mode, 
    unit: null,
    quantityPerHa: null, 
    quantityPerLot: null, 
    unitValueCop: null,
    amountPerHaCop: null,
    amountPerLotCop: null, 
    note: null, ...p,
    totalPerHaCop: Math.round(perHa), 
    totalPerLotCop: Math.round(perLot),
  };
}

export const SAMPLE_FARMER: Farmer = {
  id: 'sample-farmer', 
  phoneE164: '+573100000000', 
  firstName: 'Ana', 
  lastName: 'Rojas',
  email: null, address: null,
  municipality: 'Espinal', 
  department: 'Tolima',
  consent: {  accepted: true, 
              policyVersion: '2026-11-v1' }, 
  status: 'active', 
  lastLoginAt: null,
};

export const SAMPLE_PLOTS: Plot[] = [
  { id: 'sample-plot-1', farmerId: 'sample-farmer', farmName: 'La Esperanza', lotName: 'Lote 3',
    municipality: 'Espinal', department: 'Tolima', vereda: 'Chimbí', areaHectares: AREA, archived: false },
  { id: 'sample-plot-2', farmerId: 'sample-farmer', farmName: 'La Esperanza', lotName: 'Lote 5',
    municipality: 'Espinal', department: 'Tolima', vereda: 'Chimbí', areaHectares: 2.1, archived: false },
];

const fertilization: Application[] = [
  { applicationNumber: 1, date: '2026-09-20',
    products: [line('Urea', { unit: 'bulto_ha', quantityPerHa: 2, unitValueCop: 145_000 }),
               line('DAP', { unit: 'bulto_ha', quantityPerHa: 1.5, unitValueCop: 190_000 })],
    application: [line('Abonada manual', { unit: 'jornal', quantityPerHa: 0.5, unitValueCop: 70_000, method: 'manual' })] },
  { applicationNumber: 2, date: '2026-10-15',
    products: [line('Urea', { unit: 'bulto_ha', quantityPerHa: 2, unitValueCop: 145_000 })],
    application: [line('Abonada con dron', { unit: 'hectarea', quantityPerHa: 1, unitValueCop: 45_000, method: 'dron' })] },
];

const phytosanitary: Application[] = [
  { applicationNumber: 1, date: '2026-10-12', category: 'fungicida', target: 'Mancha parda',
    products: [line('Amistar Top 325 SC', { unit: 'l_ha', quantityPerHa: 0.5, dose: 0.5, unitValueCop: 196_000 })],
    application: [line('Aplicación con dron', { unit: 'hectarea', quantityPerHa: 1, unitValueCop: 45_000, method: 'dron' })] },
];

const cycle: ProductiveCycle = {
  id: 'sample-cycle-1', farmerId: 'sample-farmer', plotId: 'sample-plot-1', version: 7, status: 'active',
  info: { year: 2026, semester: 'II', system: 'riego', irrigationDistrict: 'Usocoello', previousCrop: 'Arroz', areaHectares: AREA },
  planning: {
    checklist: { consultedRiceStatistics: true, lotDetermined: true, hasTechnicalAssistance: true,
      chemicalSoilAnalysis: true, physicalSoilAnalysis: false, microbiologicalSoilAnalysis: false,
      compactionTest: false, weedSeedBank: false, varietyDetermined: true, sowingDateDetermined: true,
      equipmentCalibrated: true, cropRotation: false },
    lines: [line('Arriendo', { amountPerHaCop: 1_400_000 }),
            line('Asistencia técnica', { amountPerHaCop: 65_000 }),
            line('Análisis químico del suelo', { amountPerLotCop: 180_000 })],
  },
  soilPreparation: {
    machinery: [line('Rastreada', { unit: 'pase', quantityPerHa: 2, passesPerHa: 2, unitValueCop: 120_000 }),
                line('Nivelada con riel', { unit: 'pase', quantityPerHa: 1, passesPerHa: 1, unitValueCop: 90_000 })],
    labour: [line('Taipa', { unit: 'jornal', quantityPerHa: 1, unitValueCop: 70_000, labourType: 'jornal' })],
  },
  sowing: {
    sowingDate: '2026-09-01', germinationDate: '2026-09-08', certifiedSeed: true, variety: 'Fedearroz 67',
    seed: [line('Semilla certificada', { unit: 'kg', quantityPerHa: 150, unitValueCop: 4_200 })],
    methods: [line('Siembra al voleo', { unit: 'hectarea', quantityPerHa: 1, unitValueCop: 60_000, method: 'voleo' })],
  },
  irrigation: {
    charges: [line('Tarifa distrito', { mode: 'flat', amountPerHaCop: 380_000, chargeType: 'tarifa_fija' })],
    labour: [line('Regador', { unit: 'jornal', quantityPerHa: 3, unitValueCop: 70_000, labourType: 'jornal' })],
  },
  fertilization,
  phytosanitary,
  otherActivities: [line('Limpieza de canales', { unit: 'jornal', quantityPerLot: 4, unitValueCop: 70_000 })],
  harvest: { activities: [], feedingFuel: [] },
  otherExpenses: [line('Intereses crédito', { mode: 'flat', amountPerLotCop: 420_000 })],
  sale: { tonsPerLot: null, salePricePerTonCop: null },
  totals: undefined as never,
  notes: [{ date: '2026-10-05', text: 'Mucha lluvia esta semana, revisar drenajes del lote.' }],
};

function sum(lines: CostLine[], key: 'totalPerHaCop' | 'totalPerLotCop'): number {
  return lines.reduce((acc, l) => acc + (l[key] ?? 0), 0);
}

function appsLines(apps: Application[]): CostLine[] {
  return apps.flatMap((a) => [...a.products, ...a.application]);
}

const sectionLines: Record<string, CostLine[]> = {
  planning: cycle.planning.lines,
  soil_preparation: [...cycle.soilPreparation.machinery, ...cycle.soilPreparation.labour],
  sowing: [...cycle.sowing.seed, ...cycle.sowing.methods],
  irrigation: [...cycle.irrigation.charges, ...cycle.irrigation.labour],
  fertilization: appsLines(cycle.fertilization),
  phytosanitary: appsLines(cycle.phytosanitary),
  other_activities: cycle.otherActivities,
  harvest: [...cycle.harvest.activities, ...cycle.harvest.feedingFuel],
};

const labour = Object.values(sectionLines).reduce((a, ls) => a + sum(ls, 'totalPerLotCop'), 0);
const other = sum(cycle.otherExpenses, 'totalPerLotCop');

cycle.totals = {
  sections: Object.fromEntries(Object.entries(sectionLines).map(([k, ls]) =>
    [k, { perHaCop: sum(ls, 'totalPerHaCop'), perLotCop: sum(ls, 'totalPerLotCop') }])),
  labourCostCop: labour,
  otherExpensesCop: other,
  totalLotCostCop: labour + other,
  costPerHectareCop: Math.round((labour + other) / AREA),
  costPerTonCop: null, grossIncomeCop: null, netProfitCop: null, computedAt: '2026-11-25T14:00:00Z',
};

export const SAMPLE_CYCLES: ProductiveCycle[] = [cycle];

// National figures: FEDEARROZ 2025, riego, I semestre (RAG/fedearroz_costs.json).
const NATIONAL: Record<string, number> = {
  'ASISTENCIA TÉCNICA': 62_769, ARRIENDO: 1_456_438, 'PREPARACIÓN Y SIEMBRA': 1_527_991,
  RIEGO: 773_434, 'FERTILIZACIÓN': 2_077_749, 'PROTECCIÓN AL CULTIVO': 1_541_488,
  'RECOLECCIÓN Y TRANSPORTE': 899_688, OTROS: 872_892,
};
const perHa = (ls: CostLine[]) => sum(ls, 'totalPerHaCop');
const farmerByCategory: Record<string, number> = {
  'ASISTENCIA TÉCNICA': perHa([cycle.planning.lines[1]]),
  ARRIENDO: perHa([cycle.planning.lines[0]]),
  'PREPARACIÓN Y SIEMBRA': perHa(sectionLines.soil_preparation) + perHa(sectionLines.sowing),
  RIEGO: perHa(sectionLines.irrigation),
  'FERTILIZACIÓN': perHa(sectionLines.fertilization),
  'PROTECCIÓN AL CULTIVO': perHa(sectionLines.phytosanitary),
  'RECOLECCIÓN Y TRANSPORTE': perHa(sectionLines.harvest),
  OTROS: perHa([cycle.planning.lines[2]]) + perHa(cycle.otherActivities) + perHa(cycle.otherExpenses),
};

function benchRow(category: string, farmer: number, national: number | null): BenchmarkRow {
  const diff = national == null ? null : farmer - national;
  return { category, cartillaSections: [], farmerPerHaCop: farmer, nationalPerHaCop: national,
           differenceCop: diff, differencePct: national ? Math.round((diff! / national) * 1000) / 10 : null };
}

export const SAMPLE_BENCHMARK: CostBenchmark = {
  cycleId: cycle.id, benchmarkYear: 2025, benchmarkSystem: 'riego', benchmarkPeriod: 'I semestre',
  benchmarkScope: 'nacional', comparable: false,
  comparabilityNote: 'Approximate comparison: this cycle is a second semester, the national figure is the first semester; the newest national figure available is 2025, this cycle is 2026.',
  rows: Object.keys(NATIONAL).map((c) => benchRow(c, farmerByCategory[c], NATIONAL[c])),
  total: benchRow('TOTAL', Object.values(farmerByCategory).reduce((a, b) => a + b, 0), 9_212_450),
  usageConditions: 'CONDICIONES DE USO: Las estadísticas de costos de producción han sido preparadas por la División de Investigaciones Económicas de la Federación Nacional de Arroceros… (texto completo en la versión conectada).',
  disclaimer: 'Fuente FEDEARROZ - Fondo Nacional del Arroz. Cifras informativas, sin valor legal ni tributario.',
  source: 'Seccionales de Fedearroz',
};

export const SAMPLE_DIAGNOSES: Diagnosis[] = [
  { id: 'sample-d3', cycleId: cycle.id, kind: 'leaf', takenAt: '2026-11-21T15:10:00Z', daysAfterSowing: 81,
    imageCount: 2, model: 'yolov8s-seg', farmerVerdict: 'unreviewed', farmerNote: null, panicle: null,
    leaf: { findings: [{ name: 'Brown_Spot', confidence: 0.78, lesionCount: 9, affectedRatio: 0.03, severity: 'MODERATE' }],
            imageRatios: [0.03, 0.0], maxImageRatio: 0.03, severity: 'MODERATE' } },
  { id: 'sample-d2', cycleId: cycle.id, kind: 'panicle', takenAt: '2026-11-18T12:00:00Z', daysAfterSowing: 78,
    imageCount: 1, model: 'efficientnet-b0', farmerVerdict: 'unreviewed', farmerNote: null, leaf: null,
    panicle: { overallLabel: 'HEALTHY', unhealthyScores: [0.21], uncertainCount: 0 } },
  { id: 'sample-d1', cycleId: cycle.id, kind: 'leaf', takenAt: '2026-10-09T16:30:00Z', daysAfterSowing: 38,
    imageCount: 1, model: 'yolov8s-seg', farmerVerdict: 'confirmed', farmerNote: 'Se ve en el borde del lote.', panicle: null,
    leaf: { findings: [{ name: 'Brown_Spot', confidence: 0.84, lesionCount: 14, affectedRatio: 0.061, severity: 'MODERATE' }],
            imageRatios: [0.061], maxImageRatio: 0.061, severity: 'MODERATE' } },
];

export const SAMPLE_FOLLOW_UPS: FollowUp[] = [
  { id: 'sample-f1', cycleId: cycle.id, disease: 'Brown_Spot', reason: 'recheck_after_detection',
    dueAt: '2026-11-28T15:10:00Z', status: 'pending', isDue: false },
];

export const SAMPLE_COLLABORATORS: Collaborator[] = [
  { id: 'sample-c1', name: 'Pedro Lozano', phoneE164: '+573150000000', role: 'Tractorista', note: 'Disponible lunes a viernes' },
  { id: 'sample-c2', name: 'Agroinsumos El Espinal', phoneE164: null, role: 'Proveedor', note: null },
];

export const SAMPLE_CONVERSATIONS: Conversation[] = [
  { id: 'sample-conv-1', cycleId: cycle.id, title: '¿La mancha parda está mejorando en el lote 3?', lastMessageAt: '2026-11-21T15:20:00Z' },
  { id: 'sample-conv-2', cycleId: cycle.id, title: '¿Cuándo hago la segunda abonada?', lastMessageAt: '2026-10-14T09:02:00Z' },
];
