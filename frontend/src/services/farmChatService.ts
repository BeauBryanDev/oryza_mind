import type { AnalysisResult, ChatResponse, GrainSummary } from '../types';
import type { Conversation, StoredMessage } from '../types/farm';
import { ANALYZE_TIMEOUT_MS } from './api';
import { farmApi, toFarmError } from './farmApi';

// The farmer's chat. Same /chat endpoint as the public app, but through
// farmApi: the token switches the server to stored history, so no `history`
// is ever sent from here (the server would ignore it anyway).

export interface FarmChatBody {
  message: string;
  analysis: AnalysisResult | null;
  // The latest Home grain check, numbers only.
  grains: GrainSummary | null;
  // Continue this conversation; null starts a new one.
  conversationId: string | null;
  // Links a new conversation to a cycle. Ignored when continuing one.
  cycleId: string | null;
  // The photo this turn is about, if any.
  diagnosisId: string | null;
}

export interface FarmChatReply {
  response: ChatResponse;
  // From X-Conversation-Id; null if the turn was served but not stored.
  conversationId: string | null;
}

export interface ConversationDetail extends Conversation {
  messages: StoredMessage[];
}

export async function sendFarmChat(body: FarmChatBody): Promise<FarmChatReply> {
  try {
    // Tool calls and retrieval can run past farmApi's 30 s default.
    const res = await farmApi.post<ChatResponse>('/chat', body, { timeout: ANALYZE_TIMEOUT_MS });
    return { response: res.data, conversationId: (res.headers['x-conversation-id'] as string | undefined) ?? null };
  } catch (err) {
    throw toFarmError(err);
  }
}

export async function listConversations(cycleId: string | null, limit = 50): Promise<Conversation[]> {
  try {
    const params: Record<string, string | number> = { limit };
    if (cycleId) params.cycleId = cycleId;
    return (await farmApi.get<Conversation[]>('/conversations', { params })).data;
  } catch (err) {
    throw toFarmError(err);
  }
}

export async function getConversation(id: string): Promise<ConversationDetail> {
  try {
    return (await farmApi.get<ConversationDetail>(`/conversations/${encodeURIComponent(id)}`)).data;
  } catch (err) {
    throw toFarmError(err);
  }
}
