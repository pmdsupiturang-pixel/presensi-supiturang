import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { and, asc, desc, eq, gte, ilike, lte, or } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  appSettings,
  attendances,
  auditLogs,
  jobPositions,
  mediaBlobs,
  monthlyAttendanceMeta,
  performanceReports,
  tupoksiActivities,
  tupoksiCatalog,
  users,
} from './src/db/schema.ts';
import {
  type AuthRequest,
  createSession,
  hashPassword,
  requireAdmin,
  requireAuth,
  requirePasswordChanged,
  revokeSession,
  safeEqualStrings,
  verifyPassword,
} from './src/server/auth.ts';
import {
  ensureSeeded,
  hasAdminAccount,
  isEnvAdminConfigured,
  logAudit,
} from './src/server/bootstrap.ts';
import {
  canPerformAttendanceAction,
  computeMonthlyAttendancePartC,
  computeRatingSummary,
  escapeCsvCell,
  groupReportsForEvaluation,
  validateCatalogSelection,
} from './src/server/evalMath.ts';
import {
  APP_TIMEZONE,
  checkAttendanceTimeWindow,
  DEFAULT_ATTENDANCE_SCHEDULE,
  formatJakartaDateTime,
  formatJakartaTime,
  getJakartaDate,
  getJakartaHolidayInfo,
  getJakartaPeriod,
  normalizeSchedule,
} from './src/server/time.ts';
import {
  activitySchema,
  adminAttendanceUpdateSchema,
  attendanceActionSchema,
  changePasswordSchema,
  claimAdminSchema,
  createReportSchema,
  createUserSchema,
  dinasLuarSchema,
  generateAssetSchema,
  loginSchema,
  monthlyMetaSchema,
  parseAndValidateImageDataUrl,
  printSettingsSchema,
  rateReportSchema,
  settingsSchema,
  tupoksiSchema,
  updateUserSchema,
} from './src/server/validators.ts';
import { parsePrintSettingsJson } from './src/lib/printSettings.ts';

function serializeSettingsRow(row: typeof appSettings.$inferSelect) {
  return {
    ...row,
    logoUrl: row.logoMediaId ? `/api/media/${row.logoMediaId}` : row.logoUrl,
    bannerUrl: row.bannerMediaId ? `/api/media/${row.bannerMediaId}` : row.bannerUrl,
    printSettings: parsePrintSettingsJson(row.printSettingsJson),
  };
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '15mb' }));

// Shared Gemini client (server-side only)
const geminiAi = new GoogleGenAI({
  apiKey: process.env['GEMINI_API_KEY'],
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Helper: store validated base64 image inside media_blobs
async function saveMediaFromDataUrl(
  dataUrl: string,
  ownerUserId: number | null,
  visibility: 'public_brand' | 'private_owner_or_admin',
  caption?: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const parsed = parseAndValidateImageDataUrl(dataUrl);
  if (!parsed.ok) return parsed;
  const id = crypto.randomUUID();
  await db.insert(mediaBlobs).values({
    id,
    mimeType: parsed.mimeType,
    byteSize: parsed.byteSize,
    dataBase64: parsed.dataBase64,
    ownerUserId,
    visibility,
    caption: caption ?? null,
  });
  return { ok: true, id };
}

function serializeUser(u: {
  id: number;
  username: string;
  email: string | null;
  fullName: string;
  nrp: string | null;
  positionKey: string;
  positionLabel: string;
  role: string;
  mustChangePassword: boolean;
  isActive: boolean;
  avatarMediaId: string | null;
}) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    fullName: u.fullName,
    nrp: u.nrp,
    positionKey: u.positionKey,
    positionLabel: u.positionLabel,
    role: u.role === 'admin' ? 'admin' : 'perangkat',
    mustChangePassword: u.mustChangePassword,
    isActive: u.isActive,
    avatarMediaId: u.avatarMediaId,
  };
}

// Lazy seed middleware ONLY for API routes
app.use('/api', async (_req, res, next) => {
  try {
    await ensureSeeded();
    next();
  } catch (err) {
    console.error('Database initialization failed:', err);
    res.status(503).json({
      error: 'Basis data sedang belum siap. Silakan coba beberapa saat lagi.',
    });
  }
});

// ======================== PUBLIC SETTINGS & MEDIA ========================

app.get('/api/public/settings', async (_req, res) => {
  try {
    const [settings] = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
    const adminExists = await hasAdminAccount();
    const envAdmin = isEnvAdminConfigured();
    res.json({
      settings: settings ? serializeSettingsRow(settings) : null,
      needsAdminSetup: !adminExists && !envAdmin,
      serverNow: new Date().toISOString(),
      serverDate: getJakartaDate(),
      serverDateTimeLabel: formatJakartaDateTime(),
      timezone: APP_TIMEZONE,
    });
  } catch (err) {
    console.error('GET /api/public/settings error:', err);
    res.status(500).json({ error: 'Gagal memuat identitas aplikasi.' });
  }
});

app.get('/api/media/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = req.params['id'];
    if (!id || id.length > 80) {
      res.status(400).json({ error: 'ID media tidak valid.' });
      return;
    }
    const [blob] = await db.select().from(mediaBlobs).where(eq(mediaBlobs.id, id)).limit(1);
    if (!blob) {
      res.status(404).json({ error: 'Media tidak ditemukan.' });
      return;
    }
    if (blob.visibility !== 'public_brand') {
      // Require Bearer auth for private photos
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Akses foto memerlukan login.' });
        return;
      }
      const { resolveUserFromToken } = await import('./src/server/auth.ts');
      const resolved = await resolveUserFromToken(authHeader.slice('Bearer '.length).trim());
      if (!resolved) {
        res.status(401).json({ error: 'Sesi tidak valid.' });
        return;
      }
      if (resolved.user.role !== 'admin' && blob.ownerUserId !== resolved.user.id) {
        res.status(403).json({ error: 'Anda tidak memiliki izin melihat foto ini.' });
        return;
      }
    }
    const buffer = Buffer.from(blob.dataBase64, 'base64');
    res.setHeader('Content-Type', blob.mimeType);
    res.setHeader('Cache-Control', blob.visibility === 'public_brand' ? 'public, max-age=3600' : 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  } catch (err) {
    console.error('GET /api/media/:id error:', err);
    res.status(500).json({ error: 'Gagal memuat file media.' });
  }
});

// ======================== AUTHENTICATION ========================

