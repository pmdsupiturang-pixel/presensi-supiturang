import { z } from 'zod';

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function parseAndValidateImageDataUrl(dataUrl: string): {
  ok: true;
  mimeType: string;
  dataBase64: string;
  byteSize: number;
} | { ok: false; error: string } {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    return {
      ok: false,
      error: 'Format gambar harus JPEG, PNG, atau WebP yang valid.',
    };
  }
  const mimeType = match[1];
  const dataBase64 = match[2];
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return { ok: false, error: 'Tipe file gambar tidak didukung.' };
  }
  const buffer = Buffer.from(dataBase64, 'base64');
  if (buffer.length === 0) {
    return { ok: false, error: 'File gambar kosong.' };
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Ukuran gambar melebihi batas maksimal 5 MB.' };
  }
  // Check magic bytes for JPEG/PNG/WebP integrity
  const isJpeg = mimeType === 'image/jpeg' && buffer[0] === 0xff && buffer[1] === 0xd8;
  const isPng =
    mimeType === 'image/png' &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isWebp =
    mimeType === 'image/webp' &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  if (!isJpeg && !isPng && !isWebp) {
    return { ok: false, error: 'Isi file tidak cocok dengan tipe gambar yang dinyatakan.' };
  }
  return { ok: true, mimeType, dataBase64, byteSize: buffer.length };
}

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Nama pengguna atau email wajib diisi').max(200),
  password: z.string().min(1, 'Kata sandi wajib diisi').max(200),
});

export const claimAdminSchema = z.object({
  email: z.string().trim().email('Format email tidak valid').max(200),
  fullName: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter').max(150),
  password: z.string().min(8, 'Kata sandi minimal 8 karakter').max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi').max(200),
  newPassword: z.string().min(8, 'Kata sandi baru minimal 8 karakter').max(200),
});

export const attendanceActionSchema = z.object({
  photoDataUrl: z.string().min(32, 'Foto selfie dengan timestamp wajib diambil.'),
  lat: z.number().finite().min(-90).max(90).nullable().optional(),
  lng: z.number().finite().min(-180).max(180).nullable().optional(),
  accuracy: z.number().finite().min(0).max(100000).nullable().optional(),
});

export const dinasLuarSchema = z.object({
  notes: z.string().trim().min(5, 'Keterangan / tujuan Dinas Luar minimal 5 karakter.').max(500),
  photoDataUrl: z.string().nullable().optional(),
  lat: z.number().finite().min(-90).max(90).nullable().optional(),
  lng: z.number().finite().min(-180).max(180).nullable().optional(),
  accuracy: z.number().finite().min(0).max(100000).nullable().optional(),
});

