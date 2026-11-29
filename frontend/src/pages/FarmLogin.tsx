import { useEffect, useState, type FormEvent } from 'react';
import { APP_BRAND, FARM_PREVIEW } from '../utils/constants';
import { useAuthStore } from '../stores/authStore';
import { OryzaApiError } from '../services/api';
import { hrefFor, navigate } from '../hooks/useHashRoute';
import { cn } from '../utils/cn';
import loginIcon from '../assets/login.png';
import riceLeafIcon from '../assets/rice_leaf_icon.svg';
import { Field, IconImg, Panel } from '../components/farm/ui';

type Tab = 'login' | 'register';

function PhoneInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-2">
      <span className="chip !text-base !tracking-normal shrink-0 self-stretch !rounded-lg px-3">+57</span>
      <input
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        className="rg-input farm-field tabular-nums"
        placeholder="310 000 0000"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function PasswordInput({ value, onChange, autoComplete }: { value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex gap-2">
      <input
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        className="rg-input farm-field"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" onClick={() => setShow((s) => !s)}
        className="neon-btn neon-btn-ghost min-h-[48px] text-xs shrink-0" aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
        {show ? 'OCULTAR' : 'VER'}
      </button>
    </div>
  );
}

// Mirrors the backend's rules, so the common mistakes are caught before a
// round trip. The server stays the authority.
function localPhoneError(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  const national = digits.startsWith('57') && digits.length === 12 ? digits.slice(2) : digits;
  if (raw.trim().startsWith('+') && !raw.trim().startsWith('+57')) return null;
  return national.length === 10 && national.startsWith('3')
    ? null
    : 'El celular tiene 10 dígitos y empieza por 3.';
}