app.post('/api/auth/claim-admin', async (req: Request, res: Response) => {
  try {
    if (isEnvAdminConfigured()) {
      res.status(403).json({
        error: 'Kredensial Admin sudah diatur melalui konfigurasi server (ADMIN_EMAIL/ADMIN_PASSWORD).',
      });
      return;
    }
    const alreadyExists = await hasAdminAccount();
    if (alreadyExists) {
      res.status(409).json({
        error: 'Akun Admin sudah dibuat sebelumnya. Silakan login menggunakan email dan kata sandi Admin.',
      });
      return;
    }
    const parsed = claimAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data tidak valid.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const passwordHash = hashPassword(parsed.data.password);

    const [created] = await db
      .insert(users)
      .values({
        username: email,
        email,
        fullName: parsed.data.fullName.toUpperCase(),
        nrp: null,
        positionKey: 'sekretaris_desa',
        positionLabel: 'ADMINISTRATOR SISTEM',
        role: 'admin',
        passwordHash,
        mustChangePassword: false,
        isActive: true,
      })
      .returning();

    await logAudit({
      actorUserId: created.id,
      actorName: created.fullName,
      action: 'CLAIM_ADMIN',
      targetType: 'users',
      targetId: created.id,
      summary: `Akun Admin awal diaktifkan untuk email ${email}.`,
    });

    const session = await createSession(created.id);
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt.toISOString(),
      user: serializeUser(created),
    });
  } catch (err) {
    console.error('POST /api/auth/claim-admin error:', err);
    res.status(500).json({ error: 'Gagal membuat akun Admin awal.' });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data login tidak valid.' });
      return;
    }
    const identifier = parsed.data.identifier.trim();
    const rawPassword = parsed.data.password;

    // 1. Env override for Admin (takes precedence when configured)
    const envEmail = process.env['ADMIN_EMAIL']?.trim().toLowerCase();
    const envPassword = process.env['ADMIN_PASSWORD']?.trim();
    if (envEmail && envPassword && identifier.toLowerCase() === envEmail && safeEqualStrings(rawPassword, envPassword)) {
      const existingAdmins = await db
        .select()
        .from(users)
        .where(eq(users.email, envEmail))
        .limit(1);
      let adminUser = existingAdmins[0];
      if (!adminUser) {
        const [inserted] = await db
          .insert(users)
          .values({
            username: envEmail,
            email: envEmail,
            fullName: 'ADMINISTRATOR DESA SUPITURANG',
            nrp: null,
            positionKey: 'sekretaris_desa',
            positionLabel: 'ADMINISTRATOR SISTEM',
            role: 'admin',
            passwordHash: hashPassword(envPassword),
            mustChangePassword: false,
            isActive: true,
          })
          .returning();
        adminUser = inserted;
      } else if (!adminUser.isActive || adminUser.role !== 'admin') {
        const [updated] = await db
          .update(users)
          .set({ isActive: true, role: 'admin', mustChangePassword: false, updatedAt: new Date() })
          .where(eq(users.id, adminUser.id))
          .returning();
        adminUser = updated;
      }
      const session = await createSession(adminUser.id);
      res.json({
        token: session.token,
        expiresAt: session.expiresAt.toISOString(),
        user: serializeUser(adminUser),
      });
      return;
    }

    // 2. Lookup by username (full name) or email (case-insensitive)
    const matched = await db
      .select()
      .from(users)
      .where(or(ilike(users.username, identifier), ilike(users.email, identifier), ilike(users.fullName, identifier)))
      .limit(1);

    const user = matched[0];
    if (!user) {
      res.status(401).json({ error: 'Nama pengguna/email atau kata sandi salah.' });
      return;
    }
    if (!user.isActive) {
      res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan. Hubungi Admin Desa.' });
      return;
    }
    // Verify exact password or password with spaces stripped (if still on initial NRP login)
    const valid =
      verifyPassword(rawPassword, user.passwordHash) ||
      (user.mustChangePassword && verifyPassword(rawPassword.replace(/\s+/g, ''), user.passwordHash));

    if (!valid) {
      res.status(401).json({ error: 'Nama pengguna/email atau kata sandi salah.' });
      return;
    }

    const session = await createSession(user.id);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt.toISOString(),
      user: serializeUser(user),
    });
  } catch (err) {
    console.error('POST /api/auth/login error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan saat proses masuk.' });
  }
});

app.post('/api/auth/logout', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (req.sessionTokenHash) {
      await revokeSession(req.sessionTokenHash);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /api/auth/logout error:', err);
    res.status(500).json({ error: 'Gagal keluar dari sesi.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  res.json({
    user: req.user,
    serverNow: new Date().toISOString(),
    serverDate: getJakartaDate(),
    serverDateTimeLabel: formatJakartaDateTime(),
  });
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Input tidak valid.' });
      return;
    }
    const [u] = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
    if (!u) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }
    const currentValid =
      verifyPassword(parsed.data.currentPassword, u.passwordHash) ||
      (u.mustChangePassword && verifyPassword(parsed.data.currentPassword.replace(/\s+/g, ''), u.passwordHash));
    if (!currentValid) {
      res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
      return;
    }
    if (parsed.data.currentPassword.replace(/\s+/g, '') === parsed.data.newPassword.replace(/\s+/g, '')) {
      res.status(400).json({ error: 'Kata sandi baru tidak boleh sama dengan kata sandi lama.' });
      return;
    }
    const newHash = hashPassword(parsed.data.newPassword);
    const [updated] = await db
      .update(users)
      .set({
        passwordHash: newHash,
        mustChangePassword: false,
        updatedAt: new Date(),
      })
      .where(eq(users.id, u.id))
      .returning();

    await logAudit({
      actorUserId: u.id,
      actorName: u.fullName,
      action: 'CHANGE_PASSWORD',
      targetType: 'users',
      targetId: u.id,
      summary: 'Pengguna mengganti kata sandi akun.',
    });

    res.json({ user: serializeUser(updated) });
  } catch (err) {
    console.error('POST /api/auth/change-password error:', err);
    res.status(500).json({ error: 'Gagal menyimpan kata sandi baru.' });
  }
});

app.put('/api/me/avatar', requireAuth, requirePasswordChanged, async (req: AuthRequest, res: Response) => {
  try {
    const dataUrl = typeof req.body?.photoDataUrl === 'string' ? req.body.photoDataUrl : '';
    const saved = await saveMediaFromDataUrl(dataUrl, req.user!.id, 'private_owner_or_admin', `Foto profil ${req.user!.fullName}`);
    if (!saved.ok) {
      res.status(400).json({ error: saved.error });
      return;
    }
    const [updated] = await db
      .update(users)
      .set({ avatarMediaId: saved.id, updatedAt: new Date() })
      .where(eq(users.id, req.user!.id))
      .returning();

    res.json({ user: serializeUser(updated) });
  } catch (err) {
    console.error('PUT /api/me/avatar error:', err);
    res.status(500).json({ error: 'Gagal mengganti foto profil.' });
  }
});

// ======================== ATTENDANCE ========================

async function getAttendanceSchedule() {
  const [s] = await db
    .select({
      checkInStart: appSettings.checkInStart,
      checkInEnd: appSettings.checkInEnd,
      checkOutStart: appSettings.checkOutStart,
      checkOutEnd: appSettings.checkOutEnd,
    })
    .from(appSettings)
    .where(eq(appSettings.id, 1))
    .limit(1);
  return normalizeSchedule(s ?? DEFAULT_ATTENDANCE_SCHEDULE);
}

app.get('/api/attendance/today', requireAuth, requirePasswordChanged, async (req: AuthRequest, res: Response) => {
  try {
    const workDate = getJakartaDate();
    const now = new Date();
    const holidayInfo = getJakartaHolidayInfo(workDate);
    const schedule = await getAttendanceSchedule();
    const [record] = await db
      .select()
      .from(attendances)
      .where(and(eq(attendances.userId, req.user!.id), eq(attendances.workDate, workDate)))
      .limit(1);

    res.json({
      workDate,
      serverNow: now.toISOString(),
      serverDateTimeLabel: formatJakartaDateTime(now),
      timezone: APP_TIMEZONE,
      dayName: holidayInfo.dayName,
      isWeekend: holidayInfo.isWeekend,
      holidayLabel: holidayInfo.holidayLabel,
      schedule,
      windows: {
        checkIn: checkAttendanceTimeWindow(now, 'check_in', schedule),
        checkOut: checkAttendanceTimeWindow(now, 'check_out', schedule),
      },
      record: record ?? null,
    });
  } catch (err) {
    console.error('GET /api/attendance/today error:', err);
    res.status(500).json({ error: 'Gagal memuat status presensi hari ini.' });
  }
});

