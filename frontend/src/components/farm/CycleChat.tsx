import { useEffect, useRef } from 'react';
import { CHAT_COPY, MessageBubble } from '../ChatPanel';
import PromptBox from '../PromptBox';
import { useFarmChatStore, type ThreadKey } from '../../stores/farmChatStore';
import { formatDateEs } from '../../utils/formatters';

const t = CHAT_COPY.es;

// The chat about one cycle. The server adds this cycle's farm record to every
// turn (lot, variety, days after sowing, recent photos, sprays without doses).
export default function CycleChat({ cycleId, live, conversationId, diagnosisId, onDiagnosisSent, onClose }: {
  cycleId: string;
  live: boolean;
  // A conversation to open instead of the latest (a link from the workspace).
  conversationId: string | null;
  // The photo the next question is about; sent once, then cleared.
  diagnosisId: string | null;
  onDiagnosisSent: () => void;
  onClose: () => void;
}) {
  const key: ThreadKey = `cycle:${cycleId}`;
  const thread = useFarmChatStore((s) => s.threads[key]);
  const conversations = useFarmChatStore((s) => s.conversations);
  const { open, openConversation, startNew, send, loadConversations, conversationsStatus } = useFarmChatStore();
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!live) return;
    if (conversationsStatus === 'idle') void loadConversations();
  }, [live, loadConversations, conversationsStatus]);

  useEffect(() => {
    if (!live) return;
    if (conversationId) void openConversation(key, conversationId);
    else void open(key);
  }, [live, key, conversationId, open, openConversation]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [thread?.messages.length, thread?.sending]);

  const mine = conversations.filter((c) => c.cycleId === cycleId);
  const messages = thread?.messages ?? [];
  const loading = !thread || thread.status === 'loading';

  const ask = (text: string) => {
    void send(key, text, { cycleId, diagnosisId });
    if (diagnosisId) onDiagnosisSent();
  };

  return (
    <section className="hud-panel hud-panel-strong p-4 flex flex-col gap-3 fade-in" aria-label="Pregunta a OryzaMind">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display neon-text-green tracking-widest text-base flex-1">PREGUNTA A ORYZA-MIND</h2>
        {live && messages.length > 0 && (
          <button type="button" onClick={() => startNew(key)} className="neon-btn neon-btn-ghost min-h-[40px] text-xs">{t.newChat}</button>
        )}
        <button type="button" onClick={onClose} className="neon-btn neon-btn-ghost min-h-[40px] text-xs">CERRAR</button>
      </div>

      {mine.length > 1 && (
        <label className="block">
          <span className="farm-label">Conversaciones de esta siembra</span>
          <select className="rg-input farm-field" value={thread?.conversationId ?? ''}
            onChange={(e) => (e.target.value ? void openConversation(key, e.target.value) : startNew(key))}>
            <option value="">Nueva conversación</option>
            {mine.map((c) => <option key={c.id} value={c.id}>{formatDateEs(c.lastMessageAt)} · {c.title}</option>)}
          </select>
        </label>
      )}

      {diagnosisId && (
        <p className="rounded-md border border-rg-accent/50 bg-rg-accent/10 px-3 py-2 text-sm text-rg-accent">
          Tu próxima pregunta irá con la foto que acabas de analizar.
        </p>
      )}

      {/* A bounded height, so a long conversation scrolls here instead of growing the page. */}
      <div ref={scrollRef} className="h-[50vh] min-h-[260px] overflow-y-auto rg-scroll pr-1 space-y-4">
        {!live && <p className="text-sm text-rg-muted text-center py-6">Vista previa: ingresa para conversar sobre tu siembra.</p>}
        {live && loading && <p className="text-sm text-rg-muted text-center py-6">{t.loading}</p>}
        {thread?.error && <p role="alert" className="text-sm text-[#FF5A47] text-center">{thread.error}</p>}
        {live && !loading && messages.length === 0 && (
          <p className="text-sm text-rg-muted text-center py-6 max-w-md mx-auto">
            Pregunta por lo que ves en tu lote. OryzaMind conoce tu siembra: variedad, días de siembra,
            tus fotos y tus aplicaciones. Las dosis siempre salen de la etiqueta, nunca de tu registro.
          </p>
        )}
        {messages.map((m) => (
          <MessageBubble key={m.id} role={m.role} content={m.content} timestamp={m.timestamp}
            attachments={m.attachments} citations={m.citations} copy={t} />
        ))}
        {thread?.sending && (
          <div className="hud-panel px-4 py-2 flex items-center gap-3 fade-in w-fit">
            <span className="font-hud text-xs text-rg-muted tracking-[0.15em]">{t.typing}</span>
            <span className="typing"><span /><span /><span /></span>
          </div>
        )}
      </div>

      {live && <PromptBox placeholder={t.placeholder} onSend={ask} sending={!!thread?.sending || loading} />}
      <p className="text-center text-xs font-hud tracking-[0.15em] text-rg-muted">{t.footer} {t.kept}</p>
    </section>
  );
}
