import { useEffect, useMemo, useState } from 'react';
import type { PhotoKind, PhotoRun } from '../../services/farmDataService';
import { OryzaApiError } from '../../services/api';
import { useFarmStore } from '../../stores/farmStore';
import { ACCEPTED_FORMATS, MAX_FILE_SIZE_MB, MAX_IMAGES } from '../../utils/constants';
import { SEVERITY_LABELS_ES, diseaseEs } from '../../utils/farmLabels';
import { formatPctEs } from '../../utils/formatters';
import { cn } from '../../utils/cn';

function checkFiles(files: File[]): string | null {
  if (files.length > MAX_IMAGES) return `Máximo ${MAX_IMAGES} fotos por análisis.`;
  for (const f of files) {
    if (!ACCEPTED_FORMATS.includes(f.type)) return `${f.name} no es una foto JPG, PNG o WEBP.`;
    if (f.size > MAX_FILE_SIZE_MB * 1024 * 1024) return `${f.name} pesa más de ${MAX_FILE_SIZE_MB} MB.`;
  }
  return null;
}

function Recommendations({ items }: { items: string[] | null }) {
  if (!items?.length) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <h4 className="font-hud text-base neon-text-green tracking-wide">Recomendaciones</h4>
      <ul className="list-disc pl-5 flex flex-col gap-1">
        {items.map((r, i) => <li key={i} className="text-base text-rg-text">{r}</li>)}
      </ul>
    </div>
  );
}

