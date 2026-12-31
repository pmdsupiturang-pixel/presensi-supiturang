import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  MapPin,
  Printer,
  RefreshCw,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Briefcase,
  CalendarOff,
  Clock,
  Upload,
} from 'lucide-react';
import {
  apiRequest,
  checkAttendanceTimeWindowClient,
  DEFAULT_ATTENDANCE_SCHEDULE_CLIENT,
  formatAttendanceStatusDisplay,
  formatIndonesianDateClient,
  getJakartaHolidayInfoClient,
  getSessionToken,
  normalizeScheduleClient,
  stampImageFileWithMetadata,
  summarizeDailyAttendanceRows,
} from '../lib/api.ts';
import type {
  AdminAttendanceRow,
  AppSettings,
  AttendanceSchedule,
  AttendanceStatus,
  PersonalAttendanceRecord,
  PrintSettings,
  UserProfile,
} from '../lib/types.ts';
import { resolvePrintSettings } from '../lib/printSettings.ts';
import { AuthImage } from './AuthImage.tsx';
import { DailyAttendancePrint } from './PrintLayouts.tsx';
import { PrintExportToolbar } from './PrintExportToolbar.tsx';
import {
  exportDailyAttendancePdf,
  exportDailyAttendanceWord,
} from '../lib/documentExport.ts';

interface AttendancePageProps {
  user: UserProfile;
  settings: AppSettings | null;
  onSettingsUpdated?: (s: AppSettings) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const STATUS_OPTIONS: { code: AttendanceStatus; label: string }[] = [
  { code: 'H', label: 'H — Hadir' },
  { code: 'DL', label: 'DL — Dinas Luar' },
  { code: 'S', label: 'S — Sakit' },
  { code: 'I', label: 'I — Izin' },
  { code: 'A', label: 'A — Alpha' },
  { code: 'C', label: 'C — Cuti' },
];

export function AttendancePage({ user, settings, onSettingsUpdated, onNotify }: AttendancePageProps) {
  const isAdmin = user.role === 'admin';
  const [draftPrintSettings, setDraftPrintSettings] = useState<PrintSettings>(() =>
    resolvePrintSettings(settings?.printSettings),
  );
  useEffect(() => {
    setDraftPrintSettings(resolvePrintSettings(settings?.printSettings));
  }, [settings?.printSettings]);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowWib, setNowWib] = useState('');
  const [todayDate, setTodayDate] = useState('');
  const [todayRecord, setTodayRecord] = useState<PersonalAttendanceRecord | null>(null);
  const [personalHistory, setPersonalHistory] = useState<PersonalAttendanceRecord[]>([]);
  const [periodFilter, setPeriodFilter] = useState('');

