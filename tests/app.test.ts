import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, safeEqualStrings } from '../src/server/auth.ts';
import {
  canPerformAttendanceAction,
  computeMonthlyAttendancePartC,
  computeRatingSummary,
  escapeCsvCell,
  groupReportsForEvaluation,
  validateCatalogSelection,
} from '../src/server/evalMath.ts';
import {
  checkAttendanceTimeWindow,
  formatJakartaTime,
  getJakartaDate,
  getJakartaHolidayInfo,
  getJakartaPeriod,
} from '../src/server/time.ts';
import { printSettingsSchema, settingsSchema } from '../src/server/validators.ts';
import {
  DEFAULT_PRINT_SETTINGS,
  parsePrintSettingsJson,
  resolvePaperSizeMm,
} from '../src/lib/printSettings.ts';
import { SEED_PERANGKAT, SEED_POSITIONS, SEED_TUPOKSI } from '../src/db/seedData.ts';
import {
  formatDailySummaryLine,
  summarizeDailyAttendanceRows,
} from '../src/lib/api.ts';

test('hashPassword & verifyPassword menggunakan scrypt dengan salt acak', () => {
  const h1 = hashPassword('SandiAman123!');
  const h2 = hashPassword('SandiAman123!');
  assert.notEqual(h1, h2, 'Salt harus acak di setiap hash');
  assert.equal(verifyPassword('SandiAman123!', h1), true);
  assert.equal(verifyPassword('SalahPassword', h1), false);
  assert.equal(verifyPassword('', h1), false);
  assert.equal(safeEqualStrings('abc', 'abc'), true);
  assert.equal(safeEqualStrings('abc', 'abd'), false);
});

test('Aturan presensi mencegah masuk berulang dan pulang tanpa masuk', () => {
  assert.equal(canPerformAttendanceAction(null, 'check_in').ok, true);
  const outNoIn = canPerformAttendanceAction(null, 'check_out');
  assert.equal(outNoIn.ok, false);

  const afterIn = { checkInAt: new Date('2026-05-01T01:00:00Z'), checkOutAt: null };
  assert.equal(canPerformAttendanceAction(afterIn, 'check_in').ok, false);
  assert.equal(canPerformAttendanceAction(afterIn, 'check_out').ok, true);

  const afterOut = {
    checkInAt: new Date('2026-05-01T01:00:00Z'),
    checkOutAt: new Date('2026-05-01T09:00:00Z'),
  };
  assert.equal(canPerformAttendanceAction(afterOut, 'check_out').ok, false);
});

test('Zona waktu Asia/Jakarta menghitung tanggal dan jam WIB dengan benar', () => {
  // 2026-05-01T18:30:00Z == 2026-05-02 01:30:00 WIB
  const dt = new Date('2026-05-01T18:30:00Z');
  assert.equal(getJakartaDate(dt), '2026-05-02');
  assert.equal(getJakartaPeriod(dt), '2026-05');
  assert.equal(formatJakartaTime(dt), '01:30:00');
});

test('Validasi katalog Tupoksi menolak ketidaksesuaian jabatan dan kegiatan', () => {
  const okRes = validateCatalogSelection({
    userPositionKey: 'sekretaris_desa',
    tupoksiPositionKey: 'sekretaris_desa',
    activityTupoksiId: 10,
    expectedTupoksiId: 10,
  });
  assert.equal(okRes.ok, true);

  const mismatchPos = validateCatalogSelection({
    userPositionKey: 'kaur_keuangan',
    tupoksiPositionKey: 'kasi_pemerintahan',
    activityTupoksiId: 10,
    expectedTupoksiId: 10,
  });
  assert.equal(mismatchPos.ok, false);

  const mismatchAct = validateCatalogSelection({
    userPositionKey: 'kaur_keuangan',
    tupoksiPositionKey: 'kaur_keuangan',
    activityTupoksiId: 99,
    expectedTupoksiId: 10,
  });
  assert.equal(mismatchAct.ok, false);
});

