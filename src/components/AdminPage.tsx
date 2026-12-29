import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  DatabaseBackup,
  Download,
  ImagePlus,
  Plus,
  Trash2,
  Upload,
  UserPlus,
  Edit3,
} from 'lucide-react';
import { apiRequest, compressImageFile, getSessionToken } from '../lib/api.ts';
import type {
  AppSettings,
  AuditLogItem,
  JobPosition,
  TupoksiItem,
  UserProfile,
} from '../lib/types.ts';
import type { PrintSettings } from '../lib/types.ts';
import { resolvePrintSettings } from '../lib/printSettings.ts';
import { AuthImage } from './AuthImage.tsx';
import { ConfirmModal } from './ConfirmModal.tsx';
import { KopSurat } from './PrintLayouts.tsx';
import { PrintSettingsEditor } from './PrintSettingsEditor.tsx';

type AdminTab = 'users' | 'catalog' | 'identity' | 'print' | 'audit';

const IMAGE_SIZES = ['1K', '2K', '4K'] as const;
const ASPECT_RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'] as const;

interface AdminPageProps {
  settings: AppSettings | null;
  onSettingsUpdated: (s: AppSettings) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function AdminPage({ settings, onSettingsUpdated, onNotify }: AdminPageProps) {
  const [tab, setTab] = useState<AdminTab>('users');

  // Users state
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [positions, setPositions] = useState<JobPosition[]>([]);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [uFullName, setUFullName] = useState('');
  const [uUsername, setUUsername] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uNrp, setUNrp] = useState('');
  const [uPosKey, setUPosKey] = useState('kepala_dusun');
  const [uPosLabel, setUPosLabel] = useState('Kepala Dusun');
  const [uRole, setURole] = useState<'admin' | 'perangkat'>('perangkat');
  const [uPassword, setUPassword] = useState('');
  const [uMustChange, setUMustChange] = useState(true);
  const [uActive, setUActive] = useState(true);
  const [deleteUserTarget, setDeleteUserTarget] = useState<UserProfile | null>(null);

  // Catalog state
  const [tupoksiList, setTupoksiList] = useState<TupoksiItem[]>([]);
  const [catPosFilter, setCatPosFilter] = useState('all');
  const [tupModalOpen, setTupModalOpen] = useState(false);
  const [editingTup, setEditingTup] = useState<TupoksiItem | null>(null);
  const [tPosKey, setTPosKey] = useState('sekretaris_desa');
  const [tCode, setTCode] = useState('');
  const [tTitle, setTTitle] = useState('');
  const [tLegalRef, setTLegalRef] = useState('');
  const [tSourceNote, setTSourceNote] = useState('');
  const [tStatus, setTStatus] = useState<'draft_ringkasan' | 'terverifikasi'>('draft_ringkasan');
  const [newActText, setNewActText] = useState<Record<number, string>>({});
  const [newActUnit, setNewActUnit] = useState<Record<number, string>>({});

