import { useEffect, useRef, useState } from 'react';
import type { UploadedImage } from '../types';
import { useAnalysis } from '../hooks/useAnalysis';
import { useGrains } from '../hooks/useGrains';
import { useSpike } from '../hooks/useSpike';
import { useAnalysisStore } from '../stores/analysisStore';
import { useSpikeStore } from '../stores/spikeStore';
import { makeId, makePreviewUrl, revokePreviewUrl } from '../utils/imageUtils';
import { validateBatch } from '../utils/validators';
import {
  GRAINS_MODEL_LABEL, MAX_GRAIN_IMAGES, MAX_IMAGES, SPIKE_MODEL_LABEL, VISION_MODEL_LABEL,
} from '../utils/constants';
import PipelineStatus from './PipelineStatus';
import SpikePipelineStatus from './SpikePipelineStatus';
import { HEALTHY, UNHEALTHY } from './SpikeResultViewer';

type PhotoKind = 'leaf' | 'spike' | 'grain';

// The choice decides the endpoint: /analyze (YOLOv8s-seg), /spike
// (EfficientNet-B0) or /grains (YOLO11n). No default, so a photo is never sent
// to a model the visitor did not pick.
const KINDS: { value: PhotoKind; label: string; disabled?: boolean }[] = [
  { value: 'leaf', label: 'Rice Leaf' },
  { value: 'spike', label: 'Spike (panicle)' },
  { value: 'grain', label: 'Rice Grains' },
];

// Fresh object URLs for a store, which revokes its own on clear. Sharing the
// panel's URLs would blank these thumbnails the moment the store cleared.
const copyFor = (imgs: UploadedImage[]): UploadedImage[] =>
  imgs.map((i) => ({ ...i, id: makeId(), previewUrl: makePreviewUrl(i.file) }));

