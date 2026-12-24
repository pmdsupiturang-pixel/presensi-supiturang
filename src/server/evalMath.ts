export type RatingCategory = 'Sangat Baik' | 'Baik' | 'Cukup' | 'Kurang';

export const RATING_CATEGORIES: RatingCategory[] = [
  'Sangat Baik',
  'Baik',
  'Cukup',
  'Kurang',
];

export const RATING_SCORE_MAP: Record<RatingCategory, number> = {
  'Sangat Baik': 4,
  Baik: 3,
  Cukup: 2,
  Kurang: 1,
};

export interface EvaluatableReport {
  id: number;
  reportDate: string;
  section: 'A' | 'B';
  tupoksiId: number | null;
  tupoksiCode?: string | null;
  tupoksiTitle?: string | null;
  legalReference?: string | null;
  activityId: number | null;
  activityTitle?: string | null;
  assignmentSource?: string | null;
  title: string;
  details: string;
  quantity: number;
  rating: string | null;
  ratingNote: string | null;
  ratedAt?: string | null;
  locationText?: string | null;
  photoMediaId?: string | null;
}

export interface GroupedEvaluationRow {
  groupKey: string;
  tupoksiCode: string | null;
  tupoksiTitle: string;
  legalReference: string | null;
  activityTitle: string;
  totalQuantity: number;
  reportCount: number;
  ratedCount: number;
  unratedCount: number;
  averageScore: number | null;
  averageLabel: string;
  sourceReports: {
    id: number;
    reportDate: string;
    title: string;
    details: string;
    quantity: number;
    rating: string | null;
    ratingNote: string | null;
  }[];
}

export function scoreToCategoryLabel(avg: number | null): string {
  if (avg === null) return 'Belum dinilai';
  if (avg >= 3.5) return 'Sangat Baik';
  if (avg >= 2.5) return 'Baik';
  if (avg >= 1.5) return 'Cukup';
  return 'Kurang';
}

export function computeRatingSummary(reports: EvaluatableReport[]) {
  const rated = reports.filter(
    (r) => r.rating !== null && r.rating in RATING_SCORE_MAP,
  );
  const unratedCount = reports.length - rated.length;
  const totalScore = rated.reduce(
    (sum, r) => sum + RATING_SCORE_MAP[r.rating as RatingCategory],
    0,
  );
  const averageScore =
    rated.length > 0 ? Number((totalScore / rated.length).toFixed(2)) : null;

  return {
    totalReports: reports.length,
    ratedCount: rated.length,
    unratedCount,
    totalScore,
    averageScore,
    averageCategory: scoreToCategoryLabel(averageScore),
    formulaExplanation:
      'Rata-rata dihitung hanya dari laporan yang sudah dinilai oleh Admin dengan konversi skala internal aplikasi: Sangat Baik = 4, Baik = 3, Cukup = 2, Kurang = 1. Rumus: (Jumlah skor laporan yang sudah dinilai) ÷ (Jumlah laporan yang sudah dinilai). Skala ini bukan ketentuan otomatis dari Perbup.',
  };
}

export function groupReportsForEvaluation(
  reports: EvaluatableReport[],
  section: 'A' | 'B',
): GroupedEvaluationRow[] {
  const filtered = reports.filter((r) => r.section === section);
  const map = new Map<string, GroupedEvaluationRow>();

  for (const r of filtered) {
    const tupoksiTitle =
      section === 'A'
        ? (r.tupoksiTitle || 'Tupoksi Tanpa Katalog')
        : (r.assignmentSource || 'Tugas Lain Kepala Desa');
    const activityTitle =
      section === 'A'
        ? (r.activityTitle || r.title)
        : r.title;
    const key =
      section === 'A'
        ? `A::${r.tupoksiId ?? 'none'}::${r.activityId ?? activityTitle.trim().toLowerCase()}`
        : `B::${tupoksiTitle.trim().toLowerCase()}::${activityTitle.trim().toLowerCase()}`;

    let group = map.get(key);
    if (!group) {
      group = {
        groupKey: key,
        tupoksiCode: section === 'A' ? (r.tupoksiCode ?? null) : null,
        tupoksiTitle,
        legalReference: section === 'A' ? (r.legalReference ?? null) : 'Penugasan langsung Kepala Desa',
        activityTitle,
        totalQuantity: 0,
        reportCount: 0,
        ratedCount: 0,
        unratedCount: 0,
        averageScore: null,
        averageLabel: 'Belum dinilai',
        sourceReports: [],
      };
      map.set(key, group);
    }

    group.totalQuantity += Math.max(0, Number(r.quantity) || 0);
    group.reportCount += 1;
    group.sourceReports.push({
      id: r.id,
      reportDate: r.reportDate,
      title: r.title,
      details: r.details,
      quantity: r.quantity,
      rating: r.rating,
      ratingNote: r.ratingNote,
    });
  }

  for (const group of map.values()) {
    let scoreSum = 0;
    let rated = 0;
    for (const s of group.sourceReports) {
      if (s.rating && s.rating in RATING_SCORE_MAP) {
        scoreSum += RATING_SCORE_MAP[s.rating as RatingCategory];
        rated += 1;
      }
    }
    group.ratedCount = rated;
    group.unratedCount = group.reportCount - rated;
    group.averageScore = rated > 0 ? Number((scoreSum / rated).toFixed(2)) : null;
    group.averageLabel = scoreToCategoryLabel(group.averageScore);
    group.sourceReports.sort((a, b) => a.reportDate.localeCompare(b.reportDate));
  }

  return Array.from(map.values()).sort((a, b) =>
    `${a.tupoksiCode ?? ''}${a.tupoksiTitle}${a.activityTitle}`.localeCompare(
      `${b.tupoksiCode ?? ''}${b.tupoksiTitle}${b.activityTitle}`,
    ),
  );
}

