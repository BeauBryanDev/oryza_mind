import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { API_BASE_URL } from '../utils/constants';
import { OryzaApiError, toApiError } from './api';

// The farmer area's own client. The public `api` instance (/analyze, /spike, /chat) 
// is untouched and never carries a token: sending one to /chat would
// switch it to server-side history before the frontend sends a conversationId.
export const farmApi = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: { Accept: 'application/json' },
  // The refresh token is an HttpOnly cookie scoped to /auth. Without this the
  // browser neither stores it from a cross-origin login nor sends it back.
  withCredentials: true,
});

interface AuthHooks {
  getToken: () => string | null;
  // Returns the new access token, or null when the session is gone.
  refresh: () => Promise<string | null>;
}

let hooks: AuthHooks | null = null;

export function configureFarmAuth(h: AuthHooks): void {
  hooks = h;
}

farmApi.interceptors.request.use((config) => {
  const token = hooks?.getToken();
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

type RetriedConfig = InternalAxiosRequestConfig & { _retried?: boolean };

// One retry after a refresh, for an access token that expired mid-session.
// Never for the auth routes themselves: a failed login is not a stale token.
farmApi.interceptors.response.use(
  (res) => res,
  async (err: AxiosError) => {
    const config = err.config as RetriedConfig | undefined;
    const isAuthRoute = config?.url?.startsWith('/auth/');
    if (err.response?.status === 401 && config && !config._retried && !isAuthRoute && hooks) {
      config._retried = true;
      const token = await hooks.refresh();
      if (token) {
        config.headers.set('Authorization', `Bearer ${token}`);
        return farmApi(config);
      }
    }
    throw err;
  },
);

// Spanish wording for the codes the farmer can actually hit. The backend's
// messages are English and stay the fallback.
const FARM_MESSAGES: Record<string, string> = {
  not_authenticated: 'Celular o contraseña incorrectos.',
  account_locked: 'Demasiados intentos fallidos. Espera 15 minutos e inténtalo de nuevo.',
  duplicate: 'Ya existe una cuenta con este celular. Ingresa con tu contraseña.',
  consent_outdated: 'La política de datos cambió. Recarga la página y acéptala de nuevo.',
  database_unavailable: 'El servicio de cuentas no está disponible ahora. Inténtalo más tarde.',
  network_error: 'No hay conexión con OryzaMind. Revisa tu internet.',
  timeout: 'El servidor tardó demasiado. Inténtalo de nuevo.',
  rate_limited: 'Demasiadas solicitudes. Espera un minuto.',
};

export function toFarmError(err: unknown): OryzaApiError {
  const base = toApiError(err);
  const status = (err as AxiosError)?.response?.status;
  // FastAPI's own 422 has no {message, code}: it is a field that failed validation.
  if (status === 422 && base.code === 'internal_error') {
    return new OryzaApiError('Revisa los datos: el celular tiene 10 dígitos y empieza por 3, la contraseña al menos 8 caracteres.', 'validation', 422);
  }
  if (status === 404 && base.code === 'internal_error') {
    return new OryzaApiError('Las cuentas de agricultor no están activas en este servidor.', 'not_enabled', 404);
  }
  const message = base.code ? FARM_MESSAGES[base.code] : undefined;
  return message ? new OryzaApiError(message, base.code, base.status) : base;
}
