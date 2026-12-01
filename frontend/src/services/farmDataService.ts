import type { Collaborator, CropSystem, CycleSummary, Plot, ProductiveCycle, Semester } from '../types/farm';
import { OryzaApiError, toApiError } from './api';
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

export const createPlot = (body: PlotInput) => send<Plot>('post', '/plots', body);
export const updatePlot = (id: string, body: Partial<PlotInput>) =>
  send<Plot>('patch', `/plots/${encodeURIComponent(id)}`, body);
export const createCycle = (body: CycleInput) => send<ProductiveCycle>('post', '/cycles', body);

// `version` is the one the farmer read; a newer save elsewhere is a 409.
export const saveSection = (id: string, section: string, data: unknown, version: number) =>
  send<ProductiveCycle>('put', `${cycleUrl(id)}/${section}`, { version, data });
export const setClosed = (id: string, closed: boolean, version: number) =>
  send<ProductiveCycle>('post', `${cycleUrl(id)}/${closed ? 'close' : 'reopen'}`, { version });