  // Camera & GPS state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'active' | 'denied' | 'error'>('idle');
  const [cameraMsg, setCameraMsg] = useState('Kamera belum diaktifkan.');
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);

  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'ready' | 'denied' | 'error'>('idle');
  const [gpsMsg, setGpsMsg] = useState('Lokasi perangkat belum diambil.');
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Weekend & Dinas Luar (DL) state
  const [todayIsWeekend, setTodayIsWeekend] = useState(false);
  const [todayHolidayLabel, setTodayHolidayLabel] = useState<string | null>(null);
  const [schedule, setSchedule] = useState<AttendanceSchedule>(() =>
    normalizeScheduleClient(settings ?? DEFAULT_ATTENDANCE_SCHEDULE_CLIENT),
  );
  const [entryMode, setEntryMode] = useState<'kantor' | 'dinas_luar'>('kantor');
  const [dlNotes, setDlNotes] = useState('');
  const [dlPhoto, setDlPhoto] = useState<string | null>(null);
  const [submittingDl, setSubmittingDl] = useState(false);

  useEffect(() => {
    if (settings) {
      setSchedule(normalizeScheduleClient(settings));
    }
  }, [settings]);

  // Admin daily recap state
  const [adminDate, setAdminDate] = useState('');
  const [adminRows, setAdminRows] = useState<AdminAttendanceRow[]>([]);
  const [adminIsWeekend, setAdminIsWeekend] = useState(false);
  const [adminHolidayLabel, setAdminHolidayLabel] = useState<string | null>(null);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [editingRow, setEditingRow] = useState<AdminAttendanceRow | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus | ''>('H');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [photoModal, setPhotoModal] = useState<{ title: string; mediaId: string } | null>(null);

  // Stop camera stream on unmount
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  // Live WIB clock synced to server time offset
  useEffect(() => {
    const updateClock = () => {
      const serverTime = new Date(Date.now() + serverOffsetMs);
      setNowWib(
        new Intl.DateTimeFormat('id-ID', {
          timeZone: 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
          .format(serverTime)
          .replaceAll('.', ':'),
      );
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, [serverOffsetMs]);

  const loadTodayAndHistory = useCallback(async () => {
    try {
      const todayRes = await apiRequest<{
        workDate: string;
        serverNow: string;
        isWeekend?: boolean;
        holidayLabel?: string | null;
        schedule?: AttendanceSchedule;
        record: PersonalAttendanceRecord | null;
      }>('/api/attendance/today');
      setTodayDate(todayRes.workDate);
      const clientHoliday = getJakartaHolidayInfoClient(todayRes.workDate);
      setTodayIsWeekend(Boolean(todayRes.isWeekend ?? clientHoliday.isWeekend));
      setTodayHolidayLabel(todayRes.holidayLabel ?? clientHoliday.holidayLabel);
      if (todayRes.schedule) {
        setSchedule(normalizeScheduleClient(todayRes.schedule));
      }
      setServerOffsetMs(new Date(todayRes.serverNow).getTime() - Date.now());
      setTodayRecord(todayRes.record);
      const currentPeriod = periodFilter || todayRes.workDate.slice(0, 7);
      if (!periodFilter) setPeriodFilter(currentPeriod);
      if (!adminDate) setAdminDate(todayRes.workDate);

      if (!isAdmin) {
        const histRes = await apiRequest<{ records: PersonalAttendanceRecord[] }>(
          `/api/attendance?period=${encodeURIComponent(currentPeriod)}`,
        );
        setPersonalHistory(histRes.records);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memuat presensi.');
    }
  }, [isAdmin, periodFilter, adminDate, onNotify]);

  const loadAdminRecap = useCallback(
    async (targetDate: string) => {
      if (!isAdmin || !targetDate) return;
      setLoadingAdmin(true);
      try {
        const res = await apiRequest<{
          date: string;
          isWeekend?: boolean;
          holidayLabel?: string | null;
          rows: AdminAttendanceRow[];
        }>(`/api/attendance?date=${encodeURIComponent(targetDate)}`);
        const clientHoliday = getJakartaHolidayInfoClient(targetDate);
        setAdminIsWeekend(Boolean(res.isWeekend ?? clientHoliday.isWeekend));
        setAdminHolidayLabel(res.holidayLabel ?? clientHoliday.holidayLabel);
        setAdminRows(res.rows);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Gagal memuat rekap harian.');
      } finally {
        setLoadingAdmin(false);
      }
    },
    [isAdmin, onNotify],
  );

  useEffect(() => {
    loadTodayAndHistory();
  }, [loadTodayAndHistory]);

  useEffect(() => {
    if (isAdmin && adminDate) {
      loadAdminRecap(adminDate);
    }
  }, [isAdmin, adminDate, loadAdminRecap]);

  async function startCamera() {
    setCapturedPhoto(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraStatus('error');
      setCameraMsg('Browser ini tidak mendukung akses kamera langsung. Gunakan Chrome/Safari modern.');
      return;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraStatus('active');
      setCameraMsg('Kamera aktif. Posisikan wajah jelas lalu tekan Ambil Selfie.');
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraStatus('denied');
        setCameraMsg(
          'Izin kamera ditolak oleh browser/perangkat. Buka pengaturan ikon gembok di bilah alamat, izinkan Kamera, lalu coba lagi.',
        );
      } else {
        setCameraStatus('error');
        setCameraMsg('Kamera tidak dapat diakses. Pastikan tidak sedang dipakai aplikasi lain.');
      }
    }
  }

  function requestGps() {
    if (!navigator.geolocation) {
      setGpsStatus('error');
      setGpsMsg('Perangkat ini tidak mendukung layanan lokasi GPS.');
      return;
    }
    setGpsStatus('loading');
    setGpsMsg('Mengambil koordinat lokasi perangkat...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
        setGpsStatus('ready');
        setGpsMsg(
          `Lokasi berhasil diambil (akurasi ±${Math.round(pos.coords.accuracy)} m).`,
        );
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus('denied');
          setGpsMsg(
            'Izin lokasi ditolak. Aktifkan izin Lokasi pada pengaturan situs browser dan pastikan GPS perangkat menyala.',
          );
        } else {
          setGpsStatus('error');
          setGpsMsg('Sinyal lokasi tidak tersedia atau waktu habis. Coba ulangi di area terbuka.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  function captureSelfie(actionLabel: 'MASUK' | 'PULANG') {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) {
      onNotify('error', 'Video kamera belum siap. Silakan aktifkan kamera terlebih dahulu.');
      return;
    }
    const maxW = 960;
    const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Draw video frame
    ctx.drawImage(video, 0, 0, width, height);

    // Draw timestamp & GPS watermark overlay
    const serverTime = new Date(Date.now() + serverOffsetMs);
    const wibStr = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
      .format(serverTime)
      .replaceAll('.', ':');

    const lines = [
      `PRESENSI ${actionLabel} · ${user.fullName} (${user.positionLabel})`,
      `Waktu Server (WIB): ${wibStr} · Desa Supiturang`,
      coords
        ? `GPS: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)} (±${Math.round(coords.accuracy)} m)`
        : 'GPS: Koordinat belum tersedia',
    ];

    const fontSize = Math.max(13, Math.round(width * 0.024));
    const pad = Math.round(fontSize * 0.8);
    const lineH = Math.round(fontSize * 1.45);
    const boxH = lines.length * lineH + pad * 1.4;
    const grad = ctx.createLinearGradient(0, height - boxH - 16, 0, height);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
    grad.addColorStop(0.25, 'rgba(15, 23, 42, 0.78)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.92)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, height - boxH - 16, width, boxH + 16);

    ctx.font = `600 ${fontSize}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'top';
    lines.forEach((line, i) => {
      ctx.fillText(line, pad, height - boxH + pad * 0.65 + i * lineH);
    });

    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    setCapturedPhoto(dataUrl);
    stopCamera();
    setCameraStatus('idle');
    setCameraMsg('Selfie ber-timestamp berhasil diambil dan siap dikirim.');
  }

  async function submitAttendance(type: 'check-in' | 'check-out') {
    if (!capturedPhoto) {
      onNotify('error', 'Ambil foto selfie dengan timestamp terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string; record: PersonalAttendanceRecord }>(
        `/api/attendance/${type}`,
        {
          method: 'POST',
          body: JSON.stringify({
            photoDataUrl: capturedPhoto,
            lat: coords?.lat ?? null,
            lng: coords?.lng ?? null,
            accuracy: coords?.accuracy ?? null,
          }),
        },
      );
      setTodayRecord(res.record);
      setCapturedPhoto(null);
      onNotify('success', res.message);
      if (!isAdmin) {
        await loadTodayAndHistory();
      } else {
        await loadAdminRecap(adminDate);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan presensi.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDlPhotoUpload(file: File | undefined) {
    if (!file) return;
    try {
      const serverTime = new Date(Date.now() + serverOffsetMs);
      const wibStamp = new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
        .format(serverTime)
        .replaceAll('.', ':');
      const stamped = await stampImageFileWithMetadata(file, [
        `DINAS LUAR (DL) · ${user.fullName} (${user.positionLabel})`,
        `Waktu (WIB): ${wibStamp} · Desa Supiturang`,
        coords
          ? `GPS: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`
          : 'GPS: Koordinat belum diambil',
      ]);
      setDlPhoto(stamped);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memproses foto bukti Dinas Luar.');
    }
  }

  async function submitDinasLuar() {
    if (dlNotes.trim().length < 5) {
      onNotify('error', 'Tuliskan keterangan / tujuan Dinas Luar minimal 5 karakter.');
      return;
    }
    setSubmittingDl(true);
    try {
      const res = await apiRequest<{ message: string; record: PersonalAttendanceRecord }>(
        '/api/attendance/dinas-luar',
        {
          method: 'POST',
          body: JSON.stringify({
            notes: dlNotes.trim(),
            photoDataUrl: dlPhoto,
            lat: coords?.lat ?? null,
            lng: coords?.lng ?? null,
            accuracy: coords?.accuracy ?? null,
          }),
        },
      );
      setTodayRecord(res.record);
      setDlNotes('');
      setDlPhoto(null);
      onNotify('success', res.message);
      await loadTodayAndHistory();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mencatat Dinas Luar.');
    } finally {
      setSubmittingDl(false);
    }
  }

  async function handleSaveAdminEdit() {
    if (!editingRow) return;
    setSavingEdit(true);
    try {
      await apiRequest(`/api/admin/attendance/${editingRow.userId}/${editingRow.workDate}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: editStatus === '' ? null : editStatus,
          notes: editNotes.trim() || null,
        }),
      });
      onNotify('success', `Status presensi ${editingRow.fullName} berhasil diperbarui.`);
      setEditingRow(null);
      await loadAdminRecap(adminDate);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan perubahan status.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleExportCsv() {
    try {
      const token = getSessionToken();
      const response = await fetch(`/api/attendance/export.csv?date=${encodeURIComponent(adminDate)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) throw new Error('Gagal mengekspor CSV.');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rekap-presensi-supiturang-${adminDate}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('success', 'Rekap harian CSV berhasil diunduh.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengunduh CSV.');
    }
  }

  // Print preview mode for Admin
  if (showPrintPreview && isAdmin) {
    return (
      <div>
        <PrintExportToolbar
          backLabel="Kembali ke Rekap"
          onBack={() => setShowPrintPreview(false)}
          onExportPdf={() =>
            exportDailyAttendancePdf(settings, adminDate, adminRows, draftPrintSettings)
          }
          onExportWord={() =>
            exportDailyAttendanceWord(settings, adminDate, adminRows, draftPrintSettings)
          }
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
          <DailyAttendancePrint
            settings={settings}
            date={adminDate}
            rows={adminRows}
            printSettings={draftPrintSettings}
          />
        </div>
      </div>
    );
  }

  const isDinasLuarToday = todayRecord?.status === 'DL';
  const canCheckIn = !todayRecord?.checkInAt && !isDinasLuarToday;
  const canCheckOut = Boolean(todayRecord?.checkInAt && !todayRecord?.checkOutAt);
  const nextActionLabel: 'MASUK' | 'PULANG' = canCheckIn ? 'MASUK' : 'PULANG';

  const syncedNow = new Date(Date.now() + serverOffsetMs);
  const checkInWindow = checkAttendanceTimeWindowClient(syncedNow, 'check_in', schedule);
  const checkOutWindow = checkAttendanceTimeWindowClient(syncedNow, 'check_out', schedule);
  const activeWindow = canCheckIn ? checkInWindow : checkOutWindow;
  const windowLabelForStatus = (w: typeof checkInWindow) =>
    w.status === 'open'
      ? 'Dibuka'
      : w.status === 'late'
        ? 'Terlambat'
        : w.status === 'before'
          ? 'Belum Dibuka'
          : 'Ditutup';

  return (
    <div className="space-y-6">
      {/* Header strip */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {isAdmin ? 'Rekap Presensi Harian' : 'Presensi Harian'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {todayDate ? formatIndonesianDateClient(todayDate) : 'Memuat tanggal...'} · Zona Waktu Asia/Jakarta (WIB)
            {!isAdmin && todayIsWeekend && todayHolidayLabel ? ` · ${todayHolidayLabel}` : ''}
          </p>
        </div>
        <div className="text-left sm:text-right">
          <div className="text-xs font-medium text-slate-500">Waktu Server Saat Ini</div>
          <div className="font-mono text-2xl font-semibold text-[#14532D] tabular-nums">
            {nowWib || '--:--:--'} <span className="text-sm font-normal text-slate-500">WIB</span>
          </div>
        </div>
      </div>

      {/* Perangkat Check-In / Check-Out / Dinas Luar Panel */}
      {!isAdmin && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                {entryMode === 'dinas_luar' ? 'Keterangan Dinas Luar (DL)' : 'Pengambilan Selfie & Lokasi GPS'}
              </h2>
              {!isDinasLuarToday && !todayRecord?.checkInAt && (
                <div className="inline-flex rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setEntryMode('kantor')}
                    className={`rounded-md px-3 py-1 text-xs font-semibold whitespace-nowrap ${
                      entryMode === 'kantor'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Presensi Kantor
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopCamera();
                      setEntryMode('dinas_luar');
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold whitespace-nowrap ${
                      entryMode === 'dinas_luar'
                        ? 'bg-white text-[#0369A1] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Briefcase className="h-3.5 w-3.5" />
                    Dinas Luar (DL)
                  </button>
                </div>
              )}
              {(isDinasLuarToday || todayRecord?.checkInAt) && (
                <span className="text-xs font-semibold text-slate-600">
                  {isDinasLuarToday
                    ? 'Status: Dinas Luar (DL)'
                    : canCheckOut
                      ? 'Mode: Presensi Pulang'
                      : 'Selesai Hari Ini'}
                </span>
              )}
            </div>

            {todayIsWeekend && !isDinasLuarToday && entryMode === 'kantor' ? (
              <div className="rounded-lg border border-sky-200 bg-sky-50/80 p-4 text-sm text-sky-950 flex gap-3">
                <CalendarOff className="h-5 w-5 shrink-0 text-sky-700 mt-0.5" />
                <div className="space-y-1.5">
                  <div className="font-semibold">
                    Hari ini {todayHolidayLabel || 'Hari Libur (Sabtu/Minggu)'}.
                  </div>
                  <p className="text-xs text-sky-900 leading-relaxed">
                    Hari Sabtu dan Minggu merupakan hari libur rutin perangkat Desa Supiturang,
                    sehingga presensi masuk dan pulang kantor tidak dibuka. Apabila Anda mendapat
                    penugasan resmi di luar kantor hari ini, silakan gunakan tab{' '}
                    <strong>Dinas Luar (DL)</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => setEntryMode('dinas_luar')}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-50"
                  >
                    <Briefcase className="h-3.5 w-3.5" />
                    Catat Dinas Luar (DL)
                  </button>
                </div>
              </div>
            ) : isDinasLuarToday ? (
              <div className="rounded-lg border border-sky-200 bg-sky-50/80 p-4 text-sm text-sky-950 flex gap-3">
                <Briefcase className="h-5 w-5 shrink-0 text-sky-700 mt-0.5" />
                <div>
                  <div className="font-semibold">Dinas Luar (DL) hari ini sudah tercatat.</div>
                  {todayRecord?.notes && (
                    <p className="mt-1 text-xs text-sky-900">{todayRecord.notes}</p>
                  )}
                </div>
              </div>
            ) : entryMode === 'dinas_luar' && !todayRecord?.checkInAt ? (
              <div className="space-y-4">
                {todayIsWeekend && (
                  <div className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
                    Catatan: Hari ini adalah <strong>{todayHolidayLabel}</strong>. Gunakan formulir
                    ini hanya jika terdapat penugasan resmi Dinas Luar.
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Keterangan / Tujuan Dinas Luar <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    rows={3}
                    value={dlNotes}
                    onChange={(e) => setDlNotes(e.target.value)}
                    placeholder="Contoh: Rapat koordinasi di Kantor Kecamatan Pronojiwo / Monitoring lapangan Dusun Sumbersari"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={requestGps}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <MapPin className="h-4 w-4" />
                    {gpsStatus === 'loading' ? 'Mengambil GPS...' : 'Ambil Lokasi GPS (Opsional)'}
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                    <Upload className="h-4 w-4" />
                    <span>{dlPhoto ? 'Ganti Foto Bukti' : 'Foto Bukti / Surat Tugas (Opsional)'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      onChange={(e) => handleDlPhotoUpload(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                </div>
                {coords && (
                  <p className="text-xs text-emerald-800 font-mono tabular-nums">
                    GPS: {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)} (±{Math.round(coords.accuracy)} m)
                  </p>
                )}
                {dlPhoto && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <img
                      src={dlPhoto}
                      alt="Pratinjau bukti Dinas Luar"
                      className="max-h-48 w-full object-contain mx-auto"
                    />
                  </div>
                )}
                <div className="flex justify-end pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={submittingDl || dlNotes.trim().length < 5}
                    onClick={submitDinasLuar}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#0369A1] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#075985] disabled:opacity-50"
                  >
                    <Briefcase className="h-4 w-4" />
                    {submittingDl ? 'Menyimpan...' : 'Catat Dinas Luar (DL)'}
                  </button>
                </div>
              </div>
            ) : !canCheckIn && !canCheckOut ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-950 flex gap-3">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#14532D] mt-0.5" />
                <div>
                  <div className="font-semibold">Presensi hari ini sudah lengkap.</div>
                  <p className="mt-1 text-xs text-emerald-900 font-mono tabular-nums">
                    Masuk: {todayRecord?.checkInTime || '-'} WIB · Pulang: {todayRecord?.checkOutTime || '-'} WIB
                  </p>
                </div>
              </div>
            ) : (
              <>
                {(!activeWindow.ok || (canCheckIn && checkInWindow.status === 'late')) && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-950 flex gap-2.5">
                    <Clock className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        {activeWindow.status === 'late'
                          ? 'Presensi Masuk Melewati Batas Jam (Terlambat)'
                          : activeWindow.status === 'before'
                            ? `Presensi ${canCheckIn ? 'Masuk' : 'Pulang'} Belum Dibuka`
                            : `Waktu Presensi ${canCheckIn ? 'Masuk' : 'Pulang'} Telah Berakhir`}
                      </div>
                      <p className="text-xs text-amber-900 leading-relaxed">
                        {activeWindow.reason}
                        {canCheckIn && activeWindow.status === 'before'
                          ? ' Gunakan tab Dinas Luar (DL) jika terdapat penugasan resmi di luar jam tersebut.'
                          : ''}
                      </p>
                    </div>
                  </div>
                )}

                <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-900 aspect-[4/3] flex items-center justify-center">
                  {capturedPhoto ? (
                    <img
                      src={capturedPhoto}
                      alt="Pratinjau selfie presensi"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <>
                      <video
                        ref={videoRef}
                        playsInline
                        muted
                        className={`h-full w-full object-cover ${cameraStatus === 'active' ? 'block' : 'hidden'}`}
                      />
                      {cameraStatus !== 'active' && (
                        <div className="px-6 text-center text-slate-300 space-y-2">
                          <Camera className="h-9 w-9 mx-auto text-slate-400" />
                          <p className="text-sm leading-relaxed">{cameraMsg}</p>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Permission & Capture Status (zero-pill unboxed rows) */}
                <div className="space-y-2 text-xs border-t border-slate-100 pt-3">
                  <div className="flex items-start gap-2">
                    <Camera className="h-4 w-4 shrink-0 mt-0.5 text-slate-500" />
                    <span
                      className={
                        cameraStatus === 'denied' || cameraStatus === 'error'
                          ? 'text-red-700 font-medium'
                          : capturedPhoto
                            ? 'text-emerald-800 font-medium'
                            : 'text-slate-600'
                      }
                    >
                      Status Kamera: {cameraMsg}
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-slate-500" />
                    <span
                      className={
                        gpsStatus === 'denied' || gpsStatus === 'error'
                          ? 'text-amber-800 font-medium'
                          : gpsStatus === 'ready'
                            ? 'text-emerald-800 font-medium'
                            : 'text-slate-600'
                      }
                    >
                      Status Lokasi: {gpsMsg}
                      {coords && (
                        <span className="ml-1 font-mono tabular-nums">
                          ({coords.lat.toFixed(6)}, {coords.lng.toFixed(6)})
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                {/* Controls */}
                <div className="flex flex-wrap gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={requestGps}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <MapPin className="h-4 w-4" />
                    {gpsStatus === 'loading' ? 'Mengambil GPS...' : 'Ambil Lokasi GPS'}
                  </button>

                  {!capturedPhoto ? (
                    cameraStatus === 'active' ? (
                      <button
                        type="button"
                        onClick={() => captureSelfie(nextActionLabel)}
                        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Camera className="h-4 w-4" />
                        Ambil Selfie
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={startCamera}
                        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Camera className="h-4 w-4" />
                        Aktifkan Kamera
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setCapturedPhoto(null);
                        startCamera();
                      }}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Ulangi Selfie
                    </button>
                  )}

                  {canCheckIn && (
                    <button
                      type="button"
                      disabled={submitting || !capturedPhoto || !checkInWindow.ok}
                      onClick={() => submitAttendance('check-in')}
                      className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 whitespace-nowrap ${
                        checkInWindow.status === 'late'
                          ? 'bg-amber-700 hover:bg-amber-800'
                          : 'bg-[#14532D] hover:bg-[#166534]'
                      }`}
                    >
                      {submitting
                        ? 'Menyimpan...'
                        : !checkInWindow.ok
                          ? `Belum Dibuka (${schedule.checkInStart}–${schedule.checkInEnd})`
                          : checkInWindow.status === 'late'
                            ? 'Catat Presensi Masuk (Telat)'
                            : 'Catat Presensi Masuk'}
                    </button>
                  )}
                  {canCheckOut && (
                    <button
                      type="button"
                      disabled={submitting || !capturedPhoto || !checkOutWindow.ok}
                      onClick={() => submitAttendance('check-out')}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50 whitespace-nowrap"
                    >
                      {submitting
                        ? 'Menyimpan...'
                        : !checkOutWindow.ok
                          ? `Di Luar Jam Pulang (${schedule.checkOutStart}–${schedule.checkOutEnd})`
                          : 'Catat Presensi Pulang'}
                    </button>
                  )}
                </div>

                {(gpsStatus === 'denied' || cameraStatus === 'denied') && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex gap-2 leading-relaxed">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                    <span>
                      Izin perangkat ditolak. Untuk mengaktifkannya kembali, buka pengaturan situs
                      browser (ikon gembok di sebelah alamat web), ubah Kamera dan/atau Lokasi ke{' '}
                      <strong>Izinkan</strong>, lalu muat ulang halaman.
                    </span>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Today Status & Personal History */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-display text-base font-bold text-slate-900">
                Status Hari Ini
              </h2>
              <div className="mt-3 divide-y divide-slate-100 text-sm">
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Nama</span>
                  <span className="font-semibold text-slate-900">{user.fullName}</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Jabatan</span>
                  <span className="text-slate-900">{user.positionLabel}</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Jadwal Masuk</span>
                  <span className="text-right">
                    <span className="font-mono text-xs font-medium tabular-nums text-slate-900">
                      {schedule.checkInStart} – {schedule.checkInEnd} WIB
                    </span>
                    <span
                      className={`ml-2 text-xs font-semibold ${
                        checkInWindow.status === 'open'
                          ? 'text-[#14532D]'
                          : checkInWindow.status === 'late'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }`}
                    >
                      ({todayIsWeekend ? 'Libur' : windowLabelForStatus(checkInWindow)})
                    </span>
                  </span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Jadwal Pulang</span>
                  <span className="text-right">
                    <span className="font-mono text-xs font-medium tabular-nums text-slate-900">
                      {schedule.checkOutStart} – {schedule.checkOutEnd} WIB
                    </span>
                    <span
                      className={`ml-2 text-xs font-semibold ${
                        checkOutWindow.ok ? 'text-[#14532D]' : 'text-slate-500'
                      }`}
                    >
                      ({todayIsWeekend ? 'Libur' : windowLabelForStatus(checkOutWindow)})
                    </span>
                  </span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Jam Masuk</span>
                  <span className="font-mono font-medium tabular-nums text-slate-900">
                    {todayRecord?.checkInAt ? `${todayRecord.checkInTime} WIB` : 'Belum masuk'}
                  </span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Jam Pulang</span>
                  <span className="font-mono font-medium tabular-nums text-slate-900">
                    {todayRecord?.checkOutAt ? `${todayRecord.checkOutTime} WIB` : 'Belum pulang'}
                  </span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Status</span>
                  <span
                    className={`font-semibold ${
                      todayRecord?.status === 'DL'
                        ? 'text-sky-800'
                        : todayRecord?.notes && /terlambat|telat/i.test(todayRecord.notes)
                          ? 'text-amber-800'
                          : todayIsWeekend && !todayRecord?.status
                            ? 'text-slate-600'
                            : 'text-[#14532D]'
                    }`}
                  >
                    {todayRecord?.status
                      ? todayRecord.status === 'DL'
                        ? 'DL — Dinas Luar'
                        : todayRecord.notes && /terlambat|telat/i.test(todayRecord.notes)
                          ? `${todayRecord.status} (Terlambat)`
                          : `${todayRecord.status} (Tercatat)`
                      : todayIsWeekend && todayHolidayLabel
                        ? todayHolidayLabel
                        : 'Belum mengisi'}
                  </span>
                </div>
                {todayRecord?.notes && (
                  <div className="py-2">
                    <span className="block text-slate-600 text-xs mb-0.5">Keterangan</span>
                    <span
                      className={`text-xs ${
                        /terlambat|telat/i.test(todayRecord.notes)
                          ? 'text-amber-800 font-semibold'
                          : 'text-slate-800'
                      }`}
                    >
                      {todayRecord.notes}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="font-display text-base font-bold text-slate-900">Riwayat Bulanan</h2>
                <input
                  type="month"
                  value={periodFilter}
                  onChange={(e) => setPeriodFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-mono"
                />
              </div>
              {personalHistory.length > 0 && (() => {
                const histSum = summarizeDailyAttendanceRows(personalHistory);
                return (
                  <div className="mb-2.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 border-b border-slate-100 pb-2">
                    <span>
                      Hadir: <strong className="font-mono text-emerald-800">{histSum.hadir}</strong>
                    </span>
                    <span>
                      DL: <strong className="font-mono text-sky-800">{histSum.dinasLuar}</strong>
                    </span>
                    <span>
                      S/I/C:{' '}
                      <strong className="font-mono text-slate-900">
                        {histSum.sakit + histSum.izin + histSum.cuti}
                      </strong>
                    </span>
                    <span>
                      Alpha: <strong className="font-mono text-red-700">{histSum.alpha}</strong>
                    </span>
                  </div>
                );
              })()}
              {personalHistory.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  Belum ada catatan presensi pada bulan ini.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-slate-500">
                        <th className="py-2 pr-2 font-semibold">Tanggal</th>
                        <th className="py-2 px-2 font-semibold text-center">Masuk</th>
                        <th className="py-2 px-2 font-semibold text-center">Pulang</th>
                        <th className="py-2 pl-2 font-semibold text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {personalHistory.map((h) => (
                        <tr key={h.id}>
                          <td className="py-2 pr-2 font-mono tabular-nums text-slate-800">
                            {h.workDate}
                          </td>
                          <td className="py-2 px-2 text-center font-mono tabular-nums">
                            {h.checkInTime}
                          </td>
                          <td className="py-2 px-2 text-center font-mono tabular-nums">
                            {h.checkOutTime}
                          </td>
                          <td className="py-2 pl-2 text-right font-semibold text-slate-700">
                            {h.status === 'DL' ? (
                              <span className="text-sky-800">DL</span>
                            ) : h.notes && /terlambat|telat/i.test(h.notes) ? (
                              <span className="text-amber-800">{h.status || 'H'} (Telat)</span>
                            ) : (
                              h.status || (getJakartaHolidayInfoClient(h.workDate).isWeekend ? 'Libur' : '-')
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Admin Daily Recap Table */}
      {isAdmin && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-semibold text-slate-600" htmlFor="admin-att-date">
                Filter Tanggal:
              </label>
              <input
                id="admin-att-date"
                type="date"
                value={adminDate}
                onChange={(e) => setAdminDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono tabular-nums"
              />
              <button
                type="button"
                onClick={() => loadAdminRecap(adminDate)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Muat Ulang
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                Ekspor CSV
              </button>
              <button
                type="button"
                onClick={() => setShowPrintPreview(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#166534] whitespace-nowrap"
              >
                <Printer className="h-4 w-4" />
                Pratinjau &amp; Cetak Harian
              </button>
            </div>
          </div>

          {adminIsWeekend && adminHolidayLabel && (
            <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/80 px-4 py-3 text-sm text-sky-950">
              <CalendarOff className="h-5 w-5 shrink-0 text-sky-700 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <strong>{adminHolidayLabel} — Hari Libur Akhir Pekan.</strong> Perangkat yang tidak
                mengisi presensi pada hari Sabtu dan Minggu ditampilkan sebagai{' '}
                <strong>{adminHolidayLabel}</strong> (bukan Belum mengisi). Admin tetap dapat
                mencatat penugasan khusus seperti <strong>DL — Dinas Luar</strong> melalui tombol{' '}
                <em>Ubah Status</em>.
              </div>
            </div>
          )}

          {!loadingAdmin && adminRows.length > 0 && (() => {
            const sum = summarizeDailyAttendanceRows(adminRows, adminDate);
            return (
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
                <span className="font-semibold text-slate-900">
                  Ringkasan ({sum.total} perangkat):
                </span>
                <span>
                  Hadir (H): <strong className="font-mono text-emerald-800">{sum.hadir}</strong>
                </span>
                <span>
                  Dinas Luar (DL):{' '}
                  <strong className="font-mono text-sky-800">{sum.dinasLuar}</strong>
                </span>
                <span>
                  Sakit (S): <strong className="font-mono text-slate-900">{sum.sakit}</strong>
                </span>
                <span>
                  Izin (I): <strong className="font-mono text-slate-900">{sum.izin}</strong>
                </span>
                <span>
                  Cuti (C): <strong className="font-mono text-slate-900">{sum.cuti}</strong>
                </span>
                <span>
                  Alpha (A): <strong className="font-mono text-red-700">{sum.alpha}</strong>
                </span>
                {sum.libur > 0 ? (
                  <span>
                    Libur: <strong className="font-mono text-sky-700">{sum.libur}</strong>
                  </span>
                ) : (
                  <span>
                    Belum mengisi: <strong className="font-mono text-slate-700">{sum.belum}</strong>
                  </span>
                )}
              </div>
            );
          })()}

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3 w-12 text-center">No</th>
                    <th className="px-4 py-3">NRP / ID</th>
                    <th className="px-4 py-3">Nama</th>
                    <th className="px-4 py-3">Jabatan</th>
                    <th className="px-4 py-3 text-center">Jam Masuk</th>
                    <th className="px-4 py-3 text-center">Jam Pulang</th>
                    <th className="px-4 py-3">Status &amp; Keterangan</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingAdmin ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                        Memuat data presensi harian...
                      </td>
                    </tr>
                  ) : adminRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                        Belum ada perangkat desa terdaftar.
                      </td>
                    </tr>
                  ) : (
                    adminRows.map((row) => (
                      <tr key={row.userId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-center font-mono text-xs tabular-nums text-slate-500">
                          {row.no}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                          {row.nrp}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                          {row.fullName}
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          {row.positionLabel}
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-xs tabular-nums">
                          <div>{row.checkInTime}</div>
                          {row.checkInMediaId && (
                            <button
                              type="button"
                              onClick={() =>
                                setPhotoModal({
                                  title: `Selfie Masuk — ${row.fullName} (${row.workDate})`,
                                  mediaId: row.checkInMediaId!,
                                })
                              }
                              className="text-[11px] text-[#14532D] hover:underline"
                            >
                              Lihat foto
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-xs tabular-nums">
                          <div>{row.checkOutTime}</div>
                          {row.checkOutMediaId && (
                            <button
                              type="button"
                              onClick={() =>
                                setPhotoModal({
                                  title: `Selfie Pulang — ${row.fullName} (${row.workDate})`,
                                  mediaId: row.checkOutMediaId!,
                                })
                              }
                              className="text-[11px] text-[#14532D] hover:underline"
                            >
                              Lihat foto
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span
                            className={`font-semibold ${
                              row.status === 'H'
                                ? 'text-emerald-800'
                                : row.status === 'DL'
                                  ? 'text-sky-800'
                                  : row.status === 'A'
                                    ? 'text-red-700'
                                    : row.status
                                      ? 'text-amber-800'
                                      : adminIsWeekend
                                        ? 'text-sky-700'
                                        : 'text-slate-500'
                            }`}
                          >
                            {formatAttendanceStatusDisplay(row.status, row.workDate)}
                          </span>
                          {row.notes && (
                            <span
                              className={
                                /terlambat|telat/i.test(row.notes)
                                  ? 'text-amber-800 font-semibold'
                                  : 'text-slate-600'
                              }
                            >
                              {' '}
                              · {row.notes}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRow(row);
                              setEditStatus(row.status ?? 'H');
                              setEditNotes(row.notes ?? '');
                            }}
                            className="text-xs font-semibold text-[#14532D] hover:underline"
                          >
                            Ubah Status
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600">
              Kode Status: <strong>H</strong> = Hadir · <strong>DL</strong> = Dinas Luar ·{' '}
              <strong>S</strong> = Sakit · <strong>I</strong> = Izin · <strong>A</strong> = Alpha ·{' '}
              <strong>C</strong> = Cuti · <strong>Sabtu &amp; Minggu</strong> = Hari Libur
            </div>
          </div>
        </div>
      )}

      {/* Admin edit status modal */}
      {editingRow && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Perbarui Status Presensi
            </h3>
            <p className="text-sm text-slate-600">
              {editingRow.fullName} ({editingRow.positionLabel}) · {editingRow.workDate}
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as AttendanceStatus | '')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Belum diisi</option>
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Keterangan
              </label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Contoh: Surat izin sakit diterima"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={handleSaveAdminEdit}
                className="rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
              >
                {savingEdit ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo viewer modal */}
      {photoModal && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setPhotoModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-base font-bold text-slate-900">{photoModal.title}</h3>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
              <AuthImage
                mediaId={photoModal.mediaId}
                alt={photoModal.title}
                className="max-h-[65vh] w-full object-contain mx-auto"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPhotoModal(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
