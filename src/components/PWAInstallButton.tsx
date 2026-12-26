import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'header' | 'full';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'full'
            ? 'w-full flex items-center justify-center gap-2 rounded-lg border border-[#14532D]/25 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-[#14532D] hover:bg-emerald-100 transition-colors'
            : 'flex items-center gap-1.5 rounded-lg border border-[#14532D]/25 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>{variant === 'full' ? 'Pasang Aplikasi di HP' : 'Pasang App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'full'
              ? 'w-full flex items-center justify-center gap-2 rounded-lg border border-[#14532D]/25 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-[#14532D] hover:bg-emerald-100 transition-colors'
              : 'flex items-center gap-1.5 rounded-lg border border-[#14532D]/25 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0'
          }
        >
          <Share className="h-3.5 w-3.5 shrink-0" />
          <span>{variant === 'full' ? 'Pasang di iPhone / iPad' : 'Pasang App'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Pasang di iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal list-inside leading-relaxed">
                <li>
                  Buka aplikasi ini di browser <strong>Safari</strong>.
                </li>
                <li>
                  Ketuk ikon <strong>Bagikan (Share)</strong> di bagian bawah layar.
                </li>
                <li>
                  Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong>.
                </li>
                <li>
                  Ketuk <strong>Tambah</strong> — ikon Desa Supiturang akan muncul di beranda HP.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#14532D] py-2 text-sm font-semibold text-white hover:bg-[#166534] transition-colors"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
