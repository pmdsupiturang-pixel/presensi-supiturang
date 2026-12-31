import { useEffect, useState } from 'react';
import type {
  AdminAttendanceRow,
  AppSettings,
  MonthlyEvaluationData,
  PerformanceReport,
  PrintSettings,
} from '../lib/types.ts';
import {
  formatAttendanceStatusDisplay,
  formatDailySummaryLine,
  formatIndonesianDateClient,
  formatIndonesianPeriodClient,
  getJakartaHolidayInfoClient,
  summarizeDailyAttendanceRows,
} from '../lib/api.ts';
import {
  cmToMm,
  DEFAULT_KOP_ADDRESS,
  DEFAULT_KOP_EMAIL,
  DEFAULT_KOP_POSTAL,
  formatMarginsSummary,
  getCssFontFamily,
  resolveKopContent,
  resolvePaperSizeMm,
  resolvePrintSettings,
} from '../lib/printSettings.ts';
import { AuthImage } from './AuthImage.tsx';

export { DEFAULT_KOP_ADDRESS, DEFAULT_KOP_EMAIL, DEFAULT_KOP_POSTAL };

function useDynamicPrintPageStyle(ps: PrintSettings) {
  const { widthMm, heightMm } = resolvePaperSizeMm(ps);
  const topMm = cmToMm(ps.marginTopCm);
  const rightMm = cmToMm(ps.marginRightCm);
  const bottomMm = cmToMm(ps.marginBottomCm);
  const leftMm = cmToMm(ps.marginLeftCm);

  useEffect(() => {
    const id = 'dynamic-print-page-style';
    let styleEl = document.getElementById(id) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = id;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { size: ${widthMm}mm ${heightMm}mm; margin: ${topMm}mm ${rightMm}mm ${bottomMm}mm ${leftMm}mm; } }`;
    return () => {
      // Leave clean reset if unmounted? Keep last rule while inside print view
    };
  }, [widthMm, heightMm, topMm, rightMm, bottomMm, leftMm]);
}

function getPreviewPaddingStyle(ps: PrintSettings) {
  return {
    paddingTop: `${cmToMm(ps.marginTopCm)}mm`,
    paddingRight: `${cmToMm(ps.marginRightCm)}mm`,
    paddingBottom: `${cmToMm(ps.marginBottomCm)}mm`,
    paddingLeft: `${cmToMm(ps.marginLeftCm)}mm`,
    fontFamily: getCssFontFamily(ps.fontFamily),
  };
}

export function KopSurat({
  settings,
  printSettings,
}: {
  settings: AppSettings | null;
  printSettings?: PrintSettings;
}) {
  const [logoFailed, setLogoFailed] = useState(false);
  const ps = printSettings ?? resolvePrintSettings(settings?.printSettings);
  if (!ps.showKop) return null;

  const logoSrc = settings?.logoUrl || '/assets/aistudio/Lambang_Kabupaten_Lumajang_f6bc338d.png';
  const kop = resolveKopContent(settings, ps);
  const showLogo = ps.showLogo && !logoFailed && Boolean(logoSrc);
  const borderClass =
    ps.kopBorderStyle === 'double'
      ? 'border-b-[3px] border-double border-black pb-1.5 mb-3.5'
      : ps.kopBorderStyle === 'single'
        ? 'border-b-[1.5px] border-solid border-black pb-1.5 mb-3.5'
        : 'pb-1.5 mb-3.5';
  const weightClass = ps.kopBold ? 'font-bold' : 'font-normal';
  const logoFilterClass = ps.logoColorMode === 'grayscale' ? 'grayscale contrast-125' : '';

  return (
    <div className={borderClass} style={{ fontFamily: getCssFontFamily(ps.fontFamily) }}>
      <div className="relative w-full">
        {showLogo && (
          <img
            src={logoSrc}
            alt="Logo Desa"
            referrerPolicy="no-referrer"
            onError={() => setLogoFailed(true)}
            className={`absolute left-0 top-[2px] bottom-[1px] h-[calc(100%-3px)] w-auto max-w-[92px] object-contain object-left ${logoFilterClass}`}
          />
        )}
        <div
          className={`w-full text-center text-black ${
            showLogo ? 'px-[58px] sm:px-[88px] print:px-[24mm]' : ''
          }`}
        >
          <div
            className={`${weightClass} uppercase tracking-[0.02em] leading-[1.08]`}
            style={{ fontSize: `${ps.kopFontSizeLine1}pt` }}
          >
            {kop.line1}
          </div>
          <div
            className={`${weightClass} uppercase tracking-[0.02em] leading-[1.08] mt-[1px]`}
            style={{ fontSize: `${ps.kopFontSizeLine2}pt` }}
          >
            {kop.line2}
          </div>
          <div
            className={`${weightClass} uppercase tracking-[0.03em] leading-[1.05] mt-[1px]`}
            style={{ fontSize: `${ps.kopFontSizeLine3}pt` }}
          >
            {kop.line3}
          </div>
          <div
            className="text-black leading-[1.2] mt-1"
            style={{ fontSize: `${ps.kopFontSizeAddress}pt` }}
          >
            {kop.addressLine}
          </div>
          {kop.emailLine && (
            <div
              className="text-black leading-[1.2]"
              style={{ fontSize: `${ps.kopFontSizeAddress}pt` }}
            >
              email:{' '}
              <span className="text-blue-700 underline">{kop.emailLine}</span>
            </div>
          )}
          {kop.postalLine && (
            <div
              className="text-black leading-[1.15]"
              style={{ fontSize: `${ps.kopFontSizeAddress}pt` }}
            >
              {kop.postalLine}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function DailyAttendancePrint({
  settings,
  date,
  rows,
  printSettings,
}: {
  settings: AppSettings | null;
  date: string;
  rows: AdminAttendanceRow[];
  printSettings?: PrintSettings;
}) {
  const ps = printSettings ?? resolvePrintSettings(settings?.printSettings);
  useDynamicPrintPageStyle(ps);
  const kop = resolveKopContent(settings, ps);
  const holidayInfo = getJakartaHolidayInfoClient(date);
  const paperInfo = resolvePaperSizeMm(ps);

  return (
    <div>
      <div className="no-print flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500 px-3 pt-2.5 pb-1 bg-slate-50 border-b border-slate-200">
        <span>Pratinjau Rekapitulasi Presensi Harian</span>
        <span className="font-mono font-normal">
          {paperInfo.label} · Margin {formatMarginsSummary(ps)}
        </span>
      </div>
      <div className="print-container bg-white text-slate-900" style={getPreviewPaddingStyle(ps)}>
        <KopSurat settings={settings} printSettings={ps} />
        <div className="text-center mb-3">
          <h2 className="font-bold uppercase" style={{ fontSize: `${ps.titleFontSize}pt` }}>
            REKAPITULASI PRESENSI HARIAN PERANGKAT DESA
          </h2>
          <p className="text-slate-700 mt-0.5" style={{ fontSize: `${Math.max(7.5, ps.bodyFontSize)}pt` }}>
            Tanggal: {formatIndonesianDateClient(date)} · Zona Waktu: Asia/Jakarta (WIB)
            {holidayInfo.isWeekend && holidayInfo.holidayLabel ? ` · ${holidayInfo.holidayLabel}` : ''}
          </p>
        </div>

        <table className="w-full border border-slate-800" style={{ fontSize: `${ps.bodyFontSize}pt` }}>
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-800 px-2 py-1 text-center w-9">No</th>
              <th className="border border-slate-800 px-2 py-1 text-left">NRP / ID</th>
              <th className="border border-slate-800 px-2 py-1 text-left">Nama</th>
              <th className="border border-slate-800 px-2 py-1 text-left">Jabatan</th>
              <th className="border border-slate-800 px-2 py-1 text-center w-20">Jam Masuk</th>
              <th className="border border-slate-800 px-2 py-1 text-center w-20">Jam Pulang</th>
              <th className="border border-slate-800 px-2 py-1 text-left">Keterangan</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const ket = [formatAttendanceStatusDisplay(r.status, r.workDate || date), r.notes]
                .filter(Boolean)
                .join(' — ');
              return (
                <tr key={r.userId}>
                  <td className="border border-slate-800 px-2 py-1 text-center tabular-nums">{r.no}</td>
                  <td className="border border-slate-800 px-2 py-1 font-mono tabular-nums">{r.nrp}</td>
                  <td className="border border-slate-800 px-2 py-1">{r.fullName}</td>
                  <td className="border border-slate-800 px-2 py-1">{r.positionLabel}</td>
                  <td className="border border-slate-800 px-2 py-1 text-center font-mono tabular-nums">{r.checkInTime}</td>
                  <td className="border border-slate-800 px-2 py-1 text-center font-mono tabular-nums">{r.checkOutTime}</td>
                  <td className="border border-slate-800 px-2 py-1">{ket}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <p className="mt-2 font-semibold text-slate-800" style={{ fontSize: `${Math.max(6.5, ps.bodyFontSize - 0.8)}pt` }}>
          Ringkasan: {formatDailySummaryLine(summarizeDailyAttendanceRows(rows, date))}
        </p>
        <p className="mt-1 text-slate-700" style={{ fontSize: `${Math.max(6.5, ps.bodyFontSize - 1)}pt` }}>
          Keterangan Kode Status: H = Hadir · DL = Dinas Luar · S = Sakit · I = Izin · A = Alpha (Tanpa Keterangan) · C = Cuti · Sabtu &amp; Minggu = Hari Libur
        </p>

        {ps.showSignatures && (
          <div
            className="print-avoid-break mt-6 grid grid-cols-2 gap-8"
            style={{ fontSize: `${ps.signatureFontSize}pt` }}
          >
            <div className="text-center">
              <p>{kop.leftLabel}</p>
              <p className="font-semibold">{kop.leftTitle}</p>
              <div style={{ height: `${ps.signatureSpaceMm}mm` }} />
              <p className="font-bold underline">{kop.leftName}</p>
            </div>
            <div className="text-center">
              <p>
                {kop.place}, {formatIndonesianDateClient(date)}
              </p>
              <p className="font-semibold">{kop.rightTitleDaily}</p>
              <div style={{ height: `${ps.signatureSpaceMm}mm` }} />
              <p className="font-bold underline">{kop.rightNameDaily}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function SingleReportPrint({
  settings,
  report,
  printSettings,
}: {
  settings: AppSettings | null;
  report: PerformanceReport;
  printSettings?: PrintSettings;
}) {
  const ps = printSettings ?? resolvePrintSettings(settings?.printSettings);
  useDynamicPrintPageStyle(ps);
  const kop = resolveKopContent(settings, ps);
  const paperInfo = resolvePaperSizeMm(ps);

  return (
    <div>
      <div className="no-print flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500 px-3 pt-2.5 pb-1 bg-slate-50 border-b border-slate-200">
        <span>Pratinjau Laporan Kinerja Harian</span>
        <span className="font-mono font-normal">
          {paperInfo.label} · Margin {formatMarginsSummary(ps)}
        </span>
      </div>
      <div className="print-container bg-white text-slate-900" style={getPreviewPaddingStyle(ps)}>
        <KopSurat settings={settings} printSettings={ps} />
        <div className="text-center mb-3.5">
          <h2 className="font-bold uppercase" style={{ fontSize: `${ps.titleFontSize}pt` }}>
            LAPORAN KINERJA HARIAN PERANGKAT DESA
          </h2>
          <p className="text-slate-700 mt-0.5" style={{ fontSize: `${Math.max(7.5, ps.bodyFontSize)}pt` }}>
            Tanggal Kegiatan: {formatIndonesianDateClient(report.reportDate)} · Bagian {report.section}
          </p>
        </div>

        <table className="w-full mb-3.5" style={{ fontSize: `${ps.bodyFontSize + 0.5}pt` }}>
          <tbody>
            <tr>
              <td className="py-1 w-44 text-slate-700">Nama Perangkat</td>
              <td className="py-1 w-4">:</td>
              <td className="py-1 font-semibold">{report.userName}</td>
            </tr>
            <tr>
              <td className="py-1 text-slate-700">Jabatan</td>
              <td className="py-1">:</td>
              <td className="py-1">{report.userPositionLabel}</td>
            </tr>
            <tr>
              <td className="py-1 text-slate-700">NRP</td>
              <td className="py-1">:</td>
              <td className="py-1 font-mono tabular-nums">{report.userNrp || '-'}</td>
            </tr>
            <tr>
              <td className="py-1 text-slate-700">Kategori</td>
              <td className="py-1">:</td>
              <td className="py-1">
                {report.section === 'A'
                  ? 'Bagian A — Tupoksi Sesuai Jabatan (Perbup Lumajang No. 35 Tahun 2016)'
                  : 'Bagian B — Tugas Lain yang Diberikan Kepala Desa'}
              </td>
            </tr>
            {report.section === 'A' ? (
              <>
                <tr>
                  <td className="py-1 text-slate-700">Tupoksi</td>
                  <td className="py-1">:</td>
                  <td className="py-1 font-medium">
                    {report.tupoksiCode ? `${report.tupoksiCode} · ` : ''}
                    {report.tupoksiTitle || '-'}
                  </td>
                </tr>
                <tr>
                  <td className="py-1 text-slate-700">Rujukan Pasal</td>
                  <td className="py-1">:</td>
                  <td className="py-1">{report.legalReference || '-'}</td>
                </tr>
                <tr>
                  <td className="py-1 text-slate-700">Rincian Kegiatan Katalog</td>
                  <td className="py-1">:</td>
                  <td className="py-1">{report.activityTitle || '-'}</td>
                </tr>
              </>
            ) : (
              <tr>
                <td className="py-1 text-slate-700">Penugasan dari Kepala Desa</td>
                <td className="py-1">:</td>
                <td className="py-1">{report.assignmentSource || '-'}</td>
              </tr>
            )}
          </tbody>
        </table>

        <div className="border border-slate-800 p-3 mb-3.5" style={{ fontSize: `${ps.bodyFontSize + 0.5}pt` }}>
          <div className="font-semibold mb-1">{report.title}</div>
          <p className="whitespace-pre-line text-slate-800 leading-relaxed">{report.details}</p>
          <div className="mt-2.5 pt-2 border-t border-slate-300 flex flex-wrap gap-x-6 gap-y-1">
            <span>
              Jumlah Kegiatan: <strong className="tabular-nums">{report.quantity}</strong>
            </span>
            {report.locationText && <span>Lokasi: {report.locationText}</span>}
            {report.lat !== null && report.lng !== null && (
              <span className="font-mono tabular-nums">
                Koordinat: {report.lat.toFixed(6)}, {report.lng.toFixed(6)}
              </span>
            )}
          </div>
        </div>

        {report.photoMediaId && (
          <div className="print-avoid-break mb-3.5 border border-slate-800 p-2.5">
            <div className="font-semibold mb-1.5" style={{ fontSize: `${ps.bodyFontSize}pt` }}>
              Dokumentasi Kegiatan
            </div>
            <AuthImage
              mediaId={report.photoMediaId}
              alt={report.title}
              className="max-h-[290px] w-full object-contain mx-auto bg-slate-50"
            />
            <p className="mt-1.5 text-slate-700 text-center" style={{ fontSize: `${Math.max(7, ps.bodyFontSize - 0.5)}pt` }}>
              {formatIndonesianDateClient(report.reportDate)} · {report.title}
            </p>
          </div>
        )}

        <div className="border border-slate-800 p-2.5 mb-4" style={{ fontSize: `${ps.bodyFontSize}pt` }}>
          <div className="font-semibold">Penilaian Admin</div>
          <p className="mt-0.5">
            Kategori: <strong>{report.rating || 'Belum dinilai'}</strong>
          </p>
          <p className="mt-0.5 text-slate-700">Catatan: {report.ratingNote || '-'}</p>
        </div>

        {ps.showSignatures && (
          <div
            className="print-avoid-break mt-5 grid grid-cols-2 gap-8"
            style={{ fontSize: `${ps.signatureFontSize}pt` }}
          >
            <div className="text-center">
              <p>{kop.leftLabel}</p>
              <p className="font-semibold">{kop.leftTitle}</p>
              <div style={{ height: `${ps.signatureSpaceMm}mm` }} />
              <p className="font-bold underline">{kop.leftName}</p>
            </div>
            <div className="text-center">
              <p>
                {kop.place}, {formatIndonesianDateClient(report.reportDate)}
              </p>
              <p className="font-semibold">{report.userPositionLabel}</p>
              <div style={{ height: `${ps.signatureSpaceMm}mm` }} />
              <p className="font-bold underline">{report.userName}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function MonthlyEvaluationPrint({
  settings,
  data,
  printSettings,
}: {
  settings: AppSettings | null;
  data: MonthlyEvaluationData;
  printSettings?: PrintSettings;
}) {
  const ps = printSettings ?? resolvePrintSettings(settings?.printSettings);
  useDynamicPrintPageStyle(ps);
  const kop = resolveKopContent(settings, ps);
  const paperInfo = resolvePaperSizeMm(ps);
  const tableFont = Math.max(6.5, ps.bodyFontSize - 0.5);

  return (
    <div className="space-y-6 print:space-y-0">
      {/* Lembar 1: Evaluasi Kinerja Bulanan */}
      <div className="space-y-2 print:space-y-0">
        <div className="no-print flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500 px-1">
          <span>Lembar 1 — Evaluasi Kinerja Bulanan</span>
          <span className="font-mono font-normal">
            {paperInfo.label} · Margin {formatMarginsSummary(ps)}
          </span>
        </div>
        <div
          className="print-container print-sheet rounded-xl border border-slate-200 bg-white text-slate-900"
          style={getPreviewPaddingStyle(ps)}
        >
          <KopSurat settings={settings} printSettings={ps} />
          <div className="text-center mb-3">
            <h2 className="font-bold uppercase" style={{ fontSize: `${ps.titleFontSize}pt` }}>
              LEMBAR EVALUASI KINERJA BULANAN PERANGKAT DESA
            </h2>
            <p className="text-slate-700 mt-0.5" style={{ fontSize: `${Math.max(7.5, ps.bodyFontSize)}pt` }}>
              Periode: {formatIndonesianPeriodClient(data.period)}
            </p>
          </div>

          <table className="w-full mb-3" style={{ fontSize: `${ps.bodyFontSize}pt` }}>
            <tbody>
              <tr>
                <td className="py-0.5 w-36 text-slate-700">Pemerintah Desa</td>
                <td className="py-0.5 w-4">:</td>
                <td className="py-0.5 font-semibold">{settings?.villageName || 'Desa Supiturang'}</td>
              </tr>
              <tr>
                <td className="py-0.5 text-slate-700">Nama Perangkat</td>
                <td className="py-0.5">:</td>
                <td className="py-0.5 font-semibold">{data.subject.fullName}</td>
              </tr>
              <tr>
                <td className="py-0.5 text-slate-700">NRP</td>
                <td className="py-0.5">:</td>
                <td className="py-0.5 font-mono tabular-nums">{data.subject.nrp || '-'}</td>
              </tr>
              <tr>
                <td className="py-0.5 text-slate-700">Jabatan</td>
                <td className="py-0.5">:</td>
                <td className="py-0.5">{data.subject.positionLabel}</td>
              </tr>
            </tbody>
          </table>

          {/* Bagian A */}
          <h3 className="font-bold mt-2.5 mb-1" style={{ fontSize: `${ps.bodyFontSize + 1}pt` }}>
            Bagian A. Pelaksanaan Tupoksi Sesuai Jabatan (Perbup Lumajang No. 35 Tahun 2016)
          </h3>
          <table className="w-full border border-slate-800 mb-2.5" style={{ fontSize: `${tableFont}pt` }}>
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-800 px-2 py-1 text-center w-8">No</th>
                <th className="border border-slate-800 px-2 py-1 text-left">Tupoksi &amp; Rujukan</th>
                <th className="border border-slate-800 px-2 py-1 text-left">Rincian Kegiatan</th>
                <th className="border border-slate-800 px-2 py-1 text-center w-16">Jumlah</th>
                <th className="border border-slate-800 px-2 py-1 text-center w-24">Penilaian</th>
                <th className="border border-slate-800 px-2 py-1 text-left">Tanggal Laporan Sumber</th>
              </tr>
            </thead>
            <tbody>
              {data.sectionA.length === 0 ? (
                <tr>
                  <td colSpan={6} className="border border-slate-800 px-2 py-3 text-center text-slate-600">
                    Belum ada laporan Bagian A pada periode ini.
                  </td>
                </tr>
              ) : (
                data.sectionA.map((row, idx) => (
                  <tr key={row.groupKey}>
                    <td className="border border-slate-800 px-2 py-1 text-center tabular-nums">{idx + 1}</td>
                    <td className="border border-slate-800 px-2 py-1">
                      <div className="font-semibold">
                        {row.tupoksiCode ? `${row.tupoksiCode} · ` : ''}
                        {row.tupoksiTitle}
                      </div>
                      {row.legalReference && (
                        <div className="text-slate-600" style={{ fontSize: `${Math.max(6, tableFont - 1)}pt` }}>
                          {row.legalReference}
                        </div>
                      )}
                    </td>
                    <td className="border border-slate-800 px-2 py-1">{row.activityTitle}</td>
                    <td className="border border-slate-800 px-2 py-1 text-center font-semibold tabular-nums">
                      {row.totalQuantity}
                    </td>
                    <td className="border border-slate-800 px-2 py-1 text-center">
                      {row.averageLabel}
                      {row.averageScore !== null ? ` (${row.averageScore})` : ''}
                    </td>
                    <td className="border border-slate-800 px-2 py-1">
                      {row.sourceReports.map((s) => `${s.reportDate} (${s.quantity})`).join(', ')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {/* Bagian B */}
          <h3 className="font-bold mt-2.5 mb-1" style={{ fontSize: `${ps.bodyFontSize + 1}pt` }}>
            Bagian B. Tugas Lain yang Diberikan Kepala Desa
          </h3>
          <table className="w-full border border-slate-800 mb-2.5" style={{ fontSize: `${tableFont}pt` }}>
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-800 px-2 py-1 text-center w-8">No</th>
                <th className="border border-slate-800 px-2 py-1 text-left">Tugas dari Kepala Desa</th>
                <th className="border border-slate-800 px-2 py-1 text-left">Kegiatan yang Dilakukan</th>
                <th className="border border-slate-800 px-2 py-1 text-center w-16">Jumlah</th>
                <th className="border border-slate-800 px-2 py-1 text-center w-24">Penilaian</th>
                <th className="border border-slate-800 px-2 py-1 text-left">Tanggal Laporan Sumber</th>
              </tr>
            </thead>
            <tbody>
              {data.sectionB.length === 0 ? (
                <tr>
                  <td colSpan={6} className="border border-slate-800 px-2 py-3 text-center text-slate-600">
                    Belum ada laporan Bagian B pada periode ini.
                  </td>
                </tr>
              ) : (
                data.sectionB.map((row, idx) => (
                  <tr key={row.groupKey}>
                    <td className="border border-slate-800 px-2 py-1 text-center tabular-nums">{idx + 1}</td>
                    <td className="border border-slate-800 px-2 py-1 font-semibold">{row.tupoksiTitle}</td>
                    <td className="border border-slate-800 px-2 py-1">{row.activityTitle}</td>
                    <td className="border border-slate-800 px-2 py-1 text-center font-semibold tabular-nums">
                      {row.totalQuantity}
                    </td>
                    <td className="border border-slate-800 px-2 py-1 text-center">
                      {row.averageLabel}
                      {row.averageScore !== null ? ` (${row.averageScore})` : ''}
                    </td>
                    <td className="border border-slate-800 px-2 py-1">
                      {row.sourceReports.map((s) => `${s.reportDate} (${s.quantity})`).join(', ')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {/* Ringkasan Penilaian */}
          <div className="print-avoid-break border border-slate-800 p-2 mb-2.5" style={{ fontSize: `${tableFont}pt` }}>
            <div className="font-semibold">Ringkasan Penilaian Laporan</div>
            <div className="mt-1 flex flex-wrap gap-x-5 gap-y-0.5 tabular-nums">
              <span>Total Laporan: <strong>{data.ratingSummary.totalReports}</strong></span>
              <span>Sudah Dinilai: <strong>{data.ratingSummary.ratedCount}</strong></span>
              <span>Belum Dinilai: <strong>{data.ratingSummary.unratedCount}</strong></span>
              <span>
                Rata-rata Nilai:{' '}
                <strong>
                  {data.ratingSummary.averageScore !== null
                    ? `${data.ratingSummary.averageScore} (${data.ratingSummary.averageCategory})`
                    : 'Belum dinilai'}
                </strong>
              </span>
            </div>
            <p className="mt-1 text-slate-600" style={{ fontSize: `${Math.max(6, tableFont - 0.8)}pt` }}>
              {data.ratingSummary.formulaExplanation}
            </p>
          </div>

          {/* Bagian C */}
          <h3 className="font-bold mt-2.5 mb-1" style={{ fontSize: `${ps.bodyFontSize + 1}pt` }}>
            Bagian C. Rekapitulasi Kehadiran Bulanan
          </h3>
          {(() => {
            const dlCount = data.sectionC.recordedBreakdown?.dinasLuar ?? 0;
            const officeHadirCount = Math.max(0, data.sectionC.presentCount - dlCount);
            return (
              <table className="w-full border border-slate-800 mb-1.5" style={{ fontSize: `${tableFont}pt` }}>
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-800 px-2 py-1.5 text-center">Hari Kerja</th>
                    <th className="border border-slate-800 px-2 py-1.5 text-center">Hadir (Kantor)</th>
                    <th className="border border-slate-800 px-2 py-1.5 text-center">Dinas Luar (DL)</th>
                    <th className="border border-slate-800 px-2 py-1.5 text-center">Izin / Cuti</th>
                    <th className="border border-slate-800 px-2 py-1.5 text-center">Tanpa Alasan</th>
                    <th className="border border-slate-800 px-2 py-1.5 text-center">Persentase Kehadiran</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-slate-800 px-2 py-2 text-center tabular-nums">
                      {data.sectionC.workingDaysDisplay}
                    </td>
                    <td className="border border-slate-800 px-2 py-2 text-center font-semibold tabular-nums">
                      {officeHadirCount}
                    </td>
                    <td className="border border-slate-800 px-2 py-2 text-center font-semibold tabular-nums">
                      {dlCount}
                    </td>
                    <td className="border border-slate-800 px-2 py-2 text-center tabular-nums">
                      {data.sectionC.leaveCountDisplay}
                    </td>
                    <td className="border border-slate-800 px-2 py-2 text-center tabular-nums">
                      {data.sectionC.alphaCountDisplay}
                    </td>
                    <td className="border border-slate-800 px-2 py-2 text-center font-bold tabular-nums">
                      {data.sectionC.percentageDisplay}
                    </td>
                  </tr>
                </tbody>
              </table>
            );
          })()}
          <p className="text-slate-600 mb-3.5" style={{ fontSize: `${Math.max(6, tableFont - 0.8)}pt` }}>
            {data.sectionC.formulaExplanation}
          </p>

          {ps.showSignatures && (
            <div
              className="print-avoid-break mt-4 grid grid-cols-2 gap-8"
              style={{ fontSize: `${ps.signatureFontSize}pt` }}
            >
              <div className="text-center">
                <p>{kop.leftLabel}</p>
                <p className="font-semibold">{kop.leftTitle}</p>
                <div style={{ height: `${ps.signatureSpaceMm}mm` }} />
                <p className="font-bold underline">{kop.leftName}</p>
              </div>
              <div className="text-center">
                <p>
                  {kop.place}, {formatIndonesianPeriodClient(data.period)}
                </p>
                <p className="font-semibold">{data.subject.positionLabel}</p>
                <div style={{ height: `${ps.signatureSpaceMm}mm` }} />
                <p className="font-bold underline">{data.subject.fullName}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Lembar 2 (Terpisah): Lampiran Dokumentasi Foto */}
      {data.photos.length > 0 && (
        <div className="print-break-before space-y-2 print:space-y-0">
          <div className="no-print flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500 px-1 pt-2">
            <span>Lembar 2 — Lampiran Dokumentasi Foto Kegiatan (Halaman Terpisah)</span>
            <span className="font-mono font-normal">
              {paperInfo.label} · {data.photos.length} Foto
            </span>
          </div>
          <div
            className="print-container print-sheet rounded-xl border border-slate-200 bg-white text-slate-900"
            style={getPreviewPaddingStyle(ps)}
          >
            <KopSurat settings={settings} printSettings={ps} />
            <div className="text-center mb-4">
              <h2 className="font-bold uppercase" style={{ fontSize: `${ps.titleFontSize}pt` }}>
                LAMPIRAN DOKUMENTASI FOTO KEGIATAN
              </h2>
              <p className="text-slate-700" style={{ fontSize: `${Math.max(7.5, ps.bodyFontSize)}pt` }}>
                {data.subject.fullName} ({data.subject.positionLabel}) · Periode {formatIndonesianPeriodClient(data.period)}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {data.photos.map((photo) => (
                <div
                  key={photo.reportId}
                  className="print-avoid-break border border-slate-700 p-2.5 flex flex-col gap-2"
                >
                  <div className="bg-slate-50 flex items-center justify-center min-h-[190px]">
                    <AuthImage
                      mediaId={photo.photoMediaId}
                      alt={photo.title}
                      className="max-h-[220px] w-full object-contain"
                    />
                  </div>
                  <div className="leading-snug" style={{ fontSize: `${Math.max(7, ps.bodyFontSize - 0.5)}pt` }}>
                    <div className="font-semibold text-slate-900">
                      Bagian {photo.section} · {formatIndonesianDateClient(photo.reportDate)}
                    </div>
                    <div className="text-slate-800 mt-0.5">{photo.title}</div>
                    {photo.locationText && (
                      <div className="text-slate-600 mt-0.5" style={{ fontSize: `${Math.max(6.5, ps.bodyFontSize - 1)}pt` }}>
                        Lokasi: {photo.locationText}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
