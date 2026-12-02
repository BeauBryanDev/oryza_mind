import type { FedearrozOffice } from '../types/farm';
import { api, OryzaApiError, toApiError } from './api';

// Public contact data through the token-free client.
export async function listOffices(): Promise<FedearrozOffice[]> {
  try {
    return (await api.get<FedearrozOffice[]>('/fedearroz/offices')).data;
  } catch (err) {
    const e = toApiError(err);
    const message =
      e.code === 'directory_unavailable' ? 'El directorio de FEDEARROZ no está disponible ahora.'
      : e.code === 'network_error' || e.code === 'timeout' ? 'No se pudo conectar con OryzaMind. Revisa tu conexión.'
      : 'No se pudo cargar el directorio de oficinas.';
    throw new OryzaApiError(message, e.code, e.status);
  }
}
