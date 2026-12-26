import { useState } from 'react';
import type {
  AdminAttendanceRow,
  AppSettings,
  MonthlyEvaluationData,
  PerformanceReport,
} from '../lib/types.ts';
import {
  formatAttendanceStatusDisplay,
  formatIndonesianDateClient,
  formatIndonesianPeriodClient,
  getJakartaHolidayInfoClient,
} from '../lib/api.ts';
import { AuthImage } from './AuthImage.tsx';

export const DEFAULT_KOP_ADDRESS = 'Jl. Ampera No. 87 Dusun Gumukmas. Telp.(033).Fax.(0334).';
export const DEFAULT_KOP_EMAIL = 'pmdsupiturang@gmail.com';
export const DEFAULT_KOP_POSTAL = 'Supiturang, Pronojiwo 67374';

export function KopSurat({ settings }: { settings: AppSettings | null }) {
  const [logoFailed, setLogoFailed] = useState(false);
  const logoSrc = settings?.logoUrl || '/assets/aistudio/Lambang_Kabupaten_Lumajang_f6bc338d.png';
  const isSupiturang = !settings?.villageName || settings.villageName.toUpperCase().includes('SUPITURANG');
  const rawAddr = settings?.addressText?.trim() || '';
  const addressLine =
    isSupiturang && (!rawAddr || rawAddr.toLowerCase().startsWith('kantor pemerintah desa supiturang'))
      ? DEFAULT_KOP_ADDRESS
      : rawAddr || DEFAULT_KOP_ADDRESS;

  return (
    <div className="border-b-[3px] border-double border-black pb-1.5 mb-3.5 font-sans">
      <div className="relative w-full">
        {!logoFailed && logoSrc ? (
          <img
            src={logoSrc}
            alt="Logo Desa"
            referrerPolicy="no-referrer"
            onError={() => setLogoFailed(true)}
            className="absolute left-0 top-[2px] bottom-[1px] h-[calc(100%-3px)] w-auto max-w-[92px] object-contain object-left"
          />
        ) : null}
        <div className="w-full text-center text-black px-[58px] sm:px-[88px] print:px-[24mm]">
          <div className="text-[13.5pt] font-normal uppercase tracking-[0.02em] leading-[1.08]">
            PEMERINTAH {settings?.regencyName?.toUpperCase() || 'KABUPATEN LUMAJANG'}
          </div>
          <div className="text-[17pt] font-normal uppercase tracking-[0.02em] leading-[1.08] mt-[1px]">
            {settings?.districtName?.toUpperCase() || 'KECAMATAN PRONOJIWO'}
          </div>
          <div className="text-[20pt] font-normal uppercase tracking-[0.03em] leading-[1.05] mt-[1px]">
            {settings?.villageName?.toUpperCase() || 'DESA SUPITURANG'}
          </div>
          <div className="text-[8.5pt] text-black leading-[1.2] mt-1">
            {addressLine}
          </div>
          {isSupiturang && (
            <>
              <div className="text-[8.5pt] text-black leading-[1.2]">
                email:{' '}
                <span className="text-blue-700 underline">{DEFAULT_KOP_EMAIL}</span>
              </div>
              <div className="text-[8.5pt] text-black leading-[1.15]">{DEFAULT_KOP_POSTAL}</div>
            </>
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
}: {
  settings: AppSettings | null;
  date: string;
  rows: AdminAttendanceRow[];
}) {
  const holidayInfo = getJakartaHolidayInfoClient(date);
  return (
    <div className="print-container bg-white p-5 sm:pl-[20mm] sm:pr-[10mm] sm:py-[10mm] text-slate-900">
      <KopSurat settings={settings} />
      <div className="text-center mb-3">
        <h2 className="text-[11.5pt] font-bold uppercase">REKAPITULASI PRESENSI HARIAN PERANGKAT DESA</h2>
        <p className="text-[9.5pt] text-slate-700 mt-0.5">
          Tanggal: {formatIndonesianDateClient(date)} · Zona Waktu: Asia/Jakarta (WIB)
          {holidayInfo.isWeekend && holidayInfo.holidayLabel ? ` · ${holidayInfo.holidayLabel}` : ''}
        </p>
      </div>

      <table className="w-full border border-slate-800 text-[9pt]">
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
                <td className="border border-slate-800 px-2 py-1 font-mono text-[8.5pt] tabular-nums">{r.nrp}</td>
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

      <p className="mt-2 text-[8pt] text-slate-700">
        Keterangan Kode Status: H = Hadir · DL = Dinas Luar · S = Sakit · I = Izin · A = Alpha (Tanpa Keterangan) · C = Cuti · Sabtu &amp; Minggu = Hari Libur
      </p>

      <div className="print-avoid-break mt-6 grid grid-cols-2 gap-8 text-[9.5pt]">
        <div className="text-center">
          <p>Mengetahui,</p>
          <p className="font-semibold">{settings?.headTitle || 'KEPALA DESA SUPITURANG'}</p>
          <div className="h-16" />
          <p className="font-bold underline">{settings?.headName || 'NURUL YAKIN PRIBADI'}</p>
        </div>
        <div className="text-center">
          <p>Supiturang, {formatIndonesianDateClient(date)}</p>
          <p className="font-semibold">Admin / Sekretaris Desa</p>
          <div className="h-16" />
          <p className="font-bold underline">( ........................................ )</p>
        </div>
      </div>
    </div>
  );
}

export function SingleReportPrint({
  settings,
  report,
}: {
  settings: AppSettings | null;
  report: PerformanceReport;
}) {
  return (
    <div className="print-container bg-white p-5 sm:pl-[20mm] sm:pr-[10mm] sm:py-[10mm] text-slate-900">
      <KopSurat settings={settings} />
      <div className="text-center mb-3.5">
        <h2 className="text-[11.5pt] font-bold uppercase">LAPORAN KINERJA HARIAN PERANGKAT DESA</h2>
        <p className="text-[9.5pt] text-slate-700 mt-0.5">
          Tanggal Kegiatan: {formatIndonesianDateClient(report.reportDate)} · Bagian {report.section}
        </p>
      </div>

      <table className="w-full text-[9.5pt] mb-3.5">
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
                <td className="py-1 text-[9pt]">{report.legalReference || '-'}</td>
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

      <div className="border border-slate-800 p-3 mb-3.5 text-[9.5pt]">
        <div className="font-semibold mb-1">{report.title}</div>
        <p className="whitespace-pre-line text-slate-800 leading-relaxed">{report.details}</p>
        <div className="mt-2.5 pt-2 border-t border-slate-300 flex flex-wrap gap-x-6 gap-y-1 text-[9pt]">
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
          <div className="text-[9pt] font-semibold mb-1.5">Dokumentasi Kegiatan</div>
          <AuthImage
            mediaId={report.photoMediaId}
            alt={report.title}
            className="max-h-[290px] w-full object-contain mx-auto bg-slate-50"
          />
          <p className="mt-1.5 text-[8.5pt] text-slate-700 text-center">
            {formatIndonesianDateClient(report.reportDate)} · {report.title}
          </p>
        </div>
      )}

      <div className="border border-slate-800 p-2.5 mb-4 text-[9pt]">
        <div className="font-semibold">Penilaian Admin</div>
        <p className="mt-0.5">
          Kategori: <strong>{report.rating || 'Belum dinilai'}</strong>
        </p>
        <p className="mt-0.5 text-slate-700">
          Catatan: {report.ratingNote || '-'}
        </p>
      </div>

      <div className="print-avoid-break mt-5 grid grid-cols-2 gap-8 text-[9.5pt]">
        <div className="text-center">
          <p>Mengetahui,</p>
          <p className="font-semibold">{settings?.headTitle || 'KEPALA DESA SUPITURANG'}</p>
          <div className="h-16" />
          <p className="font-bold underline">{settings?.headName || 'NURUL YAKIN PRIBADI'}</p>
        </div>
        <div className="text-center">
          <p>Supiturang, {formatIndonesianDateClient(report.reportDate)}</p>
          <p className="font-semibold">{report.userPositionLabel}</p>
          <div className="h-16" />
          <p className="font-bold underline">{report.userName}</p>
        </div>
      </div>
    </div>
  );
}

