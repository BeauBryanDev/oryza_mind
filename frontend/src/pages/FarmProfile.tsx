import { useState } from 'react';
import { useFarmData } from '../hooks/useFarmData';
import { navigate } from '../hooks/useHashRoute';
import { useAuthStore } from '../stores/authStore';
import { formatPhone } from '../utils/formatters';
import { FarmShell } from '../components/farm/FarmShell';
import CollaboratorList from '../components/farm/CollaboratorList';
import { Field, IconImg, Panel } from '../components/farm/ui';
import userIcon from '../assets/user.svg';

const DELETE_WORD = 'ELIMINAR';

export default function FarmProfile() {
  const { farmer, collaborators, live } = useFarmData();
  const logout = useAuthStore((s) => s.logout);
  const [leaving, setLeaving] = useState(false);

  const signOut = async () => {
    setLeaving(true);
    try {
      await logout();
    } finally {
      navigate({ name: 'home' });
    }
  };
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  return (
    <FarmShell active="profile">
      <div className="flex flex-col gap-3 lg:gap-4 max-w-4xl">
        <Panel strong>
          <div className="flex items-center gap-4">
            <div className="hud-panel p-2"><IconImg src={userIcon} alt="" size={72} /></div>
            <div className="min-w-0">
              <h1 className="font-display neon-text-green tracking-widest text-lg sm:text-xl truncate">
                {farmer.firstName.toUpperCase()} {farmer.lastName.toUpperCase()}
              </h1>
              <div className="text-base text-rg-text tabular-nums">{formatPhone(farmer.phoneE164)}</div>
              <div className="text-sm text-rg-muted">{[farmer.municipality, farmer.department].filter(Boolean).join(', ')}</div>
            </div>
          </div>
        </Panel>

        <Panel title="MIS DATOS">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nombre"><input className="rg-input farm-field" defaultValue={farmer.firstName} /></Field>
            <Field label="Apellido"><input className="rg-input farm-field" defaultValue={farmer.lastName} /></Field>
            <Field label="Municipio"><input className="rg-input farm-field" defaultValue={farmer.municipality ?? ''} /></Field>
            <Field label="Departamento"><input className="rg-input farm-field" defaultValue={farmer.department ?? ''} /></Field>
            <Field label="Correo (opcional)"><input type="email" className="rg-input farm-field" defaultValue={farmer.email ?? ''} /></Field>
            <Field label="Dirección (opcional)"><input className="rg-input farm-field" defaultValue={farmer.address ?? ''} /></Field>
          </div>
          <button type="button" disabled className="neon-btn min-h-[48px] text-xs self-end">GUARDAR</button>
        </Panel>

        <Panel title="DIRECTORIO DE COLABORADORES" icon={<IconImg src={userIcon} alt="" size={32} />}>
          <CollaboratorList items={collaborators} />
        </Panel>

        <Panel title="MI CUENTA">
          {live ? (
            <button type="button" onClick={signOut} disabled={leaving} className="neon-btn neon-btn-ghost min-h-[48px] text-xs self-start">
              {leaving ? 'CERRANDO…' : 'CERRAR SESIÓN'}
            </button>
          ) : (
            <a href="#/ingresar" className="neon-btn neon-btn-ghost min-h-[48px] text-xs self-start">INGRESAR CON TU CUENTA</a>
          )}
          <div className="border-t border-rg-border/40 pt-4 flex flex-col gap-3">
            <div className="font-hud text-lg text-[#FF5A47]">Eliminar mi cuenta</div>
            <p className="text-base text-rg-muted">
              Borra tu cuenta y todo lo que contiene: lotes, cartillas, colaboradores, historial de fotos y conversaciones. No se puede deshacer.
            </p>
            {deleting ? (
              <div className="flex flex-col gap-2 fade-in">
                <Field label={`Escribe ${DELETE_WORD} para confirmar`}>
                  <input className="rg-input farm-field" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
                </Field>
                <div className="flex gap-2">
                  <button type="button" className="neon-btn neon-btn-ghost min-h-[44px] text-xs" onClick={() => { setDeleting(false); setConfirmText(''); }}>CANCELAR</button>
                  <button type="button" disabled={confirmText.trim().toUpperCase() !== DELETE_WORD}
                    className="neon-btn min-h-[44px] text-xs !bg-none !bg-[#FF5A47] !border-[#FF5A47] !text-rg-bg">
                    ELIMINAR TODO
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setDeleting(true)}
                className="min-h-[48px] px-4 rounded-lg border border-[#FF5A47]/60 text-[#FF5A47] font-display tracking-widest text-xs self-start hover:bg-[#FF5A47]/10">
                ELIMINAR MI CUENTA
              </button>
            )}
          </div>
        </Panel>
      </div>
    </FarmShell>
  );
}
