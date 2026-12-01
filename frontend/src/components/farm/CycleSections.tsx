import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Application, CostLine, PhytoCategory, ProductiveCycle } from '../../types/farm';
import { OryzaApiError } from '../../services/api';
import {
  APPLICATION_METHOD_LABELS,
  CHARGE_TYPE_LABELS,
  CHECKLIST_LABELS,
  LABOUR_TYPE_LABELS,
  PHYTO_LABELS,
  SOWING_METHOD_LABELS,
  type CartillaSectionKey,
} from '../../utils/farmLabels';
import { formatDateEs } from '../../utils/formatters';
import CostLineTable, { countProblems, parseCop, parseNum, type LineRules } from './CostLineTable';
import { AddButton, Field } from './ui';

export type EditableSection = Exclude<CartillaSectionKey, 'summary'>;

export interface SectionCtx {
  cycle: ProductiveCycle;
  live: boolean;
  editable: boolean;
  onDirty: () => void;
  onStale: () => void;
  save: (payload: unknown) => Promise<void>;
}

export const SectionContext = createContext<SectionCtx | null>(null);

// The UI edits quantityPerHa only. A phyto `dose` read back from the server
// must equal it or the save is a 422, and a machinery `passesPerHa` would
// silently override it, so both are dropped and the server re-derives them.
function stripDerived(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripDerived);
  if (value && typeof value === 'object') {
    const isLine = 'lineId' in value;
    return Object.fromEntries(Object.entries(value)
      .filter(([k]) => !(isLine && (k === 'dose' || k === 'passesPerHa')))
      .map(([k, v]) => [k, stripDerived(v)]));
  }
  return value;
}