export function MonthlyEvaluationPrint({
  settings,
  data,
}: {
  settings: AppSettings | null;
  data: MonthlyEvaluationData;
}) {
  return (
    <div className="space-y-6 print:space-y-0">
      {/* Lembar 1: Evaluasi Kinerja Bulanan */}
      <div className="space-y-2 print:space-y-0">
        <div className="no-print flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500 px-1">
          <span>Lembar 1 — Evaluasi Kinerja Bulanan</span>
          <span className="font-mono font-normal">F4 Portrait (21 × 33 cm · Margin 1/1/2/1 cm)</span>
        </div>
        <div className="print-container print-sheet rounded-xl border border-slate-200 bg-white p-5 sm:pl-[20mm] sm:pr-[10mm] sm:py-[10mm] text-slate-900">
          <KopSurat settings={settings} />
          <div className="text-center mb-3">
            <h2 className="text-[11.5pt] font-bold uppercase">
              LEMBAR EVALUASI KINERJA BULANAN PERANGKAT DESA
            </h2>
            <p className="text-[9.5pt] text-slate-700 mt-0.5">
              Periode: {formatIndonesianPeriodClient(data.period)}
            </p>
          </div>

          <table className="w-full text-[9pt] mb-3">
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
          <h3 className="text-[10pt] font-bold mt-2.5 mb-1">
            Bagian A. Pelaksanaan Tupoksi Sesuai Jabatan (Perbup Lumajang No. 35 Tahun 2016)
          </h3>
          <table className="w-full border border-slate-800 text-[8.5pt] mb-2.5">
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
                      {row.legalReference && <div className="text-[7.5pt] text-slate-600">{row.legalReference}</div>}
                    </td>
                    <td className="border border-slate-800 px-2 py-1">{row.activityTitle}</td>
                    <td className="border border-slate-800 px-2 py-1 text-center font-semibold tabular-nums">
                      {row.totalQuantity}
                    </td>
                    <td className="border border-slate-800 px-2 py-1 text-center">
                      {row.averageLabel}
                      {row.averageScore !== null ? ` (${row.averageScore})` : ''}
                    </td>
                    <td className="border border-slate-800 px-2 py-1 text-[8pt]">
                      {row.sourceReports.map((s) => `${s.reportDate} (${s.quantity})`).join(', ')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {/* Bagian B */}
          <h3 className="text-[10pt] font-bold mt-2.5 mb-1">
            Bagian B. Tugas Lain yang Diberikan Kepala Desa
          </h3>
          <table className="w-full border border-slate-800 text-[8.5pt] mb-2.5">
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
                    <td className="border border-slate-800 px-2 py-1 text-[8pt]">
                      {row.sourceReports.map((s) => `${s.reportDate} (${s.quantity})`).join(', ')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {/* Ringkasan Penilaian */}
          <div className="print-avoid-break border border-slate-800 p-2 text-[8.5pt] mb-2.5">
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
            <p className="mt-1 text-[7.8pt] text-slate-600">{data.ratingSummary.formulaExplanation}</p>
          </div>

          {/* Bagian C */}
          <h3 className="text-[10pt] font-bold mt-2.5 mb-1">Bagian C. Rekapitulasi Kehadiran Bulanan</h3>
          <table className="w-full border border-slate-800 text-[8.5pt] mb-1.5">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-800 px-2 py-1.5 text-center">Hari Kerja</th>
                <th className="border border-slate-800 px-2 py-1.5 text-center">Hadir (Presensi)</th>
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
                  {data.sectionC.presentCount}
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
          <p className="text-[7.6pt] text-slate-600 mb-3.5">{data.sectionC.formulaExplanation}</p>

          <div className="print-avoid-break mt-4 grid grid-cols-2 gap-8 text-[9.5pt]">
            <div className="text-center">
              <p>Mengetahui / Menilai,</p>
              <p className="font-semibold">{settings?.headTitle || 'KEPALA DESA SUPITURANG'}</p>
              <div className="h-16" />
              <p className="font-bold underline">{settings?.headName || 'NURUL YAKIN PRIBADI'}</p>
            </div>
            <div className="text-center">
              <p>Supiturang, {formatIndonesianPeriodClient(data.period)}</p>
              <p className="font-semibold">{data.subject.positionLabel}</p>
              <div className="h-16" />
              <p className="font-bold underline">{data.subject.fullName}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Lembar 2 (Terpisah): Lampiran Dokumentasi Foto */}
      {data.photos.length > 0 && (
        <div className="print-break-before space-y-2 print:space-y-0">
          <div className="no-print flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500 px-1 pt-2">
            <span>Lembar 2 — Lampiran Dokumentasi Foto Kegiatan (Halaman Terpisah)</span>
            <span className="font-mono font-normal">F4 Portrait · {data.photos.length} Foto</span>
          </div>
          <div className="print-container print-sheet rounded-xl border border-slate-200 bg-white p-5 sm:pl-[20mm] sm:pr-[10mm] sm:py-[10mm] text-slate-900">
            <KopSurat settings={settings} />
            <div className="text-center mb-4">
              <h2 className="text-[11.5pt] font-bold uppercase">
                LAMPIRAN DOKUMENTASI FOTO KEGIATAN
              </h2>
              <p className="text-[9.5pt] text-slate-700">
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
                  <div className="text-[8.5pt] leading-snug">
                    <div className="font-semibold text-slate-900">
                      Bagian {photo.section} · {formatIndonesianDateClient(photo.reportDate)}
                    </div>
                    <div className="text-slate-800 mt-0.5">{photo.title}</div>
                    {photo.locationText && (
                      <div className="text-[7.8pt] text-slate-600 mt-0.5">Lokasi: {photo.locationText}</div>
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