test('Evaluasi bulanan mengelompokkan kegiatan dan menghitung rata-rata hanya dari laporan yang dinilai', () => {
  const sampleReports = [
    {
      id: 1,
      reportDate: '2026-05-02',
      section: 'A' as const,
      tupoksiId: 1,
      tupoksiCode: 'KU-01',
      tupoksiTitle: 'Tata Usaha',
      activityId: 10,
      activityTitle: 'Registrasi Surat',
      title: 'Agenda surat',
      details: 'Mencatat 4 surat masuk',
      quantity: 4,
      rating: 'Sangat Baik',
      ratingNote: 'Rapi',
    },
    {
      id: 2,
      reportDate: '2026-05-04',
      section: 'A' as const,
      tupoksiId: 1,
      tupoksiCode: 'KU-01',
      tupoksiTitle: 'Tata Usaha',
      activityId: 10,
      activityTitle: 'Registrasi Surat',
      title: 'Agenda surat lanjutan',
      details: 'Mencatat 6 surat keluar',
      quantity: 6,
      rating: 'Baik',
      ratingNote: 'Lengkap',
    },
    {
      id: 3,
      reportDate: '2026-05-05',
      section: 'B' as const,
      tupoksiId: null,
      activityId: null,
      assignmentSource: 'Posko Semeru',
      title: 'Pendataan warga',
      details: 'Rekap posko',
      quantity: 2,
      rating: null,
      ratingNote: null,
    },
  ];

  const groupA = groupReportsForEvaluation(sampleReports, 'A');
  assert.equal(groupA.length, 1);
  assert.equal(groupA[0].totalQuantity, 10);
  assert.equal(groupA[0].averageScore, 3.5);
  assert.equal(groupA[0].averageLabel, 'Sangat Baik');

  const summary = computeRatingSummary(sampleReports);
  assert.equal(summary.totalReports, 3);
  assert.equal(summary.ratedCount, 2);
  assert.equal(summary.unratedCount, 1);
  assert.equal(summary.averageScore, 3.5);
});

test('Rekap kehadiran Bagian C menangani Belum diisi dan pembagian dengan nol', () => {
  const emptyMeta = computeMonthlyAttendancePartC({
    presentFromRecords: 12,
    sickFromRecords: 0,
    permitFromRecords: 0,
    cutiFromRecords: 0,
    alphaFromRecords: 0,
    workingDays: null,
    leaveCount: null,
    alphaCount: null,
  });
  assert.equal(emptyMeta.workingDaysDisplay, 'Belum diisi');
  assert.equal(emptyMeta.leaveCountDisplay, 'Belum diisi');
  assert.equal(emptyMeta.alphaCountDisplay, 'Belum diisi');
  assert.equal(emptyMeta.percentage, null);

  const zeroDays = computeMonthlyAttendancePartC({
    presentFromRecords: 0,
    sickFromRecords: 0,
    permitFromRecords: 0,
    cutiFromRecords: 0,
    alphaFromRecords: 0,
    workingDays: 0,
    leaveCount: 0,
    alphaCount: 0,
  });
  assert.equal(zeroDays.percentage, null);
  assert.match(zeroDays.percentageDisplay, /hari kerja = 0/);

  const filled = computeMonthlyAttendancePartC({
    presentFromRecords: 18,
    sickFromRecords: 1,
    permitFromRecords: 1,
    cutiFromRecords: 0,
    alphaFromRecords: 0,
    workingDays: 20,
    leaveCount: 2,
    alphaCount: 0,
  });
  assert.equal(filled.percentage, 90);
  assert.equal(filled.percentageDisplay, '90%');
});

test('escapeCsvCell menetralkan formula injection', () => {
  assert.equal(escapeCsvCell('=CMD|calc'), "'=CMD|calc");
  assert.equal(escapeCsvCell('+123'), "'+123");
  assert.equal(escapeCsvCell('Supiturang, Lumajang'), '"Supiturang, Lumajang"');
});