// The answer to "is this correct?", sent to the stored record of this run.
function Verdict({ diagnosisId }: { diagnosisId: string | null }) {
  const review = useFarmStore((s) => s.reviewDiagnosis);
  // The same record is listed under "Fotos de esta siembra"; an answer given
  // there must close the question here too, so read it from the store.
  const stored = useFarmStore((s) => s.diagnoses.find((d) => d.id === diagnosisId)?.farmerVerdict);
  const [local, setVerdict] = useState<'confirmed' | 'disputed' | null>(null);
  const verdict = local ?? (stored && stored !== 'unreviewed' ? stored : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!diagnosisId) {
    return <p className="text-sm text-rg-accent">El análisis se hizo, pero no se pudo guardar en tu historial.</p>;
  }
  if (verdict) {
    return (
      <p className="text-base neon-text-green">
        {verdict === 'confirmed' ? 'Gracias. Quedó confirmado en tu historial.'
          : 'Quedó marcado como incorrecto: no se usa para recomendaciones ni recordatorios.'}
      </p>
    );
  }
  const decide = async (v: 'confirmed' | 'disputed') => {
    setBusy(true);
    setError(null);
    try {
      await review(diagnosisId, v, null);
      setVerdict(v);
    } catch (err) {
      setError(err instanceof OryzaApiError ? err.message : 'No se pudo guardar tu respuesta.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-base text-rg-text flex-1 min-w-[10rem]">¿Es correcto lo que leyó el modelo?</span>
      <button type="button" disabled={busy} onClick={() => void decide('confirmed')} className="neon-btn min-h-[44px] text-xs">CONFIRMAR</button>
      <button type="button" disabled={busy} onClick={() => void decide('disputed')} className="neon-btn neon-btn-ghost min-h-[44px] text-xs">NO ES CORRECTO</button>
      {error && <p role="alert" className="w-full text-sm text-[#FF5A47]">{error}</p>}
    </div>
  );
}

function Result({ run }: { run: PhotoRun }) {
  if (run.leaf) {
    const r = run.leaf;
    return (
      <div className="flex flex-col gap-3">
        {r.diseases.length === 0 ? (
          <p className="text-base neon-text-green">El modelo no encontró enfermedad en estas fotos.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {r.diseases.map((f) => (
              <li key={f.name} className="hud-panel px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-base text-rg-text">El modelo leyó <span className="neon-text-green">{diseaseEs(f.name)}</span></span>
                <span className="text-sm text-rg-muted tabular-nums">{formatPctEs(f.affectedRatio)} de la foto</span>
                <span className="chip">Severidad {SEVERITY_LABELS_ES[f.severity] ?? f.severity}</span>
              </li>
            ))}
          </ul>
        )}
        {r.segmentations.some((s) => s.overlayUrl) && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {r.segmentations.filter((s) => s.overlayUrl).map((s) => (
              <img key={s.imageIndex} src={s.overlayUrl} alt={`Foto ${s.imageIndex + 1} con las lesiones marcadas`}
                className="w-full rounded-md border border-rg-border" />
            ))}
          </div>
        )}
        <Recommendations items={r.recommendations} />
      </div>
    );
  }
  const r = run.panicle!;
  return (
    <div className="flex flex-col gap-3">
      <p className={cn('text-lg font-hud', r.overallLabel === 'HEALTHY' ? 'neon-text-green' : 'text-[#FF5A47]')}>
        {r.overallLabel === 'HEALTHY' ? 'Espiga sana' : 'Espiga con problemas'}
      </p>
      <ul className="flex flex-col gap-1">
        {r.predictions.map((p) => (
          <li key={p.imageIndex} className="text-sm text-rg-muted tabular-nums">
            Foto {p.imageIndex + 1}: {p.label === 'HEALTHY' ? 'sana' : 'con problemas'} · confianza {formatPctEs(p.confidence, 0)}
            {p.uncertain ? ' · resultado dudoso' : ''}
          </li>
        ))}
      </ul>
      {/* An ungrounded answer has no citations and no doses by construction; say so. */}
      {!r.grounded && (
        <p className="rounded-md border border-rg-accent/50 bg-rg-accent/10 px-3 py-2 text-sm text-rg-accent">
          Esta orientación no viene de las fuentes de OryzaMind. Confírmala con tu asistente técnico.
        </p>
      )}
      {r.assessment && <p className="text-base text-rg-text whitespace-pre-line">{r.assessment}</p>}
      <Recommendations items={r.recommendations} />
    </div>
  );
}

export default function CyclePhotoPanel({ cycleId, live, onClose, onAsk }: {
  cycleId: string;
  live: boolean;
  onClose: () => void;
  // Opens the cycle chat with this photo attached to the next question.
  onAsk: (diagnosisId: string) => void;
}) {
  const runPhoto = useFarmStore((s) => s.runPhoto);
  const [kind, setKind] = useState<PhotoKind>('leaf');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [run, setRun] = useState<PhotoRun | null>(null);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const pick = (list: FileList | null) => {
    const next = [...files, ...Array.from(list ?? [])];
    const problem = checkFiles(next);
    setError(problem);
    if (!problem) setFiles(next);
  };

  const analyze = async () => {
    setBusy(true);
    setError(null);
    try {
      setRun(await runPhoto(cycleId, kind, files));
    } catch (err) {
      setError(err instanceof OryzaApiError ? err.message : 'No se pudo analizar la foto.');
    } finally {
      setBusy(false);
    }
  };

  const again = () => {
    setRun(null);
    setFiles([]);
    setError(null);
  };

  return (
    <section className="hud-panel hud-panel-strong p-4 flex flex-col gap-4 fade-in" aria-label="Analizar foto">
      <div className="flex items-center gap-2">
        <h2 className="font-display neon-text-green tracking-widest text-base flex-1">FOTO DE ESTA SIEMBRA</h2>
        <button type="button" onClick={onClose} className="neon-btn neon-btn-ghost min-h-[40px] text-xs">CERRAR</button>
      </div>

      {run ? (
        <>
          <Result run={run} />
          <p className="text-sm text-rg-muted">
            Es la lectura de un modelo, no un diagnóstico definitivo.
            {run.kind === 'leaf' ? ' En fotos de campo, el modelo de hoja acertó cerca de 6 de cada 10 veces.' : ''}
          </p>
          <Verdict diagnosisId={run.diagnosisId} />
          <div className="flex flex-wrap gap-2">
            {run.diagnosisId && (
              <button type="button" onClick={() => onAsk(run.diagnosisId!)} className="neon-btn min-h-[44px] text-xs">
                PREGUNTAR SOBRE ESTA FOTO
              </button>
            )}
            <button type="button" onClick={again} className="neon-btn neon-btn-ghost min-h-[44px] text-xs">OTRA FOTO</button>
          </div>
        </>
      ) : (
        <>
          <div role="radiogroup" aria-label="Tipo de foto" className="grid grid-cols-2 gap-2">
            {(['leaf', 'panicle'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k}
                onClick={() => { setKind(k); setFiles([]); setError(null); }}
                className={cn('min-h-[52px] rounded-lg border font-hud text-base font-semibold transition',
                  kind === k ? 'border-rg-accent bg-rg-accent/10 neon-text' : 'border-rg-border text-rg-muted hover:text-rg-neon')}>
                {k === 'leaf' ? 'Hoja' : 'Espiga'}
              </button>
            ))}
          </div>
          <p className="text-sm text-rg-muted">
            {kind === 'leaf'
              ? 'Una hoja de cerca, con buena luz. Detecta seis enfermedades de la hoja.'
              : 'La espiga (panícula) de cerca. Dice si se ve sana o con problemas; no nombra la enfermedad.'}
          </p>

          <label className={cn('neon-btn neon-btn-ghost min-h-[52px] text-xs cursor-pointer self-start', (files.length >= MAX_IMAGES || busy) && 'opacity-50 pointer-events-none')}>
            {files.length ? 'AGREGAR OTRA FOTO' : 'ELEGIR O TOMAR FOTO'}
            <input type="file" accept={ACCEPTED_FORMATS.join(',')} multiple className="sr-only"
              onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
          </label>

          {files.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {previews.map((u, i) => (
                <div key={u} className="relative">
                  <img src={u} alt={`Foto ${i + 1}`} className="w-full aspect-square object-cover rounded-md border border-rg-border" />
                  <button type="button" disabled={busy} onClick={() => setFiles(files.filter((_, j) => j !== i))}
                    className="absolute top-1 right-1 rounded bg-rg-bg/90 border border-rg-border px-2 py-1 text-xs text-rg-muted">Quitar</button>
                </div>
              ))}
            </div>
          )}

          {error && <p role="alert" className="text-base text-[#FF5A47]">{error}</p>}
          {!live && <p className="text-sm text-rg-muted">Vista previa: ingresa para analizar fotos de tu siembra.</p>}
          <button type="button" disabled={!live || busy || files.length === 0} onClick={() => void analyze()}
            className="neon-btn min-h-[52px] text-xs self-start">
            {busy ? 'ANALIZANDO… PUEDE TARDAR UN MINUTO' : 'ANALIZAR'}
          </button>
        </>
      )}
    </section>
  );
}
