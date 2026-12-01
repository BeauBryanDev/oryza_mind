import { useState, type FormEvent } from 'react';
import type { Plot } from '../../types/farm';
import type { PlotInput } from '../../services/farmDataService';
import { OryzaApiError } from '../../services/api';
import { parseNum } from './CostLineTable';
import { Field } from './ui';

// Create (no `plot`) or edit a lot. The caller owns the request.
export default function PlotForm({ plot, live, onSubmit, onCancel }: {
  plot?: Plot;
  live: boolean;
  onSubmit: (body: PlotInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [farmName, setFarmName] = useState(plot?.farmName ?? '');
  const [lotName, setLotName] = useState(plot?.lotName ?? '');
  const [area, setArea] = useState(plot ? String(plot.areaHectares).replace('.', ',') : '');
  const [vereda, setVereda] = useState(plot?.vereda ?? '');
  const [municipality, setMunicipality] = useState(plot?.municipality ?? '');
  const [department, setDepartment] = useState(plot?.department ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const areaHectares = parseNum(area);
    if (!farmName.trim() || !lotName.trim()) return setError('Escribe el nombre de la finca y del lote.');
    if (areaHectares == null || areaHectares <= 0 || areaHectares > 100_000) {
      return setError('El área debe ser un número de hectáreas mayor que cero, por ejemplo 2,5.');
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        farmName: farmName.trim(),
        lotName: lotName.trim(),
        areaHectares,
        vereda: vereda.trim() || null,
        municipality: municipality.trim() || null,
        department: department.trim() || null,
      });
    } catch (err) {
      setError(err instanceof OryzaApiError ? err.message : 'No se pudo guardar el lote.');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="hud-panel p-3 grid grid-cols-1 sm:grid-cols-2 gap-3 fade-in">
      <Field label="Nombre de la finca">
        <input className="rg-input farm-field" value={farmName} maxLength={120} onChange={(e) => setFarmName(e.target.value)} />
      </Field>
      <Field label="Nombre del lote">
        <input className="rg-input farm-field" value={lotName} maxLength={120} onChange={(e) => setLotName(e.target.value)} />
      </Field>
      <Field label="Área (hectáreas)" hint={plot ? 'Tus siembras anteriores conservan el área con que se registraron.' : undefined}>
        <input inputMode="decimal" className="rg-input farm-field tabular-nums" value={area} placeholder="2,5"
          onChange={(e) => setArea(e.target.value)} />
      </Field>
      <Field label="Vereda (opcional)">
        <input className="rg-input farm-field" value={vereda} maxLength={100} onChange={(e) => setVereda(e.target.value)} />
      </Field>
      <Field label="Municipio (opcional)">
        <input className="rg-input farm-field" value={municipality} maxLength={100} onChange={(e) => setMunicipality(e.target.value)} />
      </Field>
      <Field label="Departamento (opcional)">
        <input className="rg-input farm-field" value={department} maxLength={100} onChange={(e) => setDepartment(e.target.value)} />
      </Field>
      {error && <p role="alert" className="sm:col-span-2 text-base text-[#FF5A47]">{error}</p>}
      {!live && <p className="sm:col-span-2 text-sm text-rg-muted">Vista previa: ingresa para guardar tus lotes.</p>}
      <div className="sm:col-span-2 flex gap-2 justify-end">
        <button type="button" className="neon-btn neon-btn-ghost min-h-[44px] text-xs" onClick={onCancel}>CANCELAR</button>
        <button type="submit" disabled={!live || busy} className="neon-btn min-h-[44px] text-xs">
          {busy ? 'GUARDANDO…' : plot ? 'GUARDAR LOTE' : 'CREAR LOTE'}
        </button>
      </div>
    </form>
  );
}