test('Data seed awal memiliki tepat 13 perangkat desa dan pemetaan jabatan valid', () => {
  assert.equal(SEED_PERANGKAT.length, 13);
  const posKeys = new Set(SEED_POSITIONS.map((p) => p.key));
  for (const p of SEED_PERANGKAT) {
    assert.ok(posKeys.has(p.positionKey), `Jabatan tidak valid untuk ${p.fullName}`);
    assert.ok(p.nrpFormatted.replace(/\s+/g, '').length >= 10);
  }
  // Ensure Staf Desa is honestly marked unmapped until admin verifies
  const stafPos = SEED_POSITIONS.find((p) => p.key === 'staf_desa');
  assert.equal(stafPos?.catalogMapped, false);
  // Ensure all seeded Tupoksi reference valid positions
  for (const t of SEED_TUPOKSI) {
    assert.ok(posKeys.has(t.positionKey));
    assert.ok(t.activities.length > 0);
  }
});

test('Hari libur Sabtu dan Minggu terdeteksi otomatis pada zona waktu Asia/Jakarta', () => {
  // 2026-12-26 is Saturday, 2026-12-27 is Sunday, 2026-12-28 is Monday
  const sat = getJakartaHolidayInfo('2026-12-26');
  assert.equal(sat.isWeekend, true);
  assert.equal(sat.holidayLabel, 'Libur (Sabtu)');

  const sun = getJakartaHolidayInfo('2026-12-27');
  assert.equal(sun.isWeekend, true);
  assert.equal(sun.holidayLabel, 'Libur (Minggu)');

  const mon = getJakartaHolidayInfo('2026-12-28');
  assert.equal(mon.isWeekend, false);
  assert.equal(mon.holidayLabel, null);
});

test('Rekap kehadiran Bagian C mencatat Dinas Luar (DL) dalam breakdown', () => {
  const res = computeMonthlyAttendancePartC({
    presentFromRecords: 19,
    dinasLuarFromRecords: 3,
    sickFromRecords: 0,
    permitFromRecords: 1,
    cutiFromRecords: 0,
    alphaFromRecords: 0,
    workingDays: 20,
    leaveCount: 1,
    alphaCount: 0,
  });
  assert.equal(res.recordedBreakdown.dinasLuar, 3);
  assert.equal(res.percentage, 95);
});

test('Validasi jam masuk (06:00-08:00 WIB) dan jam pulang (14:00-24:00 WIB)', () => {
  // WIB = UTC + 7
  const wib = (hh: number, mm: number, ss = 0) =>
    new Date(Date.UTC(2026, 11, 28, hh - 7, mm, ss));

  // Check-in boundaries
  const inBefore = checkAttendanceTimeWindow(wib(5, 59, 59), 'check_in');
  assert.equal(inBefore.ok, false);
  assert.equal(inBefore.status, 'before');

  assert.equal(checkAttendanceTimeWindow(wib(6, 0, 0), 'check_in').ok, true);
  assert.equal(checkAttendanceTimeWindow(wib(7, 30, 0), 'check_in').ok, true);
  assert.equal(checkAttendanceTimeWindow(wib(8, 0, 59), 'check_in').ok, true);

  const inAfter = checkAttendanceTimeWindow(wib(8, 1, 0), 'check_in');
  assert.equal(inAfter.ok, true);
  assert.equal(inAfter.status, 'late');
  assert.equal(inAfter.isLate, true);
  assert.equal(inAfter.lateMinutes, 1);

  // Check-out boundaries (default 14:00 - 24:00 WIB)
  const outBefore = checkAttendanceTimeWindow(wib(13, 59, 59), 'check_out');
  assert.equal(outBefore.ok, false);
  assert.equal(outBefore.status, 'before');

  assert.equal(checkAttendanceTimeWindow(wib(14, 0, 0), 'check_out').ok, true);
  assert.equal(checkAttendanceTimeWindow(wib(18, 45, 0), 'check_out').ok, true);
  assert.equal(checkAttendanceTimeWindow(wib(23, 59, 59), 'check_out').ok, true);

  // Custom check-out max time (e.g. 17:00)
  const customOut = checkAttendanceTimeWindow(wib(17, 1, 0), 'check_out', {
    checkOutStart: '14:00',
    checkOutEnd: '17:00',
  });
  assert.equal(customOut.ok, false);
  assert.equal(customOut.status, 'after');
});