app.get('/api/attendance', requireAuth, requirePasswordChanged, async (req: AuthRequest, res: Response) => {
  try {
    const dateFilter = typeof req.query['date'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query['date'])
      ? req.query['date']
      : getJakartaDate();

    if (req.user!.role === 'admin') {
      // Return ALL registered perangkat (including those who haven't checked in!)
      const allUsers = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          nrp: users.nrp,
          positionLabel: users.positionLabel,
          positionKey: users.positionKey,
          role: users.role,
          isActive: users.isActive,
          avatarMediaId: users.avatarMediaId,
        })
        .from(users)
        .where(eq(users.role, 'perangkat'))
        .orderBy(asc(users.id));

      const records = await db
        .select()
        .from(attendances)
        .where(eq(attendances.workDate, dateFilter));

      const byUser = new Map<number, typeof records[number]>();
      for (const r of records) byUser.set(r.userId, r);

      const rows = allUsers.map((u, idx) => {
        const rec = byUser.get(u.id);
        return {
          no: idx + 1,
          userId: u.id,
          nrp: u.nrp ?? '-',
          fullName: u.fullName,
          positionLabel: u.positionLabel,
          isActive: u.isActive,
          avatarMediaId: u.avatarMediaId,
          workDate: dateFilter,
          checkInAt: rec?.checkInAt ?? null,
          checkInTime: formatJakartaTime(rec?.checkInAt),
          checkInLat: rec?.checkInLat ?? null,
          checkInLng: rec?.checkInLng ?? null,
          checkInAccuracy: rec?.checkInAccuracy ?? null,
          checkInMediaId: rec?.checkInMediaId ?? null,
          checkOutAt: rec?.checkOutAt ?? null,
          checkOutTime: formatJakartaTime(rec?.checkOutAt),
          checkOutLat: rec?.checkOutLat ?? null,
          checkOutLng: rec?.checkOutLng ?? null,
          checkOutAccuracy: rec?.checkOutAccuracy ?? null,
          checkOutMediaId: rec?.checkOutMediaId ?? null,
          status: rec?.status ?? null,
          notes: rec?.notes ?? '',
        };
      });

      const holidayInfo = getJakartaHolidayInfo(dateFilter);
      res.json({
        date: dateFilter,
        timezone: APP_TIMEZONE,
        dayName: holidayInfo.dayName,
        isWeekend: holidayInfo.isWeekend,
        holidayLabel: holidayInfo.holidayLabel,
        rows,
      });
      return;
    }

    // Perangkat only sees own history (optional month filter)
    const monthFilter = typeof req.query['period'] === 'string' && /^\d{4}-\d{2}$/.test(req.query['period'])
      ? req.query['period']
      : getJakartaPeriod();

    const start = `${monthFilter}-01`;
    const end = `${monthFilter}-31`;

    const myRecords = await db
      .select()
      .from(attendances)
      .where(
        and(
          eq(attendances.userId, req.user!.id),
          gte(attendances.workDate, start),
          lte(attendances.workDate, end),
        ),
      )
      .orderBy(desc(attendances.workDate));

    res.json({
      period: monthFilter,
      timezone: APP_TIMEZONE,
      records: myRecords.map((r) => ({
        ...r,
        checkInTime: formatJakartaTime(r.checkInAt),
        checkOutTime: formatJakartaTime(r.checkOutAt),
      })),
    });
  } catch (err) {
    console.error('GET /api/attendance error:', err);
    res.status(500).json({ error: 'Gagal memuat data presensi.' });
  }
});

app.post('/api/attendance/check-in', requireAuth, requirePasswordChanged, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = attendanceActionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data presensi masuk tidak valid.' });
      return;
    }
    const workDate = getJakartaDate();
    const holidayInfo = getJakartaHolidayInfo(workDate);
    if (holidayInfo.isWeekend) {
      res.status(400).json({
        error: `Hari ini ${holidayInfo.holidayLabel}. Presensi rutin tidak dilakukan pada hari Sabtu dan Minggu. Gunakan fitur Dinas Luar (DL) jika terdapat penugasan resmi.`,
      });
      return;
    }
    const now = new Date();
    const schedule = await getAttendanceSchedule();
    const windowCheck = checkAttendanceTimeWindow(now, 'check_in', schedule);
    if (!windowCheck.ok) {
      res.status(400).json({ error: windowCheck.reason });
      return;
    }
    const [existing] = await db
      .select()
      .from(attendances)
      .where(and(eq(attendances.userId, req.user!.id), eq(attendances.workDate, workDate)))
      .limit(1);

    const check = canPerformAttendanceAction(existing ?? null, 'check_in');
    if (!check.ok) {
      res.status(409).json({ error: check.reason });
      return;
    }

    const savedPhoto = await saveMediaFromDataUrl(
      parsed.data.photoDataUrl,
      req.user!.id,
      'private_owner_or_admin',
      `Presensi Masuk ${req.user!.fullName} (${workDate})`,
    );
    if (!savedPhoto.ok) {
      res.status(400).json({ error: savedPhoto.error });
      return;
    }

    const lateNote = windowCheck.isLate
      ? windowCheck.lateMinutes && windowCheck.lateMinutes > 0
        ? `Terlambat (${windowCheck.lateMinutes} menit, batas ${schedule.checkInEnd} WIB)`
        : 'Terlambat'
      : null;
    const mergedNotes = lateNote
      ? [existing?.notes, lateNote].filter(Boolean).join(' · ')
      : existing?.notes ?? null;

    let result;
    if (existing) {
      [result] = await db
        .update(attendances)
        .set({
          checkInAt: now,
          checkInLat: parsed.data.lat ?? null,
          checkInLng: parsed.data.lng ?? null,
          checkInAccuracy: parsed.data.accuracy ?? null,
          checkInMediaId: savedPhoto.id,
          status: 'H',
          notes: mergedNotes,
          updatedAt: now,
        })
        .where(eq(attendances.id, existing.id))
        .returning();
    } else {
      [result] = await db
        .insert(attendances)
        .values({
          userId: req.user!.id,
          workDate,
          checkInAt: now,
          checkInLat: parsed.data.lat ?? null,
          checkInLng: parsed.data.lng ?? null,
          checkInAccuracy: parsed.data.accuracy ?? null,
          checkInMediaId: savedPhoto.id,
          status: 'H',
          notes: lateNote,
          updatedAt: now,
        })
        .returning();
    }

    res.status(201).json({
      record: {
        ...result,
        checkInTime: formatJakartaTime(result.checkInAt),
        checkOutTime: formatJakartaTime(result.checkOutAt),
      },
      message: windowCheck.isLate
        ? `Presensi masuk berhasil dicatat pada ${formatJakartaTime(now)} WIB dengan keterangan Terlambat.`
        : `Presensi masuk berhasil dicatat pada ${formatJakartaTime(now)} WIB.`,
    });
  } catch (err) {
    console.error('POST /api/attendance/check-in error:', err);
    res.status(500).json({ error: 'Gagal mencatat presensi masuk.' });
  }
});

app.post('/api/attendance/check-out', requireAuth, requirePasswordChanged, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = attendanceActionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data presensi pulang tidak valid.' });
      return;
    }
    const workDate = getJakartaDate();
    const holidayInfo = getJakartaHolidayInfo(workDate);
    if (holidayInfo.isWeekend) {
      res.status(400).json({
        error: `Hari ini ${holidayInfo.holidayLabel}. Presensi pulang rutin tidak dilakukan pada hari Sabtu dan Minggu.`,
      });
      return;
    }
    const now = new Date();
    const schedule = await getAttendanceSchedule();
    const windowCheck = checkAttendanceTimeWindow(now, 'check_out', schedule);
    if (!windowCheck.ok) {
      res.status(400).json({ error: windowCheck.reason });
      return;
    }
    const [existing] = await db
      .select()
      .from(attendances)
      .where(and(eq(attendances.userId, req.user!.id), eq(attendances.workDate, workDate)))
      .limit(1);

    const check = canPerformAttendanceAction(existing ?? null, 'check_out');
    if (!check.ok) {
      res.status(409).json({ error: check.reason });
      return;
    }

    const savedPhoto = await saveMediaFromDataUrl(
      parsed.data.photoDataUrl,
      req.user!.id,
      'private_owner_or_admin',
      `Presensi Pulang ${req.user!.fullName} (${workDate})`,
    );
    if (!savedPhoto.ok) {
      res.status(400).json({ error: savedPhoto.error });
      return;
    }

    const [updated] = await db
      .update(attendances)
      .set({
        checkOutAt: now,
        checkOutLat: parsed.data.lat ?? null,
        checkOutLng: parsed.data.lng ?? null,
        checkOutAccuracy: parsed.data.accuracy ?? null,
        checkOutMediaId: savedPhoto.id,
        updatedAt: now,
      })
      .where(eq(attendances.id, existing!.id))
      .returning();

    res.json({
      record: {
        ...updated,
        checkInTime: formatJakartaTime(updated.checkInAt),
        checkOutTime: formatJakartaTime(updated.checkOutAt),
      },
      message: `Presensi pulang berhasil dicatat pada ${formatJakartaTime(now)} WIB.`,
    });
  } catch (err) {
    console.error('POST /api/attendance/check-out error:', err);
    res.status(500).json({ error: 'Gagal mencatat presensi pulang.' });
  }
});

