import dayjs from '@/lib/dayjsConfig';

// The league plays in a single physical location, so `partidos.fecha` is always
// wall-clock time there — never the viewer's or the server process's timezone.
export const LEAGUE_TIMEZONE = 'Europe/Madrid';

// "Now" expressed as wall-clock time in the league's timezone, formatted the
// same way `fecha` is stored (naive, no offset). Must be used — instead of
// `toLocalISOString(new Date())` — anywhere the server compares against
// `fecha`: `new Date()` reads its fields using the host process's own
// timezone (e.g. UTC on Vercel), which drifts from Europe/Madrid by 1-2h and
// silently misclassifies matches that happened earlier today as still
// upcoming. This has nothing to do with the browser's timezone — "now" is a
// single real-world instant, so every viewer gets the same answer.
export function nowInLeagueTimezone(): string {
  return dayjs().tz(LEAGUE_TIMEZONE).format('YYYY-MM-DDTHH:mm:ss');
}

export function mergeDateAndTime(d: Date | undefined, t: string): Date | null {
  if (!d) return null;
  const [hours, minutes] = t.split(':').map(Number);
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate(),
    Number.isFinite(hours) ? hours : 0,
    Number.isFinite(minutes) ? minutes : 0
  );
}

// Formats a Date as a local-time ISO string (YYYY-MM-DDTHH:mm:ss) without UTC conversion.
// This avoids the timezone shift that toISOString() introduces by preserving the exact
// hours/minutes the user selected, regardless of their local timezone offset.
export function toLocalISOString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}
