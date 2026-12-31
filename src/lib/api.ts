// Session token kept strictly in JS memory (never localStorage/sessionStorage).
let memoryToken: string | null = null;

export function setSessionToken(token: string | null) {
  memoryToken = token;
}

export function getSessionToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(path, { ...options, headers });
  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    if (contentType.includes('application/json')) {
      const payload = await response.json().catch(() => ({}));
      throw new ApiError(
        payload.error || `Permintaan gagal (HTTP ${response.status}).`,
        response.status,
        payload.code,
      );
    }
    throw new ApiError(`Permintaan gagal (HTTP ${response.status}).`, response.status);
  }
  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return undefined as T;
}

export async function fetchAuthorizedBlobUrl(path: string): Promise<string> {
  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const response = await fetch(path, { headers });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

/** Compress an uploaded image File on canvas into JPEG/PNG dataURL (max 1280px wide) */
export function compressImageFile(file: File, maxDim = 1280, quality = 0.84): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      reject(new Error('Format gambar harus JPEG, PNG, atau WebP.'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Ukuran file foto maksimal 10 MB sebelum kompresi.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser tidak mendukung pemrosesan gambar.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const targetMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(targetMime, quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/** Stamp timestamp + caption + optional GPS onto an image file and return JPEG dataURL */
export async function stampImageFileWithMetadata(
  file: File,
  lines: string[],
  maxDim = 1280,
): Promise<string> {
  const baseDataUrl = await compressImageFile(file, maxDim, 0.85);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Gagal memproses foto dokumentasi.'));
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(baseDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0);
      const fontSize = Math.max(14, Math.round(img.width * 0.022));
      const pad = Math.round(fontSize * 0.85);
      const lineH = Math.round(fontSize * 1.45);
      const boxH = lines.length * lineH + pad * 1.6;
      const grad = ctx.createLinearGradient(0, img.height - boxH - 20, 0, img.height);
      grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
      grad.addColorStop(0.28, 'rgba(15, 23, 42, 0.72)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, img.height - boxH - 20, img.width, boxH + 20);
      ctx.font = `600 ${fontSize}px "IBM Plex Mono", monospace`;
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'top';
      lines.forEach((line, idx) => {
        ctx.fillText(line, pad, img.height - boxH + pad * 0.8 + idx * lineH);
      });
      resolve(canvas.toDataURL('image/jpeg', 0.84));
    };
    img.src = baseDataUrl;
  });
}

export function formatIndonesianDateClient(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function formatIndonesianPeriodClient(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const dt = new Date(Date.UTC(y, m - 1, 15, 12, 0, 0));
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function getJakartaHolidayInfoClient(ymd: string): {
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
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
  }).format(dt);
  const enShort = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
  }).format(dt);
  const isWeekend = enShort === 'Sat' || enShort === 'Sun';
  return {
    dayName,
    isWeekend,
    holidayLabel: isWeekend ? `Libur (${dayName})` : null,
  };
}

export function formatAttendanceStatusDisplay(
  status: string | null | undefined,
  workDate?: string,
): string {
  if (status === 'DL') return 'DL (Dinas Luar)';
  if (status === 'H') return 'H';
  if (status === 'S') return 'S';
  if (status === 'I') return 'I';
  if (status === 'A') return 'A';
  if (status === 'C') return 'C';
  if (workDate) {
    const info = getJakartaHolidayInfoClient(workDate);
    if (info.isWeekend && info.holidayLabel) return info.holidayLabel;
  }
  return 'Belum mengisi';
}

export interface DailyAttendanceSummaryCounts {
  total: number;
  hadir: number;
  dinasLuar: number;
  sakit: number;
  izin: number;
  cuti: number;
  alpha: number;
  belum: number;
  libur: number;
}

export function summarizeDailyAttendanceRows(
  rows: ReadonlyArray<{
    status: string | null | undefined;
    checkInAt?: string | Date | null;
    workDate?: string;
  }>,
  fallbackDate?: string,
): DailyAttendanceSummaryCounts {
  const counts: DailyAttendanceSummaryCounts = {
    total: rows.length,
    hadir: 0,
    dinasLuar: 0,
    sakit: 0,
    izin: 0,
    cuti: 0,
    alpha: 0,
    belum: 0,
    libur: 0,
  };
  for (const r of rows) {
    if (r.status === 'DL') counts.dinasLuar += 1;
    else if (r.status === 'H' || (!r.status && r.checkInAt)) counts.hadir += 1;
    else if (r.status === 'S') counts.sakit += 1;
    else if (r.status === 'I') counts.izin += 1;
    else if (r.status === 'C') counts.cuti += 1;
    else if (r.status === 'A') counts.alpha += 1;
    else {
      const d = r.workDate || fallbackDate;
      if (d && getJakartaHolidayInfoClient(d).isWeekend) counts.libur += 1;
      else counts.belum += 1;
    }
  }
  return counts;
}

