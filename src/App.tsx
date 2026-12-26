import { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck,
  ClipboardList,
  FileBarChart2,
  LogOut,
  Menu,
  Settings,
  UserCircle,
  X,
} from 'lucide-react';
import { apiRequest, setSessionToken } from './lib/api.ts';
import type { AppSettings, UserProfile } from './lib/types.ts';
import { BrandMark } from './components/BrandMark.tsx';
import { ForcePasswordChangeView, LoginView } from './components/LoginView.tsx';
import { AttendancePage } from './components/AttendancePage.tsx';
import { ReportsPage } from './components/ReportsPage.tsx';
import { EvaluationPage } from './components/EvaluationPage.tsx';
import { AdminPage } from './components/AdminPage.tsx';
import { ProfilePage } from './components/ProfilePage.tsx';
import { Toast, type ToastMessage } from './components/Toast.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';

type PageKey = 'attendance' | 'reports' | 'evaluation' | 'admin' | 'profile';

export default function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [activePage, setActivePage] = useState<PageKey>('attendance');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), type, text });
  }, []);

  const loadPublicSettings = useCallback(async () => {
    try {
      const res = await apiRequest<{
        settings: AppSettings | null;
        needsAdminSetup: boolean;
      }>('/api/public/settings');
      setSettings(res.settings);
      setNeedsAdminSetup(res.needsAdminSetup);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat pengaturan awal.');
    } finally {
      setBootLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadPublicSettings();
  }, [loadPublicSettings]);

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout failure; clear local session regardless
    }
    setSessionToken(null);
    setUser(null);
    setActivePage('attendance');
  }

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-600">Memuat aplikasi Desa Supiturang...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginView
          settings={settings}
          needsAdminSetup={needsAdminSetup}
          onAuthenticated={(u) => {
            setUser(u);
            setActivePage('attendance');
          }}
          onAdminClaimed={() => setNeedsAdminSetup(false)}
          onNotify={notify}
        />
        <OfflineIndicator />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (user.mustChangePassword) {
    return (
      <>
        <ForcePasswordChangeView
          user={user}
          settings={settings}
          onChanged={(u) => {
            setUser(u);
            notify('success', 'Kata sandi baru tersimpan. Selamat bekerja.');
          }}
          onLogout={handleLogout}
        />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const navItems: { key: PageKey; label: string; icon: typeof CalendarCheck; adminOnly?: boolean }[] = [
    { key: 'attendance', label: 'Presensi', icon: CalendarCheck },
    { key: 'reports', label: 'Laporan Harian', icon: ClipboardList },
    { key: 'evaluation', label: 'Evaluasi Bulanan', icon: FileBarChart2 },
    { key: 'admin', label: 'Panel Admin', icon: Settings, adminOnly: true },
    { key: 'profile', label: 'Profil Saya', icon: UserCircle },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || user.role === 'admin');
  const activeLabel = visibleNav.find((n) => n.key === activePage)?.label || 'Presensi';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between border-r border-slate-200 bg-white p-5">
        <div className="space-y-6">
          <div className="pb-4 border-b border-slate-100">
            <BrandMark settings={settings} size="sm" />
          </div>

          <nav className="space-y-1" aria-label="Menu Utama">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActivePage(item.key)}
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#14532D] text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-100 pt-4 space-y-3">
          <div>
            <div className="text-sm font-semibold text-slate-900 truncate">{user.fullName}</div>
            <div className="text-xs text-slate-500 truncate">{user.positionLabel}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/45" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-64 max-w-[82vw] bg-white p-5 flex flex-col justify-between shadow-xl">
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                <BrandMark settings={settings} size="sm" />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Tutup menu"
                  className="rounded p-1 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="space-y-1">
                {visibleNav.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setActivePage(item.key);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                        active ? 'bg-[#14532D] text-white' : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="border-t border-slate-100 pt-4 space-y-2.5">
              <div className="text-sm font-semibold text-slate-900">{user.fullName}</div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact 1-row top bar */}
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 lg:px-8 h-14 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden rounded-lg p-1.5 text-slate-700 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>{settings?.villageName || 'Desa Supiturang'}</span>
              <span className="mx-2" aria-hidden="true">/</span>
              <strong className="text-slate-900">{activeLabel}</strong>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <PWAInstallButton variant="header" />
            <span className="hidden sm:inline text-xs text-slate-600 whitespace-nowrap">
              {user.fullName}
            </span>
            <button
              type="button"
              onClick={() => setActivePage('profile')}
              className="text-xs font-semibold text-[#14532D] hover:underline whitespace-nowrap shrink-0"
            >
              Profil
            </button>
          </div>
        </header>

        <OfflineIndicator />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto print:p-0 print:m-0 print:max-w-none">
          {activePage === 'attendance' && (
            <AttendancePage
              user={user}
              settings={settings}
              onSettingsUpdated={setSettings}
              onNotify={notify}
            />
          )}
          {activePage === 'reports' && (
            <ReportsPage
              user={user}
              settings={settings}
              onSettingsUpdated={setSettings}
              onNotify={notify}
            />
          )}
          {activePage === 'evaluation' && (
            <EvaluationPage
              user={user}
              settings={settings}
              onSettingsUpdated={setSettings}
              onNotify={notify}
            />
          )}
          {activePage === 'admin' && user.role === 'admin' && (
            <AdminPage
              settings={settings}
              onSettingsUpdated={setSettings}
              onNotify={notify}
            />
          )}
          {activePage === 'profile' && (
            <ProfilePage user={user} onUserUpdated={setUser} onNotify={notify} />
          )}
        </main>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
