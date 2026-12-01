import { useEffect, useRef, useState } from 'react';
import { useCycleDetail, useFarmData } from '../hooks/useFarmData';
import { hashParam, hrefFor } from '../hooks/useHashRoute';
import type { Application, ProductiveCycle } from '../types/farm';
import {
  CARTILLA_SECTIONS, 
  CHECKLIST_LABELS, 
  PHYTO_LABELS, 
  SYSTEM_LABELS, 
  type CartillaSectionKey,
} from '../utils/farmLabels';
import { daysSince, formatCop, 
          formatDateEs, formatNumberEs } from '../utils/formatters';
import { cn } from '../utils/cn';
import { FarmShell } from '../components/farm/FarmShell';
import { StatusChip } from '../components/farm/cards';
import CostLineTable from '../components/farm/CostLineTable';
import DiagnosisTimeline from '../components/farm/DiagnosisTimeline';
import { BenchmarkTable, TotalsPanel } from '../components/farm/Summary';
import { AddButton, EmptyState, Field, LoadState, Panel } from '../components/farm/ui';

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

function SubHeading({ children }: { children: string }) {
  return <h3 className="font-hud text-lg neon-text-green tracking-wide">{children}</h3>;
}

function Applications({ items, area, phyto }: { items: Application[]; area: number; phyto?: boolean }) {
  const noun = phyto ? 'aplicación' : 'abonada';
  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 && <p className="text-base text-rg-muted">Sin {noun}s registradas.</p>}
      {items.map((a, i) => (
        <details key={a.applicationNumber} open={i === items.length - 1} className="hud-panel p-3 sm:p-4">
          <summary className="cursor-pointer min-h-[44px] flex items-center gap-2 flex-wrap">
            <span className="font-display neon-text-green tracking-wider">{phyto ? 'APLICACIÓN' : 'ABONADA'} {a.applicationNumber}</span>
            <span className="text-base text-rg-muted">{formatDateEs(a.date)}</span>
            {phyto && a.category && <span className="chip">{PHYTO_LABELS[a.category]}</span>}
            {phyto && a.target && <span className="text-base text-rg-text">· {a.target}</span>}
          </summary>
          <div className="flex flex-col gap-4 mt-3">
            <SubHeading>Productos</SubHeading>
            <CostLineTable lines={a.products} area={area} conceptLabel="Producto" unitHint="bulto/ha, kg/ha, l/ha" addLabel="Agregar producto" />
            {phyto && (
              <p className="text-sm text-rg-muted">
                La dosis que anotas es tu registro. Oryza  no la usa como recomendación: la dosis correcta está en la etiqueta del producto.
              </p>
            )}
            <SubHeading>Costo de aplicación</SubHeading>
            <CostLineTable lines={a.application} area={area} conceptLabel="Labor" unitHint="jornal, hectárea" addLabel="Agregar costo" />
          </div>
        </details>
      ))}
      <AddButton label={phyto ? 'Agregar aplicación' : 'Agregar abonada'} className="self-start" />
    </div>
  );
}