export function formatDailySummaryLine(counts: DailyAttendanceSummaryCounts): string {
  const parts = [
    `Total: ${counts.total}`,
    `Hadir (H): ${counts.hadir}`,
    `Dinas Luar (DL): ${counts.dinasLuar}`,
    `Sakit (S): ${counts.sakit}`,
    `Izin (I): ${counts.izin}`,
    `Cuti (C): ${counts.cuti}`,
    `Alpha (A): ${counts.alpha}`,
  ];
  if (counts.libur > 0) parts.push(`Libur: ${counts.libur}`);
  if (counts.belum > 0 || counts.libur === 0) parts.push(`Belum mengisi: ${counts.belum}`);
  return parts.join(' · ');
}

export const DEFAULT_ATTENDANCE_SCHEDULE_CLIENT = {
  checkInStart: '06:00',
  checkInEnd: '08:00',
  checkOutStart: '14:00',
  checkOutEnd: '24:00',
};

function parseHmClient(value: string, allow24 = false): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (allow24 && h === 24 && min === 0) return 1440;
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function normalizeScheduleClient(partial?: {
  checkInStart?: string | null;
  checkInEnd?: string | null;
  checkOutStart?: string | null;
  checkOutEnd?: string | null;
} | null) {
  const s = { ...DEFAULT_ATTENDANCE_SCHEDULE_CLIENT };
  if (partial?.checkInStart && parseHmClient(partial.checkInStart) !== null) {
    s.checkInStart = partial.checkInStart.trim();
  }
  if (partial?.checkInEnd && parseHmClient(partial.checkInEnd) !== null) {
    s.checkInEnd = partial.checkInEnd.trim();
  }
  if (partial?.checkOutStart && parseHmClient(partial.checkOutStart) !== null) {
    s.checkOutStart = partial.checkOutStart.trim();
  }
  if (partial?.checkOutEnd && parseHmClient(partial.checkOutEnd, true) !== null) {
    s.checkOutEnd = partial.checkOutEnd.trim();
  }
  return s;
}

export function checkAttendanceTimeWindowClient(
  now: Date,
  action: 'check_in' | 'check_out',
  scheduleInput?: {
    checkInStart?: string | null;
    checkInEnd?: string | null;
    checkOutStart?: string | null;
    checkOutEnd?: string | null;
  } | null,
): {
  ok: boolean;
  status: 'before' | 'open' | 'late' | 'after';
  isLate?: boolean;
  lateMinutes?: number;
  windowLabel: string;
  reason?: string;
} {
  const schedule = normalizeScheduleClient(scheduleInput);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const rawH = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const h = rawH % 24;
  const min = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const currentMinutes = h * 60 + min;
  const currentStr = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;

  const startStr = action === 'check_in' ? schedule.checkInStart : schedule.checkOutStart;
  const endStr = action === 'check_in' ? schedule.checkInEnd : schedule.checkOutEnd;
  const startMin = parseHmClient(startStr) ?? (action === 'check_in' ? 360 : 840);
  const endMin = parseHmClient(endStr, action === 'check_out') ?? (action === 'check_in' ? 480 : 1440);
  const windowLabel = `${startStr} s/d ${endStr} WIB`;
  const actionLabel = action === 'check_in' ? 'masuk' : 'pulang';

  if (currentMinutes < startMin) {
    return {
      ok: false,
      status: 'before',
      isLate: false,
      windowLabel,
      reason: `Presensi ${actionLabel} belum dibuka. Jam ${actionLabel} berlaku pukul ${windowLabel} (saat ini ${currentStr} WIB).`,
    };
  }
  if (currentMinutes > endMin) {
    if (action === 'check_in') {
      const lateMinutes = currentMinutes - endMin;
      return {
        ok: true,
        status: 'late',
        isLate: true,
        lateMinutes,
        windowLabel,
        reason: `Melewati batas jam masuk (${windowLabel}). Presensi masuk tetap dapat dilakukan dan akan dicatat dengan keterangan Terlambat (${lateMinutes} menit).`,
      };
    }
    return {
      ok: false,
      status: 'after',
      isLate: false,
      windowLabel,
      reason: `Waktu presensi ${actionLabel} telah berakhir. Jam ${actionLabel} berlaku pukul ${windowLabel} (saat ini ${currentStr} WIB).`,
    };
  }
  return { ok: true, status: 'open', isLate: false, windowLabel };
}
