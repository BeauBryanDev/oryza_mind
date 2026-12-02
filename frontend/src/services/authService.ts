import type { Farmer } from '../types/farm';
import { CONSENT_POLICY_VERSION } from '../utils/constants';
import { OryzaApiError, toApiError } from './api';
import { farmApi, toFarmError } from './farmApi';

export interface FarmerSession {
  accessToken: string;
  tokenType: 'bearer';
  expiresIn: number;
  farmer: Farmer;
}

export interface SignupInput {
  phone: string;
  password: string;
  firstName: string;
  lastName: string;
  municipality?: string;
  department?: string;
}

async function call<T>(fn: () => Promise<{ data: T }>): Promise<T> {
  try {
    return (await fn()).data;
  } catch (err) {
    throw toFarmError(err);
  }
}

export function login(phone: string, password: string): Promise<FarmerSession> {
  return call(() => farmApi.post<FarmerSession>('/auth/login', { phone, password }));
}

export function signup(input: SignupInput): Promise<FarmerSession> {
  return call(() => farmApi.post<FarmerSession>('/auth/signup', {
    ...input,
    municipality: input.municipality || null,
    department: input.department || null,
    // The version the farmer was shown. The backend refuses any other.
    consent: { accepted: true, policyVersion: CONSENT_POLICY_VERSION },
  }));
}

// Uses the HttpOnly cookie; rotates it. Rejects when there is no session.
export function refreshSession(): Promise<FarmerSession> {
  // Short: it runs on every page load, and a slow server must not leave a
  // visitor staring at the loading state.
  return call(() => farmApi.post<FarmerSession>('/auth/refresh', undefined, { timeout: 8000 }));
}

export function logout(): Promise<void> {
  return call(() => farmApi.post('/auth/logout')).then(() => undefined);
}

export function fetchMe(): Promise<Farmer> {
  return call(() => farmApi.get<Farmer>('/me'));
}

export interface ProfileInput {
  firstName: string;
  lastName: string;
  municipality: string | null;
  department: string | null;
  email: string | null;
  address: string | null;
}

// toFarmError words a 422 for sign-up (phone and password); here it is a profile field.
export async function updateProfile(input: ProfileInput): Promise<Farmer> {
  try {
    return (await farmApi.patch<Farmer>('/me', input)).data;
  } catch (err) {
    if (toApiError(err).status === 422) {
      throw new OryzaApiError('Revisa los datos: nombre y apellido no pueden quedar vacíos.', 'validation', 422);
    }
    throw toFarmError(err);
  }
}

// Ley 1581: the account and everything it owns. The server clears the refresh cookie.
export function deleteAccount(): Promise<void> {
  return call(() => farmApi.delete('/me')).then(() => undefined);
}