function SectionBody({ k, cycle }: { k: CartillaSectionKey; cycle: ProductiveCycle }) {
  const { benchmarkFor, diagnoses } = useFarmData();
  const area = cycle.info.areaHectares;

  switch (k) {
    case 'planning':
      return (
        <div className="flex flex-col gap-4">
          <SubHeading>Lista de planeación</SubHeading>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {Object.entries(CHECKLIST_LABELS).map(([key, label]) => (
              <label key={key} className="hud-panel px-3 py-2 flex items-center gap-3 min-h-[52px] cursor-pointer">
                <input type="checkbox" defaultChecked={cycle.planning.checklist[key]} className="w-5 h-5 accent-[#8CFF4D] shrink-0" />
                <span className="text-base text-rg-text">{label}</span>
              </label>
            ))}
          </div>
          <SubHeading>Costos de planeación</SubHeading>
          <CostLineTable lines={cycle.planning.lines} area={area} mode="flat" conceptLabel="Concepto" />
        </div>
      );
    case 'soil_preparation':
      return (
        <div className="flex flex-col gap-4">
          <SubHeading>Maquinaria (pases por hectárea)</SubHeading>
          <CostLineTable lines={cycle.soilPreparation.machinery} area={area} conceptLabel="Labor" unitHint="pase" />
          <SubHeading>Mano de obra</SubHeading>
          <CostLineTable lines={cycle.soilPreparation.labour} area={area} conceptLabel="Labor" unitHint="jornal o contrato" />
        </div>
      );
    case 'sowing':
      return (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label="Fecha de siembra"><input type="date" className="rg-input farm-field" defaultValue={cycle.sowing.sowingDate ?? ''} /></Field>
            <Field label="Fecha de germinación"><input type="date" className="rg-input farm-field" defaultValue={cycle.sowing.germinationDate ?? ''} /></Field>
            <Field label="Variedad"><input className="rg-input farm-field" defaultValue={cycle.sowing.variety ?? ''} /></Field>
            <Field label="¿Semilla certificada?">
              <select className="rg-input farm-field" defaultValue={cycle.sowing.certifiedSeed ? 'si' : 'no'}>
                <option value="si">Sí</option><option value="no">No</option>
              </select>
            </Field>
          </div>
          <SubHeading>Semilla</SubHeading>
          <CostLineTable lines={cycle.sowing.seed} area={area} conceptLabel="Semilla" unitHint="kg" />
          <SubHeading>Método de siembra</SubHeading>
          <CostLineTable lines={cycle.sowing.methods} area={area} conceptLabel="Método" unitHint="bulto o hectárea" />
          <p className="text-sm text-rg-muted">Si el contrato no incluye la alimentación de los trabajadores, agrégala como una fila de mano de obra.</p>
        </div>
      );
    case 'irrigation':
      return (
        <div className="flex flex-col gap-4">
          <SubHeading>Cobros de agua</SubHeading>
          <CostLineTable lines={cycle.irrigation.charges} area={area} mode="flat" conceptLabel="Cobro" />
          <SubHeading>Mano de obra de riego</SubHeading>
          <CostLineTable lines={cycle.irrigation.labour} area={area} conceptLabel="Labor" unitHint="jornal" />
        </div>
      );
    case 'fertilization':
      return <Applications items={cycle.fertilization} area={area} />;
    case 'phytosanitary':
      return <Applications items={cycle.phytosanitary} area={area} phyto />;
    case 'other_activities':
      return (
        <div className="flex flex-col gap-3">
          <p className="text-base text-rg-muted">Esta sección se registra por lote, no por hectárea.</p>
          <CostLineTable lines={cycle.otherActivities} area={area} lotOnly conceptLabel="Actividad" unitHint="jornal, contrato, dosis" />
        </div>
      );
    case 'harvest':
      return (
        <div className="flex flex-col gap-4">
          <SubHeading>Cosecha y transporte</SubHeading>
          <CostLineTable lines={cycle.harvest.activities} area={area} perLotQuantity conceptLabel="Actividad" unitHint="bulto, kg, tonelada" />
          <SubHeading>Alimentación y combustible</SubHeading>
          <CostLineTable lines={cycle.harvest.feedingFuel} area={area} conceptLabel="Concepto" unitHint="caneca, galón" />
        </div>
      );
    case 'other_expenses':
      return (
        <div className="flex flex-col gap-3">
          <p className="text-base text-rg-muted">Gastos indirectos: administración, intereses, UGPP…</p>
          <CostLineTable lines={cycle.otherExpenses} area={area} mode="flat" lotOnly conceptLabel="Concepto" />
        </div>
      );
    case 'sale':
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
          <Field label="Toneladas cosechadas en el lote"><input inputMode="decimal" className="rg-input farm-field tabular-nums" defaultValue={cycle.sale.tonsPerLot ?? ''} placeholder="0" /></Field>
          <Field label="Precio de venta por tonelada (COP)"><input inputMode="numeric" className="rg-input farm-field tabular-nums" defaultValue={cycle.sale.salePricePerTonCop ?? ''} placeholder="0" /></Field>
          <p className="sm:col-span-2 text-sm text-rg-muted">Con estos dos datos calculamos tu costo por tonelada, el ingreso y la utilidad.</p>
        </div>
      );
    case 'notes':
      return (
        <div className="flex flex-col gap-3">
          {cycle.notes.map((n, i) => (
            <div key={i} className="hud-panel p-3">
              <div className="text-sm text-rg-muted">{formatDateEs(n.date)}</div>
              <p className="text-base text-rg-text whitespace-pre-line">{n.text}</p>
            </div>
          ))}
          <Field label="Nueva nota"><textarea rows={3} className="rg-input farm-field" placeholder="Lo que pasó hoy en el lote…" /></Field>
          <AddButton label="Agregar nota" className="self-start" />
        </div>
      );
    case 'summary': {
      const benchmark = benchmarkFor(cycle.id);
      return (
        <div className="flex flex-col gap-5">
          <TotalsPanel totals={cycle.totals} />
          <SubHeading>Comparado con el promedio nacional</SubHeading>
          {benchmark ? <BenchmarkTable benchmark={benchmark} info={cycle.info} />
                     : <p className="text-base text-rg-muted">La comparación nacional no está disponible ahora.</p>}
          <SubHeading>Fotos de esta siembra</SubHeading>
          <DiagnosisTimeline items={diagnoses.filter((d) => d.cycleId === cycle.id)} />
        </div>
      );
    }
  }
}

