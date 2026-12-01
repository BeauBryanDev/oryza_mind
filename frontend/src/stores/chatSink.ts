import type { ChatMessage } from '../types';
import { useAuthStore } from './authStore';
import { useChatStore } from './chatStore';
import { useFarmChatStore } from './farmChatStore';

type NewMessage = Omit<ChatMessage, 'id' | 'timestamp'>;

// Where the Home photo flow posts its own bubbles. A logged-in farmer's go to
// their in-memory Home thread, never to the anonymous localStorage thread,
// which would show them to whoever uses this browser after logout.
export function chatSink(): { add: (m: NewMessage) => void; setTyping: (v: boolean) => void } {
  if (useAuthStore.getState().farmer) {
    const f = useFarmChatStore.getState();
    return { add: (m) => f.addLocal('home', m), setTyping: (v) => f.setSending('home', v) };
  }
  const c = useChatStore.getState();
  return { add: (m) => void c.addMessage(m), setTyping: (v) => c.setTyping(v) };
}