app.post('/api/attendance/dinas-luar', requireAuth, requirePasswordChanged, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = dinasLuarSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data Dinas Luar tidak valid.' });
      return;
    }
    const workDate = getJakartaDate();
    const [existing] = await db
      .select()
      .from(attendances)
      .where(and(eq(attendances.userId, req.user!.id), eq(attendances.workDate, workDate)))
      .limit(1);

    if (existing?.checkInAt) {
      res.status(409).json({
        error: 'Presensi masuk kantor hari ini sudah tercatat, sehingga tidak dapat diubah menjadi Dinas Luar.',
      });
      return;
    }
    if (existing?.status === 'DL') {
      res.status(409).json({ error: 'Keterangan Dinas Luar (DL) hari ini sudah tercatat.' });
      return;
    }

    let mediaId: string | null = existing?.checkInMediaId ?? null;
    if (parsed.data.photoDataUrl) {
      const savedPhoto = await saveMediaFromDataUrl(
        parsed.data.photoDataUrl,
        req.user!.id,
        'private_owner_or_admin',
        `Bukti Dinas Luar ${req.user!.fullName} (${workDate})`,
      );
      if (!savedPhoto.ok) {
        res.status(400).json({ error: savedPhoto.error });
        return;
      }
      mediaId = savedPhoto.id;
    }

    const now = new Date();
    let result;
    if (existing) {
      [result] = await db
        .update(attendances)
        .set({
          status: 'DL',
          notes: parsed.data.notes,
          checkInLat: parsed.data.lat ?? existing.checkInLat,
          checkInLng: parsed.data.lng ?? existing.checkInLng,
          checkInAccuracy: parsed.data.accuracy ?? existing.checkInAccuracy,
          checkInMediaId: mediaId,
          updatedBy: req.user!.id,
          updatedAt: now,
        })
        .where(eq(attendances.id, existing.id))
        .returning();
    } else {
      [result] = await db
        .insert(attendances)
        .values({
          userId: req.user!.id,
          workDate,
          status: 'DL',
          notes: parsed.data.notes,
          checkInLat: parsed.data.lat ?? null,
          checkInLng: parsed.data.lng ?? null,
          checkInAccuracy: parsed.data.accuracy ?? null,
          checkInMediaId: mediaId,
          updatedBy: req.user!.id,
          updatedAt: now,
        })
        .returning();
    }

    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'SUBMIT_DINAS_LUAR',
      targetType: 'attendances',
      targetId: result.id,
      summary: `Keterangan Dinas Luar (DL) dicatat pada ${workDate}: ${parsed.data.notes}`,
    });

    res.status(201).json({
      record: {
        ...result,
        checkInTime: formatJakartaTime(result.checkInAt),
        checkOutTime: formatJakartaTime(result.checkOutAt),
      },
      message: 'Keterangan Dinas Luar (DL) berhasil dicatat.',
    });
  } catch (err) {
    console.error('POST /api/attendance/dinas-luar error:', err);
    res.status(500).json({ error: 'Gagal mencatat keterangan Dinas Luar.' });
  }
});

app.put('/api/admin/attendance/:userId/:workDate', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const userId = Number(req.params['userId']);
    const workDate = req.params['workDate'];
    if (!Number.isInteger(userId) || userId <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(workDate)) {
      res.status(400).json({ error: 'Parameter pengguna atau tanggal tidak valid.' });
      return;
    }
    const parsed = adminAttendanceUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data status tidak valid.' });
      return;
    }

    const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'Perangkat tidak ditemukan.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(attendances)
      .where(and(eq(attendances.userId, userId), eq(attendances.workDate, workDate)))
      .limit(1);

    let result;
    if (existing) {
      [result] = await db
        .update(attendances)
        .set({
          status: parsed.data.status,
          notes: parsed.data.notes ?? null,
          updatedBy: req.user!.id,
          updatedAt: new Date(),
        })
        .where(eq(attendances.id, existing.id))
        .returning();
    } else {
      [result] = await db
        .insert(attendances)
        .values({
          userId,
          workDate,
          status: parsed.data.status,
          notes: parsed.data.notes ?? null,
          updatedBy: req.user!.id,
          updatedAt: new Date(),
        })
        .returning();
    }

    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'UPDATE_ATTENDANCE',
      targetType: 'attendances',
      targetId: result.id,
      summary: `Status presensi ${target.fullName} (${workDate}) diubah menjadi ${parsed.data.status ?? 'Belum diisi'}.`,
    });

    res.json({ record: result });
  } catch (err) {
    console.error('PUT /api/admin/attendance error:', err);
    res.status(500).json({ error: 'Gagal memperbarui status presensi.' });
  }
});

