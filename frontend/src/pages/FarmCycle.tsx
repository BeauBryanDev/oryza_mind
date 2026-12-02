import { useEffect, useRef, useState } from 'react';
import { useCycleBenchmark, useCycleDetail, useFarmData } from '../hooks/useFarmData';
import { hashParam, hrefFor } from '../hooks/useHashRoute';
import type { ProductiveCycle } from '../types/farm';
import { OryzaApiError } from '../services/api';
import { useFarmStore } from '../stores/farmStore';
import { CARTILLA_SECTIONS, SYSTEM_LABELS, type CartillaSectionKey } from '../utils/farmLabels';
import { daysSince, formatCop, formatNumberEs } from '../utils/formatters';
import { cn } from '../utils/cn';
import { FarmShell } from '../components/farm/FarmShell';
import { StatusChip } from '../components/farm/cards';
import { SectionContext, SectionEditor, type SectionCtx } from '../components/farm/CycleSections';
import CyclePhotoPanel from '../components/farm/CyclePhotoPanel';
import CycleChat from '../components/farm/CycleChat';
import DiagnosisTimeline from '../components/farm/DiagnosisTimeline';
import { BenchmarkTable, TotalsPanel } from '../components/farm/Summary';
import { EmptyState, LoadState, Panel } from '../components/farm/ui';

const UNSAVED = 'Tienes cambios sin guardar en esta sección. ¿Salir sin guardarlos?';

function SectionTabs({ value, onChange }: { value: CartillaSectionKey; onChange: (k: CartillaSectionKey) => void }) {
  const active = useRef<HTMLButtonElement>(null);
  // On a phone the active chip can sit off-screen, e.g. after a deep link.
  useEffect(() => {
    active.current?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [value]);

  return (
    <div role="tablist" className="flex gap-2 overflow-x-auto rg-scroll pb-2 -mx-1 px-1 snap-x">
      {CARTILLA_SECTIONS.map((s) => (
        <button key={s.key} ref={value === s.key ? active : undefined} role="tab" aria-selected={value === s.key} type="button" onClick={() => onChange(s.key)}
          className={cn('snap-start shrink-0 min-h-[48px] px-3.5 rounded-lg border flex items-center gap-2 transition',
            value === s.key ? 'border-rg-accent bg-rg-accent/10 neon-text' : 'border-rg-border text-rg-muted hover:text-rg-neon hover:border-rg-neon/60')}>
          <span className="font-display text-sm">{s.num}</span>
          <span className="font-hud text-base font-semibold whitespace-nowrap">{s.label}</span>
        </button>
      ))}
    </div>
  );
}

function Summary({ cycle }: { cycle: ProductiveCycle }) {
  const { diagnoses } = useFarmData();
  const bench = useCycleBenchmark(cycle);
  return (
    <div className="flex flex-col gap-5">
      <TotalsPanel totals={cycle.totals} />
      <h3 className="font-hud text-lg neon-text-green tracking-wide">Comparado con el promedio nacional</h3>
      {bench.benchmark ? <BenchmarkTable benchmark={bench.benchmark} info={cycle.info} />
        : bench.status === 'loading' ? <p role="status" className="text-base text-rg-muted">Cargando la comparación nacional…</p>
        : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-base text-rg-muted">{bench.error ?? 'La comparación nacional no está disponible ahora.'}</p>
            {bench.status === 'error' && (
              <button type="button" className="neon-btn min-h-[48px] text-xs" onClick={bench.reload}>REINTENTAR</button>
            )}
          </div>
        )}
      <h3 className="font-hud text-lg neon-text-green tracking-wide">Fotos de esta siembra</h3>
      <DiagnosisTimeline items={diagnoses.filter((d) => d.cycleId === cycle.id)} />
    </div>
  );
}

