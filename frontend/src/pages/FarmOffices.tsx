import { useEffect, useMemo, useState } from 'react';
import type { FedearrozOffice } from '../types/farm';
import { listOffices } from '../services/officesService';
import { OryzaApiError } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { useFarmStore } from '../stores/farmStore';
import { cn } from '../utils/cn';
import { FarmShell } from '../components/farm/FarmShell';
import { EmptyState, Field, Panel } from '../components/farm/ui';

// "Closest" is the same department (Beau, 2026-12-01): every office there is
// shown and the farmer picks the town nearest their road. No distances.

const ALIASES: Record<string, string> = {
  guajira: 'la guajira',
  bogota: 'bogota d c',
  'bogota dc': 'bogota d c',
  'distrito capital': 'bogota d c',
  'santa fe de bogota': 'bogota d c',
  valle: 'valle del cauca',
  'norte santander': 'norte de santander',
};

// Same folding as the backend matcher, so typed departments meet the data.
function fold(text: string | null | undefined): string {
  const key = (text ?? '')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(departamento|depto|dpto) (del? )?/, '');
  return ALIASES[key] ?? key;
}

const isMain = (o: FedearrozOffice) => fold(o.place) === 'oficina principal';

// Colombian numbers: ten digits get +57; anything else is dialled as written.
function telHref(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length === 10 ? `tel:+57${digits}` : `tel:${digits}`;
}

function OfficeCard({ office, inTown }: { office: FedearrozOffice; inTown?: boolean }) {
  const centre = office.kind === 'centro_experimental';
  const where = office.town === office.department ? office.department : `${office.town}, ${office.department}`;
  return (
    <article className={cn('hud-panel p-4 flex flex-col gap-3 min-w-0', inTown && 'hud-panel-strong')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn('chip', centre ? '!text-rg-accent !border-rg-accent/60' : 'neon-text-green')}>
          {centre ? 'CENTRO EXPERIMENTAL' : isMain(office) ? 'OFICINA PRINCIPAL' : 'SECCIONAL'}
        </span>
        {inTown && <span className="chip neon-text">EN TU MUNICIPIO</span>}
      </div>
      <div className="min-w-0">
        <h3 className="font-hud text-lg text-rg-text leading-tight break-words">{office.place ?? `Seccional ${office.town}`}</h3>
        <p className="text-sm text-rg-muted">{where}</p>
      </div>
      <p className="text-base text-rg-text break-words">{office.address}</p>
      {office.phones.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {office.phones.map((p) => (
            <a key={p} href={telHref(p)} className="neon-btn neon-btn-ghost min-h-[48px] text-sm gap-2" aria-label={`Llamar al ${p}`}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
              </svg>
              <span className="tabular-nums">{p}</span>
            </a>
          ))}
        </div>
      ) : (
        <p className="text-sm text-rg-muted">Sin teléfono registrado.</p>
      )}
    </article>
  );
}

const GRID = 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3';

export default function FarmOffices() {
  const farmer = useAuthStore((s) => s.farmer);
  const plots = useFarmStore((s) => s.plots);
  const [offices, setOffices] = useState<FedearrozOffice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  // Null until the farmer picks one; until then the home department is shown.
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    listOffices().then(
      (rows) => { if (!cancelled) setOffices(rows); },
      (err) => {
        if (!cancelled) setError(err instanceof OryzaApiError ? err.message : 'No se pudo cargar el directorio de oficinas.');
      },
    );
    return () => { cancelled = true; };
  }, [tick]);

  // Plot first, then the farmer's own profile. Never the preview sample.
  const home = useMemo(() => {
    if (!farmer) return null;
    const places = [
      ...plots.filter((p) => !p.archived).map((p) => ({ department: p.department, municipality: p.municipality })),
      { department: farmer.department, municipality: farmer.municipality },
    ];
    return places.find((p) => p.department?.trim()) ?? null;
  }, [farmer, plots]);

  const departments = useMemo(() => {
    const names = [...new Set((offices ?? []).map((o) => o.department))];
    return names.sort((a, b) => fold(a).localeCompare(fold(b)));
  }, [offices]);

  const homeDepartment = home ? departments.find((d) => fold(d) === fold(home.department)) ?? null : null;
  const selected = chosen ?? homeDepartment ?? '';
  const unmatchedHome = !!home && !homeDepartment && chosen === null;

  const body = () => {
    if (error) {
      return (
        <EmptyState title="NO SE PUDO CARGAR" text={error}
          action={<button type="button" className="neon-btn min-h-[48px] text-xs" onClick={() => setTick((t) => t + 1)}>REINTENTAR</button>} />
      );
    }
    if (!offices) {
      return (
        <div role="status" className="flex flex-col items-center gap-3 py-10">
          <div className="w-8 h-8 rounded-full border-2 border-rg-neon/30 border-t-rg-neon animate-spin" />
          <p className="text-base text-rg-muted">Cargando las oficinas…</p>
        </div>
      );
    }

    if (selected) {
      const here = offices.filter((o) => o.department === selected);
      const town = selected === homeDepartment ? fold(home?.municipality) : '';
      const first = town ? here.filter((o) => fold(o.town) === town) : [];
      const rest = here.filter((o) => !first.includes(o));
      return (
        <div className="flex flex-col gap-3">
          <p className="text-base text-rg-muted">
            {here.length === 1 ? '1 oficina' : `${here.length} oficinas`} en {selected}. Elige la que te quede más cerca.
          </p>
          <div className={GRID}>
            {first.map((o) => <OfficeCard key={o.name} office={o} inTown />)}
            {rest.map((o) => <OfficeCard key={o.name} office={o} />)}
          </div>
        </div>
      );
    }

    const main = offices.filter(isMain);
    return (
      <div className="flex flex-col gap-5">
        {unmatchedHome && (
          <div className="flex flex-col gap-3">
            <p className="text-base text-rg-accent">
              FEDEARROZ no tiene oficinas registradas en «{home?.department}». Elige otro departamento o comunícate con la Oficina Principal.
            </p>
            <div className={GRID}>{main.map((o) => <OfficeCard key={o.name} office={o} />)}</div>
          </div>
        )}
        {departments.map((d) => (
          <section key={d} className="flex flex-col gap-3">
            <h2 className="font-hud text-lg neon-text-green tracking-wide">{d}</h2>
            <div className={GRID}>
              {offices.filter((o) => o.department === d).map((o) => <OfficeCard key={o.name} office={o} />)}
            </div>
          </section>
        ))}
      </div>
    );
  };

  return (
    <FarmShell active="offices" publicPage>
      <div className="flex flex-col gap-4">
        <Panel title="OFICINAS FEDEARROZ">
          <p className="text-base text-rg-muted">
            Seccionales y centros experimentales de FEDEARROZ, con dirección y teléfono. Llama antes de viajar.
          </p>
          <Field label="Departamento">
            <select className="rg-input farm-field" value={selected} disabled={!offices}
              onChange={(e) => setChosen(e.target.value)}>
              <option value="">Todos los departamentos</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </Field>
        </Panel>
        {body()}
        <p className="text-sm text-rg-muted px-1">Fuente: directorio de seccionales de FEDEARROZ.</p>
      </div>
    </FarmShell>
  );
}
