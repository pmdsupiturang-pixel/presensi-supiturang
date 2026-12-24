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
  formatJakartaTime,
  getJakartaDate,
  getJakartaHolidayInfo,
  getJakartaPeriod,
} from '../src/server/time.ts';
import { SEED_PERANGKAT, SEED_POSITIONS, SEED_TUPOKSI } from '../src/db/seedData.ts';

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