test('settingsSchema menerima 24:00 dan menolak rentang jam tidak valid', () => {
  const base = {
    appTitle: 'Presensi Desa',
    villageName: 'Desa Supiturang',
    districtName: 'Kecamatan Pronojiwo',
    regencyName: 'Kabupaten Lumajang',
    identityLine: 'KABUPATEN LUMAJANG · PRONOJIWO · SUPITURANG',
    addressText: 'Jl. Kantor Desa No. 1',
    headName: 'NURUL YAKIN PRIBADI',
    headTitle: 'KEPALA DESA SUPITURANG',
  };
  assert.equal(
    settingsSchema.safeParse({
      ...base,
      checkInStart: '06:00',
      checkInEnd: '08:00',
      checkOutStart: '14:00',
      checkOutEnd: '24:00',
    }).success,
    true,
  );
  assert.equal(
    settingsSchema.safeParse({
      ...base,
      checkInStart: '08:00',
      checkInEnd: '06:00',
      checkOutStart: '14:00',
      checkOutEnd: '24:00',
    }).success,
    false,
  );
  assert.equal(
    settingsSchema.safeParse({
      ...base,
      checkInStart: '06:00',
      checkInEnd: '15:00',
      checkOutStart: '14:00',
      checkOutEnd: '24:00',
    }).success,
    false,
  );
});

test('printSettings default F4 1/1/2/1 cm, logo berwarna, landscape & custom', () => {
  const def = parsePrintSettingsJson(null);
  assert.equal(def.paperPreset, 'F4');
  assert.equal(def.marginTopCm, 1);
  assert.equal(def.marginBottomCm, 1);
  assert.equal(def.marginLeftCm, 2);
  assert.equal(def.marginRightCm, 1);
  assert.equal(def.logoColorMode, 'color');

  const f4Land = resolvePaperSizeMm({ ...def, orientation: 'landscape' });
  assert.equal(f4Land.widthMm, 330);
  assert.equal(f4Land.heightMm, 210);

  const custom = resolvePaperSizeMm({
    ...def,
    paperPreset: 'custom',
    paperWidthCm: 18,
    paperHeightCm: 25,
    orientation: 'portrait',
  });
  assert.equal(custom.widthMm, 180);
  assert.equal(custom.heightMm, 250);
});

test('printSettingsSchema memvalidasi batas margin dan ukuran kertas', () => {
  assert.equal(printSettingsSchema.safeParse(DEFAULT_PRINT_SETTINGS).success, true);
  assert.equal(
    printSettingsSchema.safeParse({ ...DEFAULT_PRINT_SETTINGS, marginLeftCm: 12 }).success,
    false,
  );
  assert.equal(
    printSettingsSchema.safeParse({ ...DEFAULT_PRINT_SETTINGS, paperWidthCm: 3 }).success,
    false,
  );
});

test('summarizeDailyAttendanceRows merekap Dinas Luar (DL) dan status lain dengan akurat', () => {
  const counts = summarizeDailyAttendanceRows(
    [
      { status: 'H', checkInAt: '2026-12-30T00:30:00Z' },
      { status: null, checkInAt: '2026-12-30T00:45:00Z' },
      { status: 'DL', checkInAt: null },
      { status: 'DL', checkInAt: null },
      { status: 'S', checkInAt: null },
      { status: 'I', checkInAt: null },
      { status: 'C', checkInAt: null },
      { status: 'A', checkInAt: null },
      { status: null, checkInAt: null },
    ],
    '2026-12-30',
  );
  assert.equal(counts.total, 9);
  assert.equal(counts.hadir, 2);
  assert.equal(counts.dinasLuar, 2);
  assert.equal(counts.sakit, 1);
  assert.equal(counts.izin, 1);
  assert.equal(counts.cuti, 1);
  assert.equal(counts.alpha, 1);
  assert.equal(counts.belum, 1);
  assert.equal(counts.libur, 0);

  const line = formatDailySummaryLine(counts);
  assert.match(line, /Dinas Luar \(DL\): 2/);
  assert.match(line, /Hadir \(H\): 2/);

  const weekendCounts = summarizeDailyAttendanceRows(
    [
      { status: 'DL', checkInAt: null },
      { status: null, checkInAt: null },
    ],
    '2026-12-27',
  );
  assert.equal(weekendCounts.dinasLuar, 1);
  assert.equal(weekendCounts.libur, 1);
  assert.equal(weekendCounts.belum, 0);
});

