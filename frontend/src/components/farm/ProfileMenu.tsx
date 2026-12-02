import { useEffect, useRef, useState } from 'react';
import { hrefFor, navigate } from '../../hooks/useHashRoute';
import { useAuthStore } from '../../stores/authStore';
import { cn } from '../../utils/cn';
import userIcon from '../../assets/user.svg';
import { IconImg } from './ui';

const ITEM = 'w-full min-h-[48px] px-4 flex items-center font-hud text-base tracking-wide text-left transition';

// The user button in the farmer header: VER MI PERFIL, EDITAR PERFIL, SALIR.
export default function ProfileMenu({ name }: { name: string }) {
  const loggedIn = useAuthStore((s) => s.status === 'authenticated');
  const logout = useAuthStore((s) => s.logout);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Local state goes even if the server call fails; the visitor lands on the public app.
  const signOut = async () => {
    setLeaving(true);
    try {
      await logout();
    } finally {
      setLeaving(false);
      setOpen(false);
      navigate({ name: 'home' });
    }
  };

  return (
    <div ref={root} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Menú de mi perfil"
        onClick={() => setOpen((o) => !o)}
        className={cn('flex items-center gap-2 rounded-lg border px-2.5 py-1.5 min-h-[48px] transition',
          open ? 'border-rg-neon/70' : 'border-rg-border hover:border-rg-neon/70')}
      >
        <IconImg src={userIcon} alt="" size={32} />
        <span className="hidden sm:block font-hud text-base text-rg-text">{name}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          className={cn('text-rg-muted transition-transform', open && 'rotate-180')} aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open && (
        // .hud-panel sets position and background outside Tailwind's layers, so it
        // would beat `absolute` and turn translucent: the wrapper positions, the panel paints.
        <div className="absolute right-0 top-full mt-2 z-40 w-56">
        <div role="menu" className="hud-panel hud-panel-strong py-1.5 fade-in"
          style={{ background: 'var(--color-rg-panel)' }}>
          <a role="menuitem" href={hrefFor({ name: 'profile' })} onClick={() => setOpen(false)}
            className={cn(ITEM, 'text-rg-text hover:bg-rg-neon/10 hover:text-rg-neon')}>VER MI PERFIL</a>
          <a role="menuitem" href={hrefFor({ name: 'profileEdit' })} onClick={() => setOpen(false)}
            className={cn(ITEM, 'text-rg-text hover:bg-rg-neon/10 hover:text-rg-neon')}>EDITAR PERFIL</a>
          <div className="my-1 border-t border-rg-border/50" />
          {loggedIn ? (
            <button role="menuitem" type="button" onClick={signOut} disabled={leaving}
              className={cn(ITEM, 'text-[#FF5A47] hover:bg-[#FF5A47]/10 disabled:opacity-60')}>
              {leaving ? 'SALIENDO…' : 'SALIR'}
            </button>
          ) : (
            <a role="menuitem" href={hrefFor({ name: 'login' })} onClick={() => setOpen(false)}
              className={cn(ITEM, 'neon-text-green hover:bg-rg-neon/10')}>INGRESAR</a>
          )}
        </div>
        </div>
      )}
    </div>
  );
}