export const adminAttendanceUpdateSchema = z.object({
  status: z.enum(['H', 'DL', 'S', 'I', 'A', 'C']).nullable(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const createReportSchema = z.object({
  section: z.enum(['A', 'B']),
  reportDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal tidak valid').optional(),
  tupoksiId: z.number().int().positive().nullable().optional(),
  activityId: z.number().int().positive().nullable().optional(),
  assignmentSource: z.string().trim().max(300).nullable().optional(),
  title: z.string().trim().min(3, 'Judul/ringkasan capaian minimal 3 karakter').max(300),
  details: z.string().trim().min(5, 'Rincian kegiatan minimal 5 karakter').max(4000),
  quantity: z.number().int().min(1, 'Jumlah kegiatan minimal 1').max(100000),
  locationText: z.string().trim().max(300).nullable().optional(),
  lat: z.number().finite().min(-90).max(90).nullable().optional(),
  lng: z.number().finite().min(-180).max(180).nullable().optional(),
  photoDataUrl: z.string().nullable().optional(),
});

export const rateReportSchema = z.object({
  rating: z.enum(['Sangat Baik', 'Baik', 'Cukup', 'Kurang']),
  ratingNote: z.string().trim().max(1000).optional().default(''),
});

export const monthlyMetaSchema = z.object({
  userId: z.number().int().positive(),
  period: z.string().regex(/^\d{4}-\d{2}$/, 'Format periode harus YYYY-MM'),
  workingDays: z.number().int().min(0).max(31).nullable(),
  leaveCount: z.number().int().min(0).max(31).nullable(),
  alphaCount: z.number().int().min(0).max(31).nullable(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const createUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter').max(150),
  username: z.string().trim().min(2, 'Nama pengguna minimal 2 karakter').max(200),
  email: z.string().trim().email('Format email tidak valid').nullable().optional().or(z.literal('')),
  nrp: z.string().trim().max(60).nullable().optional(),
  positionKey: z.string().trim().min(1, 'Jabatan wajib dipilih'),
  positionLabel: z.string().trim().min(1, 'Label jabatan wajib diisi').max(120),
  role: z.enum(['admin', 'perangkat']).default('perangkat'),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter').max(200),
  mustChangePassword: z.boolean().optional().default(true),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  username: z.string().trim().min(2).max(200).optional(),
  email: z.string().trim().email().nullable().optional().or(z.literal('')),
  nrp: z.string().trim().max(60).nullable().optional(),
  positionKey: z.string().trim().min(1).optional(),
  positionLabel: z.string().trim().min(1).max(120).optional(),
  role: z.enum(['admin', 'perangkat']).optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(6).max(200).optional().or(z.literal('')),
  mustChangePassword: z.boolean().optional(),
});

export const tupoksiSchema = z.object({
  positionKey: z.string().trim().min(1),
  code: z.string().trim().min(1).max(40),
  title: z.string().trim().min(3).max(300),
  legalReference: z.string().trim().min(3).max(400),
  sourceNote: z.string().trim().max(1000).optional().default(''),
  verificationStatus: z.enum(['draft_ringkasan', 'terverifikasi']).optional().default('draft_ringkasan'),
  sortOrder: z.number().int().min(0).max(999).optional().default(0),
});

export const activitySchema = z.object({
  tupoksiId: z.number().int().positive(),
  title: z.string().trim().min(3).max(350),
  defaultUnit: z.string().trim().min(1).max(60).optional().default('Kegiatan'),
  sortOrder: z.number().int().min(0).max(999).optional().default(0),
});

const timeHmSchema = z
  .string()
  .trim()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Format jam harus HH:mm (contoh: 06:00).');

const timeHmOr24Schema = z
  .string()
  .trim()
  .regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/, 'Format jam harus HH:mm atau 24:00.');

function hmToMin(v: string): number {
  const [h, m] = v.split(':').map(Number);
  return h * 60 + m;
}

export const settingsSchema = z
  .object({
    appTitle: z.string().trim().min(3).max(120),
    villageName: z.string().trim().min(2).max(100),
    districtName: z.string().trim().min(2).max(100),
    regencyName: z.string().trim().min(2).max(100),
    identityLine: z.string().trim().min(5).max(200),
    addressText: z.string().trim().max(300),
    headName: z.string().trim().min(2).max(150),
    headTitle: z.string().trim().min(2).max(150),
    checkInStart: timeHmSchema.default('06:00'),
    checkInEnd: timeHmSchema.default('08:00'),
    checkOutStart: timeHmSchema.default('14:00'),
    checkOutEnd: timeHmOr24Schema.default('24:00'),
    logoDataUrl: z.string().nullable().optional(),
    bannerDataUrl: z.string().nullable().optional(),
  })
  .superRefine((val, ctx) => {
    const inStart = hmToMin(val.checkInStart);
    const inEnd = hmToMin(val.checkInEnd);
    const outStart = hmToMin(val.checkOutStart);
    const outEnd = hmToMin(val.checkOutEnd);
    if (inStart >= inEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['checkInEnd'],
        message: 'Batas akhir jam masuk harus lebih besar dari jam mulai masuk.',
      });
    }
    if (outStart >= outEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['checkOutEnd'],
        message: 'Batas akhir jam pulang harus lebih besar dari jam mulai pulang.',
      });
    }
    if (inEnd > outStart) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['checkOutStart'],
        message: 'Jam mulai pulang tidak boleh lebih awal dari batas akhir jam masuk.',
      });
    }
  });

export const printSettingsSchema = z.object({
  paperPreset: z.enum(['F4', 'A4', 'Letter', 'Legal', 'custom']),
  paperWidthCm: z.number().finite().min(10).max(50),
  paperHeightCm: z.number().finite().min(10).max(60),
  orientation: z.enum(['portrait', 'landscape']),
  marginTopCm: z.number().finite().min(0.3).max(6),
  marginBottomCm: z.number().finite().min(0.3).max(6),
  marginLeftCm: z.number().finite().min(0.3).max(6),
  marginRightCm: z.number().finite().min(0.3).max(6),

  showKop: z.boolean(),
  kopLine1: z.string().trim().max(150),
  kopLine2: z.string().trim().max(150),
  kopLine3: z.string().trim().max(150),
  kopAddress: z.string().trim().max(300),
  kopEmail: z.string().trim().max(150),
  kopPostal: z.string().trim().max(150),
  showLogo: z.boolean(),
  logoColorMode: z.enum(['color', 'grayscale']),
  kopBorderStyle: z.enum(['double', 'single', 'none']),
  kopBold: z.boolean(),
  kopFontSizeLine1: z.number().finite().min(8).max(28),
  kopFontSizeLine2: z.number().finite().min(9).max(32),
  kopFontSizeLine3: z.number().finite().min(10).max(36),
  kopFontSizeAddress: z.number().finite().min(6).max(16),

  fontFamily: z.enum(['sans', 'serif', 'modern']),
  titleFontSize: z.number().finite().min(8).max(22),
  bodyFontSize: z.number().finite().min(6.5).max(16),
  signatureFontSize: z.number().finite().min(7).max(16),

  showSignatures: z.boolean(),
  signaturePlace: z.string().trim().max(120),
  signatureLeftLabel: z.string().trim().max(100),
  signatureLeftTitle: z.string().trim().max(150),
  signatureLeftName: z.string().trim().max(150),
  signatureRightTitleDaily: z.string().trim().max(150),
  signatureRightNameDaily: z.string().trim().max(150),
  signatureSpaceMm: z.number().finite().min(6).max(40),
});

export const generateAssetSchema = z.object({
  prompt: z.string().trim().min(5, 'Deskripsi gambar minimal 5 karakter').max(1500),
  imageSize: z.enum(['1K', '2K', '4K']).default('1K'),
  aspectRatio: z
    .enum(['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'])
    .default('1:1'),
});
