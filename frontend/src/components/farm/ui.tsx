import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';
import addIcon from '../../assets/add.svg';

// The flat-colour art sits in a HUD tile with a soft glow, the way the header
// shows the Gemini and Google logos.
export function IconImg({ src, alt, size = 40, className }: { src: string; 
                                                              alt: string; 
                                                              size?: number; 
                                                              className?: string }) {
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      draggable={false}
      className={cn('shrink-0 object-contain drop-shadow-[0_0_8px_rgba(140,255,77,0.4)]', className)}
    />
  );
}

// Every "add" action in the farmer area uses this, with add.svg.
export function AddButton({ label, onClick, disabled, className }: {
                                                                    label: string; 
                                                                    onClick?: () => void; 
                                                                    disabled?: boolean; 
                                                                    className?: string;
                                                                  }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn('neon-btn-ghost neon-btn min-h-[48px] gap-2.5 text-sm normal-case', className)}
    >
      <img src={addIcon} alt="" width={24} height={24} className="shrink-0" />
      <span className="font-hud text-base tracking-wide font-semibold">{label}</span>
    </button>
  );
}

export function Panel({ title, icon, action, children, className, strong }: {
                        title?: string; 
                        icon?: ReactNode; 
                        action?: ReactNode; 
                        children: ReactNode; 
                        className?: string; 
                        strong?: boolean;
                      }) {
  return (
    <section className={cn('hud-panel hud-corners p-4 sm:p-5 flex flex-col gap-4', strong && 'hud-panel-strong', className)}>
      <span className="corner-tl" /><span className="corner-tr" /><span className="corner-bl" /><span className="corner-br" />
      {title && (
        <header className="flex items-center gap-3 min-w-0">
          {icon}
          <h2 className="font-display neon-text-green tracking-widest text-base sm:text-lg truncate flex-1">{title}</h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="farm-label">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-sm text-rg-muted">{hint}</span>}
    </label>
  );
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; 
                                                            title: string; 
                                                            text: string; 
                                                            action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center gap-3 py-6 px-2">
      {icon}
      <div className="font-display neon-text-green tracking-widest text-sm">{title}</div>
      <p className="text-base text-rg-muted max-w-sm">{text}</p>
      {action}
    </div>
  );
}

// Stands in for a page body while the farmer's records load or after they fail.
export function LoadState({ error, onRetry }: { error?: string | null; onRetry?: () => void }) {
  if (error) {
    return (
      <EmptyState title="NO SE PUDO CARGAR" text={error}
        action={onRetry && <button type="button" className="neon-btn min-h-[48px] text-xs" onClick={onRetry}>REINTENTAR</button>} />
    );
  }
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-10">
      <div className="w-8 h-8 rounded-full border-2 border-rg-neon/30 border-t-rg-neon animate-spin" />
      <p className="text-base text-rg-muted">Cargando tus lotes…</p>
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: 'neg' | 'muted' }) {

  return (
    <div className="hud-panel px-3 py-2.5 min-w-0">
      <div className="font-hud text-sm text-rg-muted tracking-wide">{label}</div>
      <div className={cn(
        'font-display text-lg sm:text-xl tabular-nums tracking-wide truncate',
        tone === 'neg' ? 'text-[#FF5A47]' : tone === 'muted' ? 'text-rg-muted' : 'neon-text-green',
      )}>
        {value}
      </div>
    </div>
  );
}

export function Divider() {
  return <div className="h-px bg-gradient-to-r from-transparent via-rg-neon/40 to-transparent" />;
}