// One drop zone for every photo, replacing the separate leaf and spike panels.
// Each model keeps its own store, hook and result view; only the intake is shared.
export default function PhotoUploadPanel() {
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [kind, setKind] = useState<PhotoKind | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const { run: runLeaf } = useAnalysis();
  const { run: runSpike, result: spikeResult } = useSpike();
  const leafStage = useAnalysisStore((s) => s.stage);
  const spikeRunning = useSpikeStore((s) => s.running);
  const { run: runGrains, running: grainsRunning, error: grainsError } = useGrains();
  const running = (leafStage !== 'IDLE' && leafStage !== 'COMPLETED' && leafStage !== 'ERROR')
    || spikeRunning || grainsRunning;
  // The grain endpoint takes one photo; the drop zone allows three for the others.
  const tooManyForGrains = kind === 'grain' && images.length > MAX_GRAIN_IMAGES;

  // Release this panel's own preview URLs when it unmounts.
  const imagesRef = useRef(images);
  imagesRef.current = images;
  useEffect(() => () => imagesRef.current.forEach((i) => revokePreviewUrl(i.previewUrl)), []);

  const flash = (message: string) => {
    setError(message);
    setTimeout(() => setError(null), 3500);
  };

  const handleFiles = (list: FileList | File[]) => {
    const arr = Array.from(list);
    const check = validateBatch(images.length, arr, MAX_IMAGES);
    if (!check.ok) return flash(check.message ?? 'Invalid file');
    setError(null);
    setImages((cur) => [...cur, ...arr.map((file) => ({
      id: makeId(), file, previewUrl: makePreviewUrl(file), name: file.name, size: file.size,
    }))]);
  };

  const remove = (id: string) => {
    const img = images.find((i) => i.id === id);
    if (img) revokePreviewUrl(img.previewUrl);
    setImages(images.filter((i) => i.id !== id));
  };

  const analyze = async () => {
    if (!images.length || !kind || running) return;
    if (kind === 'leaf') {
      const store = useAnalysisStore.getState();
      store.clearImages();
      store.addImages(copyFor(images));
      await runLeaf();
    } else if (kind === 'spike') {
      const store = useSpikeStore.getState();
      store.clearImages();
      store.addImages(copyFor(images));
      await runSpike();
    } else if (kind === 'grain' && !tooManyForGrains) {
      await runGrains(images[0]);
    }
  };

  const model = kind === 'leaf' ? VISION_MODEL_LABEL
    : kind === 'spike' ? SPIKE_MODEL_LABEL
    : kind === 'grain' ? GRAINS_MODEL_LABEL
    : 'CHOOSE A PHOTO TYPE';

  return (
    <section aria-label="Photo upload panel" className="hud-panel hud-corners p-5 flex flex-col gap-4">
      <span className="corner-tl" /><span className="corner-tr" /><span className="corner-bl" /><span className="corner-br" />

      <header className="flex items-center gap-2">
        <span className="w-7 h-7 rounded-md border border-rg-border flex items-center justify-center">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8CFF4D" strokeWidth="2"><path d="M4 16l4-4 4 4 8-8"/><path d="M14 4h6v6"/></svg>
        </span>
        <h2 className="font-display neon-text-green tracking-widest text-base">RICE PHOTO DETECTION</h2>
      </header>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault(); setDragOver(false);
          if (e.dataTransfer.files) handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
        aria-label="Drag and drop image area"
        className={`relative cursor-pointer rounded-xl border-2 border-dashed transition-all
          ${dragOver ? 'border-rg-accent bg-rg-accent/5' : 'border-rg-neon/40 hover:border-rg-neon/70 hover:bg-rg-neon/[0.03]'}
          p-4 flex flex-col items-center justify-center text-center min-h-[160px] sm:min-h-[200px]`}
      >
        <div className="relative w-16 h-16 sm:w-20 sm:h-20 mb-2">
          <div className="absolute inset-0 border border-rg-neon/50 rotate-45 rounded-md" />
          <div className="absolute inset-2 border border-rg-neon/30 rotate-45 rounded-md" />
          <div className="absolute inset-0 flex items-center justify-center">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#8CFF4D" strokeWidth="1.5" className="drop-shadow-[0_0_10px_rgba(140,255,77,0.7)]">
              <path d="M12 15V3"/><path d="M7 8l5-5 5 5"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>
            </svg>
          </div>
        </div>
        <div className="font-display neon-text-green tracking-[0.2em] text-sm">DRAG AND DROP</div>
        <div className="font-hud text-rg-muted tracking-[0.2em] text-xs mt-0.5">YOUR RICE PHOTOS HERE</div>
        <div className="mt-3 chip">UP TO {MAX_IMAGES} IMAGES</div>
        <input ref={inputRef} type="file" accept="image/*" multiple className="hidden"
          onChange={(e) => { if (e.target.files) handleFiles(e.target.files); e.target.value = ''; }} />
      </div>

      <label className="block">
        <span className="font-hud text-sm text-rg-muted tracking-[0.2em]">WHAT DOES THE PHOTO SHOW?</span>
        <select value={kind} onChange={(e) => setKind(e.target.value as PhotoKind)} aria-label="Photo type"
          className="rg-input mt-1 w-full min-h-[44px]">
          <option value="" disabled>Choose a photo type…</option>
          {KINDS.map((k) => <option key={k.value} value={k.value} disabled={k.disabled}>{k.label}</option>)}
        </select>
        <span className="block mt-1 text-xs text-rg-muted">
          Choose what the photo shows: a leaf, the panicle (spike), or loose grains. Each goes to its own model.
        </span>
      </label>

      {/* The detector was trained only on close shots of grains on black, so
          the photo has to look like that for the counts to mean anything. */}
      {kind === 'grain' && (
        <div className="rounded-md border border-rg-neon/40 bg-rg-neon/[0.04] px-3 py-2 text-sm text-rg-text leading-snug fade-in">
          <p className="font-hud text-xs tracking-[0.2em] neon-text-green mb-1">HOW TO TAKE THE GRAIN PHOTO</p>
          <p>Spread the grains on a black surface, such as black-painted wood.</p>
          <p>Hold the camera straight down, no higher than 15 cm above the grains.</p>
          <p>Keep every grain flat at the same height: one layer, no piles or stacked grains.</p>
          <p>Use at most about 250 grains. The model counts up to 300 per photo.</p>
          <p className="mt-1 text-xs text-rg-muted">One photo per check. The result is an estimate from a photo, not a mill grade.</p>
        </div>
      )}

      {(error || (kind === 'grain' && grainsError)) && (
        <div className="rounded-md border border-rg-accent/50 bg-rg-accent/10 px-3 py-2 text-rg-accent font-hud tracking-[0.15em] text-xs fade-in">
          ⚠ {error ?? grainsError}
        </div>
      )}

      {tooManyForGrains && (
        <div className="rounded-md border border-rg-accent/50 bg-rg-accent/10 px-3 py-2 text-rg-accent font-hud tracking-[0.15em] text-xs fade-in">
          ⚠ THE GRAIN CHECK TAKES ONE PHOTO. REMOVE {images.length - MAX_GRAIN_IMAGES}.
        </div>
      )}

      {images.length > 0 && (
        <div>
          <div className="font-hud text-sm text-rg-muted tracking-[0.25em] mb-2">
            SELECTED IMAGES ({images.length}/{MAX_IMAGES})
          </div>
          <div className="grid grid-cols-3 gap-2">
            {images.map((img) => (
              <div key={img.id} className="relative aspect-square rounded-md overflow-hidden border border-rg-neon/40">
                <img src={img.previewUrl} alt={img.name} className="w-full h-full object-cover" />
                <button
                  onClick={(e) => { e.stopPropagation(); remove(img.id); }}
                  aria-label={`Remove ${img.name}`}
                  className="absolute top-1 right-1 w-6 h-6 rounded bg-black/70 border border-rg-neon/50 text-rg-neon flex items-center justify-center hover:bg-rg-accent hover:text-black transition"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {kind === 'leaf' && <PipelineStatus />}
      {kind === 'spike' && <SpikePipelineStatus />}

      {/* Spike verdict at a glance; photos, confidences and the plan render in the results panel. */}
      {kind === 'spike' && spikeResult && (
        <div className="flex flex-col gap-2 fade-in">
          <div className="font-hud text-xs text-rg-muted tracking-[0.25em]">RESULT — {spikeResult.modelLabel}</div>
          {spikeResult.predictions.map((p) => (
            <div key={p.imageIndex} className="rounded-md border px-3 py-2 flex items-center justify-between gap-3"
              style={{
                borderColor: p.label === 'UNHEALTHY' ? `${UNHEALTHY}99` : `${HEALTHY}66`,
                backgroundColor: p.label === 'UNHEALTHY' ? `${UNHEALTHY}1A` : `${HEALTHY}0D`,
              }}>
              <span className="font-hud text-xs text-rg-muted truncate">{p.filename ?? `IMAGE ${p.imageIndex + 1}`}</span>
              <span className="font-display tracking-[0.15em] text-xs whitespace-nowrap"
                style={{ color: p.label === 'UNHEALTHY' ? UNHEALTHY : HEALTHY }}>
                {p.label} {(p.confidence * 100).toFixed(0)}%
                {p.uncertain && <span className="text-rg-muted"> · BORDERLINE</span>}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="sticky bottom-0 bg-rg-panel/95 backdrop-blur-sm pt-3 pb-1 mt-auto z-10 border-t border-rg-border/20">
        <button className="neon-btn w-full py-3 relative" onClick={() => void analyze()}
          disabled={images.length === 0 || !kind || running || tooManyForGrains} aria-label="Analyze images">
          <div className="flex flex-col items-center gap-0.5">
            <span className="flex items-center gap-2 text-sm">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="4"/></svg>
              {running ? 'ANALYZING...' : 'ANALYZE'}
            </span>
            <span className="text-xs tracking-[0.3em] font-hud opacity-80">{model}</span>
          </div>
        </button>
      </div>
    </section>
  );
}
