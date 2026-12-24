export const APP_TIMEZONE = 'Asia/Jakarta';

/** Returns YYYY-MM-DD in Asia/Jakarta timezone */
export function getJakartaDate(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

/** Returns YYYY-MM in Asia/Jakarta timezone */
export function getJakartaPeriod(date: Date = new Date()): string {
  return getJakartaDate(date).slice(0, 7);
}

/** Returns HH:mm:ss in Asia/Jakarta timezone */
export function formatJakartaTime(dateInput: Date | string | null | undefined): string {
  if (!dateInput) return '-';
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: APP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .format(date)
    .replaceAll('.', ':');
}

/** Returns human-readable Indonesian date & time (WIB) */
export function formatJakartaDateTime(dateInput: Date | string = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return '-';
  const tanggal = new Intl.DateTimeFormat('id-ID', {
    timeZone: APP_TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return `${tanggal}, ${formatJakartaTime(date)} WIB`;
}

export function formatIndonesianDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: APP_TIMEZONE,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function formatIndonesianPeriod(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const dt = new Date(Date.UTC(y, m - 1, 15, 12, 0, 0));
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: APP_TIMEZONE,
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

/** Detect Saturday/Sunday weekend holidays for a YYYY-MM-DD date in Asia/Jakarta timezone */
export function getJakartaHolidayInfo(ymd: string): {
  dayName: string;
  isWeekend: boolean;
  holidayLabel: string | null;
} {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) {
    return { dayName: '', isWeekend: false, holidayLabel: null };
  }
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dayName = new Intl.DateTimeFormat('id-ID', {
    timeZone: APP_TIMEZONE,
    weekday: 'long',
  }).format(dt);
  const enShort = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIMEZONE,
    weekday: 'short',
  }).format(dt);
  const isWeekend = enShort === 'Sat' || enShort === 'Sun';
  return {
    dayName,
    isWeekend,
    holidayLabel: isWeekend ? `Libur (${dayName})` : null,
  };
}

