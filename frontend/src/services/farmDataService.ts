import type { AnalysisResult, SpikeResult } from '../types';
import type { Collaborator, CostBenchmark, CropSystem, CycleSummary, Diagnosis, Plot, ProductiveCycle, Semester } from '../types/farm';
import { ANALYZE_TIMEOUT_MS, OryzaApiError, toApiError } from './api';
import { farmApi, toFarmError } from './farmApi';

// Every call goes through farmApi, so it carries the farmer's token and
// survives one expired-token refresh.
async function get<T>(url: string): Promise<T> {
  try {
    return (await farmApi.get<T>(url)).data;
  } catch (err) {
    throw toFarmError(err);
  }
}

// toFarmError's wording is for login and sign-up ("ya existe una cuenta",
// the phone-number hint on a 422), which is wrong for a lot or a cycle.
const WRITE_MESSAGES: Record<string, string> = {
  stale_write: 'Esta cartilla se editó en otro dispositivo. Recarga para ver los cambios antes de guardar.',
  cycle_closed: 'Esta siembra está cerrada. Reábrela para editarla.',
  duplicate: 'Este lote ya tiene una siembra en ese año y semestre.',
  not_found: 'Este registro ya no existe o no es tuyo.',
};

function writeError(err: unknown): OryzaApiError {
  const base = toApiError(err);
  const status = base.status;
  if (base.code && WRITE_MESSAGES[base.code]) return new OryzaApiError(WRITE_MESSAGES[base.code], base.code, status);
  // FastAPI's own 422 carries no {message, code}.
  if (status === 422) return new OryzaApiError('Revisa los datos: hay un campo vacío o con un valor no válido.', 'validation', 422);
  return toFarmError(err);
}

async function send<T>(method: 'post' | 'put' | 'patch', 
                        url: string, 
                        body: unknown ): Promise<T> {

  try {
    return (await farmApi.request<T>({ method, url, data: body })).data;
  } catch (err) {
    throw writeError(err);
  }
}

export interface PlotInput {
  farmName: string;
  lotName: string;
  areaHectares: number;
  vereda: string | null;
  municipality: string | null;
  department: string | null;
}

export interface CycleInput {
  plotId: string;
  year: number;
  semester: Semester;
  system: CropSystem;
  irrigationDistrict: string | null;
  previousCrop: string | null;
}

const cycleUrl = (id: string) => `/cycles/${encodeURIComponent(id)}`;

export const listPlots = () => get<Plot[]>('/plots');
export const listCycles = () => get<CycleSummary[]>('/cycles');
export const listCollaborators = () => get<Collaborator[]>('/collaborators');
export const getCycle = (id: string) => get<ProductiveCycle>(cycleUrl(id));
export const getBenchmark = (id: string) => get<CostBenchmark>(`${cycleUrl(id)}/benchmark`);

export const createPlot = (body: PlotInput) => send<Plot>('post', '/plots', body);
export const updatePlot = (id: string, body: Partial<PlotInput>) =>
  send<Plot>('patch', `/plots/${encodeURIComponent(id)}`, body);
export const createCycle = (body: CycleInput) => send<ProductiveCycle>('post', '/cycles', body);

// `version` is the one the farmer read; a newer save elsewhere is a 409.
export const saveSection = (id: string, section: string, data: unknown, version: number) =>
  send<ProductiveCycle>('put', `${cycleUrl(id)}/${section}`, { version, data });
export const listDiagnoses = () => get<Diagnosis[]>('/diagnoses');
export const reviewDiagnosis = (id: string, farmerVerdict: 'confirmed' | 'disputed', farmerNote: string | null) =>
  send<Diagnosis>('patch', `/diagnoses/${encodeURIComponent(id)}`, { farmerVerdict, farmerNote });

export type PhotoKind = 'leaf' | 'panicle';

export interface PhotoRun {
  kind: PhotoKind;
  leaf: AnalysisResult | null;
  panicle: SpikeResult | null;
  // Null when the run was served but the record could not be stored.
  diagnosisId: string | null;
}

// The same /analyze and /spike the public app calls, but through farmApi, so
// the token rides along and the server stores the numbers on this cycle.
export async function runPhoto(cycleId: string, kind: PhotoKind, files: File[]): Promise<PhotoRun> {
  const form = new FormData();
  files.forEach((f, i) => form.append(`image_${i}`, f, f.name));
  form.append('cycleId', cycleId);
  try {
    const res = await farmApi.post<AnalysisResult | SpikeResult>(kind === 'leaf' ? '/analyze' : '/spike', form,
      { timeout: ANALYZE_TIMEOUT_MS });
    const diagnosisId = (res.headers['x-diagnosis-id'] as string | undefined) ?? null;
    return kind === 'leaf'
      ? { kind, leaf: res.data as AnalysisResult, panicle: null, diagnosisId }
      : { kind, leaf: null, panicle: res.data as SpikeResult, diagnosisId };
  } catch (err) {
    const e = toApiError(err);
    // The vision errors that a farmer can act on, in Spanish.
    const message: Record<string, string> = {
      invalid_image: 'Una de las fotos no se pudo leer. Prueba con otra foto JPG o PNG.',
      image_too_large: 'Una de las fotos es demasiado grande.',
      too_many_images: 'Máximo 3 fotos por análisis.',
      model_not_loaded: 'El modelo no está disponible ahora. Inténtalo en unos minutos.',
      timeout: 'El análisis tardó demasiado. Inténtalo de nuevo.',
    };
    if (e.code && message[e.code]) throw new OryzaApiError(message[e.code], e.code, e.status);
    throw writeError(err);
  }
}

export const setClosed = (id: string, closed: boolean, version: number) =>
  send<ProductiveCycle>('post', `${cycleUrl(id)}/${closed ? 'close' : 'reopen'}`, { version });
