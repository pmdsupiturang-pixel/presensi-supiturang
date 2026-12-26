import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  MapPin,
  Printer,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  apiRequest,
  formatIndonesianDateClient,
  stampImageFileWithMetadata,
} from '../lib/api.ts';
import type {
  AppSettings,
  JobPosition,
  PerformanceReport,
  RatingCategory,
  TupoksiItem,
  UserProfile,
} from '../lib/types.ts';
import { AuthImage } from './AuthImage.tsx';
import { ConfirmModal } from './ConfirmModal.tsx';
import { SingleReportPrint } from './PrintLayouts.tsx';
import { PrintExportToolbar } from './PrintExportToolbar.tsx';
import {
  exportSingleReportPdf,
  exportSingleReportWord,
} from '../lib/documentExport.ts';
import type { PrintSettings } from '../lib/types.ts';
import { resolvePrintSettings } from '../lib/printSettings.ts';

const RATING_OPTIONS: RatingCategory[] = ['Sangat Baik', 'Baik', 'Cukup', 'Kurang'];

interface ReportsPageProps {
  user: UserProfile;
  settings: AppSettings | null;
  onSettingsUpdated?: (s: AppSettings) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function ReportsPage({ user, settings, onSettingsUpdated, onNotify }: ReportsPageProps) {
  const isAdmin = user.role === 'admin';
  const [draftPrintSettings, setDraftPrintSettings] = useState<PrintSettings>(() =>
    resolvePrintSettings(settings?.printSettings),
  );
  useEffect(() => {
    setDraftPrintSettings(resolvePrintSettings(settings?.printSettings));
  }, [settings?.printSettings]);
  const [tupoksiList, setTupoksiList] = useState<TupoksiItem[]>([]);
  const [userPosition, setUserPosition] = useState<JobPosition | null>(null);
  const [hasMappedCatalog, setHasMappedCatalog] = useState(true);
  const [reports, setReports] = useState<PerformanceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [periodFilter, setPeriodFilter] = useState('');
  const [perangkatList, setPerangkatList] = useState<{ id: number; fullName: string; positionLabel: string }[]>([]);
  const [userFilter, setUserFilter] = useState('');

  // Create form state
  const [section, setSection] = useState<'A' | 'B'>('A');
  const [reportDate, setReportDate] = useState('');
  const [selectedTupoksiId, setSelectedTupoksiId] = useState<number | ''>('');
  const [selectedActivityId, setSelectedActivityId] = useState<number | ''>('');
  const [assignmentSource, setAssignmentSource] = useState('');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [locationText, setLocationText] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Admin rating modal
  const [ratingTarget, setRatingTarget] = useState<PerformanceReport | null>(null);
  const [ratingValue, setRatingValue] = useState<RatingCategory>('Baik');
  const [ratingNote, setRatingNote] = useState('');
  const [savingRating, setSavingRating] = useState(false);

  // Delete confirmation & Print preview
  const [deleteTarget, setDeleteTarget] = useState<PerformanceReport | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [printReport, setPrintReport] = useState<PerformanceReport | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pubRes, catRes] = await Promise.all([
        apiRequest<{ serverDate: string }>('/api/public/settings'),
        apiRequest<{
          userPosition: JobPosition | null;
          tupoksi: TupoksiItem[];
          hasMappedCatalog: boolean;
        }>('/api/catalog'),
      ]);
      const defaultDate = pubRes.serverDate;
      setReportDate((prev) => prev || defaultDate);
      const activePeriod = periodFilter || defaultDate.slice(0, 7);
      if (!periodFilter) setPeriodFilter(activePeriod);

      setUserPosition(catRes.userPosition);
      setTupoksiList(catRes.tupoksi);
      setHasMappedCatalog(catRes.hasMappedCatalog);
      if (!catRes.hasMappedCatalog) {
        setSection('B');
      }

      if (isAdmin) {
        const pRes = await apiRequest<{ perangkat: { id: number; fullName: string; positionLabel: string }[] }>(
          '/api/perangkat/list',
        );
        setPerangkatList(pRes.perangkat);
      }