function useSection<T>(initial: () => T, check: (draft: T) => number) {
  const ctx = useContext(SectionContext);
  if (!ctx) throw new Error('useSection outside SectionContext');
  const [draft, setDraft] = useState<T>(initial);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const set = (next: T) => {
    setDraft(next);
    setDirty(true);
    // The last failure described the old draft, not this one.
    setError(null);
    ctx.onDirty();
  };

  const save = async () => {
    const n = check(draft);
    setShowErrors(true);
    if (n > 0) {
      setError(n === 1 ? 'Hay 1 fila incompleta, marcada en rojo. Corrígela antes de guardar.'
                       : `Hay ${n} filas incompletas, marcadas en rojo. Corrígelas antes de guardar.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // On success the page remounts this section with the server's copy.
      await ctx.save(stripDerived(draft));
    } catch (err) {
      if (err instanceof OryzaApiError && err.code === 'stale_write') ctx.onStale();
      setError(err instanceof OryzaApiError ? err.message : 'No se pudo guardar la sección.');
      setSaving(false);
    }
  };

  // Stays in view while scrolling a long section. On a phone it sits above
  // the fixed bottom nav (56px tall plus the safe area).
  const bar = (
    <div className="sticky z-20 bottom-[calc(72px+env(safe-area-inset-bottom))] lg:bottom-0 -mx-1 px-3 py-2 sm:py-3 rounded-lg border border-rg-border bg-rg-bg/95 backdrop-blur-md flex gap-2 items-center">
      <span role={error ? 'alert' : undefined}
        className={`text-xs sm:text-sm flex-1 min-w-0 ${error ? 'text-[#FF5A47]' : dirty ? 'text-rg-accent' : 'text-rg-muted'}`}>
        {!ctx.live ? 'Vista previa: los cambios no se guardan.'
          : !ctx.editable ? 'Siembra cerrada: reábrela para editar.'
          : error ?? (dirty ? (
            <>
              <span className="sm:hidden">Cambios sin guardar.</span>
              <span className="hidden sm:inline">Tienes cambios sin guardar. Pulsa GUARDAR SECCIÓN para enviarlos.</span>
            </>
          ) : (
            <>
              <span className="sm:hidden">Confirma las filas y guarda.</span>
              <span className="hidden sm:inline">Confirma cada fila y luego guarda la sección. Los totales los calcula OryzaMind.</span>
            </>
          ))}
      </span>
      {ctx.live && ctx.editable && (
        <button type="button" disabled={saving} onClick={() => void save()} className="neon-btn min-h-[44px] sm:min-h-[48px] text-xs shrink-0">
          {saving ? 'GUARDANDO…' : 'GUARDAR SECCIÓN'}
        </button>
      )}
    </div>
  );

  const wrap = (body: ReactNode) => (
    <div className="flex flex-col gap-4">
      {/* A closed cycle shows its booklet read-only. */}
      <fieldset disabled={!ctx.editable} className="min-w-0 border-0 p-0 m-0 flex flex-col gap-4">{body}</fieldset>
      {bar}
    </div>
  );

  return { draft, set, showErrors, wrap, area: ctx.cycle.info.areaHectares };
}

function SubHeading({ children }: { children: string }) {
  return <h3 className="font-hud text-lg neon-text-green tracking-wide">{children}</h3>;
}

const clone = <T,>(v: T): T => structuredClone(v);

const FLAT: LineRules = { mode: 'flat' };
const RATE: LineRules = { mode: 'rate' };
const LABOUR: LineRules = { mode: 'rate', choice: { field: 'labourType', 
                            label: 'Tipo de labor', 
                            options: LABOUR_TYPE_LABELS } };
const SOWING_METHOD: LineRules = { mode: 'rate', choice: { field: 'method', 
                                  label: 'Método', 
                                  options: SOWING_METHOD_LABELS, 
                                  required: true } };
const CHARGE: LineRules = { mode: 'flat', choice: { field: 'chargeType', 
                                                    label: 'Tipo de cobro', 
                                                    options: CHARGE_TYPE_LABELS, 
                                                    required: true } };
const APPLICATION: LineRules = { mode: 'rate', choice: { field: 'method', 
                                                          label: 'Método de aplicación', 
                                                          options: APPLICATION_METHOD_LABELS, 
                                                          required: true } };
const LOT_ONLY: LineRules = { mode: 'rate', lotOnly: true };
const HARVEST: LineRules = { mode: 'rate', perLotQuantity: true };
const EXPENSE: LineRules = { mode: 'flat', lotOnly: true };

function Planning({ cycle }: { cycle: ProductiveCycle }) {
  const { draft, set, showErrors, wrap, area } = useSection(
    () => clone(cycle.planning), (d) => countProblems(d.lines, FLAT));
  return wrap(
    <>
      <SubHeading>Lista de planeación</SubHeading>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {Object.entries(CHECKLIST_LABELS).map(([key, label]) => (
          <label key={key} className="hud-panel px-3 py-2 flex items-center gap-3 min-h-[52px] cursor-pointer">
            <input type="checkbox" checked={!!draft.checklist[key]} className="w-5 h-5 accent-[#8CFF4D] shrink-0"
              onChange={(e) => set({ ...draft, checklist: { ...draft.checklist, [key]: e.target.checked } })} />
            <span className="text-base text-rg-text">{label}</span>
          </label>
        ))}
      </div>
      <SubHeading>Costos de planeación</SubHeading>
      <CostLineTable lines={draft.lines} onChange={(lines) => set({ ...draft, lines })}
        area={area} rules={FLAT} conceptLabel="Concepto" showErrors={showErrors} />
    </>,
  );
}

function SoilPreparation({ cycle }: { cycle: ProductiveCycle }) {
  const { draft, set, showErrors, wrap, area } = useSection(
    () => clone(cycle.soilPreparation),
    (d) => countProblems(d.machinery, RATE) + countProblems(d.labour, LABOUR));
  return wrap(
    <>
      <SubHeading>Maquinaria (pases por hectárea)</SubHeading>
      <CostLineTable lines={draft.machinery} onChange={(machinery) => set({ ...draft, machinery })}
        area={area} rules={RATE} conceptLabel="Labor" unitHint="pase" showErrors={showErrors} />
      <SubHeading>Mano de obra</SubHeading>
      <CostLineTable lines={draft.labour} onChange={(labour) => set({ ...draft, labour })}
        area={area} rules={LABOUR} conceptLabel="Labor" unitHint="jornal o contrato" showErrors={showErrors} />
    </>,
  );
}

function Sowing({ cycle }: { cycle: ProductiveCycle }) {
  const { draft, set, showErrors, wrap, area } = useSection(
    () => clone(cycle.sowing),
    (d) => countProblems(d.seed, RATE) + countProblems(d.methods, SOWING_METHOD));
  return wrap(
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Field label="Fecha de siembra">
          <input type="date" className="rg-input farm-field" value={draft.sowingDate ?? ''}
            onChange={(e) => set({ ...draft, sowingDate: e.target.value || null })} />
        </Field>
        <Field label="Fecha de germinación">
          <input type="date" className="rg-input farm-field" value={draft.germinationDate ?? ''}
            onChange={(e) => set({ ...draft, germinationDate: e.target.value || null })} />
        </Field>
        <Field label="Variedad">
          <input className="rg-input farm-field" value={draft.variety ?? ''} maxLength={120}
            onChange={(e) => set({ ...draft, variety: e.target.value || null })} />
        </Field>
        <Field label="¿Semilla certificada?">
          <select className="rg-input farm-field"
            value={draft.certifiedSeed == null ? '' : draft.certifiedSeed ? 'si' : 'no'}
            onChange={(e) => set({ ...draft, certifiedSeed: e.target.value === '' ? null : e.target.value === 'si' })}>
            <option value="">—</option><option value="si">Sí</option><option value="no">No</option>
          </select>
        </Field>
      </div>
      <SubHeading>Semilla</SubHeading>
      <CostLineTable lines={draft.seed} onChange={(seed) => set({ ...draft, seed })}
        area={area} rules={RATE} conceptLabel="Semilla" unitHint="kg" showErrors={showErrors} />
      <SubHeading>Método de siembra</SubHeading>
      <CostLineTable lines={draft.methods} onChange={(methods) => set({ ...draft, methods })}
        area={area} rules={SOWING_METHOD} conceptLabel="Labor" unitHint="bulto o hectárea" showErrors={showErrors} />
      <p className="text-sm text-rg-muted">Si el contrato no incluye la alimentación de los trabajadores, agrégala como una fila de mano de obra.</p>
    </>,
  );
}

function Irrigation({ cycle }: { cycle: ProductiveCycle }) {
  const { draft, set, showErrors, wrap, area } = useSection(
    () => clone(cycle.irrigation),
    (d) => countProblems(d.charges, CHARGE) + countProblems(d.labour, LABOUR));
  return wrap(
    <>
      <SubHeading>Cobros de agua</SubHeading>
      <CostLineTable lines={draft.charges} onChange={(charges) => set({ ...draft, charges })}
        area={area} rules={CHARGE} conceptLabel="Cobro" showErrors={showErrors} />
      <SubHeading>Mano de obra de riego</SubHeading>
      <CostLineTable lines={draft.labour} onChange={(labour) => set({ ...draft, labour })}
        area={area} rules={LABOUR} conceptLabel="Labor" unitHint="jornal" showErrors={showErrors} />
    </>,
  );
}

function Applications({ cycle, phyto }: { cycle: ProductiveCycle; phyto?: boolean }) {
  const noun = phyto ? 'aplicación' : 'abonada';
  const { draft, set, showErrors, wrap, area } = useSection(
    () => clone(phyto ? cycle.phytosanitary : cycle.fertilization),
    (d) => d.reduce((n, a) => n + (phyto && !a.category ? 1 : 0)
      + countProblems(a.products, RATE) + countProblems(a.application, APPLICATION), 0));

  const patch = (num: number, p: Partial<Application>) =>
    set(draft.map((a) => (a.applicationNumber === num ? { ...a, ...p } : a)));
  const add = () => set([...draft, {
    applicationNumber: draft.reduce((m, a) => Math.max(m, a.applicationNumber), 0) + 1,
    date: null, products: [], application: [], ...(phyto ? { target: null } : {}),
  }]);
  const remove = (num: number) => {
    if (window.confirm(`¿Quitar esta ${noun} con todas sus filas?`)) set(draft.filter((a) => a.applicationNumber !== num));
  };

  return wrap(
    <>
      {draft.length === 0 && <p className="text-base text-rg-muted">Sin {noun}s registradas.</p>}
      {draft.map((a, i) => (
        <details key={a.applicationNumber} open={i === draft.length - 1} className="hud-panel p-3 sm:p-4">
          <summary className="cursor-pointer min-h-[44px] flex items-center gap-2 flex-wrap">
            <span className="font-display neon-text-green tracking-wider">{phyto ? 'APLICACIÓN' : 'ABONADA'} {a.applicationNumber}</span>
            <span className="text-base text-rg-muted">{formatDateEs(a.date)}</span>
            {phyto && a.category && <span className="chip">{PHYTO_LABELS[a.category]}</span>}
            {phyto && a.target && <span className="text-base text-rg-text">· {a.target}</span>}
          </summary>
          <div className="flex flex-col gap-4 mt-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Fecha">
                <input type="date" className="rg-input farm-field" value={a.date ?? ''}
                  onChange={(e) => patch(a.applicationNumber, { date: e.target.value || null })} />
              </Field>
              {phyto && (
                <>
                  <Field label="Categoría">
                    <select className="rg-input farm-field" value={a.category ?? ''}
                      onChange={(e) => patch(a.applicationNumber, { category: (e.target.value || undefined) as PhytoCategory | undefined })}>
                      <option value="">Elige…</option>
                      {Object.entries(PHYTO_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </Field>
                  <Field label="Objetivo (plaga, maleza o enfermedad)">
                    <input className="rg-input farm-field" value={a.target ?? ''} maxLength={200}
                      onChange={(e) => patch(a.applicationNumber, { target: e.target.value || null })} />
                  </Field>
                </>
              )}
            </div>
            {phyto && showErrors && !a.category && (
              <p role="alert" className="text-base text-[#FF5A47]">Elige la categoría de esta aplicación.</p>
            )}
            <SubHeading>Productos</SubHeading>
            <CostLineTable lines={a.products} onChange={(products) => patch(a.applicationNumber, { products })}
              area={area} rules={RATE} conceptLabel="Producto" unitHint="bulto/ha, kg/ha, l/ha"
              addLabel="Agregar producto" showErrors={showErrors} />
            {phyto && (
              <p className="text-sm text-rg-muted">
                La dosis que anotas es tu registro. OryzaMind no la usa como recomendación: la dosis correcta está en la etiqueta del producto.
              </p>
            )}
            <SubHeading>Costo de aplicación</SubHeading>
            <CostLineTable lines={a.application} onChange={(application) => patch(a.applicationNumber, { application })}
              area={area} rules={APPLICATION} conceptLabel="Labor" unitHint="jornal, hectárea"
              addLabel="Agregar costo" showErrors={showErrors} />
            <button type="button" onClick={() => remove(a.applicationNumber)}
              className="self-start min-h-[44px] px-3 rounded-md border border-rg-border text-rg-muted hover:text-[#FF5A47] hover:border-[#FF5A47]/60 text-sm">
              Quitar {noun}
            </button>
          </div>
        </details>
      ))}
      <AddButton label={phyto ? 'Agregar aplicación' : 'Agregar abonada'} className="self-start" onClick={add} />
    </>,
  );
}

function LineSection({ cycle, pick, rules, intro, conceptLabel, unitHint }: {
  cycle: ProductiveCycle;
  pick: (c: ProductiveCycle) => CostLine[];
  rules: LineRules;
  intro: string;
  conceptLabel: string;
  unitHint?: string;
}) {
  const { draft, set, showErrors, wrap, area } = useSection(() => clone(pick(cycle)), (d) => countProblems(d, rules));
  return wrap(
    <>
      <p className="text-base text-rg-muted">{intro}</p>
      <CostLineTable lines={draft} onChange={set} area={area} rules={rules}
        conceptLabel={conceptLabel} unitHint={unitHint} showErrors={showErrors} />
    </>,
  );
}

function Harvest({ cycle }: { cycle: ProductiveCycle }) {
  const { draft, set, showErrors, wrap, area } = useSection(
    () => clone(cycle.harvest),
    (d) => countProblems(d.activities, HARVEST) + countProblems(d.feedingFuel, RATE));
  return wrap(
    <>
      <SubHeading>Cosecha y transporte</SubHeading>
      <CostLineTable lines={draft.activities} onChange={(activities) => set({ ...draft, activities })}
        area={area} rules={HARVEST} conceptLabel="Actividad" unitHint="bulto, kg, tonelada" showErrors={showErrors} />
      <SubHeading>Alimentación y combustible</SubHeading>
      <CostLineTable lines={draft.feedingFuel} onChange={(feedingFuel) => set({ ...draft, feedingFuel })}
        area={area} rules={RATE} conceptLabel="Concepto" unitHint="caneca, galón" showErrors={showErrors} />
    </>,
  );
}

function Sale({ cycle }: { cycle: ProductiveCycle }) {
  const { draft, set, wrap } = useSection(() => clone(cycle.sale), () => 0);
  return wrap(
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
      <Field label="Toneladas cosechadas en el lote">
        <input inputMode="decimal" className="rg-input farm-field tabular-nums" defaultValue={draft.tonsPerLot ?? ''} placeholder="0"
          onChange={(e) => set({ ...draft, tonsPerLot: parseNum(e.target.value) })} />
      </Field>
      <Field label="Precio de venta por tonelada (COP)">
        <input inputMode="numeric" className="rg-input farm-field tabular-nums" defaultValue={draft.salePricePerTonCop ?? ''} placeholder="0"
          onChange={(e) => set({ ...draft, salePricePerTonCop: parseCop(e.target.value) })} />
      </Field>
      <p className="sm:col-span-2 text-sm text-rg-muted">Con estos dos datos calculamos tu costo por tonelada, el ingreso y la utilidad.</p>
    </div>,
  );
}

const today = () => new Date().toLocaleDateString('en-CA');

function Notes({ cycle }: { cycle: ProductiveCycle }) {
  const { draft, set, wrap } = useSection(() => clone(cycle.notes), () => 0);
  const [text, setText] = useState('');
  const add = () => {
    if (!text.trim()) return;
    set([...draft, { date: today(), text: text.trim() }]);
    setText('');
  };
  return wrap(
    <>
      {draft.length === 0 && <p className="text-base text-rg-muted">Aún no hay notas.</p>}
      {draft.map((n, i) => (
        <div key={i} className="hud-panel p-3 flex gap-3 items-start">
          <div className="flex-1 min-w-0">
            <div className="text-sm text-rg-muted">{formatDateEs(n.date)}</div>
            <p className="text-base text-rg-text whitespace-pre-line break-words">{n.text}</p>
          </div>
          <button type="button" onClick={() => set(draft.filter((_, j) => j !== i))}
            className="min-h-[40px] px-3 rounded-md border border-rg-border text-rg-muted hover:text-[#FF5A47] hover:border-[#FF5A47]/60 text-sm shrink-0">
            Quitar
          </button>
        </div>
      ))}
      <Field label="Nueva nota" hint="Agrégala y luego guarda la sección.">
        <textarea rows={3} className="rg-input farm-field" value={text} maxLength={2000}
          placeholder="Lo que pasó hoy en el lote…" onChange={(e) => setText(e.target.value)} />
      </Field>
      <AddButton label="Agregar nota" className="self-start" onClick={add} disabled={!text.trim()} />
    </>,
  );
}

export function SectionEditor({ k, cycle }: { k: EditableSection; cycle: ProductiveCycle }) {
  switch (k) {
    case 'planning': return <Planning cycle={cycle} />;
    case 'soil_preparation': return <SoilPreparation cycle={cycle} />;
    case 'sowing': return <Sowing cycle={cycle} />;
    case 'irrigation': return <Irrigation cycle={cycle} />;
    case 'fertilization': return <Applications cycle={cycle} />;
    case 'phytosanitary': return <Applications cycle={cycle} phyto />;
    case 'other_activities':
      return <LineSection cycle={cycle} pick={(c) => c.otherActivities} rules={LOT_ONLY}
        intro="Esta sección se registra por lote, no por hectárea." conceptLabel="Actividad" unitHint="jornal, contrato, dosis" />;
    case 'harvest': return <Harvest cycle={cycle} />;
    case 'other_expenses':
      return <LineSection cycle={cycle} pick={(c) => c.otherExpenses} rules={EXPENSE}
        intro="Gastos indirectos: administración, intereses, UGPP…" conceptLabel="Concepto" />;
    case 'sale': return <Sale cycle={cycle} />;
    case 'notes': return <Notes cycle={cycle} />;
  }
}