export default function FarmCycle({ id }: { id: string }) {
  const { plots } = useFarmData();
  const { cycle, status, reload } = useCycleDetail(id);
  const [section, setSection] = useState<CartillaSectionKey>(() => {
    const wanted = hashParam('s');
    return CARTILLA_SECTIONS.some((x) => x.key === wanted) ? (wanted as CartillaSectionKey) : 'summary';
  });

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

  return (
    <FarmShell active="farm">
      <div className="flex flex-col gap-3 lg:gap-4">
        <a href={hrefFor({ name: 'plot', id: cycle.plotId })} className="font-hud text-base text-rg-muted hover:text-rg-neon min-h-[40px] flex items-center">
          ← {plot?.lotName ?? 'Lote'}
        </a>

        <Panel strong>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display neon-text tracking-widest text-xl">CARTILLA {cycle.info.year}-{cycle.info.semester}</h1>
            <StatusChip status={cycle.status} />
            <span className="chip">{SYSTEM_LABELS[cycle.info.system]}</span>
            <div className="flex-1" />
            <button type="button" className="neon-btn neon-btn-ghost min-h-[44px] text-xs">
              {cycle.status === 'closed' ? 'REABRIR' : 'CERRAR CICLO'}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div><div className="font-hud text-sm text-rg-muted">Lote</div>
            <div className="text-base text-rg-text">{plot?.lotName} · {formatNumberEs(cycle.info.areaHectares)} ha</div></div>
            <div><div className="font-hud text-sm text-rg-muted">Variedad</div><div className="text-base text-rg-text">{cycle.sowing.variety ?? '—'}</div></div>
            <div><div className="font-hud text-sm text-rg-muted">Días de siembra</div><div className="font-display text-xl tabular-nums neon-text-green">{das ?? '—'}</div></div>
            <div><div className="font-hud text-sm text-rg-muted">Costo total del lote</div><div className="font-display text-base tabular-nums text-rg-text">{formatCop(cycle.totals.totalLotCostCop)}</div></div>
          </div>
          {/* Phase 3 shows this on a 409 from a stale version. */}
          <div hidden className="rounded-md border border-rg-accent/50 bg-rg-accent/10 px-3 py-2 text-base text-rg-accent">
            Esta cartilla se editó en otro dispositivo. Recarga para ver los cambios antes de guardar.
          </div>
        </Panel>

        <SectionTabs value={section} onChange={setSection} />

        <Panel
          title={`${current.num} · ${current.label.toUpperCase()}`}
          action={sectionTotal && (
            <span className="font-display text-base tabular-nums neon-text hidden sm:block">{formatCop(sectionTotal.perLotCop)}</span>
          )}
        >
          {/* key resets local edits when switching sections */}
          <SectionBody key={section} k={section} cycle={cycle} />
          {section !== 'summary' && (
            <div className="flex flex-wrap gap-2 justify-end border-t border-rg-border/40 pt-3">
              <span className="text-sm text-rg-muted self-center flex-1">Vista previa: los cambios no se guardan todavía.</span>
              <button type="button" disabled className="neon-btn min-h-[48px] text-xs">GUARDAR SECCIÓN</button>
            </div>
          )}
        </Panel>
      </div>
    </FarmShell>
  );
}
