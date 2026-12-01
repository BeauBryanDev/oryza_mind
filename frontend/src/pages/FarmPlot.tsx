import { useState } from 'react';
import { useFarmData } from '../hooks/useFarmData';
import { hrefFor } from '../hooks/useHashRoute';
import { SYSTEM_LABELS } from '../utils/farmLabels';
import { formatNumberEs } from '../utils/formatters';
import { FarmShell } from '../components/farm/FarmShell';
import { CycleCard } from '../components/farm/cards';
import { AddButton, EmptyState, Field, IconImg, LoadState, Panel, Stat } from '../components/farm/ui';
import riceIcon from '../assets/rice.png';

export default function FarmPlot({ id }: { id: string }) {
  const { plots, cycles, loading, error, reload } = useFarmData();
  const plot = plots.find((p) => p.id === id);
  const plotCycles = cycles.filter((c) => c.plotId === id);
  const [creating, setCreating] = useState(false);

  // Not "not found" while the list is still on its way.
  if (loading || error) {
    return <FarmShell active="farm"><Panel><LoadState error={error} onRetry={reload} /></Panel></FarmShell>;
  }

  if (!plot) {
    return (
      <FarmShell active="farm">
        <EmptyState title="LOTE NO ENCONTRADO" text="Este lote no existe o no es tuyo."
          action={<a className="neon-btn min-h-[48px] text-xs" href={hrefFor({ name: 'farm' })}>VOLVER A MIS LOTES</a>} />
      </FarmShell>
    );
  }

  return (
    <FarmShell active="farm">
      <div className="flex flex-col gap-3 lg:gap-4 max-w-5xl">
        <a href={hrefFor({ name: 'farm' })} className="font-hud text-base text-rg-muted hover:text-rg-neon min-h-[40px] flex items-center">← Mis lotes</a>

        <Panel title={plot.lotName.toUpperCase()} icon={<IconImg src={riceIcon} alt="" size={40} />}
          action={<button type="button" className="neon-btn neon-btn-ghost min-h-[44px] text-xs">EDITAR</button>}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat label="Finca" value={plot.farmName} />
            <Stat label="Área" value={`${formatNumberEs(plot.areaHectares)} ha`} />
            <Stat label="Vereda" value={plot.vereda ?? '—'} tone={plot.vereda ? undefined : 'muted'} />
            <Stat label="Municipio" value={[plot.municipality, plot.department].filter(Boolean).join(', ') || '—'} />
          </div>
          <p className="text-sm text-rg-muted">
            Si cambias el área, tus siembras anteriores conservan el área con que se registraron.
          </p>
        </Panel>

        <Panel title="SIEMBRAS DE ESTE LOTE"
          action={<AddButton label="Nueva siembra" onClick={() => setCreating(true)} />}>
          {creating && (
            <div className="hud-panel p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 fade-in">
              <Field label="Año"><input inputMode="numeric" className="rg-input farm-field" defaultValue={new Date().getFullYear()} /></Field>
              <Field label="Semestre">
                <select className="rg-input farm-field"><option value="I">I semestre</option><option value="II">II semestre</option></select>
              </Field>
              <Field label="Sistema">
                <select className="rg-input farm-field">
                  {Object.entries(SYSTEM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <p className="sm:col-span-3 text-sm text-rg-muted">Una sola siembra de arroz por lote en cada semestre.</p>
              <div className="sm:col-span-3 flex gap-2 justify-end">
                <button type="button" className="neon-btn neon-btn-ghost min-h-[44px] text-xs" onClick={() => setCreating(false)}>CANCELAR</button>
                <button type="button" className="neon-btn min-h-[44px] text-xs" onClick={() => setCreating(false)}>CREAR CARTILLA</button>
              </div>
            </div>
          )}
          {plotCycles.length === 0 ? (
            <EmptyState title="SIN SIEMBRAS" text="Crea una siembra para llevar la cartilla de costos de este semestre." />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {plotCycles.map((c) => <CycleCard key={c.id} cycle={c} />)}
            </div>
          )}
        </Panel>
      </div>
    </FarmShell>
  );
}
