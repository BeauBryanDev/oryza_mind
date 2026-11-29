import { useState } from 'react';
import type { Diagnosis, Verdict } from '../../types/farm';
import { VERDICT_LABELS, diseaseEs } from '../../utils/farmLabels';
import { formatDateEs, formatPctEs } from '../../utils/formatters';
import { cn } from '../../utils/cn';
import panicleIcon from '../../assets/panicle.png';
import riceLeafIcon from '../../assets/rice_leaf_icon.svg';
import { IconImg } from './ui';

// The leaf model was right about 6 times in 10 on field photos, so an
// unreviewed reading is "what the model read", never stated as fact (§12.2).
export default function DiagnosisTimeline({ items }: { items: Diagnosis[] }) {
  // Phase 1: verdicts change locally only. Phase 5 sends PATCH /diagnoses/{id}.
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>({});

  if (items.length === 0) {
    return <p className="text-base text-rg-muted">Aún no hay fotos analizadas en esta siembra.</p>;
  }

  return (
    <ol className="flex flex-col gap-3">
      {items.map((d) => {
        const verdict = verdicts[d.id] ?? d.farmerVerdict;
        const disputed = verdict === 'disputed';
        return (
          <li key={d.id} className={cn('hud-panel p-3 sm:p-4 flex flex-col gap-2 fade-in', disputed && 'opacity-60')}>
            <div className="flex items-center gap-3">
              <IconImg src={d.kind === 'leaf' ? riceLeafIcon : panicleIcon} alt="" size={38} />
              <div className="min-w-0 flex-1">
                <div className="font-hud text-base text-rg-text">
                  {d.kind === 'leaf' ? 'Foto de hoja' : 'Foto de espiga'} · {formatDateEs(d.takenAt)}
                </div>
                <div className="text-sm text-rg-muted">
                  {d.daysAfterSowing != null ? `${d.daysAfterSowing} días después de la siembra · ` : ''}
                  {d.imageCount} {d.imageCount === 1 ? 'foto' : 'fotos'}
                </div>
              </div>
            </div>

            <div className="text-base">
              {d.leaf && (d.leaf.findings.length === 0
                ? <span className="neon-text-green">El modelo no encontró enfermedad.</span>
                : d.leaf.findings.map((f) => (
                    <p key={f.name} className="text-rg-text">
                      {verdict === 'confirmed' ? '' : 'El modelo leyó '}
                      <span className="neon-text-green">{diseaseEs(f.name)}</span>
                      <span className="tabular-nums text-rg-muted"> · {formatPctEs(f.affectedRatio)} de la foto</span>
                    </p>
                  )))}
              {d.panicle && (
                <span className={d.panicle.overallLabel === 'HEALTHY' ? 'neon-text-green' : 'text-[#FF5A47]'}>
                  {d.panicle.overallLabel === 'HEALTHY' ? 'Espiga sana' : 'Espiga con problemas'}
                  {d.panicle.uncertainCount > 0 && <span className="text-rg-muted"> · resultado dudoso</span>}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className={cn('chip', verdict === 'confirmed' ? 'neon-text-green' : verdict === 'disputed' ? '!text-[#FF5A47] !border-[#FF5A47]/50' : '!text-rg-accent !border-rg-accent/50')}>
                {VERDICT_LABELS[verdict]}
              </span>
              <div className="flex-1" />
              {verdict === 'unreviewed' && (
                <>
                  <button type="button" onClick={() => setVerdicts((v) => ({ ...v, [d.id]: 'confirmed' }))}
                    className="neon-btn min-h-[44px] text-xs">CONFIRMAR</button>
                  <button type="button" onClick={() => setVerdicts((v) => ({ ...v, [d.id]: 'disputed' }))}
                    className="neon-btn neon-btn-ghost min-h-[44px] text-xs">NO ES CORRECTO</button>
                </>
              )}
            </div>
            {disputed && (
              <p className="text-sm text-rg-muted">
                Lo marcaste como incorrecto: queda en tu historial pero no se usa para recomendaciones ni recordatorios.
              </p>
            )}
            {d.farmerNote && <p className="text-sm text-rg-muted">Tu nota: “{d.farmerNote}”</p>}
          </li>
        );
      })}
    </ol>
  );
}
