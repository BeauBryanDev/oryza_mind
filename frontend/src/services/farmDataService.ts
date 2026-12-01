import type { Collaborator, CycleSummary, Plot, ProductiveCycle } from '../types/farm';
import { farmApi, toFarmError } from './farmApi';

// Read-only for phase 3a. Every call goes through farmApi, so it carries the
// farmer's token and survives one expired-token refresh.
async function get<T>(url: string): Promise<T> {
  try {
    return (await farmApi.get<T>(url)).data;
  } catch (err) {
    throw toFarmError(err);
  }
}

export const listPlots = () => get<Plot[]>('/plots');
export const listCycles = () => get<CycleSummary[]>('/cycles');
export const listCollaborators = () => get<Collaborator[]>('/collaborators');
export const getCycle = (id: string) => get<ProductiveCycle>(`/cycles/${encodeURIComponent(id)}`);
