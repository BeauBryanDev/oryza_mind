import type { CycleSummaryLike, FollowUp, Plot } from '../../types/farm';
import { hrefFor } from '../../hooks/useHashRoute';
import { STATUS_LABELS, SYSTEM_LABELS, diseaseEs } from '../../utils/farmLabels';
import { daysSince, formatCop, formatDateEs, formatNumberEs } from '../../utils/formatters';
import { cn } from '../../utils/cn';
import riceIcon from '../../assets/rice.png';
import panicleIcon from '../../assets/panicle.png';
import riceLeafIcon from '../../assets/rice_leaf_icon.svg';
import { IconImg } from './ui';

export function PlotCard({ plot, activeCycle }: { plot: Plot; activeCycle?: string }) {
  return (
    <a
      href={hrefFor({ name: 'plot', id: plot.id })}
      className="hud-panel p-3 sm:p-4 flex items-center gap-3 min-h-[72px] hover:border-rg-neon/70 transition fade-in"
    >
      <div className="hud-panel p-1.5 shrink-0"><IconImg src={riceIcon} alt="" size={40} /></div>
      <div className="min-w-0 flex-1">
        <div className="font-display text-sm sm:text-base neon-text-green tracking-wider truncate">{plot.lotName}</div>
        <div className="text-base text-rg-text truncate">{plot.farmName}</div>
        <div className="text-sm text-rg-muted truncate">
          {formatNumberEs(plot.areaHectares)} ha{plot.vereda ? ` · vereda ${plot.vereda}` : ''}
          {plot.municipality ? ` · ${plot.municipality}` : ''}
        </div>
      </div>
      {activeCycle && <span className="chip shrink-0">{activeCycle}</span>}
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-rg-muted shrink-0"><path d="M9 18l6-6-6-6" /></svg>
    </a>
  );
}

export function StatusChip({ status }: { status: CycleSummaryLike['status'] }) {
  const tone = status === 'active' ? 'neon-text-green border-rg-neon/60'
    : status === 'closed' ? 'text-rg-muted border-rg-border' : 'text-rg-accent border-rg-accent/60';
  return <span className={cn('chip', tone)}>{STATUS_LABELS[status]}</span>;
}

export function CycleCard({ cycle, lotName }: { cycle: CycleSummaryLike; lotName?: string }) {
  const das = daysSince(cycle.sowingDate);
  return (
    <a
      href={hrefFor({ name: 'cycle', id: cycle.id })}
      className="hud-panel hud-panel-strong p-4 flex flex-col gap-3 hover:border-rg-neon transition fade-in"
    >
      <div className="flex items-center gap-2 flex-wrap">
        <span className="font-display neon-text tracking-widest text-lg">{cycle.info.year}-{cycle.info.semester}</span>
        <StatusChip status={cycle.status} />
        <span className="chip">{SYSTEM_LABELS[cycle.info.system]}</span>
      </div>
      {lotName && <div className="text-base text-rg-text">{lotName}</div>}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="font-hud text-sm text-rg-muted">Días de siembra</div>
          <div className="font-display text-2xl tabular-nums neon-text-green">{das ?? '—'}</div>
          <div className="text-sm text-rg-muted">{cycle.sowingDate ? `desde ${formatDateEs(cycle.sowingDate)}` : 'Sin fecha de siembra'}</div>
        </div>
        <div>
          <div className="font-hud text-sm text-rg-muted">Costo por hectárea</div>
          <div className="font-display text-lg tabular-nums text-rg-text">{formatCop(cycle.totals.costPerHectareCop)}</div>
          <div className="text-sm text-rg-muted">{formatNumberEs(cycle.info.areaHectares)} ha</div>
        </div>
      </div>
      <span className="font-hud text-sm text-rg-accent tracking-wider">ABRIR CARTILLA →</span>
    </a>
  );
}

export function FollowUpList({ items }: { items: FollowUp[] }) {
  if (items.length === 0) {
    return <p className="text-base text-rg-muted">No tienes revisiones pendientes.</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {items.map((f) => (
        <li key={f.id} className={cn('hud-panel p-3 flex items-center gap-3', f.isDue && 'border-rg-accent/70')}>
          <IconImg src={f.disease ? riceLeafIcon : panicleIcon} alt="" size={36} />
          <div className="min-w-0 flex-1">
            <div className="text-base text-rg-text">
              Volver a fotografiar: <span className="neon-text-green">{diseaseEs(f.disease)}</span>
            </div>
            <div className="text-sm text-rg-muted">
              {f.reason === 'recheck_after_treatment' ? 'Después de la aplicación' : 'Después de la detección'}
              {' · '}{f.isDue ? 'ya toca' : `el ${formatDateEs(f.dueAt)}`}
            </div>
          </div>
          {f.isDue ? <span className="chip !text-rg-accent !border-rg-accent/60">HOY</span>
                   : <span className="chip">PENDIENTE</span>}
        </li>
      ))}
    </ul>
  );
}
