import { useState } from 'react';
import { useGrainsStore } from '../stores/grainsStore';
import { GRAINS_MODEL_LABEL } from '../utils/constants';

// The colours the backend draws the boxes in (ultralytics' palette), so a row
// matches its boxes. High is lightened from #042AFF to read on the dark panel.
const CLASS_COLORS: Record<string, string> = {
  High_Quality_Rice: '#3D6BFF',
  Medium_Quality_Rice: '#0BDBEB',
  Small_Broken_Rice: '#F3F3F3',
};

export default function GrainResultViewer() {
  const result = useGrainsStore((s) => s.result);
  const [zoom, setZoom] = useState(false);

  if (!result) return null;

  return (
    <div className="hud-panel p-3 flex flex-col gap-3">
      <span className="font-hud text-sm tracking-[0.25em] text-rg-muted">
        GRAIN CHECK <span className="neon-text-green">({GRAINS_MODEL_LABEL})</span>
      </span>

      {/* The boxes are tiny on a dense sample; the enlarged view is the useful one. */}
      <div className="relative rounded-lg overflow-hidden border-2 border-rg-neon/50 bg-black">
        <img src={result.annotatedImage} alt="Rice grains with detection boxes" className="w-full h-auto" />
        <button
          onClick={() => setZoom(true)}
          aria-label="Enlarge image"
          className="absolute bottom-2 right-2 w-8 h-8 rounded bg-black/70 border border-rg-neon/50 text-rg-neon flex items-center justify-center hover:bg-rg-neon hover:text-black transition"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>
        </button>
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <span className="font-hud text-xs tracking-[0.2em] text-rg-muted">GRAINS DETECTED</span>
        <span className="font-display neon-text-green text-xl tabular-nums">
          {result.totalGrains}{result.saturated ? '+' : ''}
        </span>
      </div>

      {result.saturated && (
        <div className="rounded-md border border-rg-accent/60 bg-rg-accent/10 px-3 py-2 text-rg-accent text-xs leading-snug">
          ⚠ The model counts at most {result.maxDetections} grains per photo, so this sample was cut off.
          Spread fewer grains (about 250) for a full count.
        </div>
      )}

      {/* Shares of the detected grains, so these do add up to 100 %. */}
      <ul className="flex flex-col gap-2">
        {result.classes.map((c) => {
          const color = CLASS_COLORS[c.name] ?? '#8CFF4D';
          return (
            <li key={c.name}>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: color }} />
                  <span className="text-rg-text">{c.label}</span>
                </span>
                <span className="font-display tabular-nums whitespace-nowrap" style={{ color }}>
                  {c.count} · {c.percentage.toFixed(1)}%
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-rg-panel2 overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${c.percentage}%`, backgroundColor: color }} />
              </div>
            </li>
          );
        })}
      </ul>

      <p className="text-xs text-rg-muted leading-snug">
        {result.notice} Shares are by grain count, not by weight.
      </p>

      {zoom && (
        <div
          role="dialog"
          onClick={() => setZoom(false)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-6"
        >
          <img src={result.annotatedImage} alt="Enlarged rice grains" className="max-w-full max-h-full rounded border-2 border-rg-neon/60" />
        </div>
      )}
    </div>
  );
}
