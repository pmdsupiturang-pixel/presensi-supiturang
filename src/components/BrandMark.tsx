import { useState } from 'react';
import { Shield } from 'lucide-react';
import type { AppSettings } from '../lib/types.ts';

interface BrandMarkProps {
  settings: AppSettings | null;
  size?: 'sm' | 'md' | 'lg';
  centered?: boolean;
  showTitle?: boolean;
}

export function BrandMark({ settings, size = 'md', centered = false, showTitle = false }: BrandMarkProps) {
  const [imgError, setImgError] = useState(false);
  const logoSrc = settings?.logoUrl || '/assets/aistudio/Lambang_Kabupaten_Lumajang_f6bc338d.png';
  const identityLine =
    settings?.identityLine || 'KABUPATEN LUMAJANG · KECAMATAN PRONOJIWO · DESA SUPITURANG';

  const imgClass =
    size === 'lg'
      ? 'h-24 w-auto max-w-[120px]'
      : size === 'sm'
        ? 'h-12 w-auto max-w-[60px]'
        : 'h-16 w-auto max-w-[84px]';

  return (
    <div className={`flex flex-col ${centered ? 'items-center text-center' : 'items-start text-left'} gap-2`}>
      {!imgError && logoSrc ? (
        <img
          src={logoSrc}
          alt={`Logo ${settings?.villageName || 'Desa Supiturang'}`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${imgClass} object-contain shrink-0`}
        />
      ) : (
        <div
          className={`${size === 'lg' ? 'h-20 w-20' : 'h-12 w-12'} flex items-center justify-center rounded-lg bg-[#14532D]/10 text-[#14532D]`}
        >
          <Shield className={size === 'lg' ? 'h-10 w-10' : 'h-6 w-6'} />
        </div>
      )}

      {showTitle && (
        <div className="font-display text-lg font-bold tracking-tight text-slate-900 text-balance">
          {settings?.appTitle || 'Presensi & Kinerja Desa'}
        </div>
      )}

      <p
        className={`${size === 'sm' ? 'text-[10px]' : 'text-[11px]'} font-semibold tracking-wider text-slate-600 leading-relaxed max-w-[260px]`}
      >
        {identityLine}
      </p>
    </div>
  );
}