export interface MonthlyAttendanceSummaryInput {
  presentFromRecords: number;
  dinasLuarFromRecords?: number;
  sickFromRecords: number;
  permitFromRecords: number;
  cutiFromRecords: number;
  alphaFromRecords: number;
  workingDays: number | null; // Admin-entered
  leaveCount: number | null; // Admin-entered override/completion (izin/cuti)
  alphaCount: number | null; // Admin-entered override/completion (tanpa alasan)
}

export function computeMonthlyAttendancePartC(input: MonthlyAttendanceSummaryInput) {
  const { presentFromRecords, workingDays, leaveCount, alphaCount } = input;

  let percentage: number | null = null;
  let percentageDisplay = 'Belum diisi';
  if (workingDays === null) {
    percentageDisplay = 'Belum diisi (hari kerja belum ditetapkan)';
  } else if (workingDays <= 0) {
    percentageDisplay = 'Tidak dapat dihitung (hari kerja = 0)';
  } else {
    percentage = Number(((presentFromRecords / workingDays) * 100).toFixed(1));
    percentageDisplay = `${percentage}%`;
  }

  return {
    workingDays,
    workingDaysDisplay: workingDays === null ? 'Belum diisi' : String(workingDays),
    presentCount: presentFromRecords,
    leaveCount,
    leaveCountDisplay: leaveCount === null ? 'Belum diisi' : String(leaveCount),
    alphaCount,
    alphaCountDisplay: alphaCount === null ? 'Belum diisi' : String(alphaCount),
    recordedBreakdown: {
      hadir: presentFromRecords,
      dinasLuar: input.dinasLuarFromRecords ?? 0,
      sakit: input.sickFromRecords,
      izin: input.permitFromRecords,
      cuti: input.cutiFromRecords,
      alpha: input.alphaFromRecords,
    },
    percentage,
    percentageDisplay,
    formulaExplanation:
      'Persentase Kehadiran = (Jumlah Hadir & Dinas Luar dari Catatan Presensi ÷ Jumlah Hari Kerja yang ditetapkan Admin) × 100%. Hari Sabtu dan Minggu merupakan hari libur rutin. Pembagian dengan nol dicegah secara otomatis. Data yang belum diisi Admin ditampilkan sebagai “Belum diisi”, bukan angka nol.',
  };
}

/** Validate that a chosen Tupoksi and Activity strictly belong to the user's positionKey */
export function validateCatalogSelection(params: {
  userPositionKey: string;
  tupoksiPositionKey: string | null;
  activityTupoksiId: number | null;
  expectedTupoksiId: number;
}): { ok: true } | { ok: false; reason: string } {
  if (!params.tupoksiPositionKey) {
    return { ok: false, reason: 'Tupoksi yang dipilih tidak ditemukan dalam katalog.' };
  }
  if (params.tupoksiPositionKey !== params.userPositionKey) {
    return {
      ok: false,
      reason: 'Tupoksi tidak sesuai dengan jabatan akun Anda. Silakan pilih Tupoksi sesuai jabatan atau hubungi Admin.',
    };
  }
  if (params.activityTupoksiId === null || params.activityTupoksiId !== params.expectedTupoksiId) {
    return {
      ok: false,
      reason: 'Rincian kegiatan tidak terhubung dengan Tupoksi yang dipilih.',
    };
  }
  return { ok: true };
}

/** Check attendance state transitions (prevent duplicate check-in / check-out without check-in) */
export function canPerformAttendanceAction(
  existing: { checkInAt: Date | string | null; checkOutAt: Date | string | null } | null,
  action: 'check_in' | 'check_out',
): { ok: true } | { ok: false; reason: string } {
  if (action === 'check_in') {
    if (existing?.checkInAt) {
      return { ok: false, reason: 'Presensi masuk hari ini sudah tercatat. Presensi masuk berulang tidak diizinkan.' };
    }
    return { ok: true };
  }
  if (!existing?.checkInAt) {
    return { ok: false, reason: 'Anda belum mencatat presensi masuk hari ini, sehingga tidak dapat mencatat presensi pulang.' };
  }
  if (existing.checkOutAt) {
    return { ok: false, reason: 'Presensi pulang hari ini sudah tercatat.' };
  }
  return { ok: true };
}

/** Escape CSV field and neutralize spreadsheet formula injection (=, +, -, @) */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r;]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}
