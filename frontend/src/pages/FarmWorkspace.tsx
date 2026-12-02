import { useState } from 'react';
import { useFarmData } from '../hooks/useFarmData';
import { hrefFor, navigate } from '../hooks/useHashRoute';
import { useFarmStore } from '../stores/farmStore';
import { useFarmChatStore } from '../stores/farmChatStore';
import PlotForm from '../components/farm/PlotForm';
import { formatDateEs } from '../utils/formatters';
import { FarmShell } from '../components/farm/FarmShell';
import { CycleCard, FollowUpList, PlotCard } from '../components/farm/cards';
import DiagnosisTimeline from '../components/farm/DiagnosisTimeline';
import { AddButton, EmptyState, IconImg, LoadState, Panel } from '../components/farm/ui';
import riceIcon from '../assets/rice.png';
import panicleIcon from '../assets/panicle.png';
import oryzaChat from '../assets/oryza_chat.svg';

// Same grid recipe as Home: minmax(0, …) columns and a capped row, so long
// content scrolls inside a column instead of growing the page.
const DESKTOP_COLUMNS = 'minmax(280px, 1fr) minmax(0, 1.3fr) minmax(0, 1.2fr)';

export default function FarmWorkspace() {
  const { farmer, plots, cycles, diagnoses, followUps, conversations, loading, error, reload, live } = useFarmData();
  const createPlot = useFarmStore((s) => s.createPlot);
  const [adding, setAdding] = useState(false);
  const openConversation = useFarmChatStore((s) => s.openConversation);
  const active = cycles.filter((c) => c.status !== 'closed');
  const lotName = (plotId: string) => plots.find((p) => p.id === plotId)?.lotName;
  const due = followUps.filter((f) => f.isDue).length;

  const lots = (
    <Panel title="MIS LOTES" icon={<IconImg src={riceIcon} alt="" size={32} />}>
      {adding && (
        <PlotForm live={live} onCancel={() => setAdding(false)}
          onSubmit={async (body) => {
            // The lot page is where its first sowing is created.
            const plot = await createPlot(body);
            navigate({ name: 'plot', id: plot.id });
          }} />
      )}
      {plots.length === 0 && !adding ? (
        <EmptyState icon={<IconImg src={riceIcon} alt="" size={72} />} title="AÚN NO TIENES LOTES"
          text="Agrega tu primer lote con el nombre de la finca y su área en hectáreas." />
      ) : (
        <div className="flex flex-col gap-2">
          {plots.map((p) => {
            const c = active.find((x) => x.plotId === p.id);
            return <PlotCard key={p.id} plot={p} activeCycle={c ? `${c.info.year}-${c.info.semester}` : undefined} />;
          })}
        </div>
      )}
      {!adding && <AddButton label="Agregar lote" className="self-start" onClick={() => setAdding(true)} />}
    </Panel>
  );

  const sowings = (
    <Panel title="SIEMBRAS EN CURSO">
      {active.length === 0 ? (
        <EmptyState title="SIN SIEMBRAS ACTIVAS" text="Abre un lote y crea una nueva siembra para empezar tu cartilla." />
      ) : (
        <div className="flex flex-col gap-3">
          {active.map((c) => <CycleCard key={c.id} cycle={c} lotName={lotName(c.plotId)} />)}
        </div>
      )}
    </Panel>
  );

  const reviews = (
    <Panel title="REVISIONES" icon={<IconImg src={panicleIcon} alt="" size={32} />} strong={due > 0}>
      <FollowUpList items={followUps} />
      <p className="text-sm text-rg-muted">OryzaMind te recuerda volver a tomar la foto. Solo aparece aquí, no por mensaje.</p>
    </Panel>
  );

  const history = (
    <>
      <Panel title="ÚLTIMAS FOTOS">
        <DiagnosisTimeline items={diagnoses.slice(0, 2)} />
      </Panel>
      <Panel title="CONVERSACIONES" icon={<IconImg src={oryzaChat} alt="" size={32} />}>
        {conversations.length === 0 && (
          <p className="text-base text-rg-muted">Aún no tienes conversaciones guardadas.</p>
        )}
        <ul className="flex flex-col gap-2">
          {conversations.map((c) => (
            <li key={c.id}>
              {/* A cycle's conversation opens on its cycle page; any other one in the Home chat. */}
              <a href={c.cycleId ? `${hrefFor({ name: 'cycle', id: c.cycleId })}?chat=${c.id}` : hrefFor({ name: 'home' })}
                onClick={() => { if (!c.cycleId && live) void openConversation('home', c.id); }}
                className="hud-panel p-3 flex flex-col gap-0.5 min-h-[56px] hover:border-rg-neon/70 transition">
                <span className="text-base text-rg-text line-clamp-2">{c.title}</span>
                <span className="text-sm text-rg-muted">{formatDateEs(c.lastMessageAt)}</span>
              </a>
            </li>
          ))}
        </ul>
        <p className="text-sm text-rg-muted">Se guardan 180 días.</p>
      </Panel>
    </>
  );

  return (
    <FarmShell active="farm">
      <div className="flex flex-col gap-3 lg:gap-4">
        <div className="px-1">
          <h1 className="font-display neon-text-green tracking-widest text-lg sm:text-xl">HOLA, 
            {farmer.firstName.toUpperCase()}</h1>
          <p className="text-base text-rg-muted">
            {followUps.length > 0
              ? `Tienes ${followUps.length} revisión${followUps.length > 1 ? 'es' : ''} pendiente${followUps.length > 1 ? 's' : ''}${due ? `, ${due} para hoy` : ''}.`
              : 'Todo al día en tus lotes.'}
          </p>
        </div>

        {loading || error ? (
          <Panel><LoadState error={error} onRetry={reload} /></Panel>
        ) : (
          <>
            {/* Desktop: lots | sowings | reviews + history. */}
            <div className="hidden lg:grid gap-4 items-start" style={{ gridTemplateColumns: DESKTOP_COLUMNS }}>
              {lots}
              {sowings}
              <div className="flex flex-col gap-4 min-w-0">{reviews}{history}</div>
            </div>

            {/* Phone: what needs doing first, then the crop, then the lots. */}
            <div className="lg:hidden flex flex-col gap-3">
              {reviews}
              {sowings}
              {lots}
              {history}
            </div>
          </>
        )}
      </div>
    </FarmShell>
  );
}
