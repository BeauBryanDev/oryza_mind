import { create } from 'zustand';
import type { AnalysisResult, ChatMessage, GrainSummary } from '../types';
import type { Conversation, StoredMessage } from '../types/farm';
import * as chat from '../services/farmChatService';
import { OryzaApiError } from '../services/api';
import { makeId } from '../utils/imageUtils';
import { useAuthStore } from './authStore';

// 'home' is the Home chat in farmer mode; 'cycle:<id>' is a cycle page's chat.
export type ThreadKey = 'home' | `cycle:${string}`;

export interface Thread {
  conversationId: string | null;
  messages: ChatMessage[];
  status: 'loading' | 'ready' | 'error';
  sending: boolean;
  error: string | null;
}

export interface SendOptions {
  analysis?: AnalysisResult | null;
  grains?: GrainSummary | null;
  cycleId?: string | null;
  diagnosisId?: string | null;
}

type NewMessage = Omit<ChatMessage, 'id' | 'timestamp'>;

interface FarmChatState {
  threads: Partial<Record<ThreadKey, Thread>>;
  conversations: Conversation[];
  conversationsStatus: 'idle' | 'loading' | 'ready' | 'error';
  // Resume the most recent conversation in scope: any for Home, this cycle's for a cycle.
  open: (key: ThreadKey) => Promise<void>;
  openConversation: (key: ThreadKey, id: string) => Promise<void>;
  startNew: (key: ThreadKey) => void;
  send: (key: ThreadKey, text: string, opts?: SendOptions) => Promise<void>;
  // Shown in the thread, never stored: the Home photo flow's own bubbles.
  addLocal: (key: ThreadKey, m: NewMessage) => void;
  setSending: (key: ThreadKey, v: boolean) => void;
  loadConversations: () => Promise<void>;
  reset: () => void;
}

const cycleOf = (key: ThreadKey) => (key.startsWith('cycle:') ? key.slice(6) : null);

const toMessage = (m: StoredMessage): ChatMessage => ({
  id: m.id,
  role: m.role,
  content: m.content,
  timestamp: Date.parse(m.createdAt),
  citations: m.citations,
});

const EMPTY_THREAD: Thread = { conversationId: null, messages: [], status: 'ready', sending: false, error: null };

const message = (err: unknown, fallback: string) => (err instanceof OryzaApiError ? err.message : fallback);

// Bumped on reset, so a reply landing after logout is dropped, not shown to the next session.
let generation = 0;

// In memory only. A farmer's conversations live on the server, never in localStorage.
export const useFarmChatStore = create<FarmChatState>()((set, get) => {

  const patch = (key: ThreadKey, p: Partial<Thread>) =>
    set((s) => ({ threads: { ...s.threads, [key]: { ...(s.threads[key] ?? EMPTY_THREAD), ...p } } }));

  const load = async (key: ThreadKey, id: string, gen: number) => {
    const detail = await chat.getConversation(id);
    if (gen === generation) patch(key, { conversationId: detail.id, messages: detail.messages.map(toMessage), status: 'ready', error: null });
  };

  return {
    threads: {},
    conversations: [],
    conversationsStatus: 'idle',

    open: async (key) => {
      if (get().threads[key]) return;
      const gen = generation;
      patch(key, { status: 'loading' });
      try {
        const [latest] = await chat.listConversations(cycleOf(key), 1);
        if (latest) await load(key, latest.id, gen);
        else if (gen === generation) patch(key, { status: 'ready' });
      } catch (err) {
        if (gen === generation) patch(key, { status: 'error', error: message(err, 'No se pudo cargar la conversación.') });
      }
    },

    openConversation: async (key, id) => {
      const gen = generation;
      patch(key, { status: 'loading', messages: [], error: null });
      try {
        await load(key, id, gen);
      } catch (err) {
        if (gen === generation) patch(key, { status: 'error', error: message(err, 'No se pudo cargar la conversación.') });
      }
    },

    startNew: (key) => patch(key, { ...EMPTY_THREAD }),

    addLocal: (key, m) => {
      const t = get().threads[key] ?? EMPTY_THREAD;
      patch(key, { messages: [...t.messages, { ...m, id: makeId(), timestamp: Date.now() }] });
    },

    setSending: (key, v) => patch(key, { sending: v }),

    send: async (key, text, opts = {}) => {
      const trimmed = text.trim();
      const t = get().threads[key] ?? EMPTY_THREAD;
      if (!trimmed || t.sending) return;
      const gen = generation;
      patch(key, { messages: [...t.messages, { id: makeId(), timestamp: Date.now(), role: 'user', content: trimmed }], sending: true, error: null });
      try {
        const { response, conversationId } = await chat.sendFarmChat({
          message: trimmed,
          analysis: opts.analysis ?? null,
          grains: opts.grains ?? null,
          conversationId: t.conversationId,
          cycleId: opts.cycleId ?? cycleOf(key),
          diagnosisId: opts.diagnosisId ?? null,
        });
        if (gen !== generation) return;
        const now = get().threads[key] ?? EMPTY_THREAD;
        patch(key, {
          conversationId: conversationId ?? now.conversationId,
          messages: [...now.messages, { id: makeId(), timestamp: Date.now(), role: 'assistant', content: response.reply, citations: response.citations }],
        });
        // A new or continued conversation moves to the top of the list.
        void get().loadConversations();
      } catch (err) {
        if (gen !== generation) return;
        const now = get().threads[key] ?? EMPTY_THREAD;
        // Report the failure. Never fall back to an answer we cannot cite.
        patch(key, { messages: [...now.messages, { id: makeId(), timestamp: Date.now(), role: 'assistant',
          content: `No pude responder. ${message(err, 'La solicitud no se completó.')}` }] });
      } finally {
        if (gen === generation) patch(key, { sending: false });
      }
    },

    loadConversations: async () => {
      const gen = generation;
      if (get().conversationsStatus === 'idle') set({ conversationsStatus: 'loading' });
      try {
        const conversations = await chat.listConversations(null);
        if (gen === generation) set({ conversations, conversationsStatus: 'ready' });
      } catch {
        if (gen === generation) set({ conversationsStatus: 'error' });
      }
    },

    reset: () => {
      generation += 1;
      set({ threads: {}, conversations: [], conversationsStatus: 'idle' });
    },
  };
});

// Logout or a different farmer: drop every thread held for the previous one.
useAuthStore.subscribe((s, prev) => {
  if (s.farmer?.id !== prev.farmer?.id) useFarmChatStore.getState().reset();
});
