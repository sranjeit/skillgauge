export function formatDateIST(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatDateTimeIST(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatElapsed(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function ordinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

/** Formats a date in IST as e.g. "29th Dec'26". */
export function formatOrdinalShortDateIST(input: string | Date = new Date()): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: '2-digit',
  }).formatToParts(d);
  const day = Number(parts.find((p) => p.type === 'day')?.value || 1);
  const month = parts.find((p) => p.type === 'month')?.value || '';
  const year = parts.find((p) => p.type === 'year')?.value || '';
  return `${ordinalDay(day)} ${month}'${year}`;
}

/** Converts legacy DD/MM/YYYY date suffixes in session names to "29th Dec'26". */
export function formatSessionTitle(name: string | null | undefined): string {
  if (!name) return '';
  return name.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (_m, dd, mm, yyyy) => {
    const day = Number(dd);
    const monthIdx = Number(mm) - 1;
    const month = SHORT_MONTHS[monthIdx];
    if (!month || day < 1 || day > 31) return _m;
    return `${ordinalDay(day)} ${month}'${String(yyyy).slice(-2)}`;
  });
}