      const q = new URLSearchParams();
      if (activePeriod) q.set('period', activePeriod);
      if (isAdmin && userFilter) q.set('userId', userFilter);
      const repRes = await apiRequest<{ reports: PerformanceReport[] }>(`/api/reports?${q.toString()}`);
      setReports(repRes.reports);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memuat laporan kinerja.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, periodFilter, userFilter, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Filter Tupoksi strictly for the logged-in user's positionKey
  const myTupoksi = tupoksiList.filter((t) => t.positionKey === user.positionKey);
  const selectedTupoksi = myTupoksi.find((t) => t.id === selectedTupoksiId) ?? null;
  const availableActivities = selectedTupoksi?.activities ?? [];

  function handleGetLocation() {
    if (!navigator.geolocation) {
      onNotify('error', 'Browser tidak mendukung GPS.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        if (!locationText) {
          setLocationText(`${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`);
        }
        onNotify('success', 'Koordinat lokasi kegiatan berhasil diambil.');
      },
      () => {
        onNotify('error', 'Izin lokasi ditolak atau GPS belum aktif.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const wibStamp = new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
        .format(new Date())
        .replaceAll('.', ':');

      const stamped = await stampImageFileWithMetadata(file, [
        `${user.fullName} · ${user.positionLabel}`,
        `Dokumentasi ${reportDate} · ${wibStamp} WIB`,
        coords
          ? `GPS: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`
          : locationText
            ? `Lokasi: ${locationText}`
            : 'Desa Supiturang, Kec. Pronojiwo, Kab. Lumajang',
      ]);
      setPhotoDataUrl(stamped);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memproses foto.');
    }
  }

  async function handleSubmitReport(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          section,
          reportDate,
          tupoksiId: section === 'A' ? (selectedTupoksiId || null) : null,
          activityId: section === 'A' ? (selectedActivityId || null) : null,
          assignmentSource: section === 'B' ? assignmentSource.trim() : null,
          title: title.trim(),
          details: details.trim(),
          quantity: Number(quantity) || 1,
          locationText: locationText.trim() || null,
          lat: coords?.lat ?? null,
          lng: coords?.lng ?? null,
          photoDataUrl,
        }),
      });
      onNotify('success', 'Laporan kinerja harian berhasil disimpan.');
      setTitle('');
      setDetails('');
      setQuantity(1);
      setAssignmentSource('');
      setPhotoDataUrl(null);
      setSelectedActivityId('');
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan laporan.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveRating() {
    if (!ratingTarget) return;
    setSavingRating(true);
    try {
      await apiRequest(`/api/admin/reports/${ratingTarget.id}/rating`, {
        method: 'PUT',
        body: JSON.stringify({ rating: ratingValue, ratingNote }),
      });
      onNotify('success', `Penilaian ${ratingValue} berhasil dicatat.`);
      setRatingTarget(null);
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan penilaian.');
    } finally {
      setSavingRating(false);
    }
  }

  async function handleDeleteReport() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/reports/${deleteTarget.id}`, { method: 'DELETE' });
      onNotify('success', 'Laporan berhasil dihapus.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menghapus laporan.');
    } finally {
      setDeleting(false);
    }
  }

  if (printReport) {
    return (
      <div>
        <PrintExportToolbar
          backLabel="Kembali ke Daftar Laporan"
          onBack={() => setPrintReport(null)}
          onExportPdf={() => exportSingleReportPdf(settings, printReport, draftPrintSettings)}
          onExportWord={() => exportSingleReportWord(settings, printReport, draftPrintSettings)}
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
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden print:border-0 print:rounded-none print:overflow-visible">
          <SingleReportPrint
            settings={settings}
            report={printReport}
            printSettings={draftPrintSettings}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-slate-200">
        <h1 className="font-display text-2xl font-bold text-slate-900">
          {isAdmin ? 'Pemeriksaan & Penilaian Laporan Harian' : 'Laporan Kinerja Harian'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Bagian A mengikuti katalog jabatan merujuk Perbup Lumajang Nomor 35 Tahun 2016 · Bagian B
          untuk tugas lain dari Kepala Desa.
        </p>
      </div>

      {/* Create report form (shown for perangkat, and available for admin if needed) */}
      {!isAdmin && (
        <form
          onSubmit={handleSubmitReport}
          className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-slate-900">
              Catat Laporan Baru
            </h2>
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setSection('A')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  section === 'A'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Bagian A · Tupoksi
              </button>
              <button
                type="button"
                onClick={() => setSection('B')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  section === 'B'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Bagian B · Tugas Lain Kades
              </button>
            </div>
          </div>

          {section === 'A' && (!hasMappedCatalog || myTupoksi.length === 0) && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 flex gap-3 leading-relaxed">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-700" />
              <div>
                <div className="font-semibold">
                  Jabatan “{user.positionLabel}” belum memiliki katalog Tupoksi yang cocok.
                </div>
                <p className="mt-1 text-xs text-amber-900">
                  Sesuai Perbup Lumajang Nomor 35 Tahun 2016, silakan minta Admin memperbaiki
                  pemetaan jabatan akun Anda atau menambahkan Tupoksi pada Editor Katalog. Sementara
                  itu, Anda dapat melaporkan tugas khusus melalui <strong>Bagian B</strong>.
                </p>
              </div>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal Kegiatan
              </label>
              <input
                type="date"
                required
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jumlah Kegiatan
              </label>
              <input
                type="number"
                required
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          {section === 'A' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pilih Tupoksi Jabatan ({userPosition?.label || user.positionLabel})
                </label>
                <select
                  required={myTupoksi.length > 0}
                  disabled={myTupoksi.length === 0}
                  value={selectedTupoksiId}
                  onChange={(e) => {
                    const nextId = e.target.value ? Number(e.target.value) : '';
                    setSelectedTupoksiId(nextId);
                    setSelectedActivityId('');
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                >
                  <option value="">-- Pilih Tupoksi sesuai jabatan --</option>
                  {myTupoksi.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} · {t.title}
                    </option>
                  ))}
                </select>
                {selectedTupoksi && (
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                    <strong>Rujukan:</strong> {selectedTupoksi.legalReference} · Status:{' '}
                    <span
                      className={
                        selectedTupoksi.verificationStatus === 'terverifikasi'
                          ? 'text-emerald-800 font-semibold'
                          : 'text-amber-800 font-semibold'
                      }
                    >
                      {selectedTupoksi.verificationStatus === 'terverifikasi'
                        ? 'Terverifikasi Admin'
                        : 'Ringkasan Awal — Mohon Verifikasi Admin'}
                    </span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pilih Rincian Kegiatan Terkait
                </label>
                <select
                  required={myTupoksi.length > 0}
                  disabled={!selectedTupoksi}
                  value={selectedActivityId}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : '';
                    setSelectedActivityId(id);
                    const found = availableActivities.find((a) => a.id === id);
                    if (found && !title) {
                      setTitle(found.title);
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                >
                  <option value="">-- Pilih rincian kegiatan --</option>
                  {availableActivities.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} ({a.defaultUnit})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tugas Lain yang Diberikan Kepala Desa
              </label>
              <input
                type="text"
                required
                value={assignmentSource}
                onChange={(e) => setAssignmentSource(e.target.value)}
                placeholder="Contoh: Instruksi Kepala Desa membantu posko kesiapsiagaan Semeru"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Judul / Ringkasan Capaian
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ringkasan singkat kegiatan yang diselesaikan"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Rincian Kegiatan yang Dilakukan
            </label>
            <textarea
              rows={3}
              required
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Jelaskan tahapan, pihak terlibat, dan hasil kegiatan..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4 items-start">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lokasi Kegiatan
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={locationText}
                  onChange={(e) => setLocationText(e.target.value)}
                  placeholder="Contoh: Balai Desa / Dusun Sumbersari"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={handleGetLocation}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <MapPin className="h-4 w-4" />
                  GPS
                </button>
              </div>
              {coords && (
                <p className="mt-1 text-[11px] font-mono tabular-nums text-emerald-800">
                  Koordinat: {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Foto Dokumentasi (otomatis ber-timestamp)
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                <Upload className="h-4 w-4" />
                <span>{photoDataUrl ? 'Ganti Foto' : 'Pilih / Ambil Foto'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
              {photoDataUrl && (
                <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <img
                    src={photoDataUrl}
                    alt="Pratinjau dokumentasi"
                    className="max-h-40 w-full object-contain mx-auto"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              type="submit"
              disabled={submitting || (section === 'A' && myTupoksi.length === 0)}
              className="rounded-lg bg-[#14532D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
            >
              {submitting ? 'Menyimpan...' : 'Kirim Laporan Harian'}
            </button>
          </div>
        </form>
      )}

      {/* Filter & Report List */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-display text-base font-bold text-slate-900">
            {isAdmin ? 'Seluruh Laporan Perangkat' : 'Riwayat Laporan Saya'}
          </h2>
          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <select
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="">Semua Perangkat</option>
                {perangkatList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.positionLabel})
                  </option>
                ))}
              </select>
            )}
            <input
              type="month"
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
            />
          </div>
        </div>

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Memuat laporan kinerja...
          </div>
        ) : reports.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Belum ada laporan kinerja pada periode ini.
          </div>
        ) : (
          <div className="space-y-3">
            {reports.map((rep) => (
              <article
                key={rep.id}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-semibold text-slate-800">
                        Bagian {rep.section}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatIndonesianDateClient(rep.reportDate)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {rep.userName} ({rep.userPositionLabel})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Jumlah: {rep.quantity}</span>
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {rep.title}
                    </h3>
                    {rep.section === 'A' ? (
                      <p className="text-xs text-slate-600">
                        {rep.tupoksiCode ? `${rep.tupoksiCode} · ` : ''}
                        {rep.tupoksiTitle || '-'} — {rep.activityTitle || '-'}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-600">
                        Tugas Kepala Desa: {rep.assignmentSource || '-'}
                      </p>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[11px] text-slate-500">Penilaian Admin</div>
                    <div
                      className={`text-sm font-bold ${
                        rep.rating === 'Sangat Baik' || rep.rating === 'Baik'
                          ? 'text-emerald-800'
                          : rep.rating === 'Cukup'
                            ? 'text-amber-800'
                            : rep.rating === 'Kurang'
                              ? 'text-red-700'
                              : 'text-slate-500'
                      }`}
                    >
                      {rep.rating || 'Belum dinilai'}
                    </div>
                  </div>
                </div>

                <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                  {rep.details}
                </p>

                {rep.photoMediaId && (
                  <div className="max-w-sm rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <AuthImage
                      mediaId={rep.photoMediaId}
                      alt={rep.title}
                      className="max-h-52 w-full object-contain mx-auto"
                    />
                  </div>
                )}

                {(rep.locationText || rep.ratingNote) && (
                  <div className="text-xs text-slate-600 space-y-1 border-t border-slate-100 pt-2.5">
                    {rep.locationText && <div>Lokasi: {rep.locationText}</div>}
                    {rep.ratingNote && (
                      <div>
                        <strong>Catatan Penilaian:</strong> {rep.ratingNote}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setPrintReport(rep)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Cetak F4
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setRatingTarget(rep);
                        setRatingValue(rep.rating ?? 'Baik');
                        setRatingNote(rep.ratingNote ?? '');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#166534]"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      {rep.rating ? 'Ubah Nilai' : 'Beri Nilai'}
                    </button>
                  )}
                  {(isAdmin || rep.userId === user.id) && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(rep)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Admin Rating Modal */}
      {ratingTarget && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Penilaian Laporan Kinerja
            </h3>
            <p className="text-xs text-slate-600">
              {ratingTarget.userName} · {ratingTarget.title} ({ratingTarget.reportDate})
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Pilih Kategori Penilaian (manual oleh Admin)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {RATING_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setRatingValue(opt)}
                    className={`rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
                      ratingValue === opt
                        ? 'border-[#14532D] bg-[#14532D] text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Catatan Penilaian (audit)
              </label>
              <textarea
                rows={3}
                value={ratingNote}
                onChange={(e) => setRatingNote(e.target.value)}
                placeholder="Tuliskan catatan pertimbangan penilaian..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRatingTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingRating}
                onClick={handleSaveRating}
                className="rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
              >
                {savingRating ? 'Menyimpan...' : 'Simpan Penilaian'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Laporan Kinerja?"
        description={`Laporan "${deleteTarget?.title || ''}" akan dihapus secara permanen dari server.`}
        confirmLabel="Ya, Hapus"
        danger
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteReport}
      />
    </div>
  );
}
