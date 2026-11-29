import { useState } from 'react';
import type { CostLine } from '../../types/farm';
import { formatCop, formatDateEs } from '../../utils/formatters';
import { AddButton } from './ui';

// Mirrors the server's §3.0 rule for display while typing. The server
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

// Accepts "1,5" and "1.5": Colombian keyboards type a decimal comma.
function parseNum(text: string): number | null {
  const raw = text.trim();
  // With a comma present, dots are thousands separators ("1.500,5").
  const t = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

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
  area: number;
  mode?: 'rate' | 'flat';
  conceptLabel?: string;
  unitHint?: string;
  // Section 6 has no per-hectare column; harvest enters both quantities.
  perLotQuantity?: boolean;
  lotOnly?: boolean;
  addLabel?: string;
}

export default function CostLineTable({
  lines, area, mode = 'rate', 
  conceptLabel = 'Labor / producto',
  unitHint, perLotQuantity, 
  lotOnly, addLabel = 'Agregar fila',
}: CostLineTableProps) {

  const [rows, setRows] = useState<CostLine[]>(lines);

  const update = (id: string, patch: Partial<CostLine>) =>
    setRows((rs) => rs.map((r) => (r.lineId === id ? { ...r, ...patch } : r)));
  const remove = (id: string) => setRows((rs) => rs.filter((r) => r.lineId !== id));

  const sumLot = rows.reduce((a, r) => a + previewTotals(r, area).perLot, 0);

  return (
    <div className="flex flex-col gap-3">
      {rows.length === 0 && (
        <p className="text-base text-rg-muted">Todavía no hay filas en esta sección.</p>
      )}

      {rows.map((r, i) => {
        const t = previewTotals(r, area);
        return (
          <article key={r.lineId} className="hud-panel p-3 sm:p-4 flex flex-col gap-3 fade-in">
            <div className="flex items-center gap-2">
              <span className="chip">FILA {i + 1}</span>
              <span className="text-sm text-rg-muted">{formatDateEs(r.date)}</span>
              <div className="flex-1" />
              <button
                type="button"
                onClick={() => remove(r.lineId)}
                className="min-h-[40px] px-3 rounded-md border border-rg-border text-rg-muted hover:text-[#FF5A47] hover:border-[#FF5A47]/60 text-sm"
              >
                Quitar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <label className="sm:col-span-2">
                <span className="farm-label">{conceptLabel}</span>
                <input className="rg-input farm-field" value={r.concept} placeholder="Ej: Rastreada"
                  onChange={(e) => update(r.lineId, { concept: e.target.value })} />
              </label>
              <label>
                <span className="farm-label">Fecha</span>
                <input type="date" className="rg-input farm-field" value={r.date ?? ''}
                  onChange={(e) => update(r.lineId, { date: e.target.value || null })} />
              </label>
              <label>
                <span className="farm-label">Unidad</span>
                <input className="rg-input farm-field" value={r.unit ?? ''} placeholder={unitHint ?? 'jornal, kg, pase…'}
                  onChange={(e) => update(r.lineId, { unit: e.target.value || null })} />
              </label>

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
                      onChange={(e) => update(r.lineId, { unitValueCop: parseNum(e.target.value) })} />
                  </label>
                </>
              ) : (
                <>
                  {!lotOnly && (
                    <label>
                      <span className="farm-label">Valor por hectárea (COP)</span>
                      <input inputMode="numeric" className="rg-input farm-field tabular-nums"
                        defaultValue={r.amountPerHaCop ?? ''} placeholder="0"
                        onChange={(e) => update(r.lineId, { amountPerHaCop: parseNum(e.target.value), 
                        amountPerLotCop: null })} />
                    </label>
                  )}
                  <label>
                    <span className="farm-label">Valor del lote (COP)</span>
                    <input inputMode="numeric" className="rg-input farm-field tabular-nums"
                      defaultValue={r.amountPerLotCop ?? ''} placeholder="0"
                      onChange={(e) => update(r.lineId, { amountPerLotCop: parseNum(e.target.value), 
                      amountPerHaCop: null })} />
                  </label>
                </>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-rg-border/40 pt-3">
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
            </div>
          </article>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <AddButton label={addLabel} onClick={() => setRows((rs) => [...rs, blank(mode)])} />
        <div className="flex-1" />
        <div className="text-right">
          <div className="font-hud text-sm text-rg-muted">Total de la sección (lote)</div>
          <div className="font-display text-lg tabular-nums neon-text">{formatCop(Math.round(sumLot))}</div>
        </div>
      </div>
    </div>
  );
}