export default function FarmCycle({ id }: { id: string }) {
  const { plots, live } = useFarmData();
  const { cycle, status, reload } = useCycleDetail(id);
  const saveSection = useFarmStore((s) => s.saveSection);
  const setClosed = useFarmStore((s) => s.setClosed);
  const [section, setSection] = useState<CartillaSectionKey>(() => {
    const wanted = hashParam('s');
    return CARTILLA_SECTIONS.some((x) => x.key === wanted) ? (wanted as CartillaSectionKey) : 'summary';
  });
  const [dirty, setDirty] = useState(false);
  const [stale, setStale] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [photo, setPhoto] = useState(false);
  // A workspace link opens a specific conversation: #/finca/ciclo/<id>?chat=<conversationId>.
  const [chatConversation] = useState(() => hashParam('chat'));
  const [chat, setChat] = useState(() => !!hashParam('chat'));
  const [askAbout, setAskAbout] = useState<string | null>(null);

  // The browser's own prompt on reload or tab close with unsaved rows.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (status === 'loading' || status === 'error') {
    return (
      <FarmShell active="farm">
        <Panel>
          <LoadState error={status === 'error' ? 'No se pudo cargar esta cartilla.' : null} onRetry={reload} />
        </Panel>
      </FarmShell>
    );
  }

  if (!cycle) {
    return (
      <FarmShell active="farm">
        <EmptyState title="SIEMBRA NO ENCONTRADA" text="Esta cartilla no existe o no es tuya."
          action={<a className="neon-btn min-h-[48px] text-xs" href={hrefFor({ name: 'farm' })}>VOLVER A MIS LOTES</a>} />
      </FarmShell>
    );
  }

  const plot = plots.find((p) => p.id === cycle.plotId);
  const das = daysSince(cycle.sowing.sowingDate);
  const sectionTotal = cycle.totals.sections[section];
  const current = CARTILLA_SECTIONS.find((s) => s.key === section)!;
  const isClosed = cycle.status === 'closed';

  const changeSection = (k: CartillaSectionKey) => {
    if (k === section || (dirty && !window.confirm(UNSAVED))) return;
    setDirty(false);
    setFlash(null);
    setSection(k);
  };

  const refresh = () => {
    setStale(false);
    setDirty(false);
    setFlash(null);
    reload();
  };

  const toggleClosed = async () => {
    const close = !isClosed;
    const ask = close
      ? `¿Cerrar esta siembra? No podrás editarla hasta reabrirla.${dirty ? ' Los cambios sin guardar se perderán.' : ''}`
      : '¿Reabrir esta siembra para editarla?';
    if (!window.confirm(ask)) return;
    setClosing(true);
    setFlash(null);
    try {
      await setClosed(cycle.id, close, cycle.version);
      setDirty(false);
      setFlash(close ? 'Siembra cerrada.' : 'Siembra reabierta.');
    } catch (err) {
      if (err instanceof OryzaApiError && err.code === 'stale_write') setStale(true);
      else setFlash(err instanceof OryzaApiError ? err.message : 'No se pudo cambiar el estado de la siembra.');
    } finally {
      setClosing(false);
    }
  };

  const ctx: SectionCtx = {
    cycle,
    live,
    editable: !isClosed,
    onDirty: () => {
      setDirty(true);
      setFlash(null);
    },
    onStale: () => setStale(true),
    save: async (payload) => {
      await saveSection(cycle.id, section, payload, cycle.version);
      setDirty(false);
      setFlash('Sección guardada.');
    },
  };

  return (
    <FarmShell active="farm">
      <div className="flex flex-col gap-3 lg:gap-4">
        <a href={hrefFor({ name: 'plot', id: cycle.plotId })}
          onClick={(e) => { if (dirty && !window.confirm(UNSAVED)) e.preventDefault(); }}
          className="font-hud text-base text-rg-muted hover:text-rg-neon min-h-[40px] flex items-center">
          ← {plot?.lotName ?? 'Lote'}
        </a>

        <Panel strong>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display neon-text tracking-widest text-xl">CARTILLA {cycle.info.year}-{cycle.info.semester}</h1>
            <StatusChip status={cycle.status} />
            <span className="chip">{SYSTEM_LABELS[cycle.info.system]}</span>
            <div className="flex-1" />
            {/* A closed cycle's record is finished; photos go on an open one. */}
            {!isClosed && !photo && (
              <button type="button" onClick={() => setPhoto(true)} className="neon-btn min-h-[44px] text-xs">TOMAR FOTO</button>
            )}
            {!chat && (
              <button type="button" onClick={() => setChat(true)} className="neon-btn min-h-[44px] text-xs">PREGUNTAR</button>
            )}
            <button type="button" disabled={!live || closing} onClick={() => void toggleClosed()}
              className="neon-btn neon-btn-ghost min-h-[44px] text-xs">
              {isClosed ? 'REABRIR' : 'CERRAR CICLO'}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div><div className="font-hud text-sm text-rg-muted">Lote</div>
            <div className="text-base text-rg-text">{plot?.lotName} · {formatNumberEs(cycle.info.areaHectares)} ha</div></div>
            <div><div className="font-hud text-sm text-rg-muted">Variedad</div><div className="text-base text-rg-text">{cycle.sowing.variety ?? '—'}</div></div>
            <div><div className="font-hud text-sm text-rg-muted">Días de siembra</div><div className="font-display text-xl tabular-nums neon-text-green">{das ?? '—'}</div></div>
            <div><div className="font-hud text-sm text-rg-muted">Costo total del lote</div><div className="font-display text-base tabular-nums text-rg-text">{formatCop(cycle.totals.totalLotCostCop)}</div></div>
          </div>
          {stale && (
            <div role="alert" className="rounded-md border border-rg-accent/50 bg-rg-accent/10 px-3 py-2 flex flex-wrap items-center gap-3">
              <span className="text-base text-rg-accent flex-1 min-w-[12rem]">
                Esta cartilla se editó en otro dispositivo. Recarga para ver los cambios antes de guardar. Lo que no hayas guardado aquí se perderá.
              </span>
              <button type="button" onClick={refresh} className="neon-btn min-h-[44px] text-xs">RECARGAR</button>
            </div>
          )}
          {flash && !stale && <p role="status" className="text-base neon-text-green">{flash}</p>}
        </Panel>

        {photo && !isClosed && (
          <CyclePhotoPanel cycleId={cycle.id} live={live} onClose={() => setPhoto(false)}
            onAsk={(diagnosisId) => { setAskAbout(diagnosisId); setChat(true); }} />
        )}
        {chat && (
          <CycleChat cycleId={cycle.id} live={live} conversationId={chatConversation}
            diagnosisId={askAbout} onDiagnosisSent={() => setAskAbout(null)}
            onClose={() => { setChat(false); setAskAbout(null); }} />
        )}

        <SectionTabs value={section} onChange={changeSection} />

        <Panel
          title={`${current.num} · ${current.label.toUpperCase()}`}
          action={sectionTotal && (
            <span className="font-display text-base tabular-nums neon-text hidden sm:block">{formatCop(sectionTotal.perLotCop)}</span>
          )}
        >
          {section === 'summary' ? <Summary cycle={cycle} /> : (
            <SectionContext.Provider value={ctx}>
              {/* A new version (a save, close or reopen) remounts the draft from the server's copy. */}
              <SectionEditor key={`${section}:${cycle.version}`} k={section} cycle={cycle} />
            </SectionContext.Provider>
          )}
        </Panel>
      </div>
    </FarmShell>
  );
}
