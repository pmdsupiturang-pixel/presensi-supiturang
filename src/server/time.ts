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

export interface AttendanceSchedule {
  checkInStart: string;
  checkInEnd: string;
  checkOutStart: string;
  checkOutEnd: string;
}

export const DEFAULT_ATTENDANCE_SCHEDULE: AttendanceSchedule = {
  checkInStart: '06:00',
  checkInEnd: '08:00',
  checkOutStart: '14:00',
  checkOutEnd: '24:00',
};

/** Parse HH:mm into minutes from midnight (0..1440 when allow24 is true) */
export function parseTimeToMinutes(value: string, allow24 = false): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (allow24 && h === 24 && min === 0) return 1440;
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/** Returns current minutes since midnight (0..1439) in Asia/Jakarta timezone */
export function getJakartaMinutesOfDay(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: APP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const rawH = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const h = rawH % 24;
  const min = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return h * 60 + min;
}

export function normalizeSchedule(
  partial?: Partial<AttendanceSchedule> | null,
): AttendanceSchedule {
  const s = { ...DEFAULT_ATTENDANCE_SCHEDULE };
  if (partial?.checkInStart && parseTimeToMinutes(partial.checkInStart) !== null) {
    s.checkInStart = partial.checkInStart.trim();
  }
  if (partial?.checkInEnd && parseTimeToMinutes(partial.checkInEnd) !== null) {
    s.checkInEnd = partial.checkInEnd.trim();
  }
  if (partial?.checkOutStart && parseTimeToMinutes(partial.checkOutStart) !== null) {
    s.checkOutStart = partial.checkOutStart.trim();
  }
  if (partial?.checkOutEnd && parseTimeToMinutes(partial.checkOutEnd, true) !== null) {
    s.checkOutEnd = partial.checkOutEnd.trim();
  }
  return s;
}

export function checkAttendanceTimeWindow(
  now: Date,
  action: 'check_in' | 'check_out',
  scheduleInput?: Partial<AttendanceSchedule> | null,
): {
  ok: boolean;
  status: 'before' | 'open' | 'late' | 'after';
  isLate?: boolean;
  lateMinutes?: number;
  windowLabel: string;
  currentTime: string;
  reason?: string;
} {
  const schedule = normalizeSchedule(scheduleInput);
  const currentMinutes = getJakartaMinutesOfDay(now);
  const currentTime = formatJakartaTime(now);

  const startStr = action === 'check_in' ? schedule.checkInStart : schedule.checkOutStart;
  const endStr = action === 'check_in' ? schedule.checkInEnd : schedule.checkOutEnd;
  const startMin = parseTimeToMinutes(startStr) ?? (action === 'check_in' ? 360 : 840);
  const endMin = parseTimeToMinutes(endStr, action === 'check_out') ?? (action === 'check_in' ? 480 : 1440);
  const windowLabel = `${startStr} s/d ${endStr} WIB`;
  const actionLabel = action === 'check_in' ? 'masuk' : 'pulang';

  if (currentMinutes < startMin) {
    return {
      ok: false,
      status: 'before',
      isLate: false,
      windowLabel,
      currentTime,
      reason: `Presensi ${actionLabel} belum dibuka. Jam ${actionLabel} berlaku pukul ${windowLabel} (saat ini ${currentTime} WIB).`,
    };
  }

  // For end='24:00' (1440), every minute up to 23:59:59 (1439) is open.
  // For check_in after endMin, still allow attendance but mark as late (Terlambat).
  if (currentMinutes > endMin) {
    if (action === 'check_in') {
      const lateMinutes = currentMinutes - endMin;
      return {
        ok: true,
        status: 'late',
        isLate: true,
        lateMinutes,
        windowLabel,
        currentTime,
        reason: `Melewati batas jam masuk (${windowLabel}). Presensi masuk tetap dapat dilakukan dan akan dicatat dengan keterangan Terlambat (${lateMinutes} menit).`,
      };
    }
    return {
      ok: false,
      status: 'after',
      isLate: false,
      windowLabel,
      currentTime,
      reason: `Waktu presensi ${actionLabel} telah berakhir. Jam ${actionLabel} berlaku pukul ${windowLabel} (saat ini ${currentTime} WIB).`,
    };
  }

  return {
    ok: true,
    status: 'open',
    isLate: false,
    windowLabel,
    currentTime,
  };
}
