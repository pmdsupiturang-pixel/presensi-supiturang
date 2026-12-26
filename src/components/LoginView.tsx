import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { apiRequest, setSessionToken } from '../lib/api.ts';
import type { AppSettings, UserProfile } from '../lib/types.ts';
import { BrandMark } from './BrandMark.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface LoginViewProps {
  settings: AppSettings | null;
  needsAdminSetup: boolean;
  onAuthenticated: (user: UserProfile, token?: string) => void;
  onAdminClaimed: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function LoginView({
  settings,
  needsAdminSetup,
  onAuthenticated,
  onAdminClaimed,
  onNotify,
}: LoginViewProps) {
  const [mode, setMode] = useState<'login' | 'claim'>(needsAdminSetup ? 'claim' : 'login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  // Claim admin fields
  const [adminEmail, setAdminEmail] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [heroError, setHeroError] = useState(false);

  const bannerSrc = settings?.bannerUrl || '/src/assets/images/pronojiwo_lumajang_hero_1798122319141.jpg';

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      setSessionToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk ke aplikasi.');
    } finally {
      setBusy(false);
    }
  }

  async function handleClaimAdmin(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (adminPassword !== adminConfirm) {
      setErrorMsg('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({
          email: adminEmail.trim(),
          fullName: adminName.trim(),
          password: adminPassword,
        }),
      });
      setSessionToken(res.token);
      onAdminClaimed();
      onNotify('success', 'Akun Admin awal berhasil dibuat dan diamankan.');
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat akun Admin awal.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-12 items-stretch">
      {/* Left editorial hero column */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between overflow-hidden bg-[#14532D] p-12 text-white">
        {!heroError && bannerSrc && (
          <img
            src={bannerSrc}
            alt="Panorama Tumpak Sewu dan Gunung Semeru, Kecamatan Pronojiwo, Kabupaten Lumajang"
            referrerPolicy="no-referrer"
            onError={() => setHeroError(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B2E1A]/88 via-[#0B2E1A]/25 to-[#0B2E1A]/30" />

        <div className="relative z-10 text-xs font-medium tracking-wider text-emerald-100">
          {settings?.identityLine || 'KABUPATEN LUMAJANG · KECAMATAN PRONOJIWO · DESA SUPITURANG'}
        </div>

        <div className="relative z-10 max-w-xl">
          <h1 className="font-display text-4xl font-bold leading-tight text-white text-balance">
            Presensi &amp; Penilaian Kinerja Perangkat Desa Supiturang
          </h1>
          <p className="mt-4 text-base leading-relaxed text-emerald-50/90">
            Pencatatan kehadiran harian ber-timestamp zona waktu Asia/Jakarta, pelaporan kinerja
            berbasis Tupoksi Peraturan Bupati Lumajang Nomor 35 Tahun 2016, evaluasi bulanan, dan
            arsip cetak resmi F4.
          </p>
        </div>
      </div>

      {/* Right authentication panel */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 bg-white">
        <div className="mx-auto w-full max-w-sm">
          <BrandMark settings={settings} size="lg" centered showTitle />

          {needsAdminSetup && (
            <div className="mt-6 flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('claim');
                  setErrorMsg(null);
                }}
                className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'claim' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Aktivasi Admin Awal
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                }}
                className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Masuk Akun
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
              {errorMsg}
            </div>
          )}

          {mode === 'claim' && needsAdminSetup ? (
            <form onSubmit={handleClaimAdmin} className="mt-6 space-y-4">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 leading-relaxed flex gap-2.5">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-[#14532D]" />
                <span>
                  Belum ada akun Admin. Buat email dan kata sandi Admin pertama Anda di sini. Form
                  ini otomatis terkunci setelah Admin pertama berhasil diaktifkan.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap Admin
                </label>
                <input
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="Contoh: Admin Pemerintah Desa"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Admin
                </label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@desasupiturang.id"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kata Sandi Admin (min. 8 karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ulangi Kata Sandi Admin
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={adminConfirm}
                  onChange={(e) => setAdminConfirm(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#14532D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50 transition-colors"
              >
                {busy ? 'Mengaktifkan...' : 'Aktifkan Akun Admin'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-identifier" className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap (Perangkat) atau Email (Admin)
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Contoh: AHMAD MURIYANTO"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 mb-1">
                  Kata Sandi / NRP Awal (tanpa spasi)
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPwd ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    aria-label={showPwd ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#14532D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50 transition-colors"
              >
                {busy ? 'Memeriksa...' : 'Masuk'}
              </button>

              <p className="text-xs text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
                Perangkat desa masuk pertama kali memakai <strong>Nama Lengkap</strong> dan{' '}
                <strong>NRP tanpa spasi</strong>, lalu wajib mengganti kata sandi pada login
                pertama.
              </p>
            </form>
          )}

          <div className="mt-5">
            <PWAInstallButton variant="full" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function ForcePasswordChangeView({
  user,
  settings,
  onChanged,
  onLogout,
}: {
  user: UserProfile;
  settings: AppSettings | null;
  onChanged: (u: UserProfile) => void;
  onLogout: () => void;
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (newPassword !== confirmPassword) {
      setErrorMsg('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      onChanged(res.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengganti kata sandi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8">
        <BrandMark settings={settings} size="sm" centered />
        <div className="mt-5 flex items-center gap-2.5">
          <KeyRound className="h-5 w-5 text-[#14532D]" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            Wajib Ganti Kata Sandi Awal
          </h2>
        </div>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Selamat datang, <strong>{user.fullName}</strong> ({user.positionLabel}). Demi keamanan
          akun, silakan ganti NRP/kata sandi awal Anda dengan kata sandi baru minimal 8 karakter.
        </p>

        {errorMsg && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              NRP / Kata Sandi Saat Ini
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Kata Sandi Baru (minimal 8 karakter)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ulangi Kata Sandi Baru
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#14532D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
          >
            {busy ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Keluar
          </button>
        </form>
      </div>
    </div>
  );
}
