import type { BenchmarkRow, CostBenchmark, CycleInfo, Totals } from '../../types/farm';
import { formatCop } from '../../utils/formatters';
import { cn } from '../../utils/cn';
import { Stat } from './ui';

const LOSS = 'text-[#FF5A47]';

export function TotalsPanel({ totals }: { totals: Totals }) {
  const profit = totals.netProfitCop;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <Stat label="Costo de labores" value={formatCop(totals.labourCostCop)} />
        <Stat label="Otros gastos" value={formatCop(totals.otherExpensesCop)} />
        <Stat label="Costo total del lote" value={formatCop(totals.totalLotCostCop)} />
        <Stat label="Costo por hectárea" value={formatCop(totals.costPerHectareCop)} />
        <Stat label="Costo por tonelada" value={formatCop(totals.costPerTonCop)} tone={totals.costPerTonCop == null ? 'muted' : undefined} />
        <Stat label="Ingreso bruto" value={formatCop(totals.grossIncomeCop)} tone={totals.grossIncomeCop == null ? 'muted' : undefined} />
      </div>
      <div className="hud-panel hud-panel-strong p-4 flex items-center justify-between gap-3">
        <div>
          <div className="font-hud text-base text-rg-muted">Utilidad</div>
          <div className="text-sm text-rg-muted">Ingreso bruto menos costo total</div>
        </div>
        <div className={cn('font-display text-2xl tabular-nums', profit == null ? 'text-rg-muted' : profit < 0 ? LOSS : 'neon-text')}>
          {formatCop(profit)}
        </div>
      </div>
      {totals.costPerTonCop == null && (
        <p className="text-sm text-rg-muted">Registra las toneladas y el precio de venta en <b>Venta</b> para ver costo por tonelada y utilidad.</p>
      )}
      <p className="text-sm text-rg-muted">Todos los totales los calcula OryzaMind a partir de tus filas.</p>
    </div>
  );
}

// The national series is irrigated, first semester. System and semester make
// the comparison approximate; a year gap alone is only a note (as the server rules).
function approximateEs(info: CycleInfo, b: CostBenchmark): string[] {
  const out: string[] = [];
  if (info.system !== b.benchmarkSystem) out.push('tu siembra no es de riego y la cifra nacional sí');
  if (info.semester !== 'I') out.push('tu siembra es del segundo semestre y la cifra nacional es del primero');
  return out;
}

// Nothing recorded is missing data, not a saving; a -100 % would read as one.
const unrecorded = (r: BenchmarkRow) => r.category !== 'TOTAL' && r.farmerPerHaCop === 0;

export function BenchmarkTable({ benchmark, info }: { benchmark: CostBenchmark; info: CycleInfo }) {
  const reasons = approximateEs(info, benchmark);
  const missing = benchmark.rows.filter(unrecorded);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn('chip', benchmark.comparable ? 'neon-text-green' : '!text-rg-accent !border-rg-accent/60')}>
          {benchmark.comparable ? 'COMPARABLE' : 'COMPARACIÓN APROXIMADA'}
        </span>
        <span className="text-sm text-rg-muted">
          FEDEARROZ {benchmark.benchmarkYear} · {benchmark.benchmarkSystem} · {benchmark.benchmarkPeriod} · {benchmark.benchmarkScope}
        </span>
      </div>
      {!benchmark.comparable && reasons.length > 0 && (
        <p className="text-sm text-rg-accent">Aproximada porque {reasons.join('; ')}.</p>
      )}
      {info.year !== benchmark.benchmarkYear && (
        <p className="text-sm text-rg-muted">Nota: tu siembra es de {info.year} y la cifra nacional más reciente es de {benchmark.benchmarkYear}.</p>
      )}

      <div className="flex flex-col gap-2">
        {[...benchmark.rows, benchmark.total].map((r) => {
          const none = unrecorded(r);
          const over = !none && (r.differenceCop ?? 0) > 0;
          const total = r.category === 'TOTAL';
          return (
            <div key={r.category} className={cn('hud-panel p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 items-center', total && 'hud-panel-strong')}>
              <div className={cn('col-span-2 sm:col-span-1 font-hud text-base', total ? 'neon-text' : 'text-rg-text')}>{r.category}</div>
              <div>
                <div className="text-xs text-rg-muted">Tu costo/ha</div>
                <div className={cn('font-display text-base tabular-nums', none ? 'text-rg-muted' : 'neon-text-green')}>
                  {none ? 'Sin registrar' : formatCop(r.farmerPerHaCop)}
                </div>
              </div>
              <div>
                <div className="text-xs text-rg-muted">Nacional/ha</div>
                <div className="font-display text-base tabular-nums text-rg-text">{formatCop(r.nationalPerHaCop)}</div>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <div className="text-xs text-rg-muted">Diferencia</div>
                <div className={cn('font-display text-base tabular-nums', over ? 'text-rg-accent' : 'text-rg-muted')}>
                  {none || r.differenceCop == null ? '—' : `${over ? '+' : ''}${formatCop(r.differenceCop)}`}
                  {!none && r.differencePct != null && <span className="text-sm"> ({over ? '+' : ''}{r.differencePct.toLocaleString('es-CO')} %)</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {missing.length > 0 && (
        <p className="text-sm text-rg-accent">
          El TOTAL solo suma lo que has registrado. Sin registrar: {missing.map((r) => r.category).join(', ')}.
        </p>
      )}

      <details className="hud-panel p-3">
        <summary className="cursor-pointer font-hud text-base text-rg-muted min-h-[32px]">Condiciones de uso de FEDEARROZ</summary>
        <p className="mt-2 text-sm text-rg-muted whitespace-pre-line">{benchmark.usageConditions}</p>
      </details>
      <p className="text-sm text-rg-muted">{benchmark.disclaimer}</p>
    </div>
  );
}
