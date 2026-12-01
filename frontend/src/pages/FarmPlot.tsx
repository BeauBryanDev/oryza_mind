import { useState, type FormEvent } from 'react';
import { useFarmData } from '../hooks/useFarmData';
import { hrefFor, navigate } from '../hooks/useHashRoute';
import type { CropSystem, Semester } from '../types/farm';
import { OryzaApiError } from '../services/api';
import { useFarmStore } from '../stores/farmStore';
import { SYSTEM_LABELS } from '../utils/farmLabels';
import { formatNumberEs } from '../utils/formatters';
import { FarmShell } from '../components/farm/FarmShell';
import { CycleCard } from '../components/farm/cards';
import PlotForm from '../components/farm/PlotForm';
import { AddButton, EmptyState, Field, IconImg, LoadState, Panel, Stat } from '../components/farm/ui';
import riceIcon from '../assets/rice.png';

// The semester the farmer is most likely sowing now: I runs Jan-Jun, II Jul-Dec.
const thisSemester = (): Semester => (new Date().getMonth() < 6 ? 'I' : 'II');

function NewCycleForm({ plotId, live, onDone }: { plotId: string; live: boolean; onDone: () => void }) {

  const createCycle = useFarmStore((s) => s.createCycle);
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [semester, setSemester] = useState<Semester>(thisSemester);
  const [system, setSystem] = useState<CropSystem>('riego');
  const [district, setDistrict] = useState('');
  const [previousCrop, setPreviousCrop] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const y = Number(year);
    if (!Number.isInteger(y) || y < 2000 || y > 2100) return setError('Escribe un año válido, por ejemplo 2026.');
    setBusy(true);
    setError(null);
    try {
      const cycle = await createCycle({
        plotId, year: y, semester, system,
        irrigationDistrict: district.trim() || null,
        previousCrop: previousCrop.trim() || null,
      });
      navigate({ name: 'cycle', id: cycle.id });
    } catch (err) {
      setError(err instanceof OryzaApiError ? err.message : 'No se pudo crear la siembra.');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="hud-panel p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 fade-in">
      <Field label="Año">
        <input inputMode="numeric" className="rg-input farm-field" value={year} onChange={(e) => setYear(e.target.value)} />
      </Field>
      <Field label="Semestre">
        <select className="rg-input farm-field" value={semester} onChange={(e) => setSemester(e.target.value as Semester)}>
          <option value="I">I semestre</option><option value="II">II semestre</option>
        </select>
      </Field>
      <Field label="Sistema">
        <select className="rg-input farm-field" value={system} onChange={(e) => setSystem(e.target.value as CropSystem)}>
          {Object.entries(SYSTEM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field label="Distrito de riego (opcional)">
        <input className="rg-input farm-field" value={district} maxLength={120} onChange={(e) => setDistrict(e.target.value)} />
      </Field>
      <Field label="Cultivo anterior (opcional)">
        <input className="rg-input farm-field" value={previousCrop} maxLength={120} onChange={(e) => setPreviousCrop(e.target.value)} />
      </Field>
      <p className="sm:col-span-3 text-sm text-rg-muted">Una sola siembra de arroz por lote en cada semestre.</p>
      {error && <p role="alert" className="sm:col-span-3 text-base text-[#FF5A47]">{error}</p>}
      {!live && <p className="sm:col-span-3 text-sm text-rg-muted">Vista previa: ingresa para crear tu cartilla.</p>}
      <div className="sm:col-span-3 flex gap-2 justify-end">
        <button type="button" className="neon-btn neon-btn-ghost min-h-[44px] text-xs" onClick={onDone}>CANCELAR</button>
        <button type="submit" disabled={!live || busy} className="neon-btn min-h-[44px] text-xs">
          {busy ? 'CREANDO…' : 'CREAR CARTILLA'}
        </button>
      </div>
    </form>
  );
}

export default function FarmPlot({ id }: { id: string }) {
  
  const { plots, cycles, loading, error, reload, live } = useFarmData();
  const updatePlot = useFarmStore((s) => s.updatePlot);
  const plot = plots.find((p) => p.id === id);
  const plotCycles = cycles.filter((c) => c.plotId === id);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);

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
          action={!editing && (
            <button type="button" className="neon-btn neon-btn-ghost min-h-[44px] text-xs" onClick={() => setEditing(true)}>EDITAR</button>
          )}>
          {editing ? (
            <PlotForm plot={plot} live={live} onCancel={() => setEditing(false)}
              onSubmit={async (body) => {
                await updatePlot(plot.id, body);
                setEditing(false);
              }} />
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Stat label="Finca" value={plot.farmName} />
                <Stat label="Área" value={`${formatNumberEs(plot.areaHectares)} ha`} />
                <Stat label="Vereda" value={plot.vereda ?? '—'} tone={plot.vereda ? undefined : 'muted'} />
                <Stat label="Municipio" value={[plot.municipality, plot.department].filter(Boolean).join(', ') || '—'} />
              </div>
              <p className="text-sm text-rg-muted">
                Si cambias el área, tus siembras anteriores conservan el área con que se registraron.
              </p>
            </>
          )}
        </Panel>

        <Panel title="SIEMBRAS DE ESTE LOTE"
          action={!creating && <AddButton label="Nueva siembra" onClick={() => setCreating(true)} />}>
          {creating && <NewCycleForm plotId={plot.id} live={live} onDone={() => setCreating(false)} />}
          {plotCycles.length === 0 ? (
            !creating && <EmptyState title="SIN SIEMBRAS" text="Crea una siembra para llevar la cartilla de costos de este semestre." />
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
