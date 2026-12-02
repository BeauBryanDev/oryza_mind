import { useEffect, type ReactNode } from 'react';
import { APP_BRAND, FARM_PREVIEW } from '../../utils/constants';
import { hrefFor, navigate, type Route } from '../../hooks/useHashRoute';
import { useAuthStore } from '../../stores/authStore';
import { useFarmData } from '../../hooks/useFarmData';
import { cn } from '../../utils/cn';
import riceLeafIcon from '../../assets/rice_leaf_icon.svg';
import userIcon from '../../assets/user.svg';
import riceIcon from '../../assets/rice.png';
import { IconImg } from './ui';

export function PreviewBanner() {
  return (
    <div role="status" className="rounded-lg border border-rg-accent/60 bg-rg-accent/10 px-3 py-2 flex items-center gap-2">
      <span className="chip !text-rg-accent !border-rg-accent/60">VISTA PREVIA</span>
      <span className="text-sm sm:text-base text-rg-accent">
        Datos de ejemplo. Nada de lo que ves aquí es de un agricultor real ni se guarda.
      </span>
    </div>
  );
}

// On a public page an anonymous visitor gets INGRESAR, never the preview farmer.
function FarmHeader({ anonymous }: { anonymous: boolean }) {
  const { farmer } = useFarmData();
  return (
    <header className="hud-panel hud-corners px-3 sm:px-5 py-2.5 flex items-center gap-3 min-w-0">
      <span className="corner-tl" /><span className="corner-tr" /><span className="corner-bl" /><span className="corner-br" />
      <a href={hrefFor({ name: 'farm' })} className="flex items-center gap-3 min-w-0 flex-1" aria-label="Mi finca">
        <img src={riceLeafIcon} alt="" width={44} height={44} className="drop-shadow-[0_0_10px_rgba(140,255,77,0.6)] shrink-0" />
        <div className="min-w-0">
          <div className="font-display neon-text-green tracking-widest text-base sm:text-lg leading-none truncate">{APP_BRAND}</div>
          <div className="font-hud text-sm text-rg-muted tracking-[0.2em] mt-1 truncate">MI FINCA</div>
        </div>
      </a>
      {/* The wrapper carries the breakpoint: .neon-btn sets display outside
          Tailwind's layers, so `hidden` on the button itself would lose. */}
      <span className="hidden sm:block">
        <a href={hrefFor({ name: 'offices' })} className="neon-btn neon-btn-ghost min-h-[44px] text-xs">OFICINAS</a>
      </span>
      <span className="hidden sm:block">
        <a href={hrefFor({ name: 'home' })} className="neon-btn neon-btn-ghost min-h-[44px] text-xs">DIAGNÓSTICO</a>
      </span>
      {anonymous ? (
        <a href={hrefFor({ name: 'login' })} className="neon-btn min-h-[48px] text-xs">INGRESAR</a>
      ) : (
        <a
          href={hrefFor({ name: 'profile' })}
          className="flex items-center gap-2 rounded-lg border border-rg-border px-2.5 py-1.5 min-h-[48px] hover:border-rg-neon/70 transition"
          aria-label="Mi perfil"
        >
          <IconImg src={userIcon} alt="" size={32} />
          <span className="hidden sm:block font-hud text-base text-rg-text">{farmer.firstName}</span>
        </a>
      )}
    </header>
  );
}

const NAV: { key: string; label: string; route: Route; icon: ReactNode }[] = [
  
  { key: 'farm', 
    label: 'LOTES', 
    route: { name: 'farm' }, 
    icon: <IconImg src={riceIcon} alt="" size={22} /> 
  },
  { key: 'home', 
    label: 'ESCANEAR', 
    route: { name: 'home' },
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 8V5a1 1 0 0 1 1-1h3"/><path d="M16 4h3a1 1 0 0 1 1 1v3"/><path d="M20 16v3a1 1 0 0 1-1 1h-3"/>
      <path d="M8 20H5a1 1 0 0 1-1-1v-3"/><rect x="8" y="8" width="8" height="8" rx="1"/></svg> 
  },
  { key: 'chat', label: 'CHAT', route: { name: 'home' },
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 5h16v11H8l-4 4z"/></svg> 
  },
  { key: 'offices', label: 'OFICINAS', route: { name: 'offices' },
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>
  },
  { key: 'profile', label: 'PERFIL', 
    route: { name: 'profile' }, 
    icon: <IconImg src={userIcon} alt="" size={22} /> 
  },
];

function FarmBottomNav({ active }: { active: string }) {
  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-rg-border bg-rg-bg/95 backdrop-blur-md"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <ul className="grid grid-cols-5">
        {NAV.map((it) => (
          <li key={it.key}>
            <a
              href={hrefFor(it.route)}
              className={cn('w-full min-h-[56px] py-2 flex flex-col items-center justify-center gap-1 transition',
                active === it.key ? 'neon-text-green' : 'text-rg-muted hover:text-rg-neon')}
            >
              {it.icon}
              <span className="font-hud text-xs tracking-[0.1em]">{it.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// Logged in -> the page. Not logged in -> the sample farm in preview, or the
// login screen in a production build. A publicPage (real public data, e.g. the
// office directory) is open to anyone and never shows the preview banner.
// While the first refresh is in flight, a short loading state, so a returning
// farmer does not flash the login.
export function FarmShell({ active, publicPage = false, children }: { active: string; publicPage?: boolean; children: ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const loggedIn = status === 'authenticated';
  const allowed = loggedIn || (status === 'anonymous' && (FARM_PREVIEW || publicPage));

  useEffect(() => {
    if (status === 'anonymous' && !FARM_PREVIEW && !publicPage) navigate({ name: 'login' });
  }, [status, publicPage]);

  if (status === 'unknown') {
    return (
      <div className="relative z-10 h-dvh flex items-center justify-center">
        <div className="hud-panel px-5 py-4 flex items-center gap-3">
          <span className="typing"><span /><span /><span /></span>
          <span className="font-hud text-base text-rg-muted">Cargando tu finca…</span>
        </div>
      </div>
    );
  }
  if (!allowed) return null;

  return (
    <div className="relative z-10 h-dvh flex flex-col overflow-hidden">
      <div className="w-full flex-1 min-h-0 flex flex-col gap-2 lg:gap-4 px-2 sm:px-4 lg:px-14 xl:px-20 py-2 lg:py-6 overflow-hidden">
        <FarmHeader anonymous={publicPage && !loggedIn} />
        {!loggedIn && !publicPage && <PreviewBanner />}
        <main className="flex-1 min-h-0 overflow-y-auto rg-scroll pb-24 lg:pb-4">{children}</main>
      </div>
      <FarmBottomNav active={active} />
    </div>
  );
}
