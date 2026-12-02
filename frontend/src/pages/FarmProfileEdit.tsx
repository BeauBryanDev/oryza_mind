import { useState, type FormEvent } from 'react';
import { useFarmData } from '../hooks/useFarmData';
import { hrefFor, navigate } from '../hooks/useHashRoute';
import { OryzaApiError } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import type { Farmer } from '../types/farm';
import { FarmShell } from '../components/farm/FarmShell';
import { Field, Panel } from '../components/farm/ui';

const DELETE_WORD = 'ELIMINAR';

const blankToNull = (v: string) => v.trim() || null;

function ProfileForm({ farmer, live }: { farmer: Farmer; live: boolean }) {
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const [form, setForm] = useState({
    firstName: farmer.firstName,
    lastName: farmer.lastName,
    municipality: farmer.municipality ?? '',
    department: farmer.department ?? '',
    email: farmer.email ?? '',
    address: farmer.address ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.firstName.trim() || !form.lastName.trim()) {
      setError('Nombre y apellido no pueden quedar vacíos.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateProfile({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        municipality: blankToNull(form.municipality),
        department: blankToNull(form.department),
        email: blankToNull(form.email),
        address: blankToNull(form.address),
      });
      navigate({ name: 'profile' });
    } catch (err) {
      setError(err instanceof OryzaApiError ? err.message : 'No se pudo guardar tu perfil.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Nombre"><input className="rg-input farm-field" value={form.firstName} maxLength={80} onChange={set('firstName')} /></Field>
        <Field label="Apellido"><input className="rg-input farm-field" value={form.lastName} maxLength={80} onChange={set('lastName')} /></Field>
        <Field label="Municipio"><input className="rg-input farm-field" value={form.municipality} maxLength={100} onChange={set('municipality')} /></Field>
        <Field label="Departamento" hint="Lo usamos para mostrarte las oficinas de FEDEARROZ más cercanas.">
          <input className="rg-input farm-field" value={form.department} maxLength={100} placeholder="Ej: Tolima" onChange={set('department')} />
        </Field>
        <Field label="Correo (opcional)"><input type="email" className="rg-input farm-field" value={form.email} maxLength={200} onChange={set('email')} /></Field>
        <Field label="Dirección (opcional)"><input className="rg-input farm-field" value={form.address} maxLength={200} onChange={set('address')} /></Field>
      </div>
      <p className="text-sm text-rg-muted">El celular es tu usuario para ingresar y no se cambia aquí.</p>
      {error && <p role="alert" className="text-base text-[#FF5A47]">{error}</p>}
      {!live && <p className="text-sm text-rg-accent">Vista previa: los cambios no se guardan.</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <a href={hrefFor({ name: 'profile' })} className="neon-btn neon-btn-ghost min-h-[48px] text-xs">CANCELAR</a>
        <button type="submit" disabled={!live || saving} className="neon-btn min-h-[48px] text-xs">
          {saving ? 'GUARDANDO…' : 'GUARDAR'}
        </button>
      </div>
    </form>
  );
}

// EDITAR PERFIL: the farmer's own data, and deleting the account.
export default function FarmProfileEdit() {
  const { farmer, live } = useFarmData();
  const deleteAccount = useAuthStore((s) => s.deleteAccount);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const removeAccount = async () => {
    setBusy(true);
    setDeleteError(null);
    try {
      await deleteAccount();
      navigate({ name: 'home' });
    } catch (err) {
      setDeleteError(err instanceof OryzaApiError ? err.message : 'No se pudo eliminar tu cuenta. Inténtalo de nuevo.');
      setBusy(false);
    }
  };

  return (
    <FarmShell active="profile">
      <div className="flex flex-col gap-3 lg:gap-4 max-w-4xl">
        <Panel title="EDITAR PERFIL">
          {/* Keyed on the farmer, so a session change never shows another person's draft. */}
          <ProfileForm key={farmer.id} farmer={farmer} live={live} />
        </Panel>

        <Panel title="MI CUENTA">
          <div className="flex flex-col gap-3">
            <div className="font-hud text-lg text-[#FF5A47]">Eliminar mi cuenta</div>
            <p className="text-base text-rg-muted">
              Borra tu cuenta y todo lo que contiene: lotes, cartillas, colaboradores, historial de fotos y conversaciones. No se puede deshacer.
            </p>
            {deleting ? (
              <div className="flex flex-col gap-2 fade-in">
                <Field label={`Escribe ${DELETE_WORD} para confirmar`}>
                  <input className="rg-input farm-field" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
                </Field>
                {deleteError && <p role="alert" className="text-base text-[#FF5A47]">{deleteError}</p>}
                {!live && <p className="text-sm text-rg-accent">Vista previa: no hay una cuenta que eliminar.</p>}
                <div className="flex gap-2">
                  <button type="button" disabled={busy} className="neon-btn neon-btn-ghost min-h-[44px] text-xs"
                    onClick={() => { setDeleting(false); setConfirmText(''); setDeleteError(null); }}>CANCELAR</button>
                  <button type="button" onClick={removeAccount}
                    disabled={!live || busy || confirmText.trim().toUpperCase() !== DELETE_WORD}
                    className="neon-btn min-h-[44px] text-xs !bg-none !bg-[#FF5A47] !border-[#FF5A47] !text-rg-bg">
                    {busy ? 'ELIMINANDO…' : 'ELIMINAR TODO'}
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
