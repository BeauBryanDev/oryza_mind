import { useFarmData } from '../hooks/useFarmData';
import { hrefFor } from '../hooks/useHashRoute';
import { formatPhone } from '../utils/formatters';
import { FarmShell } from '../components/farm/FarmShell';
import CollaboratorList from '../components/farm/CollaboratorList';
import { IconImg, Panel } from '../components/farm/ui';
import userIcon from '../assets/user.svg';

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="farm-label">{label}</dt>
      <dd className={value ? 'text-base text-rg-text break-words' : 'text-base text-rg-muted'}>{value || 'Sin registrar'}</dd>
    </div>
  );
}

// VER MI PERFIL: read only. Changes happen in EDITAR PERFIL.
export default function FarmProfile() {
  const { farmer, collaborators } = useFarmData();
  const place = [farmer.municipality, farmer.department].filter(Boolean).join(', ');

  return (
    <FarmShell active="profile">
      <div className="flex flex-col gap-3 lg:gap-4 max-w-4xl">
        <Panel strong>
          <div className="flex flex-wrap items-center gap-4">
            <div className="hud-panel p-2"><IconImg src={userIcon} alt="" size={72} /></div>
            <div className="min-w-0 flex-1">
              <h1 className="font-display neon-text-green tracking-widest text-lg sm:text-xl break-words">
                {farmer.firstName.toUpperCase()} {farmer.lastName.toUpperCase()}
              </h1>
              <div className="text-base text-rg-text tabular-nums">{formatPhone(farmer.phoneE164)}</div>
              {place && <div className="text-sm text-rg-muted">{place}</div>}
            </div>
            <a href={hrefFor({ name: 'profileEdit' })} className="neon-btn neon-btn-ghost min-h-[48px] text-xs">EDITAR PERFIL</a>
          </div>
        </Panel>

        <Panel title="MIS DATOS">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Row label="Nombre" value={farmer.firstName} />
            <Row label="Apellido" value={farmer.lastName} />
            <Row label="Celular" value={formatPhone(farmer.phoneE164)} />
            <Row label="Correo" value={farmer.email} />
            <Row label="Municipio" value={farmer.municipality} />
            <Row label="Departamento" value={farmer.department} />
            <Row label="Dirección" value={farmer.address} />
          </dl>
        </Panel>

        <Panel title="DIRECTORIO DE COLABORADORES" icon={<IconImg src={userIcon} alt="" size={32} />}>
          <CollaboratorList items={collaborators} />
        </Panel>
      </div>
    </FarmShell>
  );
}