app.get('/api/attendance/export.csv', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const dateFilter = typeof req.query['date'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query['date'])
      ? req.query['date']
      : getJakartaDate();

    const allUsers = await db
      .select()
      .from(users)
      .where(eq(users.role, 'perangkat'))
      .orderBy(asc(users.id));

    const records = await db
      .select()
      .from(attendances)
      .where(eq(attendances.workDate, dateFilter));

    const byUser = new Map<number, typeof records[number]>();
    for (const r of records) byUser.set(r.userId, r);

    const header = ['No', 'NRP / ID', 'Nama', 'Jabatan', 'Tanggal', 'Jam Masuk (WIB)', 'Jam Pulang (WIB)', 'Status', 'Keterangan'];
    const lines = [header.map(escapeCsvCell).join(',')];

    const holidayInfo = getJakartaHolidayInfo(dateFilter);
    const sum = { total: allUsers.length, hadir: 0, dl: 0, s: 0, i: 0, c: 0, a: 0, belum: 0, libur: 0 };
    allUsers.forEach((u, idx) => {
      const rec = byUser.get(u.id);
      if (rec?.status === 'DL') sum.dl += 1;
      else if (rec?.status === 'H' || (!rec?.status && rec?.checkInAt)) sum.hadir += 1;
      else if (rec?.status === 'S') sum.s += 1;
      else if (rec?.status === 'I') sum.i += 1;
      else if (rec?.status === 'C') sum.c += 1;
      else if (rec?.status === 'A') sum.a += 1;
      else if (holidayInfo.isWeekend) sum.libur += 1;
      else sum.belum += 1;

      const statusLabel =
        rec?.status === 'DL'
          ? 'DL (Dinas Luar)'
          : rec?.status ?? (holidayInfo.isWeekend && holidayInfo.holidayLabel ? holidayInfo.holidayLabel : 'Belum mengisi');
      lines.push(
        [
          idx + 1,
          u.nrp ?? '-',
          u.fullName,
          u.positionLabel,
          dateFilter,
          formatJakartaTime(rec?.checkInAt),
          formatJakartaTime(rec?.checkOutAt),
          statusLabel,
          rec?.notes ?? '',
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    });

    lines.push('');
    lines.push(
      [
        '',
        '',
        'RINGKASAN',
        `Total: ${sum.total}`,
        dateFilter,
        `Hadir (H): ${sum.hadir}`,
        `Dinas Luar (DL): ${sum.dl}`,
        `S:${sum.s} I:${sum.i} C:${sum.c} A:${sum.a}`,
        holidayInfo.isWeekend ? `Libur: ${sum.libur}` : `Belum mengisi: ${sum.belum}`,
      ]
        .map(escapeCsvCell)
        .join(','),
    );

    const csv = '\uFEFF' + lines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="rekap-presensi-supiturang-${dateFilter}.csv"`);
    res.send(csv);
  } catch (err) {
    console.error('GET /api/attendance/export.csv error:', err);
    res.status(500).json({ error: 'Gagal mengekspor CSV presensi.' });
  }
});

// ======================== TUPOKSI CATALOG ========================

app.get('/api/catalog', requireAuth, requirePasswordChanged, async (req: AuthRequest, res: Response) => {
  try {
    const positions = await db.select().from(jobPositions).orderBy(asc(jobPositions.sortOrder));
    const tupoksiList = await db
      .select()
      .from(tupoksiCatalog)
      .orderBy(asc(tupoksiCatalog.positionKey), asc(tupoksiCatalog.sortOrder), asc(tupoksiCatalog.id));
    const activities = await db
      .select()
      .from(tupoksiActivities)
      .orderBy(asc(tupoksiActivities.sortOrder), asc(tupoksiActivities.id));

    const actByTupoksi = new Map<number, typeof activities>();
    for (const a of activities) {
      const arr = actByTupoksi.get(a.tupoksiId) ?? [];
      arr.push(a);
      actByTupoksi.set(a.tupoksiId, arr);
    }

    const mapped = tupoksiList.map((t) => ({
      ...t,
      activities: actByTupoksi.get(t.id) ?? [],
    }));

    const isAdmin = req.user!.role === 'admin';
    const visibleTupoksi = isAdmin
      ? mapped
      : mapped.filter((t) => t.positionKey === req.user!.positionKey);

    const userPosition = positions.find((p) => p.key === req.user!.positionKey) ?? null;

    res.json({
      positions,
      userPosition,
      tupoksi: visibleTupoksi,
      hasMappedCatalog: mapped.some((t) => t.positionKey === req.user!.positionKey),
    });
  } catch (err) {
    console.error('GET /api/catalog error:', err);
    res.status(500).json({ error: 'Gagal memuat katalog Tupoksi.' });
  }
});

app.post('/api/admin/catalog/tupoksi', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = tupoksiSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data Tupoksi tidak valid.' });
      return;
    }
    const [inserted] = await db
      .insert(tupoksiCatalog)
      .values({ ...parsed.data, updatedAt: new Date() })
      .returning();

    // Mark job position as mapped now that it has at least one Tupoksi entry
    await db
      .update(jobPositions)
      .set({ catalogMapped: true })
      .where(eq(jobPositions.key, parsed.data.positionKey));

    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'CREATE_TUPOKSI',
      targetType: 'tupoksi_catalog',
      targetId: inserted.id,
      summary: `Menambahkan Tupoksi ${inserted.code} (${inserted.title}) untuk jabatan ${inserted.positionKey}.`,
    });
    res.status(201).json({ tupoksi: inserted });
  } catch (err) {
    console.error('POST /api/admin/catalog/tupoksi error:', err);
    res.status(500).json({ error: 'Gagal menambahkan Tupoksi.' });
  }
});

app.put('/api/admin/catalog/tupoksi/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const parsed = tupoksiSchema.partial().safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({ error: 'Data pembaruan Tupoksi tidak valid.' });
      return;
    }
    const [updated] = await db
      .update(tupoksiCatalog)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(tupoksiCatalog.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Tupoksi tidak ditemukan.' });
      return;
    }
    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'UPDATE_TUPOKSI',
      targetType: 'tupoksi_catalog',
      targetId: updated.id,
      summary: `Memperbarui Tupoksi ${updated.code} (${updated.verificationStatus}).`,
    });
    res.json({ tupoksi: updated });
  } catch (err) {
    console.error('PUT /api/admin/catalog/tupoksi/:id error:', err);
    res.status(500).json({ error: 'Gagal memperbarui Tupoksi.' });
  }
});

app.delete('/api/admin/catalog/tupoksi/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID tidak valid.' });
      return;
    }
    const [deleted] = await db.delete(tupoksiCatalog).where(eq(tupoksiCatalog.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Tupoksi tidak ditemukan.' });
      return;
    }
    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'DELETE_TUPOKSI',
      targetType: 'tupoksi_catalog',
      targetId: id,
      summary: `Menghapus Tupoksi ${deleted.code} (${deleted.title}).`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/admin/catalog/tupoksi/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus Tupoksi.' });
  }
});

app.post('/api/admin/catalog/activity', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = activitySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data kegiatan tidak valid.' });
      return;
    }
    const [inserted] = await db.insert(tupoksiActivities).values(parsed.data).returning();
    res.status(201).json({ activity: inserted });
  } catch (err) {
    console.error('POST /api/admin/catalog/activity error:', err);
    res.status(500).json({ error: 'Gagal menambahkan rincian kegiatan.' });
  }
});

app.delete('/api/admin/catalog/activity/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID tidak valid.' });
      return;
    }
    await db.delete(tupoksiActivities).where(eq(tupoksiActivities.id, id));
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/admin/catalog/activity/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus rincian kegiatan.' });
  }
});

app.post('/api/admin/catalog/verify-all', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await db
      .update(tupoksiCatalog)
      .set({ verificationStatus: 'terverifikasi', updatedAt: new Date() });
    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'VERIFY_ALL_CATALOG',
      targetType: 'tupoksi_catalog',
      summary: 'Admin menandai seluruh entri katalog Tupoksi telah diverifikasi terhadap Perbup Lumajang No. 35/2016.',
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /api/admin/catalog/verify-all error:', err);
    res.status(500).json({ error: 'Gagal memverifikasi katalog.' });
  }
});

// ======================== PERFORMANCE REPORTS ========================

app.get('/api/reports', requireAuth, requirePasswordChanged, async (req: AuthRequest, res: Response) => {
  try {
    const isAdmin = req.user!.role === 'admin';
    const userIdFilter = isAdmin && req.query['userId'] ? Number(req.query['userId']) : null;
    const periodFilter = typeof req.query['period'] === 'string' && /^\d{4}-\d{2}$/.test(req.query['period'])
      ? req.query['period']
      : null;

    const conditions = [];
    if (!isAdmin) {
      conditions.push(eq(performanceReports.userId, req.user!.id));
    } else if (userIdFilter && Number.isInteger(userIdFilter) && userIdFilter > 0) {
      conditions.push(eq(performanceReports.userId, userIdFilter));
    }
    if (periodFilter) {
      conditions.push(gte(performanceReports.reportDate, `${periodFilter}-01`));
      conditions.push(lte(performanceReports.reportDate, `${periodFilter}-31`));
    }

    const rows = await db
      .select({
        id: performanceReports.id,
        userId: performanceReports.userId,
        userName: users.fullName,
        userPositionLabel: users.positionLabel,
        userNrp: users.nrp,
        reportDate: performanceReports.reportDate,
        section: performanceReports.section,
        tupoksiId: performanceReports.tupoksiId,
        tupoksiCode: tupoksiCatalog.code,
        tupoksiTitle: tupoksiCatalog.title,
        legalReference: tupoksiCatalog.legalReference,
        activityId: performanceReports.activityId,
        activityTitle: tupoksiActivities.title,
        assignmentSource: performanceReports.assignmentSource,
        title: performanceReports.title,
        details: performanceReports.details,
        quantity: performanceReports.quantity,
        locationText: performanceReports.locationText,
        lat: performanceReports.lat,
        lng: performanceReports.lng,
        photoMediaId: performanceReports.photoMediaId,
        rating: performanceReports.rating,
        ratingNote: performanceReports.ratingNote,
        ratedAt: performanceReports.ratedAt,
        createdAt: performanceReports.createdAt,
      })
      .from(performanceReports)
      .innerJoin(users, eq(performanceReports.userId, users.id))
      .leftJoin(tupoksiCatalog, eq(performanceReports.tupoksiId, tupoksiCatalog.id))
      .leftJoin(tupoksiActivities, eq(performanceReports.activityId, tupoksiActivities.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(performanceReports.reportDate), desc(performanceReports.createdAt));

    res.json({ reports: rows });
  } catch (err) {
    console.error('GET /api/reports error:', err);
    res.status(500).json({ error: 'Gagal memuat riwayat laporan kinerja.' });
  }
});

app.post('/api/reports', requireAuth, requirePasswordChanged, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Isian laporan belum lengkap.' });
      return;
    }

    const reportDate = parsed.data.reportDate ?? getJakartaDate();

    // STRICT server-side validation for Bagian A against catalog & user's positionKey
    if (parsed.data.section === 'A') {
      if (!parsed.data.tupoksiId || !parsed.data.activityId) {
        res.status(400).json({
          error: 'Bagian A wajib memilih Tupoksi dan rincian kegiatan sesuai jabatan Anda.',
        });
        return;
      }
      const [tup] = await db
        .select()
        .from(tupoksiCatalog)
        .where(eq(tupoksiCatalog.id, parsed.data.tupoksiId))
        .limit(1);
      const [act] = await db
        .select()
        .from(tupoksiActivities)
        .where(eq(tupoksiActivities.id, parsed.data.activityId))
        .limit(1);

      const validation = validateCatalogSelection({
        userPositionKey: req.user!.positionKey,
        tupoksiPositionKey: tup?.positionKey ?? null,
        activityTupoksiId: act?.tupoksiId ?? null,
        expectedTupoksiId: parsed.data.tupoksiId,
      });

      if (!validation.ok) {
        res.status(400).json({ error: validation.reason });
        return;
      }
    } else {
      // Section B requires assignment source
      if (!parsed.data.assignmentSource || parsed.data.assignmentSource.trim().length < 3) {
        res.status(400).json({
          error: 'Bagian B wajib mencantumkan tugas lain yang diberikan Kepala Desa.',
        });
        return;
      }
    }

    let photoMediaId: string | null = null;
    if (parsed.data.photoDataUrl && parsed.data.photoDataUrl.trim().length > 0) {
      const saved = await saveMediaFromDataUrl(
        parsed.data.photoDataUrl,
        req.user!.id,
        'private_owner_or_admin',
        `${reportDate} — ${parsed.data.title}`,
      );
      if (!saved.ok) {
        res.status(400).json({ error: saved.error });
        return;
      }
      photoMediaId = saved.id;
    }

    const [created] = await db
      .insert(performanceReports)
      .values({
        userId: req.user!.id,
        reportDate,
        section: parsed.data.section,
        tupoksiId: parsed.data.section === 'A' ? parsed.data.tupoksiId ?? null : null,
        activityId: parsed.data.section === 'A' ? parsed.data.activityId ?? null : null,
        assignmentSource: parsed.data.section === 'B' ? parsed.data.assignmentSource ?? null : null,
        title: parsed.data.title,
        details: parsed.data.details,
        quantity: parsed.data.quantity,
        locationText: parsed.data.locationText ?? null,
        lat: parsed.data.lat ?? null,
        lng: parsed.data.lng ?? null,
        photoMediaId,
      })
      .returning();

    res.status(201).json({ report: created });
  } catch (err) {
    console.error('POST /api/reports error:', err);
    res.status(500).json({ error: 'Gagal menyimpan laporan kinerja.' });
  }
});

app.delete('/api/reports/:id', requireAuth, requirePasswordChanged, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID laporan tidak valid.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(performanceReports)
      .where(eq(performanceReports.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Laporan tidak ditemukan.' });
      return;
    }
    if (req.user!.role !== 'admin' && existing.userId !== req.user!.id) {
      res.status(403).json({ error: 'Anda tidak memiliki izin menghapus laporan ini.' });
      return;
    }
    await db.delete(performanceReports).where(eq(performanceReports.id, id));
    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'DELETE_REPORT',
      targetType: 'performance_reports',
      targetId: id,
      summary: `Menghapus laporan kinerja "${existing.title}" (${existing.reportDate}).`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/reports/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus laporan kinerja.' });
  }
});

app.put('/api/admin/reports/:id/rating', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const parsed = rateReportSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({ error: parsed.error?.issues[0]?.message ?? 'Penilaian tidak valid.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(performanceReports)
      .where(eq(performanceReports.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Laporan tidak ditemukan.' });
      return;
    }

    const [updated] = await db
      .update(performanceReports)
      .set({
        rating: parsed.data.rating,
        ratingNote: parsed.data.ratingNote || null,
        ratedBy: req.user!.id,
        ratedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(performanceReports.id, id))
      .returning();

    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'RATE_REPORT',
      targetType: 'performance_reports',
      targetId: id,
      summary: `Menilai laporan "${existing.title}" dengan kategori ${parsed.data.rating}.`,
    });

    res.json({ report: updated });
  } catch (err) {
    console.error('PUT /api/admin/reports/:id/rating error:', err);
    res.status(500).json({ error: 'Gagal menyimpan penilaian laporan.' });
  }
});

// ======================== MONTHLY EVALUATION (A / B / C) ========================

app.get('/api/evaluations/monthly', requireAuth, requirePasswordChanged, async (req: AuthRequest, res: Response) => {
  try {
    const isAdmin = req.user!.role === 'admin';
    const targetUserId = isAdmin && req.query['userId'] ? Number(req.query['userId']) : req.user!.id;
    const period = typeof req.query['period'] === 'string' && /^\d{4}-\d{2}$/.test(req.query['period'])
      ? req.query['period']
      : getJakartaPeriod();

    if (!isAdmin && targetUserId !== req.user!.id) {
      res.status(403).json({ error: 'Anda hanya dapat melihat evaluasi bulanan milik Anda sendiri.' });
      return;
    }
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ error: 'ID perangkat tidak valid.' });
      return;
    }

    const [subject] = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        nrp: users.nrp,
        positionKey: users.positionKey,
        positionLabel: users.positionLabel,
      })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    if (!subject) {
      res.status(404).json({ error: 'Perangkat desa tidak ditemukan.' });
      return;
    }

    const start = `${period}-01`;
    const end = `${period}-31`;

    const reports = await db
      .select({
        id: performanceReports.id,
        reportDate: performanceReports.reportDate,
        section: performanceReports.section,
        tupoksiId: performanceReports.tupoksiId,
        tupoksiCode: tupoksiCatalog.code,
        tupoksiTitle: tupoksiCatalog.title,
        legalReference: tupoksiCatalog.legalReference,
        activityId: performanceReports.activityId,
        activityTitle: tupoksiActivities.title,
        assignmentSource: performanceReports.assignmentSource,
        title: performanceReports.title,
        details: performanceReports.details,
        quantity: performanceReports.quantity,
        locationText: performanceReports.locationText,
        photoMediaId: performanceReports.photoMediaId,
        rating: performanceReports.rating,
        ratingNote: performanceReports.ratingNote,
        ratedAt: performanceReports.ratedAt,
      })
      .from(performanceReports)
      .leftJoin(tupoksiCatalog, eq(performanceReports.tupoksiId, tupoksiCatalog.id))
      .leftJoin(tupoksiActivities, eq(performanceReports.activityId, tupoksiActivities.id))
      .where(
        and(
          eq(performanceReports.userId, targetUserId),
          gte(performanceReports.reportDate, start),
          lte(performanceReports.reportDate, end),
        ),
      )
      .orderBy(asc(performanceReports.reportDate), asc(performanceReports.id));

    const normalizedReports = reports.map((r) => ({
      ...r,
      section: (r.section === 'B' ? 'B' : 'A') as 'A' | 'B',
      ratedAt: r.ratedAt ? r.ratedAt.toISOString() : null,
    }));

    const sectionA = groupReportsForEvaluation(normalizedReports, 'A');
    const sectionB = groupReportsForEvaluation(normalizedReports, 'B');
    const ratingSummary = computeRatingSummary(normalizedReports);

    // Attendance records for period
    const attRows = await db
      .select()
      .from(attendances)
      .where(
        and(
          eq(attendances.userId, targetUserId),
          gte(attendances.workDate, start),
          lte(attendances.workDate, end),
        ),
      );

    let present = 0;
    let dinasLuar = 0;
    let sick = 0;
    let permit = 0;
    let cuti = 0;
    let alpha = 0;
    for (const a of attRows) {
      if (a.status === 'DL') {
        present += 1;
        dinasLuar += 1;
      } else if (a.status === 'H' || (!a.status && a.checkInAt)) present += 1;
      else if (a.status === 'S') sick += 1;
      else if (a.status === 'I') permit += 1;
      else if (a.status === 'C') cuti += 1;
      else if (a.status === 'A') alpha += 1;
    }

    const [meta] = await db
      .select()
      .from(monthlyAttendanceMeta)
      .where(
        and(
          eq(monthlyAttendanceMeta.userId, targetUserId),
          eq(monthlyAttendanceMeta.period, period),
        ),
      )
      .limit(1);

    const sectionC = computeMonthlyAttendancePartC({
      presentFromRecords: present,
      dinasLuarFromRecords: dinasLuar,
      sickFromRecords: sick,
      permitFromRecords: permit,
      cutiFromRecords: cuti,
      alphaFromRecords: alpha,
      workingDays: meta?.workingDays ?? null,
      leaveCount: meta?.leaveCount ?? null,
      alphaCount: meta?.alphaCount ?? null,
    });

    const photos = normalizedReports
      .filter((r) => r.photoMediaId)
      .map((r) => ({
        reportId: r.id,
        reportDate: r.reportDate,
        section: r.section,
        title: r.title,
        details: r.details,
        locationText: r.locationText,
        photoMediaId: r.photoMediaId!,
      }));

    res.json({
      subject,
      period,
      sectionA,
      sectionB,
      ratingSummary,
      sectionC,
      metaNotes: meta?.notes ?? '',
      photos,
    });
  } catch (err) {
    console.error('GET /api/evaluations/monthly error:', err);
    res.status(500).json({ error: 'Gagal menyusun evaluasi bulanan.' });
  }
});

app.put('/api/admin/evaluations/monthly-meta', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = monthlyMetaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data rekap tidak valid.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(monthlyAttendanceMeta)
      .where(
        and(
          eq(monthlyAttendanceMeta.userId, parsed.data.userId),
          eq(monthlyAttendanceMeta.period, parsed.data.period),
        ),
      )
      .limit(1);

    let saved;
    if (existing) {
      [saved] = await db
        .update(monthlyAttendanceMeta)
        .set({
          workingDays: parsed.data.workingDays,
          leaveCount: parsed.data.leaveCount,
          alphaCount: parsed.data.alphaCount,
          notes: parsed.data.notes ?? null,
          updatedBy: req.user!.id,
          updatedAt: new Date(),
        })
        .where(eq(monthlyAttendanceMeta.id, existing.id))
        .returning();
    } else {
      [saved] = await db
        .insert(monthlyAttendanceMeta)
        .values({
          userId: parsed.data.userId,
          period: parsed.data.period,
          workingDays: parsed.data.workingDays,
          leaveCount: parsed.data.leaveCount,
          alphaCount: parsed.data.alphaCount,
          notes: parsed.data.notes ?? null,
          updatedBy: req.user!.id,
          updatedAt: new Date(),
        })
        .returning();
    }

    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'UPDATE_MONTHLY_META',
      targetType: 'monthly_attendance_meta',
      targetId: saved.id,
      summary: `Memperbarui rekap Bagian C periode ${parsed.data.period} (hari kerja: ${parsed.data.workingDays ?? 'Belum diisi'}).`,
    });

    res.json({ meta: saved });
  } catch (err) {
    console.error('PUT /api/admin/evaluations/monthly-meta error:', err);
    res.status(500).json({ error: 'Gagal menyimpan koreksi kehadiran bulanan.' });
  }
});

// ======================== ADMIN USERS ========================

app.get('/api/admin/users', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(users).orderBy(asc(users.role), asc(users.id));
    res.json({ users: rows.map(serializeUser) });
  } catch (err) {
    console.error('GET /api/admin/users error:', err);
    res.status(500).json({ error: 'Gagal memuat daftar pengguna.' });
  }
});

app.get('/api/perangkat/list', requireAuth, requirePasswordChanged, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user!.role === 'admin') {
      const rows = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          positionLabel: users.positionLabel,
          positionKey: users.positionKey,
          nrp: users.nrp,
        })
        .from(users)
        .where(eq(users.role, 'perangkat'))
        .orderBy(asc(users.id));
      res.json({ perangkat: rows });
      return;
    }
    res.json({
      perangkat: [
        {
          id: req.user!.id,
          fullName: req.user!.fullName,
          positionLabel: req.user!.positionLabel,
          positionKey: req.user!.positionKey,
          nrp: req.user!.nrp,
        },
      ],
    });
  } catch (err) {
    console.error('GET /api/perangkat/list error:', err);
    res.status(500).json({ error: 'Gagal memuat daftar perangkat.' });
  }
});

app.post('/api/admin/users', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data akun tidak valid.' });
      return;
    }
    const passwordHash = hashPassword(parsed.data.password);
    const [created] = await db
      .insert(users)
      .values({
        fullName: parsed.data.fullName.toUpperCase(),
        username: parsed.data.role === 'admin' ? parsed.data.username : parsed.data.username.toUpperCase(),
        email: parsed.data.email ? parsed.data.email.toLowerCase() : null,
        nrp: parsed.data.nrp || null,
        positionKey: parsed.data.positionKey,
        positionLabel: parsed.data.positionLabel.toUpperCase(),
        role: parsed.data.role,
        passwordHash,
        mustChangePassword: parsed.data.mustChangePassword,
        isActive: true,
      })
      .returning();

    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'CREATE_USER',
      targetType: 'users',
      targetId: created.id,
      summary: `Menambahkan akun ${created.fullName} (${created.positionLabel}).`,
    });
    res.status(201).json({ user: serializeUser(created) });
  } catch (err: unknown) {
    const code = (err as { code?: string; cause?: { code?: string } })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
    if (code === '23505') {
      res.status(409).json({ error: 'Nama pengguna atau email sudah digunakan oleh akun lain.' });
      return;
    }
    console.error('POST /api/admin/users error:', err);
    res.status(500).json({ error: 'Gagal menambahkan akun baru.' });
  }
});

app.put('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const parsed = updateUserSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({ error: parsed.error?.issues[0]?.message ?? 'Data pembaruan akun tidak valid.' });
      return;
    }
    const updatePayload: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.fullName !== undefined) updatePayload['fullName'] = parsed.data.fullName.toUpperCase();
    if (parsed.data.username !== undefined) updatePayload['username'] = parsed.data.role === 'admin' ? parsed.data.username : parsed.data.username.toUpperCase();
    if (parsed.data.email !== undefined) updatePayload['email'] = parsed.data.email ? parsed.data.email.toLowerCase() : null;
    if (parsed.data.nrp !== undefined) updatePayload['nrp'] = parsed.data.nrp || null;
    if (parsed.data.positionKey !== undefined) updatePayload['positionKey'] = parsed.data.positionKey;
    if (parsed.data.positionLabel !== undefined) updatePayload['positionLabel'] = parsed.data.positionLabel.toUpperCase();
    if (parsed.data.role !== undefined) updatePayload['role'] = parsed.data.role;
    if (parsed.data.isActive !== undefined) updatePayload['isActive'] = parsed.data.isActive;
    if (parsed.data.mustChangePassword !== undefined) updatePayload['mustChangePassword'] = parsed.data.mustChangePassword;
    if (parsed.data.newPassword && parsed.data.newPassword.length >= 6) {
      updatePayload['passwordHash'] = hashPassword(parsed.data.newPassword);
    }

    const [updated] = await db
      .update(users)
      .set(updatePayload)
      .where(eq(users.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'UPDATE_USER',
      targetType: 'users',
      targetId: id,
      summary: `Memperbarui akun ${updated.fullName} (${updated.positionLabel}, aktif: ${updated.isActive ? 'Ya' : 'Tidak'}).`,
    });
    res.json({ user: serializeUser(updated) });
  } catch (err) {
    console.error('PUT /api/admin/users/:id error:', err);
    res.status(500).json({ error: 'Gagal memperbarui akun pengguna.' });
  }
});

app.put('/api/admin/users/:id/avatar', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const dataUrl = typeof req.body?.photoDataUrl === 'string' ? req.body.photoDataUrl : '';
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }
    const saved = await saveMediaFromDataUrl(dataUrl, id, 'private_owner_or_admin', `Foto profil user #${id}`);
    if (!saved.ok) {
      res.status(400).json({ error: saved.error });
      return;
    }
    const [updated] = await db
      .update(users)
      .set({ avatarMediaId: saved.id, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    res.json({ user: serializeUser(updated) });
  } catch (err) {
    console.error('PUT /api/admin/users/:id/avatar error:', err);
    res.status(500).json({ error: 'Gagal mengganti foto pengguna.' });
  }
});

app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }
    if (id === req.user!.id) {
      res.status(400).json({ error: 'Tidak dapat menghapus akun Admin yang sedang digunakan.' });
      return;
    }
    const [deleted] = await db.delete(users).where(eq(users.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'DELETE_USER',
      targetType: 'users',
      targetId: id,
      summary: `Menghapus akun ${deleted.fullName}.`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/admin/users/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus akun pengguna.' });
  }
});

