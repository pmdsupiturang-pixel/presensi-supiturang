import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, KeyRound } from 'lucide-react';
import { apiRequest, compressImageFile } from '../lib/api.ts';
import type { UserProfile } from '../lib/types.ts';
import { AuthImage } from './AuthImage.tsx';

interface ProfilePageProps {
  user: UserProfile;
  onUserUpdated: (u: UserProfile) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function ProfilePage({ user, onUserUpdated, onNotify }: ProfilePageProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  async function handleAvatarUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 512, 0.85);
      const res = await apiRequest<{ user: UserProfile }>('/api/me/avatar', {
        method: 'PUT',
        body: JSON.stringify({ photoDataUrl: dataUrl }),
      });
      onUserUpdated(res.user);
      onNotify('success', 'Foto profil Anda berhasil diperbarui.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memperbarui foto profil.');
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      onNotify('error', 'Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setSavingPwd(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      onUserUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onNotify('success', 'Kata sandi akun berhasil diperbarui.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengganti kata sandi.');
    } finally {
      setSavingPwd(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-slate-200">
        <h1 className="font-display text-2xl font-bold text-slate-900">Profil Saya</h1>
        <p className="mt-1 text-sm text-slate-600">
          Lihat data jabatan, perbarui foto profil, dan ubah kata sandi akun Anda.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex items-center gap-4">
            <div className="h-20 w-20 rounded-full overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center shrink-0">
              {user.avatarMediaId ? (
                <AuthImage
                  mediaId={user.avatarMediaId}
                  alt={user.fullName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-xl font-bold text-slate-500">
                  {user.fullName.slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">{user.fullName}</h2>
              <p className="text-sm text-slate-600">{user.positionLabel}</p>
              <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Camera className="h-3.5 w-3.5" />
                Ganti Foto
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleAvatarUpload}
                />
              </label>
            </div>
          </div>

          <dl className="divide-y divide-slate-100 text-sm">
            <div className="flex justify-between py-2.5">
              <dt className="text-slate-500">Username / Email</dt>
              <dd className="font-medium text-slate-900">{user.email || user.username}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-slate-500">NRP</dt>
              <dd className="font-mono tabular-nums text-slate-900">{user.nrp || '-'}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-slate-500">Peran Akun</dt>
              <dd className="font-medium text-slate-900">
                {user.role === 'admin' ? 'Admin' : 'Perangkat Desa'}
              </dd>
            </div>
          </dl>
        </div>

        <form
          onSubmit={handleChangePassword}
          className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-4 max-w-xl"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-[#14532D]" />
            <h2 className="font-display text-base font-bold text-slate-900">Ganti Kata Sandi</h2>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Kata Sandi Saat Ini
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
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
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Konfirmasi Kata Sandi Baru
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={savingPwd}
            className="rounded-lg bg-[#14532D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
          >
            {savingPwd ? 'Menyimpan...' : 'Perbarui Kata Sandi'}
          </button>
        </form>
      </div>
    </div>
  );
}