  // Identity & AI Studio state
  const [sAppTitle, setSAppTitle] = useState(settings?.appTitle || 'Presensi & Kinerja Desa');
  const [sVillage, setSVillage] = useState(settings?.villageName || 'Desa Supiturang');
  const [sDistrict, setSDistrict] = useState(settings?.districtName || 'Kecamatan Pronojiwo');
  const [sRegency, setSRegency] = useState(settings?.regencyName || 'Kabupaten Lumajang');
  const [sIdentityLine, setSIdentityLine] = useState(
    settings?.identityLine || 'KABUPATEN LUMAJANG · KECAMATAN PRONOJIWO · DESA SUPITURANG',
  );
  const [sAddress, setSAddress] = useState(settings?.addressText || '');
  const [sHeadName, setSHeadName] = useState(settings?.headName || 'NURUL YAKIN PRIBADI');
  const [sHeadTitle, setSHeadTitle] = useState(settings?.headTitle || 'KEPALA DESA SUPITURANG');
  const [sCheckInStart, setSCheckInStart] = useState(settings?.checkInStart || '06:00');
  const [sCheckInEnd, setSCheckInEnd] = useState(settings?.checkInEnd || '08:00');
  const [sCheckOutStart, setSCheckOutStart] = useState(settings?.checkOutStart || '14:00');
  const [sCheckOutEnd, setSCheckOutEnd] = useState(settings?.checkOutEnd || '24:00');
  const [sLogoDataUrl, setSLogoDataUrl] = useState<string | null>(null);
  const [sBannerDataUrl, setSBannerDataUrl] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Studio Aset AI (gemini-nano-banana-3)
  const [aiPrompt, setAiPrompt] = useState(
    'Lambang perisai pemerintah desa elegan bernuansa hijau hutan dan emas di latar belakang putih bersih, siluet Gunung Semeru dan padi kapas, tanpa teks.',
  );
  const [aiSize, setAiSize] = useState<(typeof IMAGE_SIZES)[number]>('1K');
  const [aiAspect, setAiAspect] = useState<(typeof ASPECT_RATIOS)[number]>('1:1');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResultUrl, setAiResultUrl] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Audit logs
  const [logs, setLogs] = useState<AuditLogItem[]>([]);

  // Print settings state
  const [printDraft, setPrintDraft] = useState<PrintSettings>(() =>
    resolvePrintSettings(settings?.printSettings),
  );
  const [savingPrint, setSavingPrint] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setSAppTitle(settings.appTitle);
    setSVillage(settings.villageName);
    setSDistrict(settings.districtName);
    setSRegency(settings.regencyName);
    setSIdentityLine(settings.identityLine);
    setSAddress(settings.addressText);
    setSHeadName(settings.headName);
    setSHeadTitle(settings.headTitle);
    setSCheckInStart(settings.checkInStart || '06:00');
    setSCheckInEnd(settings.checkInEnd || '08:00');
    setSCheckOutStart(settings.checkOutStart || '14:00');
    setSCheckOutEnd(settings.checkOutEnd || '24:00');
    setPrintDraft(resolvePrintSettings(settings.printSettings));
  }, [settings]);

  const loadUsersAndCatalog = useCallback(async () => {
    try {
      const [uRes, cRes] = await Promise.all([
        apiRequest<{ users: UserProfile[] }>('/api/admin/users'),
        apiRequest<{ positions: JobPosition[]; tupoksi: TupoksiItem[] }>('/api/catalog'),
      ]);
      setUsersList(uRes.users);
      setPositions(cRes.positions);
      setTupoksiList(cRes.tupoksi);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memuat data admin.');
    }
  }, [onNotify]);

  const loadAudit = useCallback(async () => {
    try {
      const res = await apiRequest<{ logs: AuditLogItem[] }>('/api/admin/audit-logs');
      setLogs(res.logs);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memuat audit log.');
    }
  }, [onNotify]);

  useEffect(() => {
    loadUsersAndCatalog();
  }, [loadUsersAndCatalog]);

  useEffect(() => {
    if (tab === 'audit') loadAudit();
  }, [tab, loadAudit]);

  function openCreateUser() {
    setEditingUser(null);
    setUFullName('');
    setUUsername('');
    setUEmail('');
    setUNrp('');
    setUPosKey('kepala_dusun');
    setUPosLabel('KEPALA DUSUN');
    setURole('perangkat');
    setUPassword('');
    setUMustChange(true);
    setUActive(true);
    setUserModalOpen(true);
  }

  function openEditUser(u: UserProfile) {
    setEditingUser(u);
    setUFullName(u.fullName);
    setUUsername(u.username);
    setUEmail(u.email || '');
    setUNrp(u.nrp || '');
    setUPosKey(u.positionKey);
    setUPosLabel(u.positionLabel);
    setURole(u.role);
    setUPassword('');
    setUMustChange(u.mustChangePassword);
    setUActive(u.isActive);
    setUserModalOpen(true);
  }

  async function handleSaveUser(e: FormEvent) {
    e.preventDefault();
    try {
      if (editingUser) {
        await apiRequest(`/api/admin/users/${editingUser.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            fullName: uFullName.trim(),
            username: uUsername.trim(),
            email: uEmail.trim() || null,
            nrp: uNrp.trim() || null,
            positionKey: uPosKey,
            positionLabel: uPosLabel.trim(),
            role: uRole,
            isActive: uActive,
            mustChangePassword: uMustChange,
            ...(uPassword.trim() ? { newPassword: uPassword.trim() } : {}),
          }),
        });
        onNotify('success', `Akun ${uFullName} berhasil diperbarui.`);
      } else {
        await apiRequest('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify({
            fullName: uFullName.trim(),
            username: uUsername.trim(),
            email: uEmail.trim() || null,
            nrp: uNrp.trim() || null,
            positionKey: uPosKey,
            positionLabel: uPosLabel.trim(),
            role: uRole,
            password: uPassword,
            mustChangePassword: uMustChange,
          }),
        });
        onNotify('success', `Akun ${uFullName} berhasil ditambahkan.`);
      }
      setUserModalOpen(false);
      await loadUsersAndCatalog();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan akun.');
    }
  }

  async function handleUserAvatarChange(userId: number, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 512, 0.85);
      await apiRequest(`/api/admin/users/${userId}/avatar`, {
        method: 'PUT',
        body: JSON.stringify({ photoDataUrl: dataUrl }),
      });
      onNotify('success', 'Foto profil pengguna berhasil diperbarui.');
      await loadUsersAndCatalog();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengganti foto pengguna.');
    }
  }

  async function handleDeleteUser() {
    if (!deleteUserTarget) return;
    try {
      await apiRequest(`/api/admin/users/${deleteUserTarget.id}`, { method: 'DELETE' });
      onNotify('success', `Akun ${deleteUserTarget.fullName} berhasil dihapus.`);
      setDeleteUserTarget(null);
      await loadUsersAndCatalog();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menghapus akun.');
    }
  }

  // Catalog handlers
  function openCreateTupoksi() {
    setEditingTup(null);
    setTPosKey(catPosFilter !== 'all' ? catPosFilter : 'staf_desa');
    setTCode('');
    setTTitle('');
    setTLegalRef('Perbup Lumajang No. 35 Tahun 2016 Pasal ... Ayat ... Huruf ...');
    setTSourceNote('Diverifikasi oleh Admin dari naskah Perbup Lumajang No. 35 Tahun 2016.');
    setTStatus('terverifikasi');
    setTupModalOpen(true);
  }

  function openEditTupoksi(t: TupoksiItem) {
    setEditingTup(t);
    setTPosKey(t.positionKey);
    setTCode(t.code);
    setTTitle(t.title);
    setTLegalRef(t.legalReference);
    setTSourceNote(t.sourceNote);
    setTStatus(t.verificationStatus);
    setTupModalOpen(true);
  }

  async function handleSaveTupoksi(e: FormEvent) {
    e.preventDefault();
    try {
      if (editingTup) {
        await apiRequest(`/api/admin/catalog/tupoksi/${editingTup.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            positionKey: tPosKey,
            code: tCode.trim(),
            title: tTitle.trim(),
            legalReference: tLegalRef.trim(),
            sourceNote: tSourceNote.trim(),
            verificationStatus: tStatus,
          }),
        });
        onNotify('success', 'Entri Tupoksi berhasil diperbarui.');
      } else {
        await apiRequest('/api/admin/catalog/tupoksi', {
          method: 'POST',
          body: JSON.stringify({
            positionKey: tPosKey,
            code: tCode.trim(),
            title: tTitle.trim(),
            legalReference: tLegalRef.trim(),
            sourceNote: tSourceNote.trim(),
            verificationStatus: tStatus,
          }),
        });
        onNotify('success', 'Entri Tupoksi baru berhasil ditambahkan.');
      }
      setTupModalOpen(false);
      await loadUsersAndCatalog();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan Tupoksi.');
    }
  }

  async function handleAddActivity(tupoksiId: number) {
    const title = (newActText[tupoksiId] || '').trim();
    const defaultUnit = (newActUnit[tupoksiId] || 'Kegiatan').trim();
    if (title.length < 3) {
      onNotify('error', 'Uraian kegiatan minimal 3 karakter.');
      return;
    }
    try {
      await apiRequest('/api/admin/catalog/activity', {
        method: 'POST',
        body: JSON.stringify({ tupoksiId, title, defaultUnit }),
      });
      setNewActText((p) => ({ ...p, [tupoksiId]: '' }));
      await loadUsersAndCatalog();
      onNotify('success', 'Rincian kegiatan ditambahkan.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menambah kegiatan.');
    }
  }

  async function handleDeleteActivity(id: number) {
    try {
      await apiRequest(`/api/admin/catalog/activity/${id}`, { method: 'DELETE' });
      await loadUsersAndCatalog();
      onNotify('success', 'Rincian kegiatan dihapus.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menghapus kegiatan.');
    }
  }

  async function handleVerifyAllCatalog() {
    try {
      await apiRequest('/api/admin/catalog/verify-all', { method: 'POST' });
      await loadUsersAndCatalog();
      onNotify('success', 'Seluruh katalog ditandai terverifikasi Admin.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memverifikasi katalog.');
    }
  }

  // Settings & AI Asset Studio handlers
  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiRequest<{ settings: AppSettings }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          appTitle: sAppTitle.trim(),
          villageName: sVillage.trim(),
          districtName: sDistrict.trim(),
          regencyName: sRegency.trim(),
          identityLine: sIdentityLine.trim(),
          addressText: sAddress.trim(),
          headName: sHeadName.trim(),
          headTitle: sHeadTitle.trim(),
          checkInStart: sCheckInStart.trim(),
          checkInEnd: sCheckInEnd.trim(),
          checkOutStart: sCheckOutStart.trim(),
          checkOutEnd: sCheckOutEnd.trim(),
          logoDataUrl: sLogoDataUrl,
          bannerDataUrl: sBannerDataUrl,
        }),
      });
      onSettingsUpdated(res.settings);
      setSLogoDataUrl(null);
      setSBannerDataUrl(null);
      onNotify('success', 'Identitas aplikasi berhasil diperbarui.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan identitas aplikasi.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleGenerateAiAsset() {
    setAiError(null);
    setAiResultUrl(null);
    setAiBusy(true);
    try {
      const res = await apiRequest<{
        dataUrl: string;
        imageSize: string;
        aspectRatio: string;
      }>('/api/admin/generate-asset', {
        method: 'POST',
        body: JSON.stringify({
          prompt: aiPrompt.trim(),
          imageSize: aiSize,
          aspectRatio: aiAspect,
        }),
      });
      setAiResultUrl(res.dataUrl);
      onNotify('success', `Gambar ${res.imageSize} (${res.aspectRatio}) berhasil dibuat.`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal membuat gambar aset.');
    } finally {
      setAiBusy(false);
    }
  }

  async function handleDownloadBackup() {
    try {
      const token = getSessionToken();
      const response = await fetch('/api/admin/backup-export', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) throw new Error('Gagal membuat file backup.');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-desa-supiturang.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('success', 'Backup database dan foto berhasil diunduh.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengunduh backup.');
    }
  }

  const filteredTupoksi =
    catPosFilter === 'all'
      ? tupoksiList
      : tupoksiList.filter((t) => t.positionKey === catPosFilter);

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-slate-200">
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Panel Pengelolaan Admin
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Kelola akun perangkat desa, katalog Tupoksi Perbup Lumajang No. 35 Tahun 2016, identitas
          &amp; Studio Aset Desa, serta backup data.
        </p>
      </div>

      {/* Interactive segmented tab bar */}
      <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {(
          [
            { id: 'users', label: 'Pengguna & Jabatan' },
            { id: 'catalog', label: 'Katalog Tupoksi' },
            { id: 'identity', label: 'Identitas & Studio Aset' },
            { id: 'print', label: 'Pengaturan Cetak' },
            { id: 'audit', label: 'Audit & Backup' },
          ] as { id: AdminTab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: USERS */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600 tabular-nums">
              Total terdaftar: <strong>{usersList.length}</strong> akun
            </p>
            <button
              type="button"
              onClick={openCreateUser}
              className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534] whitespace-nowrap"
            >
              <UserPlus className="h-4 w-4" />
              Tambah Akun
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Profil</th>
                    <th className="px-4 py-3">Nama &amp; Username</th>
                    <th className="px-4 py-3">NRP</th>
                    <th className="px-4 py-3">Jabatan</th>
                    <th className="px-4 py-3">Peran &amp; Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usersList.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-9 w-9 rounded-full overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center shrink-0">
                            {u.avatarMediaId ? (
                              <AuthImage
                                mediaId={u.avatarMediaId}
                                alt={u.fullName}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="text-xs font-bold text-slate-500">
                                {u.fullName.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <label className="cursor-pointer text-[11px] font-medium text-[#14532D] hover:underline whitespace-nowrap">
                            Ganti
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => handleUserAvatarChange(u.id, e)}
                            />
                          </label>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{u.fullName}</div>
                        <div className="text-xs text-slate-500">{u.email || u.username}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {u.nrp || '-'}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {u.positionLabel}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <span className="font-semibold text-slate-800">
                          {u.role === 'admin' ? 'Admin' : 'Perangkat'}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span className={u.isActive ? 'text-emerald-800 font-medium' : 'text-red-700 font-medium'}>
                          {u.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                        {u.mustChangePassword && (
                          <div className="text-[11px] text-amber-700">Wajib ganti sandi awal</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          className="text-xs font-semibold text-[#14532D] hover:underline"
                        >
                          Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteUserTarget(u)}
                          className="text-xs font-semibold text-red-700 hover:underline"
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CATALOG TUPOKSI */}
      {tab === 'catalog' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950 leading-relaxed">
            <strong>Catatan Katalog Regulasi:</strong> Entri awal disusun sebagai ringkasan merujuk{' '}
            <em>Peraturan Bupati Lumajang Nomor 35 Tahun 2016</em> dengan acuan normatif{' '}
            <em>Permendagri No. 84/2015 Pasal 6–10</em>. Bukan salinan verbatim dari JDIH. Silakan
            edit pasal/ayat/huruf sesuai naskah asli desa, tambahkan Tupoksi untuk{' '}
            <strong>Staf Desa</strong> bila diperlukan, lalu tandai <strong>Terverifikasi</strong>.
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={catPosFilter}
              onChange={(e) => setCatPosFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="all">Semua Jabatan</option>
              {positions.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label} {!p.catalogMapped ? '(Belum terpetakan)' : ''}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleVerifyAllCatalog}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                Tandai Semua Terverifikasi
              </button>
              <button
                type="button"
                onClick={openCreateTupoksi}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534]"
              >
                <Plus className="h-4 w-4" />
                Tambah Tupoksi
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {filteredTupoksi.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Belum ada katalog Tupoksi untuk jabatan yang dipilih.
              </div>
            ) : (
              filteredTupoksi.map((t) => {
                const posLabel =
                  positions.find((p) => p.key === t.positionKey)?.label || t.positionKey;
                return (
                  <div
                    key={t.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-xs text-slate-500">
                          <strong className="text-slate-800">{posLabel}</strong>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono">{t.code}</span>
                          <span aria-hidden="true"> · </span>
                          <span
                            className={
                              t.verificationStatus === 'terverifikasi'
                                ? 'text-emerald-800 font-semibold'
                                : 'text-amber-800 font-semibold'
                            }
                          >
                            {t.verificationStatus === 'terverifikasi'
                              ? 'Terverifikasi Admin'
                              : 'Ringkasan Awal'}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                          {t.title}
                        </h3>
                        <p className="text-xs text-slate-600 mt-0.5">{t.legalReference}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditTupoksi(t)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                    </div>

                    <div className="border-t border-slate-100 pt-3 space-y-2">
                      <div className="text-xs font-semibold text-slate-600">
                        Rincian Kegiatan Terkait ({t.activities.length}):
                      </div>
                      <ul className="space-y-1.5">
                        {t.activities.map((a) => (
                          <li
                            key={a.id}
                            className="flex items-center justify-between gap-2 text-xs text-slate-800 py-1 border-b border-slate-50 last:border-b-0"
                          >
                            <span>
                              {a.title}{' '}
                              <span className="text-slate-500">({a.defaultUnit})</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteActivity(a.id)}
                              aria-label="Hapus rincian kegiatan"
                              className="text-slate-400 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                      <div className="flex flex-wrap gap-2 pt-2">
                        <input
                          type="text"
                          value={newActText[t.id] || ''}
                          onChange={(e) =>
                            setNewActText((p) => ({ ...p, [t.id]: e.target.value }))
                          }
                          placeholder="Tambahkan rincian kegiatan baru..."
                          className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          value={newActUnit[t.id] || 'Kegiatan'}
                          onChange={(e) =>
                            setNewActUnit((p) => ({ ...p, [t.id]: e.target.value }))
                          }
                          placeholder="Satuan"
                          className="w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddActivity(t.id)}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          Tambah
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: IDENTITY & AI ASSET STUDIO */}
      {tab === 'identity' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-slate-900">
              Identitas Aplikasi &amp; Kop Cetak
            </h2>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Judul Aplikasi
                </label>
                <input
                  type="text"
                  required
                  value={sAppTitle}
                  onChange={(e) => setSAppTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Desa
                </label>
                <input
                  type="text"
                  required
                  value={sVillage}
                  onChange={(e) => setSVillage(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kecamatan
                </label>
                <input
                  type="text"
                  required
                  value={sDistrict}
                  onChange={(e) => setSDistrict(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kabupaten
                </label>
                <input
                  type="text"
                  required
                  value={sRegency}
                  onChange={(e) => setSRegency(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Teks Identitas di Bawah Logo
              </label>
              <input
                type="text"
                required
                value={sIdentityLine}
                onChange={(e) => setSIdentityLine(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alamat Kantor Desa (Kop Surat)
              </label>
              <input
                type="text"
                value={sAddress}
                onChange={(e) => setSAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Kepala Desa (Tanda Tangan)
                </label>
                <input
                  type="text"
                  required
                  value={sHeadName}
                  onChange={(e) => setSHeadName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Jabatan Penandatangan
                </label>
                <input
                  type="text"
                  required
                  value={sHeadTitle}
                  onChange={(e) => setSHeadTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-2.5">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  Jadwal Jam Presensi (WIB)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Format 24 jam <span className="font-mono">HH:mm</span>. Presensi masuk melewati batas{' '}
                  <strong>Masuk Selesai</strong> tetap dapat dilakukan dengan keterangan otomatis{' '}
                  <strong>Terlambat</strong>. Batas akhir jam pulang dapat diisi{' '}
                  <span className="font-mono">24:00</span> untuk batas tengah malam (23:59 WIB).
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Masuk Mulai
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="06:00"
                    pattern="(?:[01]\d|2[0-3]):[0-5]\d"
                    value={sCheckInStart}
                    onChange={(e) => setSCheckInStart(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Masuk Selesai
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="08:00"
                    pattern="(?:[01]\d|2[0-3]):[0-5]\d"
                    value={sCheckInEnd}
                    onChange={(e) => setSCheckInEnd(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pulang Mulai
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="14:00"
                    pattern="(?:[01]\d|2[0-3]):[0-5]\d"
                    value={sCheckOutStart}
                    onChange={(e) => setSCheckOutStart(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pulang Maksimal
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="24:00"
                    pattern="(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)"
                    value={sCheckOutEnd}
                    onChange={(e) => setSCheckOutEnd(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 pt-2">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">Logo Desa (Rasio Utuh)</div>
                <div className="flex h-28 items-center justify-center rounded-lg border border-slate-200 bg-white p-2">
                  <img
                    src={
                      sLogoDataUrl ||
                      settings?.logoUrl ||
                      '/assets/aistudio/Lambang_Kabupaten_Lumajang_f6bc338d.png'
                    }
                    alt="Pratinjau logo"
                    className="h-full w-auto max-w-full object-contain"
                  />
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  Unggah Logo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        setSLogoDataUrl(await compressImageFile(f, 1024, 0.9));
                      } catch (err) {
                        onNotify('error', err instanceof Error ? err.message : 'Gagal membaca logo.');
                      }
                    }}
                  />
                </label>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">Banner Halaman Masuk</div>
                <div className="flex h-28 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-1 overflow-hidden">
                  <img
                    src={
                      sBannerDataUrl ||
                      settings?.bannerUrl ||
                      '/src/assets/images/pronojiwo_lumajang_hero_1798122319141.jpg'
                    }
                    alt="Pratinjau banner Pronojiwo Kabupaten Lumajang"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  Unggah Banner
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        setSBannerDataUrl(await compressImageFile(f, 1600, 0.85));
                      } catch (err) {
                        onNotify('error', err instanceof Error ? err.message : 'Gagal membaca banner.');
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="w-full rounded-lg bg-[#14532D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
            >
              {savingSettings ? 'Menyimpan...' : 'Simpan Identitas Aplikasi'}
            </button>
          </form>

          {/* Studio Aset Desa AI (gemini-nano-banana-3) */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Studio Aset Desa (AI Resolusi Tinggi)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Buat logo, banner, atau aset visual desa dengan pilihan resolusi 1K, 2K, dan 4K
                serta 8 rasio aspek menggunakan model <strong>gemini-nano-banana-3</strong>.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Deskripsi Aset Gambar
              </label>
              <textarea
                rows={3}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Jelaskan logo, banner, atau ilustrasi desa yang diinginkan..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 mb-1.5">Ukuran Resolusi</div>
              <div className="inline-flex rounded-lg bg-slate-100 p-1">
                {IMAGE_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setAiSize(sz)}
                    className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
                      aiSize === sz
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 mb-1.5">Rasio Aspek</div>
              <div className="flex flex-wrap gap-1.5">
                {ASPECT_RATIOS.map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setAiAspect(ar)}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-mono font-medium transition-colors ${
                      aiAspect === ar
                        ? 'border-[#14532D] bg-[#14532D] text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={aiBusy || aiPrompt.trim().length < 5}
              onClick={handleGenerateAiAsset}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <ImagePlus className="h-4 w-4" />
              {aiBusy ? `Membuat gambar ${aiSize} (${aiAspect})...` : 'Buat Gambar'}
            </button>

            {aiError && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 leading-relaxed">
                {aiError}
              </div>
            )}

            {aiResultUrl && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <img
                    src={aiResultUrl}
                    alt="Hasil aset desa"
                    className="max-h-72 w-full object-contain mx-auto"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={aiResultUrl}
                    download={`aset-desa-${aiSize}-${aiAspect.replace(':', 'x')}.png`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Unduh
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setSLogoDataUrl(aiResultUrl);
                      onNotify('success', 'Gambar dipasang ke pratinjau Logo. Tekan Simpan Identitas untuk menerapkan.');
                    }}
                    className="rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-emerald-50"
                  >
                    Gunakan sebagai Logo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSBannerDataUrl(aiResultUrl);
                      onNotify('success', 'Gambar dipasang ke pratinjau Banner. Tekan Simpan Identitas untuk menerapkan.');
                    }}
                    className="rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-emerald-50"
                  >
                    Gunakan sebagai Banner
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: PRINT SETTINGS */}
      {tab === 'print' && (
        <div className="space-y-4">
          <PrintSettingsEditor
            value={printDraft}
            settings={settings}
            onChange={setPrintDraft}
            saving={savingPrint}
            canSave
            onSave={async (next) => {
              setSavingPrint(true);
              try {
                const res = await apiRequest<{ settings: AppSettings }>('/api/admin/print-settings', {
                  method: 'PUT',
                  body: JSON.stringify(next),
                });
                onSettingsUpdated(res.settings);
                onNotify('success', 'Pengaturan kertas, kop, dan cetak berhasil disimpan.');
              } catch (err) {
                onNotify(
                  'error',
                  err instanceof Error ? err.message : 'Gagal menyimpan pengaturan cetak.',
                );
              } finally {
                setSavingPrint(false);
              }
            }}
          />

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span>Pratinjau Langsung Kop Surat</span>
              <span className="font-mono font-normal">
                {printDraft.orientation === 'landscape' ? 'Landscape' : 'Portrait'} ·{' '}
                {printDraft.logoColorMode === 'grayscale' ? 'Hitam Putih' : 'Berwarna'}
              </span>
            </div>
            <div className="rounded-lg border border-dashed border-slate-300 bg-white p-5 overflow-x-auto">
              <div className="min-w-[620px]">
                <KopSurat settings={settings} printSettings={printDraft} />
                <div className="text-center text-xs text-slate-400 py-3">
                  (Isi tabel presensi / laporan / evaluasi dan tanda tangan akan mengikuti pengaturan huruf &amp; margin di atas)
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: AUDIT & BACKUP */}
      {tab === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Backup Terpusat (Database &amp; Foto)
              </h2>
              <p className="mt-1 text-xs text-slate-600 max-w-xl">
                Unduh salinan JSON terpusat berisi pengaturan, katalog Tupoksi, profil pengguna
                (tanpa hash kata sandi/sesi), catatan presensi, laporan, penilaian, dan seluruh foto
                dokumentasi untuk arsip &amp; pemulihan.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534] whitespace-nowrap"
            >
              <DatabaseBackup className="h-4 w-4" />
              Unduh Backup JSON
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                Riwayat Audit Sistem (100 Aktivitas Terakhir)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left font-semibold text-slate-600">
                    <th className="px-4 py-2.5">Waktu</th>
                    <th className="px-4 py-2.5">Aktor</th>
                    <th className="px-4 py-2.5">Aksi</th>
                    <th className="px-4 py-2.5">Ringkasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {new Date(l.createdAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                        {l.actorName}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {l.action}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{l.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* User Create/Edit Modal */}
      {userModalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveUser}
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 my-8"
          >
            <h3 className="font-display text-lg font-bold text-slate-900">
              {editingUser ? 'Ubah Akun Pengguna' : 'Tambah Akun Baru'}
            </h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={uFullName}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase();
                    setUFullName(val);
                    if (!editingUser) setUUsername(val);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Pengguna (Login)
                </label>
                <input
                  type="text"
                  required
                  value={uUsername}
                  onChange={(e) => setUUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email (opsional perangkat, wajib admin)
                </label>
                <input
                  type="email"
                  value={uEmail}
                  onChange={(e) => setUEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">NRP / ID</label>
                <input
                  type="text"
                  value={uNrp}
                  onChange={(e) => setUNrp(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kategori Jabatan Katalog
                </label>
                <select
                  value={uPosKey}
                  onChange={(e) => {
                    const key = e.target.value;
                    setUPosKey(key);
                    const found = positions.find((p) => p.key === key);
                    if (found) setUPosLabel(found.label.toUpperCase());
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {positions.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Label Jabatan Tampilan
                </label>
                <input
                  type="text"
                  required
                  value={uPosLabel}
                  onChange={(e) => setUPosLabel(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Hak Akses</label>
                <select
                  value={uRole}
                  onChange={(e) => setURole(e.target.value as 'admin' | 'perangkat')}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="perangkat">Perangkat Desa</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {editingUser ? 'Kata Sandi Baru (kosongkan jika tetap)' : 'Kata Sandi Awal'}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  minLength={editingUser ? 0 : 6}
                  value={uPassword}
                  onChange={(e) => setUPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 text-xs text-slate-700 pt-1">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={uMustChange}
                  onChange={(e) => setUMustChange(e.target.checked)}
                />
                Wajib ganti kata sandi saat login
              </label>
              {editingUser && (
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={uActive}
                    onChange={(e) => setUActive(e.target.checked)}
                  />
                  Akun aktif
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534]"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tupoksi Create/Edit Modal */}
      {tupModalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <form
            onSubmit={handleSaveTupoksi}
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-slate-900">
              {editingTup ? 'Edit Entri Tupoksi' : 'Tambah Entri Tupoksi'}
            </h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Jabatan</label>
                <select
                  value={tPosKey}
                  onChange={(e) => setTPosKey(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {positions.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Kode</label>
                <input
                  type="text"
                  required
                  value={tCode}
                  onChange={(e) => setTCode(e.target.value)}
                  placeholder="Contoh: STF-01"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Tupoksi</label>
              <input
                type="text"
                required
                value={tTitle}
                onChange={(e) => setTTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rujukan Pasal / Ayat / Huruf
              </label>
              <input
                type="text"
                required
                value={tLegalRef}
                onChange={(e) => setTLegalRef(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Catatan Sumber / Verifikasi
              </label>
              <textarea
                rows={2}
                value={tSourceNote}
                onChange={(e) => setTSourceNote(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select
                value={tStatus}
                onChange={(e) =>
                  setTStatus(e.target.value as 'draft_ringkasan' | 'terverifikasi')
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="draft_ringkasan">Ringkasan Awal (Belum diverifikasi)</option>
                <option value="terverifikasi">Terverifikasi Admin</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTupModalOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534]"
              >
                Simpan Tupoksi
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteUserTarget)}
        title="Hapus Akun Pengguna?"
        description={`Akun "${deleteUserTarget?.fullName || ''}" beserta riwayat presensi dan laporannya akan dihapus.`}
        confirmLabel="Ya, Hapus"
        danger
        onCancel={() => setDeleteUserTarget(null)}
        onConfirm={handleDeleteUser}
      />
    </div>
  );
}
