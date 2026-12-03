import { useCallback } from 'react';
import { useGrainsStore } from '../stores/grainsStore';
import { chatSink } from '../stores/chatSink';
import { analyzeGrains } from '../services/grainsService';
import { OryzaApiError } from '../services/api';
import type { GrainResult, UploadedImage } from '../types';

function summarize(r: GrainResult): string {
  const total = r.saturated ? `${r.totalGrains} or more` : `${r.totalGrains}`;
  const lines = r.classes
    .map((c) => `- **${c.label}**: ${c.count} (${c.percentage.toFixed(1)}%)`)
    .join('\n');
  const cap = r.saturated
    ? `\n\nThe model counts at most ${r.maxDetections} grains per photo, so this sample was cut off. Spread fewer grains for a full count.`
    : '';
  return `Grain check complete. **${total} grains** detected:\n\n${lines}${cap}\n\n_${r.notice} Shares are by grain count, not by weight._`;
}

export function useGrains() {
  const running = useGrainsStore((s) => s.running);
  const result = useGrainsStore((s) => s.result);
  const error = useGrainsStore((s) => s.error);

  const run = useCallback(async (image: UploadedImage) => {
    const s = useGrainsStore.getState();
    if (s.running) return;

    s.setError(null);
    s.setResult(null);
    s.setRunning(true);
    s.setProgress(0);

    try {
      const res = await analyzeGrains(image, (pct) =>
        useGrainsStore.getState().setProgress(Math.round(pct * 100))
      );
      useGrainsStore.getState().setResult(res);
      chatSink().add({ role: 'assistant', content: summarize(res) });
    } catch (err) {
      const message = err instanceof OryzaApiError ? err.message : 'The grain check could not be completed.';
      useGrainsStore.getState().setError(message);
    } finally {
      const store = useGrainsStore.getState();
      store.setRunning(false);
      store.setProgress(0);
    }
  }, []);

  return { running, result, error, run };
}
