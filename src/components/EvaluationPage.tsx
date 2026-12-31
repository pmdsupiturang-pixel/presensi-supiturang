import { useCallback, useEffect, useState } from 'react';
import { Edit3, Printer } from 'lucide-react';
import {
  apiRequest,
  formatIndonesianDateClient,
  formatIndonesianPeriodClient,
} from '../lib/api.ts';
import type { AppSettings, MonthlyEvaluationData, PrintSettings, UserProfile } from '../lib/types.ts';
import { resolvePrintSettings } from '../lib/printSettings.ts';
import { AuthImage } from './AuthImage.tsx';
import { MonthlyEvaluationPrint } from './PrintLayouts.tsx';
import { PrintExportToolbar } from './PrintExportToolbar.tsx';
import {
  exportMonthlyEvaluationPdf,
  exportMonthlyEvaluationWord,
} from '../lib/documentExport.ts';

interface EvaluationPageProps {
  user: UserProfile;
  settings: AppSettings | null;
  onSettingsUpdated?: (s: AppSettings) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function EvaluationPage({ user, settings, onSettingsUpdated, onNotify }: EvaluationPageProps) {
  const isAdmin = user.role === 'admin';
  const [draftPrintSettings, setDraftPrintSettings] = useState<PrintSettings>(() =>
    resolvePrintSettings(settings?.printSettings),
  );
  useEffect(() => {
    setDraftPrintSettings(resolvePrintSettings(settings?.printSettings));
  }, [settings?.printSettings]);
  const [period, setPeriod] = useState('');
  const [perangkatList, setPerangkatList] = useState<
    { id: number; fullName: string; positionLabel: string }[]
  >([]);
  const [selectedUserId, setSelectedUserId] = useState<number>(user.id);
  const [data, setData] = useState<MonthlyEvaluationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showPrint, setShowPrint] = useState(false);