// ======================== ADMIN SETTINGS & AI ASSET STUDIO ========================

app.put('/api/admin/settings', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Pengaturan tidak valid.' });
      return;
    }

    const updateData: Record<string, unknown> = {
      appTitle: parsed.data.appTitle,
      villageName: parsed.data.villageName,
      districtName: parsed.data.districtName,
      regencyName: parsed.data.regencyName,
      identityLine: parsed.data.identityLine,
      addressText: parsed.data.addressText,
      headName: parsed.data.headName,
      headTitle: parsed.data.headTitle,
      checkInStart: parsed.data.checkInStart,
      checkInEnd: parsed.data.checkInEnd,
      checkOutStart: parsed.data.checkOutStart,
      checkOutEnd: parsed.data.checkOutEnd,
      updatedAt: new Date(),
    };

    if (parsed.data.logoDataUrl) {
      const saved = await saveMediaFromDataUrl(parsed.data.logoDataUrl, req.user!.id, 'public_brand', 'Logo Resmi Desa');
      if (!saved.ok) {
        res.status(400).json({ error: saved.error });
        return;
      }
      updateData['logoMediaId'] = saved.id;
      updateData['logoUrl'] = `/api/media/${saved.id}`;
    }

    if (parsed.data.bannerDataUrl) {
      const saved = await saveMediaFromDataUrl(parsed.data.bannerDataUrl, req.user!.id, 'public_brand', 'Banner Resmi Desa');
      if (!saved.ok) {
        res.status(400).json({ error: saved.error });
        return;
      }
      updateData['bannerMediaId'] = saved.id;
      updateData['bannerUrl'] = `/api/media/${saved.id}`;
    }

    const [updated] = await db
      .update(appSettings)
      .set(updateData)
      .where(eq(appSettings.id, 1))
      .returning();

    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'UPDATE_SETTINGS',
      targetType: 'app_settings',
      targetId: 1,
      summary: `Memperbarui identitas & jam presensi (${updated.villageName}: masuk ${updated.checkInStart}-${updated.checkInEnd}, pulang ${updated.checkOutStart}-${updated.checkOutEnd} WIB).`,
    });

    res.json({
      settings: serializeSettingsRow(updated),
    });
  } catch (err) {
    console.error('PUT /api/admin/settings error:', err);
    res.status(500).json({ error: 'Gagal memperbarui identitas aplikasi.' });
  }
});

