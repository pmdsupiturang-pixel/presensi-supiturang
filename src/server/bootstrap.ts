import { count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  appSettings,
  auditLogs,
  jobPositions,
  tupoksiActivities,
  tupoksiCatalog,
  users,
} from '../db/schema.ts';
import {
  DEFAULT_BRAND_BANNER,
  DEFAULT_BRAND_LOGO,
  SEED_PERANGKAT,
  SEED_POSITIONS,
  SEED_TUPOKSI,
} from '../db/seedData.ts';
import { hashPassword } from './auth.ts';

let bootstrapPromise: Promise<void> | null = null;
let bootstrapDone = false;

/**
 * Lazy, idempotent database initializer.
 * NEVER runs on module load (follows Cloud SQL rule: no eager startup probes).
 * Runs once on the first incoming request with a single-flight lock.
 */
export async function ensureSeeded(): Promise<void> {
  if (bootstrapDone) return;
  if (bootstrapPromise) return bootstrapPromise;

  bootstrapPromise = (async () => {
    // 1. Seed default app settings if absent
    const settingsRows = await db.select({ id: appSettings.id }).from(appSettings).limit(1);
    if (settingsRows.length === 0) {
      await db
        .insert(appSettings)
        .values({
          id: 1,
          appTitle: 'Presensi & Kinerja Desa',
          villageName: 'Desa Supiturang',
          districtName: 'Kecamatan Pronojiwo',
          regencyName: 'Kabupaten Lumajang',
          identityLine: 'KABUPATEN LUMAJANG · KECAMATAN PRONOJIWO · DESA SUPITURANG',
          addressText: 'Kantor Pemerintah Desa Supiturang, Kec. Pronojiwo, Kab. Lumajang, Jawa Timur',
          headName: 'NURUL YAKIN PRIBADI',
          headTitle: 'KEPALA DESA SUPITURANG',
          logoUrl: DEFAULT_BRAND_LOGO,
          bannerUrl: DEFAULT_BRAND_BANNER,
          timezone: 'Asia/Jakarta',
        })
        .onConflictDoNothing();
    }

    // 2. Seed SOTK job positions
    for (const pos of SEED_POSITIONS) {
      await db
        .insert(jobPositions)
        .values(pos)
        .onConflictDoNothing({ target: jobPositions.key });
    }

    // 3. Seed Tupoksi catalog only when empty (never overwrite admin edits!)
    const [{ total: tupoksiTotal }] = await db
      .select({ total: count() })
      .from(tupoksiCatalog);
    if (Number(tupoksiTotal) === 0) {
      let sortOrder = 1;
      for (const item of SEED_TUPOKSI) {
        const [inserted] = await db
          .insert(tupoksiCatalog)
          .values({
            positionKey: item.positionKey,
            code: item.code,
            title: item.title,
            legalReference: item.legalReference,
            sourceNote: item.sourceNote,
            verificationStatus: 'draft_ringkasan',
            sortOrder: sortOrder++,
          })
          .returning({ id: tupoksiCatalog.id });

        let actSort = 1;
        for (const act of item.activities) {
          await db.insert(tupoksiActivities).values({
            tupoksiId: inserted.id,
            title: act.title,
            defaultUnit: act.defaultUnit,
            sortOrder: actSort++,
          });
        }
      }
    }

    // 4. Seed the 13 village officials only when no perangkat users exist yet
    const [{ total: perangkatTotal }] = await db
      .select({ total: count() })
      .from(users)
      .where(eq(users.role, 'perangkat'));
    if (Number(perangkatTotal) === 0) {
      for (const p of SEED_PERANGKAT) {
        const initialPassword = p.nrpFormatted.replace(/\s+/g, '');
        const hash = hashPassword(initialPassword);
        await db
          .insert(users)
          .values({
            username: p.fullName,
            email: null,
            fullName: p.fullName,
            nrp: p.nrpFormatted,
            positionKey: p.positionKey,
            positionLabel: p.positionLabel,
            role: 'perangkat',
            passwordHash: hash,
            mustChangePassword: true,
            isActive: true,
          })
          .onConflictDoNothing({ target: users.username });
      }
      await db.insert(auditLogs).values({
        actorName: 'Sistem Inisialisasi',
        action: 'SEED_PERANGKAT',
        targetType: 'users',
        summary: `Memasukkan ${SEED_PERANGKAT.length} akun perangkat desa awal (wajib ganti kata sandi saat login pertama).`,
      });
    }

    bootstrapDone = true;
  })()
    .catch((err) => {
      bootstrapPromise = null;
      throw err;
    });

  return bootstrapPromise;
}

export async function logAudit(params: {
  actorUserId: number | null;
  actorName: string;
  action: string;
  targetType: string;
  targetId?: string | number | null;
  summary: string;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      actorName: params.actorName,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId !== undefined && params.targetId !== null ? String(params.targetId) : null,
      summary: params.summary,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export async function hasAdminAccount(): Promise<boolean> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, 'admin'))
    .limit(1);
  return rows.length > 0;
}

export function isEnvAdminConfigured(): boolean {
  const email = process.env['ADMIN_EMAIL']?.trim();
  const pwd = process.env['ADMIN_PASSWORD']?.trim();
  return Boolean(email && pwd && pwd.length >= 6);
}
