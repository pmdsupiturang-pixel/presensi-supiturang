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

