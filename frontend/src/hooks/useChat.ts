import { useCallback, useEffect } from 'react';
import type { ChatMessage } from '../types';
import { useChatStore } from '../stores/chatStore';
import { useAnalysisStore } from '../stores/analysisStore';
import { useAuthStore } from '../stores/authStore';
import { useFarmChatStore } from '../stores/farmChatStore';
import { useGrainsStore } from '../stores/grainsStore';
import { sendChatMessage } from '../services/chatService';
import { OryzaApiError } from '../services/api';

export interface ChatView {
  // True for a logged-in farmer: server history, Spanish chat panel.
  farmer: boolean;
  messages: ChatMessage[];
  isTyping: boolean;
  isSending: boolean;
  loading: boolean;
  error: string | null;
  send: (text: string) => Promise<void>;
  startNew: () => void;
}

const NO_MESSAGES: ChatMessage[] = [];

// The Home chat. Anonymous visitors: exactly as before, history in localStorage
// and sent in the body. A logged-in farmer: the anonymous thread is hidden (not
// cleared, not uploaded) and the most recent stored conversation is resumed.
export function useChat(): ChatView {
  const farmer = useAuthStore((s) => s.farmer);
  const chat = useChatStore();
  const { result } = useAnalysisStore();
  const grains = useGrainsStore((s) => s.summary);
  const home = useFarmChatStore((s) => s.threads.home);
  const openHome = useFarmChatStore((s) => s.open);
  const farmSend = useFarmChatStore((s) => s.send);
  const farmStartNew = useFarmChatStore((s) => s.startNew);

  useEffect(() => {
    if (farmer) void openHome('home');
  }, [farmer, openHome]);

  const sendAnonymous = useCallback(
    async (text: string) => {
      // No analysis is fine: the backend answers from the corpus without a
      // class filter and asks for a photo when it needs one.
      const trimmed = text.trim();
      if (!trimmed || chat.isSending) return;

      chat.addMessage({ role: 'user', content: trimmed });
      chat.setSending(true);
      chat.setTyping(true);
      try {
        const res = await sendChatMessage(trimmed, chat.messages, result, grains);
        chat.addMessage({ role: 'assistant', content: res.reply, citations: res.citations });
      } catch (err) {
        const message = err instanceof OryzaApiError ? err.message : 'The request could not be completed.';
        // Report the failure. Never fall back to an answer we cannot cite.
        chat.addMessage({ role: 'assistant', content: `I could not answer that. ${message}` });
      } finally {
        chat.setSending(false);
        chat.setTyping(false);
      }
    },
    [chat, result, grains]
  );

  if (farmer) {
    return {
      farmer: true,
      messages: home?.messages ?? NO_MESSAGES,
      isTyping: !!home?.sending,
      isSending: !!home?.sending || home?.status === 'loading',
      loading: !home || home.status === 'loading',
      error: home?.error ?? null,
      // The Home photo results still reach the agent as context.
      send: (text) => farmSend('home', text, { analysis: result, grains }),
      startNew: () => farmStartNew('home'),
    };
  }

  return {
    farmer: false,
    messages: chat.messages,
    isTyping: chat.isTyping,
    isSending: chat.isSending,
    loading: false,
    error: null,
    send: sendAnonymous,
    startNew: chat.reset,
  };
}