  // Admin Part C edit modal
  const [editMetaOpen, setEditMetaOpen] = useState(false);
  const [workingDays, setWorkingDays] = useState('');
  const [leaveCount, setLeaveCount] = useState('');
  const [alphaCount, setAlphaCount] = useState('');
  const [metaNotes, setMetaNotes] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const pub = await apiRequest<{ serverDate: string }>('/api/public/settings');
        setPeriod(pub.serverDate.slice(0, 7));
        const pRes = await apiRequest<{
          perangkat: { id: number; fullName: string; positionLabel: string }[];
        }>('/api/perangkat/list');
        setPerangkatList(pRes.perangkat);
        if (isAdmin && pRes.perangkat.length > 0) {
          setSelectedUserId(pRes.perangkat[0].id);
        }
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Gagal memuat daftar perangkat.');
      }
    })();
  }, [isAdmin, onNotify]);

  const loadEvaluation = useCallback(async () => {
    if (!period || !selectedUserId) return;
    setLoading(true);
    try {
      const q = new URLSearchParams({ period, userId: String(selectedUserId) });
      const res = await apiRequest<MonthlyEvaluationData>(
        `/api/evaluations/monthly?${q.toString()}`,
      );
      setData(res);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memuat evaluasi bulanan.');
    } finally {
      setLoading(false);
    }
  }, [period, selectedUserId, onNotify]);

  useEffect(() => {
    loadEvaluation();
  }, [loadEvaluation]);

  function openEditMeta() {
    if (!data) return;
    setWorkingDays(data.sectionC.workingDays === null ? '' : String(data.sectionC.workingDays));
    setLeaveCount(data.sectionC.leaveCount === null ? '' : String(data.sectionC.leaveCount));
    setAlphaCount(data.sectionC.alphaCount === null ? '' : String(data.sectionC.alphaCount));
    setMetaNotes(data.metaNotes || '');
    setEditMetaOpen(true);
  }

  async function handleSaveMeta() {
    if (!data) return;
    setSavingMeta(true);
    try {
      await apiRequest('/api/admin/evaluations/monthly-meta', {
        method: 'PUT',
        body: JSON.stringify({
          userId: data.subject.id,
          period: data.period,
          workingDays: workingDays.trim() === '' ? null : Number(workingDays),
          leaveCount: leaveCount.trim() === '' ? null : Number(leaveCount),
          alphaCount: alphaCount.trim() === '' ? null : Number(alphaCount),
          notes: metaNotes.trim() || null,
        }),
      });
      onNotify('success', 'Rekap kehadiran Bagian C berhasil disimpan.');
      setEditMetaOpen(false);
      await loadEvaluation();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan rekap Bagian C.');
    } finally {
      setSavingMeta(false);
    }
  }

  if (showPrint && data) {
    return (
      <div>
        <PrintExportToolbar
          backLabel="Kembali ke Evaluasi"
          onBack={() => setShowPrint(false)}
          onExportPdf={() => exportMonthlyEvaluationPdf(settings, data, draftPrintSettings)}
          onExportWord={() => exportMonthlyEvaluationWord(settings, data, draftPrintSettings)}
          onNotify={onNotify}
          settings={settings}
          printSettings={draftPrintSettings}
          onPrintSettingsChange={setDraftPrintSettings}
          canSavePrintSettings={isAdmin}
          onSavePrintSettings={async (next) => {
            const res = await apiRequest<{ settings: AppSettings }>('/api/admin/print-settings', {
              method: 'PUT',
              body: JSON.stringify(next),
            });
            onSettingsUpdated?.(res.settings);
          }}
        />
        <MonthlyEvaluationPrint
          settings={settings}
          data={data}
          printSettings={draftPrintSettings}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Evaluasi Kinerja Bulanan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Rekap Bagian A (Tupoksi), Bagian B (Tugas Lain Kades), dan Bagian C (Kehadiran Bulanan).
          </p>
        </div>
        <button
          type="button"
          disabled={!data}
          onClick={() => setShowPrint(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50 whitespace-nowrap"
        >
          <Printer className="h-4 w-4" />
          Pratinjau &amp; Cetak F4
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        {isAdmin && (
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-600">Perangkat:</label>
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              {perangkatList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} — {p.positionLabel}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-600">Periode Bulan:</label>
          <input
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono tabular-nums"
          />
        </div>
      </div>

      {loading || !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Menyusun lembar evaluasi bulanan...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Identity Summary */}
          <div className="grid sm:grid-cols-4 gap-4 rounded-xl border border-slate-200 bg-white p-5 text-sm">
            <div>
              <div className="text-xs text-slate-500">Pemerintah Desa</div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {settings?.villageName || 'Desa Supiturang'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Nama Perangkat</div>
              <div className="mt-0.5 font-semibold text-slate-900">{data.subject.fullName}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Jabatan</div>
              <div className="mt-0.5 text-slate-900">{data.subject.positionLabel}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Periode Evaluasi</div>
              <div className="mt-0.5 font-semibold text-[#14532D]">
                {formatIndonesianPeriodClient(data.period)}
              </div>
            </div>
          </div>

          {/* Bagian A */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h2 className="font-display text-base font-bold text-slate-900">
                Bagian A · Tupoksi Sesuai Jabatan (Perbup Lumajang No. 35 Tahun 2016)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-semibold text-slate-600">
                    <th className="px-4 py-2.5">Tupoksi &amp; Rujukan</th>
                    <th className="px-4 py-2.5">Rincian Kegiatan</th>
                    <th className="px-4 py-2.5 text-center w-24">Total Jml</th>
                    <th className="px-4 py-2.5 text-center w-36">Penilaian</th>
                    <th className="px-4 py-2.5">Laporan Sumber</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.sectionA.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                        Belum ada laporan Bagian A pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    data.sectionA.map((row) => (
                      <tr key={row.groupKey}>
                        <td className="px-4 py-3 align-top">
                          <div className="font-semibold text-slate-900">
                            {row.tupoksiCode ? `${row.tupoksiCode} · ` : ''}
                            {row.tupoksiTitle}
                          </div>
                          {row.legalReference && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {row.legalReference}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-slate-800">{row.activityTitle}</td>
                        <td className="px-4 py-3 align-top text-center font-mono font-semibold tabular-nums">
                          {row.totalQuantity}
                        </td>
                        <td className="px-4 py-3 align-top text-center text-xs">
                          <div className="font-semibold text-slate-900">{row.averageLabel}</div>
                          <div className="text-slate-500 tabular-nums">
                            {row.averageScore !== null ? `Skor ${row.averageScore} · ` : ''}
                            {row.ratedCount}/{row.reportCount} dinilai
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top text-xs text-slate-600 space-y-1">
                          {row.sourceReports.map((s) => (
                            <div key={s.id}>
                              <span className="font-mono tabular-nums">{s.reportDate}</span> ·{' '}
                              {s.title} ({s.quantity}) —{' '}
                              <strong>{s.rating || 'Belum dinilai'}</strong>
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Bagian B */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h2 className="font-display text-base font-bold text-slate-900">
                Bagian B · Tugas Lain yang Diberikan Kepala Desa
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-semibold text-slate-600">
                    <th className="px-4 py-2.5">Tugas Kepala Desa</th>
                    <th className="px-4 py-2.5">Rincian Kegiatan</th>
                    <th className="px-4 py-2.5 text-center w-24">Total Jml</th>
                    <th className="px-4 py-2.5 text-center w-36">Penilaian</th>
                    <th className="px-4 py-2.5">Laporan Sumber</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.sectionB.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                        Belum ada laporan Bagian B pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    data.sectionB.map((row) => (
                      <tr key={row.groupKey}>
                        <td className="px-4 py-3 align-top font-semibold text-slate-900">
                          {row.tupoksiTitle}
                        </td>
                        <td className="px-4 py-3 align-top text-slate-800">{row.activityTitle}</td>
                        <td className="px-4 py-3 align-top text-center font-mono font-semibold tabular-nums">
                          {row.totalQuantity}
                        </td>
                        <td className="px-4 py-3 align-top text-center text-xs">
                          <div className="font-semibold text-slate-900">{row.averageLabel}</div>
                          <div className="text-slate-500 tabular-nums">
                            {row.averageScore !== null ? `Skor ${row.averageScore} · ` : ''}
                            {row.ratedCount}/{row.reportCount} dinilai
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top text-xs text-slate-600 space-y-1">
                          {row.sourceReports.map((s) => (
                            <div key={s.id}>
                              <span className="font-mono tabular-nums">{s.reportDate}</span> ·{' '}
                              {s.title} ({s.quantity}) —{' '}
                              <strong>{s.rating || 'Belum dinilai'}</strong>
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Rating Summary */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900">
              Ringkasan Penilaian Bulanan
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm tabular-nums">
              <div>
                <div className="text-xs text-slate-500">Total Laporan</div>
                <div className="font-mono text-xl font-bold text-slate-900">
                  {data.ratingSummary.totalReports}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Sudah Dinilai</div>
                <div className="font-mono text-xl font-bold text-emerald-800">
                  {data.ratingSummary.ratedCount}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Belum Dinilai</div>
                <div className="font-mono text-xl font-bold text-amber-800">
                  {data.ratingSummary.unratedCount}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Rata-rata Nilai</div>
                <div className="font-display text-lg font-bold text-slate-900">
                  {data.ratingSummary.averageScore !== null
                    ? `${data.ratingSummary.averageScore} (${data.ratingSummary.averageCategory})`
                    : 'Belum dinilai'}
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
              {data.ratingSummary.formulaExplanation}
            </p>
          </section>

          {/* Bagian C */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">
                Bagian C · Rekapitulasi Kehadiran Bulanan
              </h2>
              {isAdmin && (
                <button
                  type="button"
                  onClick={openEditMeta}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Isi / Koreksi Rekap
                </button>
              )}
            </div>

            {(() => {
              const dlCount = data.sectionC.recordedBreakdown?.dinasLuar ?? 0;
              const officeHadirCount = Math.max(0, data.sectionC.presentCount - dlCount);
              return (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-sm">
                    <div>
                      <div className="text-xs text-slate-500">Hari Kerja</div>
                      <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900">
                        {data.sectionC.workingDaysDisplay}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Hadir (Kantor)</div>
                      <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-800">
                        {officeHadirCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Dinas Luar (DL)</div>
                      <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-sky-800">
                        {dlCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Izin / Cuti</div>
                      <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900">
                        {data.sectionC.leaveCountDisplay}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Tanpa Alasan</div>
                      <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900">
                        {data.sectionC.alphaCountDisplay}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Persentase Kehadiran</div>
                      <div className="mt-0.5 font-display text-base font-bold tabular-nums text-[#14532D]">
                        {data.sectionC.percentageDisplay}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 border-t border-slate-100 pt-3">
                    Rincian catatan presensi: <strong>Hadir {officeHadirCount}</strong> ·{' '}
                    <strong className="text-sky-800">Dinas Luar (DL) {dlCount}</strong> (Total
                    Hadir &amp; DL: <strong>{data.sectionC.presentCount}</strong>) · Sakit{' '}
                    {data.sectionC.recordedBreakdown.sakit} · Izin{' '}
                    {data.sectionC.recordedBreakdown.izin} · Cuti{' '}
                    {data.sectionC.recordedBreakdown.cuti} · Alpha{' '}
                    {data.sectionC.recordedBreakdown.alpha}
                  </p>
                </>
              );
            })()}

            <p className="text-xs text-slate-500 leading-relaxed">
              {data.sectionC.formulaExplanation}
            </p>
            {data.metaNotes && (
              <p className="text-xs text-slate-700">
                <strong>Catatan Admin:</strong> {data.metaNotes}
              </p>
            )}
          </section>

          {/* Documentation Gallery Preview */}
          {data.photos.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                Dokumentasi Foto ({data.photos.length})
              </h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.photos.map((p) => (
                  <div key={p.reportId} className="rounded-lg border border-slate-200 p-2.5 space-y-2">
                    <AuthImage
                      mediaId={p.photoMediaId}
                      alt={p.title}
                      className="h-44 w-full object-contain bg-slate-50 rounded"
                    />
                    <div className="text-xs leading-snug">
                      <div className="font-semibold text-slate-800">
                        Bagian {p.section} · {formatIndonesianDateClient(p.reportDate)}
                      </div>
                      <div className="text-slate-600 mt-0.5">{p.title}</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Admin Part C Modal */}
      {editMetaOpen && data && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Koreksi Rekap Kehadiran (Bagian C)
            </h3>
            <p className="text-xs text-slate-600">
              {data.subject.fullName} · {formatIndonesianPeriodClient(data.period)}. Kosongkan kolom
              jika data belum diisi (tidak disamakan dengan angka nol).
            </p>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Hari Kerja</label>
                <input
                  type="number"
                  min={0}
                  max={31}
                  value={workingDays}
                  onChange={(e) => setWorkingDays(e.target.value)}
                  placeholder="Belum"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Izin/Cuti</label>
                <input
                  type="number"
                  min={0}
                  max={31}
                  value={leaveCount}
                  onChange={(e) => setLeaveCount(e.target.value)}
                  placeholder="Belum"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tanpa Alasan</label>
                <input
                  type="number"
                  min={0}
                  max={31}
                  value={alphaCount}
                  onChange={(e) => setAlphaCount(e.target.value)}
                  placeholder="Belum"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan</label>
              <textarea
                rows={2}
                value={metaNotes}
                onChange={(e) => setMetaNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditMetaOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingMeta}
                onClick={handleSaveMeta}
                className="rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
              >
                {savingMeta ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
