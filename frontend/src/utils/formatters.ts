const LOCALE = 'en-US';

export function formatPct(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', hour12: false });
}
// Time and Date features,  it is just decorative optional to show timestamp at Header component
export function formatClock(d: Date): string {
  return d.toLocaleTimeString(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatDate(d: Date): string {
  return d
    .toLocaleDateString(LOCALE, { day: '2-digit', month: 'short', year: 'numeric' })
    .toUpperCase();
}

export function confidenceLabel(v: number): string {
  if (v >= 0.85) return 'HIGH CONFIDENCE';
  if (v >= 0.65) return 'MEDIUM CONFIDENCE';
  return 'LOW CONFIDENCE';
}

// Colombian pesos with es-CO separators: seven-digit runs are misread without them.
const COP = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

export function formatCop(value: number | null | undefined): string {
  if (value == null) return '—';
  return value < 0 ? `-$ ${COP.format(-value)}` : `$ ${COP.format(value)}`;
}

export function formatNumberEs(value: number | null | undefined, digits = 2): string {
  return value == null ? '—' : value.toLocaleString('es-CO', { maximumFractionDigits: digits });
}

export function formatDateEs(iso: string | null | undefined): string {
  if (!iso) return 'Sin fecha';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function daysSince(iso: string | null | undefined, now = new Date()): number | null {
  if (!iso) return null;
  const start = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  const days = Math.floor((now.getTime() - start.getTime()) / 86_400_000);
  return days >= 0 ? days : null;
}

export function formatPctEs(ratio: number, digits = 1): string {
  return `${(ratio * 100).toLocaleString('es-CO', { minimumFractionDigits: digits, maximumFractionDigits: digits })} %`;
}

// "+573102270599" -> "+57 310 227 0599". Other countries pass through.
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return '—';
  const m = /^\+57(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `+57 ${m[1]} ${m[2]} ${m[3]}` : e164;
}
