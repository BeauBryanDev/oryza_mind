import { create } from 'zustand';
import type { Farmer } from '../types/farm';
import * as auth from '../services/authService';
import { configureFarmAuth } from '../services/farmApi';

// 'unknown' while the first refresh is in flight, so a returning farmer does
// not flash the login screen.
export type AuthStatus = 'unknown' | 'anonymous' | 'authenticated';

interface AuthState {
  status: AuthStatus;
  farmer: Farmer | null;
  // In memory only, never persisted. A reload restores
  // the session through the HttpOnly refresh cookie instead.
  accessToken: string | null;
  bootstrap: () => Promise<void>;
  login: (phone: string, password: string) => Promise<void>;
  signup: (input: auth.SignupInput) => Promise<void>;
  logout: () => Promise<void>;
  // Saves the profile; the server's copy replaces the local one.
  updateProfile: (input: auth.ProfileInput) => Promise<void>;
  // Ends the session only once the server confirms; a failure keeps the farmer logged in.
  deleteAccount: () => Promise<void>;
  refresh: () => Promise<string | null>;
}

// Refresh a minute before the 15-minute access token expires.
const REFRESH_MARGIN_S = 60;
let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<string | null> | null = null;

export const useAuthStore = create<AuthState>()((set, get) => {

  const startSession = (s: auth.FarmerSession) => {
    set({ status: 'authenticated', farmer: s.farmer, accessToken: s.accessToken });
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void get().refresh(), Math.max(s.expiresIn - REFRESH_MARGIN_S, 30) * 1000);
  };

  const endSession = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    set({ status: 'anonymous', farmer: null, accessToken: null });
  };

  return {
    status: 'unknown',
    farmer: null,
    accessToken: null,

    bootstrap: async () => {
      await get().refresh();
    },

    // Single flight: a burst of 401s shares one refresh, and the cookie is
    // rotated once rather than raced.
    refresh: () => {
      if (!inflight) {
        inflight = auth.refreshSession()
          .then((s) => { startSession(s); return s.accessToken; })
          .catch(() => { endSession(); return null; })
          .finally(() => { inflight = null; });
      }
      return inflight;
    },

    login: async (phone, password) => {
      startSession(await auth.login(phone, password));
    },

    signup: async (input) => {
      startSession(await auth.signup(input));
    },

    logout: async () => {
      try {
        await auth.logout();
      } finally {
        // Local state goes even if the server call fails.
        endSession();
      }
    },

    deleteAccount: async () => {
      await auth.deleteAccount();
      endSession();
    },

    updateProfile: async (input) => {
      const farmer = await auth.updateProfile(input);
      if (get().farmer?.id === farmer.id) set({ farmer });
    },
  };
});

configureFarmAuth({
  getToken: () => useAuthStore.getState().accessToken,
  refresh: () => useAuthStore.getState().refresh(),
});