app.put('/api/admin/print-settings', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = printSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Pengaturan cetak tidak valid.',
      });
      return;
    }

    const [updated] = await db
      .update(appSettings)
      .set({
        printSettingsJson: JSON.stringify(parsed.data),
        updatedAt: new Date(),
      })
      .where(eq(appSettings.id, 1))
      .returning();

    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'UPDATE_PRINT_SETTINGS',
      targetType: 'app_settings',
      targetId: 1,
      summary: `Memperbarui pengaturan cetak (${parsed.data.paperPreset} ${parsed.data.orientation}, margin ${parsed.data.marginTopCm}/${parsed.data.marginBottomCm}/${parsed.data.marginLeftCm}/${parsed.data.marginRightCm} cm).`,
    });

    res.json({
      settings: serializeSettingsRow(updated),
      printSettings: parsePrintSettingsJson(updated.printSettingsJson),
    });
  } catch (err) {
    console.error('PUT /api/admin/print-settings error:', err);
    res.status(500).json({ error: 'Gagal menyimpan pengaturan cetak.' });
  }
});

app.post('/api/admin/generate-asset', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = generateAssetSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Parameter gambar tidak valid.' });
      return;
    }

    if (!process.env['GEMINI_API_KEY']) {
      res.status(503).json({
        error: 'Kunci API Gemini belum dikonfigurasi pada Settings > Secrets.',
      });
      return;
    }

    const interaction = await geminiAi.interactions.create({
      model: 'gemini-nano-banana-3',
      input: parsed.data.prompt,
      response_format: {
        type: 'image',
        aspect_ratio: parsed.data.aspectRatio,
        image_size: parsed.data.imageSize,
      },
      store: false,
    });

    const img = interaction.output_image;
    if (!img?.data) {
      res.status(502).json({
        error: 'Model tidak mengembalikan data gambar. Silakan coba deskripsi lain.',
      });
      return;
    }

    const mimeType = img.mime_type || 'image/png';
    const dataUrl = `data:${mimeType};base64,${img.data}`;

    await logAudit({
      actorUserId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'GENERATE_AI_ASSET',
      targetType: 'media',
      summary: `Membuat aset gambar ${parsed.data.imageSize} (${parsed.data.aspectRatio}) dengan gemini-nano-banana-3.`,
    });

    res.json({
      dataUrl,
      mimeType,
      imageSize: parsed.data.imageSize,
      aspectRatio: parsed.data.aspectRatio,
    });
  } catch (err: unknown) {
    console.error('POST /api/admin/generate-asset error:', err);
    const msg = err instanceof Error ? err.message : String(err);
    if (/403|PERMISSION_DENIED|API_KEY_INVALID|400/i.test(msg)) {
      res.status(402).json({
        error:
          'Pembuatan gambar dengan gemini-nano-banana-3 memerlukan kunci API berbayar yang aktif di menu Settings > Secrets. Anda tetap dapat mengunggah logo atau banner langsung dari perangkat.',
      });
      return;
    }
    if (/429|RESOURCE_EXHAUSTED/i.test(msg)) {
      res.status(429).json({
        error:
          'Kuota pembuatan gambar sedang habis (429). Silakan periksa billing pada Settings > Secrets atau unggah gambar manual.',
      });
      return;
    }
    res.status(500).json({ error: 'Gagal membuat gambar aset desa. Silakan coba lagi nanti.' });
  }
});