export default function FarmLogin() {
  const [tab, setTab] = useState<Tab>('login');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [names, setNames] = useState({ firstName: '', lastName: '', municipality: '', department: '' });
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { status, login, signup } = useAuthStore();

  // Already in a session (or just got one): straight to the farm.
  useEffect(() => {
    if (status === 'authenticated') navigate({ name: 'farm' });
  }, [status]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const phoneError = localPhoneError(phone);
    if (phoneError) return setError(phoneError);
    if (password.length < (tab === 'register' ? 8 : 1)) {
      return setError(tab === 'register' ? 'La contraseña debe tener al menos 8 caracteres.' : 'Escribe tu contraseña.');
    }
    if (tab === 'register' && (!names.firstName.trim() || !names.lastName.trim())) {
      return setError('Escribe tu nombre y apellido.');
    }

    setError(null);
    setBusy(true);
    try {
      if (tab === 'login') await login(phone, password);
      else await signup({ phone, password, ...names });
    } catch (err) {
      setError(err instanceof OryzaApiError ? err.message : 'No se pudo completar. Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative z-10 h-dvh overflow-y-auto rg-scroll">
      <div className="min-h-full flex flex-col items-center justify-center gap-5 px-3 sm:px-6 py-6">
        <a href={hrefFor({ name: 'home' })} className="flex items-center gap-3" aria-label="Volver al inicio">
          <img src={riceLeafIcon} alt="" width={52} height={52} className="drop-shadow-[0_0_10px_rgba(140,255,77,0.6)]" />
          <span className="font-display text-xl neon-text-green tracking-widest">{APP_BRAND}</span>
        </a>

        <Panel strong className="w-full max-w-lg">
          <div className="flex flex-col items-center text-center gap-2">
            <div className="hud-panel p-3"><IconImg src={loginIcon} alt="" size={64} /></div>
            <h1 className="font-display neon-text-green tracking-widest text-xl">MI FINCA</h1>
            <p className="text-base text-rg-muted">Guarda tus lotes, tu cartilla de costos y el historial de tus fotos.</p>
          </div>

          <div role="tablist" className="grid grid-cols-2 gap-2">
            {(['login', 'register'] as Tab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} type="button" onClick={() => { setTab(t); setError(null); }}
                className={cn('min-h-[48px] rounded-lg border font-display tracking-widest text-sm transition',
                  tab === t ? 'border-rg-accent text-rg-bg bg-gradient-to-b from-rg-accent to-rg-neon' : 'border-rg-border text-rg-muted hover:text-rg-neon')}>
                {t === 'login' ? 'INGRESAR' : 'CREAR CUENTA'}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="flex flex-col gap-4">
            {tab === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Nombre"><input className="rg-input farm-field" autoComplete="given-name" value={names.firstName} onChange={(e) => setNames({ ...names, firstName: e.target.value })} /></Field>
                <Field label="Apellido"><input className="rg-input farm-field" autoComplete="family-name" value={names.lastName} onChange={(e) => setNames({ ...names, lastName: e.target.value })} /></Field>
                <Field label="Municipio"><input className="rg-input farm-field" placeholder="Ej: Espinal" value={names.municipality} onChange={(e) => setNames({ ...names, municipality: e.target.value })} /></Field>
                <Field label="Departamento"><input className="rg-input farm-field" placeholder="Ej: Tolima" value={names.department} onChange={(e) => setNames({ ...names, department: e.target.value })} /></Field>
              </div>
            )}

            <Field label="Celular" hint="Con o sin espacios; lo reconocemos igual.">
              <PhoneInput value={phone} onChange={setPhone} />
            </Field>
            <Field label="Contraseña" hint={tab === 'register' ? 'Mínimo 8 caracteres.' : undefined}>
              <PasswordInput value={password} onChange={setPassword} autoComplete={tab === 'login' ? 'current-password' : 'new-password'} />
            </Field>

            {tab === 'register' && (
              <div className="hud-panel p-3 flex flex-col gap-2">
                <div className="font-hud text-base neon-text-green">Tus datos (Ley 1581 de 2012)</div>
                <ul className="text-sm text-rg-muted list-disc pl-5 flex flex-col gap-1">
                  <li>Guardamos los <b>números</b> de cada diagnóstico mientras tengas tu cuenta.</li>
                  <li>Tus conversaciones se borran solas a los <b>180 días</b>.</li>
                  <li><b>No guardamos tus fotos.</b></li>
                  <li>Puedes borrar tu cuenta y todo lo que contiene cuando quieras.</li>
                </ul>
                <label className="flex items-start gap-3 min-h-[44px] cursor-pointer">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)}
                    className="mt-1 w-5 h-5 accent-[#8CFF4D] shrink-0" />
                  <span className="text-base text-rg-text">Acepto el tratamiento de mis datos como se explica arriba.</span>
                </label>
              </div>
            )}

            {error && (
              <div role="alert" className="rounded-md border border-rg-accent/50 bg-rg-accent/10 px-3 py-2 text-base text-rg-accent fade-in">
                {error}
              </div>
            )}

            <button type="submit" disabled={busy || (tab === 'register' && !consent)}
              className="neon-btn min-h-[52px] gap-3 text-sm">
              {busy ? <span className="typing"><span /><span /><span /></span> : <img src={loginIcon} alt="" width={26} height={26} />}
              {busy ? 'UN MOMENTO…' : tab === 'login' ? 'INGRESAR' : 'CREAR MI CUENTA'}
            </button>
          </form>

          {FARM_PREVIEW && (
            <button type="button" onClick={() => navigate({ name: 'farm' })} className="neon-btn neon-btn-ghost min-h-[44px] text-xs self-center">
              VER VISTA PREVIA CON DATOS DE EJEMPLO
            </button>
          )}
        </Panel>

        <a href={hrefFor({ name: 'home' })} className="font-hud text-base text-rg-muted hover:text-rg-neon min-h-[44px] flex items-center">
          ← Seguir sin cuenta (diagnóstico rápido)
        </a>
      </div>
    </div>
  );
}
