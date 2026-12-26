import { useState } from 'react';
import { RotateCcw, Save, SlidersHorizontal, X } from 'lucide-react';
import type {
  AppSettings,
  KopBorderStyle,
  LogoColorMode,
  PaperPreset,
  PrintFontFamily,
  PrintOrientation,
  PrintSettings,
} from '../lib/types.ts';
import {
  DEFAULT_PRINT_SETTINGS,
  formatMarginsSummary,
  PAPER_PRESETS,
  resolveKopContent,
  resolvePaperSizeMm,
} from '../lib/printSettings.ts';

type EditorTab = 'paper' | 'kop' | 'typography';

interface PrintSettingsEditorProps {
  value: PrintSettings;
  settings: AppSettings | null;
  onChange: (next: PrintSettings) => void;
  onSave?: (next: PrintSettings) => Promise<void>;
  onClose?: () => void;
  saving?: boolean;
  canSave?: boolean;
  compact?: boolean;
}

export function PrintSettingsEditor({
  value,
  settings,
  onChange,
  onSave,
  onClose,
  saving = false,
  canSave = false,
  compact = false,
}: PrintSettingsEditorProps) {
  const [tab, setTab] = useState<EditorTab>('paper');
  const resolvedPaper = resolvePaperSizeMm(value);
  const kopDefaults = resolveKopContent(settings, DEFAULT_PRINT_SETTINGS);

  function update<K extends keyof PrintSettings>(key: K, fieldVal: PrintSettings[K]) {
    onChange({ ...value, [key]: fieldVal });
  }

  function handlePresetChange(preset: PaperPreset) {
    if (preset === 'custom') {
      update('paperPreset', 'custom');
      return;
    }
    const spec = PAPER_PRESETS[preset];
    onChange({
      ...value,
      paperPreset: preset,
      paperWidthCm: spec.widthCm,
      paperHeightCm: spec.heightCm,
    });
  }

  function handleNum(
    key: keyof PrintSettings,
    raw: string,
    min: number,
    max: number,
    fallback: number,
  ) {
    const parsed = Number(raw.replace(',', '.'));
    if (!Number.isFinite(parsed)) {
      update(key, fallback as PrintSettings[typeof key]);
      return;
    }
    update(key, Math.min(max, Math.max(min, parsed)) as PrintSettings[typeof key]);
  }

  function handleReset() {
    onChange({ ...DEFAULT_PRINT_SETTINGS });
  }

  return (
    <div
      className={`no-print rounded-xl border border-emerald-200 bg-emerald-50/40 ${
        compact ? 'mb-4 p-4' : 'p-5 bg-white border-slate-200'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#14532D] text-white shrink-0">
            <SlidersHorizontal className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">Pengaturan Kertas, Kop &amp; Cetak</h3>
            <p className="text-[11px] text-slate-600 truncate">
              {resolvedPaper.label} · Margin {formatMarginsSummary(value)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Standar F4
          </button>

          {canSave && onSave && (
            <button
              type="button"
              disabled={saving}
              onClick={() => onSave(value)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Menyimpan...' : 'Simpan Permanen'}
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel edit cetak"
              className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category tabs */}
      <div className="mt-3 flex flex-wrap gap-1 rounded-lg bg-slate-200/70 p-1 w-fit">
        {(
          [
            { id: 'paper', label: 'Kertas & Margin' },
            { id: 'kop', label: 'Kop Surat & Logo' },
            { id: 'typography', label: 'Huruf & Tanda Tangan' },
          ] as { id: EditorTab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-white text-[#14532D] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PAPER & MARGINS */}
      {tab === 'paper' && (
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5">
            <div className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Ukuran &amp; Orientasi Kertas
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Preset Kertas</span>
                <select
                  value={value.paperPreset}
                  onChange={(e) => handlePresetChange(e.target.value as PaperPreset)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#14532D] focus:outline-none"
                >
                  <option value="F4">F4 / Folio (21 × 33 cm)</option>
                  <option value="A4">A4 (21 × 29,7 cm)</option>
                  <option value="Letter">Letter (21,59 × 27,94 cm)</option>
                  <option value="Legal">Legal (21,59 × 35,56 cm)</option>
                  <option value="custom">Ukuran Kustom (cm)</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">Orientasi</span>
                <select
                  value={value.orientation}
                  onChange={(e) => update('orientation', e.target.value as PrintOrientation)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#14532D] focus:outline-none"
                >
                  <option value="portrait">Portrait (Tegak)</option>
                  <option value="landscape">Landscape (Mendatar)</option>
                </select>
              </label>
            </div>

            {value.paperPreset === 'custom' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Lebar Kertas (cm)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="10"
                    max="50"
                    value={value.paperWidthCm}
                    onChange={(e) =>
                      handleNum('paperWidthCm', e.target.value, 10, 50, DEFAULT_PRINT_SETTINGS.paperWidthCm)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Tinggi Kertas (cm)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="10"
                    max="60"
                    value={value.paperHeightCm}
                    onChange={(e) =>
                      handleNum('paperHeightCm', e.target.value, 10, 60, DEFAULT_PRINT_SETTINGS.paperHeightCm)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5">
            <div className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Margin Kertas (cm)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Atas</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.3"
                  max="6"
                  value={value.marginTopCm}
                  onChange={(e) =>
                    handleNum('marginTopCm', e.target.value, 0.3, 6, DEFAULT_PRINT_SETTINGS.marginTopCm)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Bawah</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.3"
                  max="6"
                  value={value.marginBottomCm}
                  onChange={(e) =>
                    handleNum('marginBottomCm', e.target.value, 0.3, 6, DEFAULT_PRINT_SETTINGS.marginBottomCm)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Kiri</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.3"
                  max="6"
                  value={value.marginLeftCm}
                  onChange={(e) =>
                    handleNum('marginLeftCm', e.target.value, 0.3, 6, DEFAULT_PRINT_SETTINGS.marginLeftCm)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Kanan</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.3"
                  max="6"
                  value={value.marginRightCm}
                  onChange={(e) =>
                    handleNum('marginRightCm', e.target.value, 0.3, 6, DEFAULT_PRINT_SETTINGS.marginRightCm)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                />
              </label>
            </div>
            <p className="text-[11px] text-slate-500">
              Standar dokumen ini: Atas 1 cm, Bawah 1 cm, Kiri 2 cm, Kanan 1 cm.
            </p>
          </div>
        </div>
      )}

      {/* TAB 2: KOP SURAT & LOGO */}
      {tab === 'kop' && (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  Teks Kop Surat
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={value.showKop}
                    onChange={(e) => update('showKop', e.target.checked)}
                    className="rounded border-slate-300 text-[#14532D]"
                  />
                  Tampilkan Kop
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Baris 1 (Pemerintah Kabupaten)</span>
                <input
                  type="text"
                  value={value.kopLine1}
                  onChange={(e) => update('kopLine1', e.target.value)}
                  placeholder={kopDefaults.line1}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Baris 2 (Kecamatan)</span>
                <input
                  type="text"
                  value={value.kopLine2}
                  onChange={(e) => update('kopLine2', e.target.value)}
                  placeholder={kopDefaults.line2}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Baris 3 (Nama Desa)</span>
                <input
                  type="text"
                  value={value.kopLine3}
                  onChange={(e) => update('kopLine3', e.target.value)}
                  placeholder={kopDefaults.line3}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Alamat, Telp &amp; Fax</span>
                <input
                  type="text"
                  value={value.kopAddress}
                  onChange={(e) => update('kopAddress', e.target.value)}
                  placeholder={kopDefaults.addressLine}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Email Kop (kosong = sembunyi)</span>
                  <input
                    type="text"
                    value={value.kopEmail}
                    onChange={(e) => update('kopEmail', e.target.value)}
                    placeholder="pmdsupiturang@gmail.com"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Kota &amp; Kode Pos</span>
                  <input
                    type="text"
                    value={value.kopPostal}
                    onChange={(e) => update('kopPostal', e.target.value)}
                    placeholder="Supiturang, Pronojiwo 67374"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                  />
                </label>
              </div>
              <p className="text-[11px] text-slate-500">
                Biarkan Baris 1–3 atau Alamat kosong untuk mengikuti data otomatis dari Identitas Desa.
              </p>
            </div>

            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Logo, Garis &amp; Ukuran Huruf Kop
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Warna Logo</span>
                  <select
                    value={value.logoColorMode}
                    onChange={(e) => update('logoColorMode', e.target.value as LogoColorMode)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                  >
                    <option value="color">Berwarna</option>
                    <option value="grayscale">Hitam Putih</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Garis Bawah Kop</span>
                  <select
                    value={value.kopBorderStyle}
                    onChange={(e) => update('kopBorderStyle', e.target.value as KopBorderStyle)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                  >
                    <option value="double">Garis Ganda</option>
                    <option value="single">Garis Tunggal</option>
                    <option value="none">Tanpa Garis</option>
                  </select>
                </label>
                <div className="flex flex-col justify-end gap-1.5 pb-1">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={value.showLogo}
                      onChange={(e) => update('showLogo', e.target.checked)}
                      className="rounded border-slate-300 text-[#14532D]"
                    />
                    Tampilkan Logo
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={value.kopBold}
                      onChange={(e) => update('kopBold', e.target.checked)}
                      className="rounded border-slate-300 text-[#14532D]"
                    />
                    Huruf Kop Tebal
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Baris 1 (pt)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="8"
                    max="28"
                    value={value.kopFontSizeLine1}
                    onChange={(e) =>
                      handleNum('kopFontSizeLine1', e.target.value, 8, 28, DEFAULT_PRINT_SETTINGS.kopFontSizeLine1)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Baris 2 (pt)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="9"
                    max="32"
                    value={value.kopFontSizeLine2}
                    onChange={(e) =>
                      handleNum('kopFontSizeLine2', e.target.value, 9, 32, DEFAULT_PRINT_SETTINGS.kopFontSizeLine2)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Baris 3 (pt)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="10"
                    max="36"
                    value={value.kopFontSizeLine3}
                    onChange={(e) =>
                      handleNum('kopFontSizeLine3', e.target.value, 10, 36, DEFAULT_PRINT_SETTINGS.kopFontSizeLine3)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Alamat (pt)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="6"
                    max="16"
                    value={value.kopFontSizeAddress}
                    onChange={(e) =>
                      handleNum('kopFontSizeAddress', e.target.value, 6, 16, DEFAULT_PRINT_SETTINGS.kopFontSizeAddress)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TYPOGRAPHY & SIGNATURES */}
      {tab === 'typography' && (
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5">
            <div className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Jenis &amp; Ukuran Huruf Isi Dokumen
            </div>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Jenis Huruf (Font)</span>
              <select
                value={value.fontFamily}
                onChange={(e) => update('fontFamily', e.target.value as PrintFontFamily)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-[#14532D] focus:outline-none"
              >
                <option value="sans">Arial / Sans-serif (Standar Resmi)</option>
                <option value="serif">Times New Roman / Serif</option>
                <option value="modern">Calibri / Modern</option>
              </select>
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Judul (pt)</span>
                <input
                  type="number"
                  step="0.5"
                  min="8"
                  max="22"
                  value={value.titleFontSize}
                  onChange={(e) =>
                    handleNum('titleFontSize', e.target.value, 8, 22, DEFAULT_PRINT_SETTINGS.titleFontSize)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Isi / Tabel (pt)</span>
                <input
                  type="number"
                  step="0.5"
                  min="6.5"
                  max="16"
                  value={value.bodyFontSize}
                  onChange={(e) =>
                    handleNum('bodyFontSize', e.target.value, 6.5, 16, DEFAULT_PRINT_SETTINGS.bodyFontSize)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Tanda Tangan (pt)</span>
                <input
                  type="number"
                  step="0.5"
                  min="7"
                  max="16"
                  value={value.signatureFontSize}
                  onChange={(e) =>
                    handleNum('signatureFontSize', e.target.value, 7, 16, DEFAULT_PRINT_SETTINGS.signatureFontSize)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                />
              </label>
            </div>
          </div>

          <div className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Blok Tanda Tangan
              </span>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={value.showSignatures}
                  onChange={(e) => update('showSignatures', e.target.checked)}
                  className="rounded border-slate-300 text-[#14532D]"
                />
                Tampilkan
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Kota Tanggal</span>
                <input
                  type="text"
                  value={value.signaturePlace}
                  onChange={(e) => update('signaturePlace', e.target.value)}
                  placeholder="Supiturang"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Label Kiri</span>
                <input
                  type="text"
                  value={value.signatureLeftLabel}
                  onChange={(e) => update('signatureLeftLabel', e.target.value)}
                  placeholder="Mengetahui,"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Ruang TTD (mm)</span>
                <input
                  type="number"
                  step="1"
                  min="6"
                  max="40"
                  value={value.signatureSpaceMm}
                  onChange={(e) =>
                    handleNum('signatureSpaceMm', e.target.value, 6, 40, DEFAULT_PRINT_SETTINGS.signatureSpaceMm)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs tabular-nums focus:border-[#14532D] focus:outline-none"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Jabatan Kiri (override)</span>
                <input
                  type="text"
                  value={value.signatureLeftTitle}
                  onChange={(e) => update('signatureLeftTitle', e.target.value)}
                  placeholder={settings?.headTitle || 'KEPALA DESA SUPITURANG'}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Nama Kiri (override)</span>
                <input
                  type="text"
                  value={value.signatureLeftName}
                  onChange={(e) => update('signatureLeftName', e.target.value)}
                  placeholder={settings?.headName || 'NURUL YAKIN PRIBADI'}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Jabatan Kanan (Rekap Harian)</span>
                <input
                  type="text"
                  value={value.signatureRightTitleDaily}
                  onChange={(e) => update('signatureRightTitleDaily', e.target.value)}
                  placeholder="Admin / Sekretaris Desa"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Nama Kanan (Rekap Harian)</span>
                <input
                  type="text"
                  value={value.signatureRightNameDaily}
                  onChange={(e) => update('signatureRightNameDaily', e.target.value)}
                  placeholder="( ........................................ )"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#14532D] focus:outline-none"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {!canSave && compact && (
        <p className="mt-3 text-[11px] text-slate-600">
          Perubahan di atas langsung diterapkan pada pratinjau, cetak browser, unduhan PDF, dan Word sesi ini. Hanya Admin yang dapat menyimpan pengaturan sebagai standar permanen.
        </p>
      )}
    </div>
  );
}
