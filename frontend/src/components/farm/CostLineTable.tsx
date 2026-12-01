import { useState } from 'react';
import type { CostLine } from '../../types/farm';
import { formatCop, formatDateEs, formatNumberEs } from '../../utils/formatters';
import { AddButton } from './ui';

// Same as Server's rule for display while typing. The server
// recomputes on save and its numbers win; this never gets sent.
function previewTotals(l: CostLine, area: number): { perHa: number | null; perLot: number } {
  if (l.mode === 'rate') {
    const v = l.unitValueCop ?? 0;
    const lot = (l.quantityPerLot ?? (l.quantityPerHa ?? 0) * area) * v;
    return { perHa: l.quantityPerHa != null ? l.quantityPerHa * v : lot / area, perLot: lot };
  }
  const lot = l.amountPerLotCop ?? (l.amountPerHaCop ?? 0) * area;
  return { perHa: l.amountPerHaCop ?? lot / area, perLot: lot };
}

// Quantities: accepts "1,5" and "1.5", since Colombian keyboards type a decimal comma.
export function parseNum(text: string): number | null {
  const raw = text.trim();
  // With a comma present, dots are thousands separators ("1.500,5").
  const t = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// Pesos are whole numbers, so every dot or comma is a thousands separator:
// "150.000" is 150000, where parseNum would read 150 (fixed).
export function parseCop(text: string): number | null {
  const digits = text.replace(/[^\d]/g, '');
  return digits ? Number(digits) : null;
}

// A required or optional select on the row, for the line kinds that carry one.
export interface LineChoice {
  field: 'method' | 'chargeType' | 'labourType';
  label: string;
  options: Record<string, string>;
  required?: boolean;
}

export interface LineRules {
  mode?: 'rate' | 'flat';
  // Section 6 and other expenses have no per-hectare column; harvest enters both quantities.
  lotOnly?: boolean;
  perLotQuantity?: boolean;
  choice?: LineChoice;
}

// The server's validators (app/models/cycle.py), checked before sending so
// the farmer sees which row is wrong instead of a generic 422.
export function lineProblem(l: CostLine, rules: LineRules): string | null {
  if (!l.concept.trim()) return 'Falta el concepto.';
  const c = rules.choice;
  if (c?.required && !l[c.field]) return `Elige ${c.label.toLowerCase()}.`;
  const nums = [l.quantityPerHa, l.quantityPerLot, l.unitValueCop, l.amountPerHaCop, l.amountPerLotCop];
  if (nums.some((n) => n != null && n < 0)) return 'Los valores no pueden ser negativos.';
  if (l.mode === 'rate') {
    if (l.unitValueCop == null) return 'Falta el valor unitario.';
    if (rules.lotOnly) return l.quantityPerLot == null ? 'Falta la cantidad en el lote.' : null;
    if (rules.perLotQuantity) {
      return l.quantityPerHa == null || l.quantityPerLot == null
        ? 'Faltan la cantidad por hectárea y la del lote.' : null;
    }
    return l.quantityPerHa == null && l.quantityPerLot == null ? 'Falta la cantidad por hectárea.' : null;
  }
  if (rules.lotOnly) return l.amountPerLotCop == null ? 'Falta el valor del lote.' : null;
  return l.amountPerHaCop == null && l.amountPerLotCop == null ? 'Falta el valor por hectárea o del lote.' : null;
}

export const countProblems = (lines: CostLine[], rules: LineRules) =>
  lines.filter((l) => lineProblem(l, rules) !== null).length;

function blank(mode: 'rate' | 'flat'): CostLine {
  return {
    lineId: `new-${Math.random().toString(36).slice(2, 9)}`,
    date: null,
    concept: '',
    mode, unit: null,
    quantityPerHa: null,
    quantityPerLot: null,
    unitValueCop: null,
    amountPerHaCop: null,
    amountPerLotCop: null,
    totalPerHaCop: null,
    totalPerLotCop: 0,
    note: null,
  };
}

export interface CostLineTableProps {
  lines: CostLine[];
  onChange: (lines: CostLine[]) => void;
  area: number;
  rules?: LineRules;
  conceptLabel?: string;
  unitHint?: string;
  addLabel?: string;
  // Set after a save attempt, so a half-typed row is not flagged while typing.
  showErrors?: boolean;
}

export default function CostLineTable({
  lines, onChange, area, rules = {},
  conceptLabel = 'Labor / producto',
  unitHint, addLabel = 'Agregar fila', showErrors,
}: CostLineTableProps) {
  const { mode = 'rate', lotOnly, perLotQuantity, choice } = rules;

  // The server's copy at mount. The section remounts after every save, so a
  // row that differs from it, or is not in it, has not been saved yet.
  const [saved] = useState(() => new Map(lines.map((l) => [l.lineId, JSON.stringify(l)])));
  // Rows open as a form. Saved rows start folded; new rows start open.
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  // A row whose CONFIRMAR FILA found a problem, flagged before any section save.
  const [checked, setChecked] = useState<Set<string>>(() => new Set());

  const toggle = (set: Set<string>, id: string, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(id); else next.delete(id);
    return next;
  };

  const update = (id: string, patch: Partial<CostLine>) =>
    onChange(lines.map((r) => (r.lineId === id ? { ...r, ...patch } : r)));
  const remove = (id: string) => onChange(lines.filter((r) => r.lineId !== id));
  const add = () => {
    const row = blank(mode);
    setOpen((s) => toggle(s, row.lineId, true));
    onChange([...lines, row]);
  };
  const confirm = (r: CostLine) => {
    if (lineProblem(r, rules)) {
      setChecked((s) => toggle(s, r.lineId, true));
      return;
    }
    setChecked((s) => toggle(s, r.lineId, false));
    setOpen((s) => toggle(s, r.lineId, false));
  };

  const sumLot = lines.reduce((a, r) => a + previewTotals(r, area).perLot, 0);

  return (
    <div className="flex flex-col gap-3">
      {lines.length === 0 && (
        <p className="text-base text-rg-muted">Todavía no hay filas en esta sección.</p>
      )}

      {lines.map((r, i) => {
        const t = previewTotals(r, area);
        const issue = lineProblem(r, rules);
        const problem = showErrors || checked.has(r.lineId) ? issue : null;
        // A row with a problem stays open, so the farmer can see what to fix.
        const isOpen = open.has(r.lineId) || problem !== null;
        const unsaved = saved.get(r.lineId) !== JSON.stringify(r);
        const status = (
          <span className={`chip shrink-0 ${unsaved ? '!text-rg-accent !border-rg-accent/60' : 'neon-text-green'}`}>
            {unsaved ? 'SIN GUARDAR' : 'GUARDADO'}
          </span>
        );
        const removeBtn = (
          <button type="button" onClick={() => remove(r.lineId)}
            className="min-h-[40px] px-3 rounded-md border border-rg-border text-rg-muted hover:text-[#FF5A47] hover:border-[#FF5A47]/60 text-sm">
            Quitar
          </button>
        );

        if (!isOpen) {
          const detail = r.mode === 'rate'
            ? `${formatNumberEs(r.quantityPerLot ?? r.quantityPerHa)} ${r.unit ?? ''}${r.quantityPerLot == null ? '/ha' : ' en el lote'} × ${formatCop(r.unitValueCop)}`
            : r.amountPerLotCop != null ? 'valor del lote' : `${formatCop(r.amountPerHaCop)}/ha`;
          return (
            // Phone: what it is on top, amount and actions below. Desktop: one line.
            <article key={r.lineId} className="hud-panel px-3 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 fade-in">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <span className="chip shrink-0">FILA {i + 1}</span>
                <div className="min-w-0">
                  <div className="text-base text-rg-text truncate">{r.concept}</div>
                  <div className="text-sm text-rg-muted truncate">
                    {r.date ? `${formatDateEs(r.date)} · ` : ''}{detail}
                    {choice && r[choice.field] ? ` · ${choice.options[r[choice.field] as string] ?? r[choice.field]}` : ''}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 sm:gap-3">
                <span className="font-display tabular-nums text-base neon-text-green shrink-0">{formatCop(Math.round(t.perLot))}</span>
                {/* Saved is the normal state; on a phone only the exception is tagged. */}
                <span className={unsaved ? 'contents' : 'hidden sm:contents'}>{status}</span>
                <div className="flex-1 sm:hidden" />
                <button type="button" onClick={() => setOpen((s) => toggle(s, r.lineId, true))}
                  className="neon-btn neon-btn-ghost min-h-[40px] text-xs shrink-0 !px-3">EDITAR</button>
                {removeBtn}
              </div>
            </article>
          );
        }

        return (
          <article key={r.lineId}
            className={`hud-panel p-3 sm:p-4 flex flex-col gap-3 fade-in ${problem ? '!border-[#FF5A47]/70' : ''}`}>
            <div className="flex items-center gap-2">
              <span className="chip">FILA {i + 1}</span>
              {status}
              <div className="flex-1" />
              {removeBtn}
            </div>

            {problem && <p role="alert" className="text-base text-[#FF5A47]">{problem}</p>}

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <label className="sm:col-span-2">
                <span className="farm-label">{conceptLabel}</span>
                <input className="rg-input farm-field" value={r.concept} placeholder="Ej: Rastreada" maxLength={200}
                  onChange={(e) => update(r.lineId, { concept: e.target.value })} />
              </label>
              <label>
                <span className="farm-label">Fecha</span>
                <input type="date" className="rg-input farm-field" value={r.date ?? ''}
                  onChange={(e) => update(r.lineId, { date: e.target.value || null })} />
              </label>
              <label>
                <span className="farm-label">Unidad</span>
                <input className="rg-input farm-field" value={r.unit ?? ''} placeholder={unitHint ?? 'jornal, kg, pase…'} maxLength={40}
                  onChange={(e) => update(r.lineId, { unit: e.target.value || null })} />
              </label>

              {choice && (
                <label>
                  <span className="farm-label">{choice.label}{choice.required ? '' : ' (opcional)'}</span>
                  <select className="rg-input farm-field" value={r[choice.field] ?? ''}
                    onChange={(e) => update(r.lineId, { [choice.field]: e.target.value || null })}>
                    <option value="">{choice.required ? 'Elige…' : '—'}</option>
                    {Object.entries(choice.options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </label>
              )}

              {r.mode === 'rate' ? (
                <>
                  {!lotOnly && (
                    <label>
                      <span className="farm-label">Cantidad por hectárea</span>
                      <input inputMode="decimal" className="rg-input farm-field tabular-nums"
                        defaultValue={r.quantityPerHa ?? ''} placeholder="0"
                        onChange={(e) => update(r.lineId, { quantityPerHa: parseNum(e.target.value) })} />
                    </label>
                  )}
                  {(perLotQuantity || lotOnly) && (
                    <label>
                      <span className="farm-label">Cantidad en el lote</span>
                      <input inputMode="decimal" className="rg-input farm-field tabular-nums"
                        defaultValue={r.quantityPerLot ?? ''} placeholder="0"
                        onChange={(e) => update(r.lineId, { quantityPerLot: parseNum(e.target.value) })} />
                    </label>
                  )}
                  <label>
                    <span className="farm-label">Valor unitario (COP)</span>
                    <input inputMode="numeric" className="rg-input farm-field tabular-nums"
                      defaultValue={r.unitValueCop ?? ''} placeholder="0"
                      onChange={(e) => update(r.lineId, { unitValueCop: parseCop(e.target.value) })} />
                  </label>
                </>
              ) : (
                <>
                  {!lotOnly && (
                    <label>
                      <span className="farm-label">Valor por hectárea (COP)</span>
                      <input inputMode="numeric" className="rg-input farm-field tabular-nums"
                        defaultValue={r.amountPerHaCop ?? ''} placeholder="0"
                        onChange={(e) => update(r.lineId, { amountPerHaCop: parseCop(e.target.value),
                        amountPerLotCop: null })} />
                    </label>
                  )}
                  <label>
                    <span className="farm-label">Valor del lote (COP)</span>
                    <input inputMode="numeric" className="rg-input farm-field tabular-nums"
                      defaultValue={r.amountPerLotCop ?? ''} placeholder="0"
                      onChange={(e) => update(r.lineId, { amountPerLotCop: parseCop(e.target.value),
                      amountPerHaCop: null })} />
                  </label>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-end gap-3 border-t border-rg-border/40 pt-3">
              {!lotOnly && (
                <div>
                  <div className="font-hud text-sm text-rg-muted">Total por hectárea · calculado</div>
                  <div className="font-display tabular-nums text-base text-rg-text">{formatCop(t.perHa == null ? null : Math.round(t.perHa))}</div>
                </div>
              )}
              <div>
                <div className="font-hud text-sm text-rg-muted">Total del lote · calculado</div>
                <div className="font-display tabular-nums text-base neon-text-green">{formatCop(Math.round(t.perLot))}</div>
              </div>
              <div className="flex-1" />
              {/* Checks this row and folds it. GUARDAR SECCIÓN sends it. */}
              <button type="button" onClick={() => confirm(r)} className="neon-btn min-h-[44px] text-xs">
                CONFIRMAR FILA
              </button>
            </div>
          </article>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <AddButton label={addLabel} onClick={add} />
        <div className="flex-1" />
        <div className="text-right">
          <div className="font-hud text-sm text-rg-muted">Total de la sección (lote)</div>
          <div className="font-display text-lg tabular-nums neon-text">{formatCop(Math.round(sumLot))}</div>
        </div>
      </div>
    </div>
  );
}