// ======================== AUDIT & BACKUP ========================

app.get('/api/admin/audit-logs', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const logs = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(100);
    res.json({ logs });
  } catch (err) {
    console.error('GET /api/admin/audit-logs error:', err);
    res.status(500).json({ error: 'Gagal memuat riwayat audit.' });
  }
});

app.get('/api/admin/backup-export', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const [
      settingsRows,
      positionsRows,
      tupoksiRows,
      activityRows,
      usersRows,
      attendanceRows,
      reportRows,
      metaRows,
      mediaRows,
    ] = await Promise.all([
      db.select().from(appSettings),
      db.select().from(jobPositions),
      db.select().from(tupoksiCatalog),
      db.select().from(tupoksiActivities),
      db.select({
        id: users.id,
        username: users.username,
        email: users.email,
        fullName: users.fullName,
        nrp: users.nrp,
        positionKey: users.positionKey,
        positionLabel: users.positionLabel,
        role: users.role,
        isActive: users.isActive,
        avatarMediaId: users.avatarMediaId,
        createdAt: users.createdAt,
      }).from(users),
      db.select().from(attendances),
      db.select().from(performanceReports),
      db.select().from(monthlyAttendanceMeta),
      db.select().from(mediaBlobs),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      timezone: APP_TIMEZONE,
      note: 'Backup tidak menyertakan hash kata sandi maupun sesi aktif demi keamanan.',
      tables: {
        appSettings: settingsRows,
        jobPositions: positionsRows,
        tupoksiCatalog: tupoksiRows,
        tupoksiActivities: activityRows,
        users: usersRows,
        attendances: attendanceRows,
        performanceReports: reportRows,
        monthlyAttendanceMeta: metaRows,
        mediaBlobs: mediaRows,
      },
    };

    const stamp = getJakartaDate();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="backup-desa-supiturang-${stamp}.json"`);
    res.send(JSON.stringify(payload));
  } catch (err) {
    console.error('GET /api/admin/backup-export error:', err);
    res.status(500).json({ error: 'Gagal membuat file backup.' });
  }
});

// ======================== VITE / STATIC FRONTEND ========================

const PORT = Number(process.env['PORT']) || 3000;

async function startServer() {
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const noCacheFiles = new Set(['index.html', 'sw.js', 'registerSW.js', 'manifest.webmanifest']);
    app.use(
      express.static(distDir, {
        dotfiles: 'allow',
        setHeaders: (res, filePath) => {
          if (noCacheFiles.has(path.basename(filePath))) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      }),
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server berjalan pada http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
