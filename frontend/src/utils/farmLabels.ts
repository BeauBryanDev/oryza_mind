// Spanish labels for the farmer area, in the Cartilla's own words. The stored
// values stay the backend's lowercase slugs; these are presentation only.
import type { CropSystem, CycleStatus, PhytoCategory, Verdict } from '../types/farm';

export const SYSTEM_LABELS: Record<CropSystem, string> = {
  riego: 'Riego',
  secano_mecanizado: 'Secano mecanizado',
  secano_manual: 'Secano manual',
};

export const STATUS_LABELS: Record<CycleStatus, string> = {
  planning: 'En planeación',
  active: 'Sembrado',
  harvested: 'Cosechado',
  closed: 'Cerrado',
};

export const PHYTO_LABELS: Record<PhytoCategory, string> = {
  herbicida: 'Herbicida',
  insecticida: 'Insecticida',
  fungicida: 'Fungicida',
  foliar: 'Foliar',
};

// The backend's Literal values (app/models/cycle.py), in the Cartilla's words.
export const SOWING_METHOD_LABELS: Record<string, string> = {
  voleo: 'Al voleo',
  surco: 'En surco',
  trasplante: 'Trasplante',
  dron: 'Dron',
  avion: 'Avión',
};

export const APPLICATION_METHOD_LABELS: Record<string, string> = {
  mecanizado: 'Mecanizado',
  manual: 'Manual',
  dron: 'Dron',
  avion: 'Avión',
};

export const CHARGE_TYPE_LABELS: Record<string, string> = {
  tarifa_fija: 'Tarifa fija',
  tarifa_volumetrica: 'Tarifa volumétrica',
  concesion_privada: 'Concesión privada',
  combustible: 'Combustible',
  otro: 'Otro',
};

export const LABOUR_TYPE_LABELS: Record<string, string> = {
  jornal: 'Jornal',
  contrato: 'Contrato',
};

export const SEVERITY_LABELS_ES: Record<string, string> = {
  LOW: 'Baja',
  MODERATE: 'Moderada',
  HIGH: 'Alta',
  CRITICAL: 'Crítica',
};

export const VERDICT_LABELS: Record<Verdict, string> = {
  unreviewed: 'Lectura del modelo, sin revisar',
  confirmed: 'Confirmado por ti',
  disputed: 'Marcado como incorrecto',
};

export const DISEASE_LABELS_ES: Record<string, string> = {
  Bacterial_Leaf_Blight: 'Añublo bacterial',
  Brown_Spot: 'Mancha parda',
  Leaf_Blast: 'Piricularia (hoja)',
  Narrow_Brown: 'Mancha lineal',
  Rice_Tungro: 'Tungro',
  Sheath_Blight: 'Añublo de la vaina',
};

export function diseaseEs(name: string | null): string {
  if (!name) return 'Espiga';
  return DISEASE_LABELS_ES[name] ?? name.replace(/_/g, ' ');
}

// Cartilla sections in booklet order. `key` matches the backend section name.
export const CARTILLA_SECTIONS = [
  { key: 'planning', num: '0', label: 'Planeación' },
  { key: 'soil_preparation', num: '1', label: 'Preparación' },
  { key: 'sowing', num: '2', label: 'Siembra' },
  { key: 'irrigation', num: '3', label: 'Riego' },
  { key: 'fertilization', num: '4', label: 'Fertilización' },
  { key: 'phytosanitary', num: '5', label: 'Fitosanitario' },
  { key: 'other_activities', num: '6', label: 'Otras labores' },
  { key: 'harvest', num: '7', label: 'Cosecha' },
  { key: 'other_expenses', num: '8', label: 'Otros gastos' },
  { key: 'sale', num: '$', label: 'Venta' },
  { key: 'notes', num: '✎', label: 'Notas' },
  { key: 'summary', num: 'Σ', label: 'Resumen' },
] as const;

export type CartillaSectionKey = (typeof CARTILLA_SECTIONS)[number]['key'];

export const CHECKLIST_LABELS: Record<string, string> = {
  consultedRiceStatistics: '¿Consultó las estadísticas arroceras?',
  lotDetermined: '¿Determinó el lote?',
  hasTechnicalAssistance: '¿Cuenta con asistencia técnica?',
  chemicalSoilAnalysis: 'Análisis químico del suelo',
  physicalSoilAnalysis: 'Análisis físico del suelo',
  microbiologicalSoilAnalysis: 'Análisis microbiológico del suelo',
  compactionTest: 'Prueba de resistencia a la penetración',
  weedSeedBank: 'Banco de semillas de malezas',
  varietyDetermined: '¿Determinó la variedad?',
  sowingDateDetermined: '¿Determinó la fecha de siembra?',
  equipmentCalibrated: '¿Calibró los equipos?',
  cropRotation: '¿Hizo rotación de cultivos?',
};
