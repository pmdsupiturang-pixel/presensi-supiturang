import type { AppSettings, PrintSettings } from './types.ts';

export const DEFAULT_KOP_ADDRESS = 'Jl. Ampera No. 87 Dusun Gumukmas. Telp.(033).Fax.(0334).';
export const DEFAULT_KOP_EMAIL = 'pmdsupiturang@gmail.com';
export const DEFAULT_KOP_POSTAL = 'Supiturang, Pronojiwo 67374';

export const PAPER_PRESETS: Record<
  Exclude<PrintSettings['paperPreset'], 'custom'>,
  { label: string; widthCm: number; heightCm: number }
> = {
  F4: { label: 'F4 / Folio (21 × 33 cm)', widthCm: 21, heightCm: 33 },
  A4: { label: 'A4 (21 × 29,7 cm)', widthCm: 21, heightCm: 29.7 },
  Letter: { label: 'Letter (21,59 × 27,94 cm)', widthCm: 21.59, heightCm: 27.94 },
  Legal: { label: 'Legal (21,59 × 35,56 cm)', widthCm: 21.59, heightCm: 35.56 },
};

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  paperPreset: 'F4',
  paperWidthCm: 21,
  paperHeightCm: 33,
  orientation: 'portrait',
  marginTopCm: 1,
  marginBottomCm: 1,
  marginLeftCm: 2,
  marginRightCm: 1,

  showKop: true,
  kopLine1: '',
  kopLine2: '',
  kopLine3: '',
  kopAddress: '',
  kopEmail: DEFAULT_KOP_EMAIL,
  kopPostal: DEFAULT_KOP_POSTAL,
  showLogo: true,
  logoColorMode: 'color',
  kopBorderStyle: 'double',
  kopBold: false,
  kopFontSizeLine1: 13.5,
  kopFontSizeLine2: 17,
  kopFontSizeLine3: 20,
  kopFontSizeAddress: 8.5,

  fontFamily: 'sans',
  titleFontSize: 11.5,
  bodyFontSize: 9,
  signatureFontSize: 9.5,

  showSignatures: true,
  signaturePlace: 'Supiturang',
  signatureLeftLabel: 'Mengetahui,',
  signatureLeftTitle: '',
  signatureLeftName: '',
  signatureRightTitleDaily: 'Admin / Sekretaris Desa',
  signatureRightNameDaily: '( ........................................ )',
  signatureSpaceMm: 16,
};

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function asStr(v: unknown, fallback: string): string {
  return typeof v === 'string' ? v : fallback;
}

function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

export function resolvePrintSettings(raw?: Partial<PrintSettings> | null): PrintSettings {
  const d = DEFAULT_PRINT_SETTINGS;
  if (!raw || typeof raw !== 'object') return { ...d };

  const preset: PrintSettings['paperPreset'] =
    raw.paperPreset === 'F4' ||
    raw.paperPreset === 'A4' ||
    raw.paperPreset === 'Letter' ||
    raw.paperPreset === 'Legal' ||
    raw.paperPreset === 'custom'
      ? raw.paperPreset
      : d.paperPreset;

  const orientation: PrintSettings['orientation'] =
    raw.orientation === 'landscape' ? 'landscape' : 'portrait';

  const logoColorMode: PrintSettings['logoColorMode'] =
    raw.logoColorMode === 'grayscale' ? 'grayscale' : 'color';

  const kopBorderStyle: PrintSettings['kopBorderStyle'] =
    raw.kopBorderStyle === 'single' || raw.kopBorderStyle === 'none'
      ? raw.kopBorderStyle
      : 'double';

  const fontFamily: PrintSettings['fontFamily'] =
    raw.fontFamily === 'serif' || raw.fontFamily === 'modern'
      ? raw.fontFamily
      : 'sans';

  return {
    paperPreset: preset,
    paperWidthCm: clampNum(raw.paperWidthCm, 10, 50, d.paperWidthCm),
    paperHeightCm: clampNum(raw.paperHeightCm, 10, 60, d.paperHeightCm),
    orientation,
    marginTopCm: clampNum(raw.marginTopCm, 0.3, 6, d.marginTopCm),
    marginBottomCm: clampNum(raw.marginBottomCm, 0.3, 6, d.marginBottomCm),
    marginLeftCm: clampNum(raw.marginLeftCm, 0.3, 6, d.marginLeftCm),
    marginRightCm: clampNum(raw.marginRightCm, 0.3, 6, d.marginRightCm),

    showKop: asBool(raw.showKop, d.showKop),
    kopLine1: asStr(raw.kopLine1, d.kopLine1),
    kopLine2: asStr(raw.kopLine2, d.kopLine2),
    kopLine3: asStr(raw.kopLine3, d.kopLine3),
    kopAddress: asStr(raw.kopAddress, d.kopAddress),
    kopEmail: asStr(raw.kopEmail, d.kopEmail),
    kopPostal: asStr(raw.kopPostal, d.kopPostal),
    showLogo: asBool(raw.showLogo, d.showLogo),
    logoColorMode,
    kopBorderStyle,
    kopBold: asBool(raw.kopBold, d.kopBold),
    kopFontSizeLine1: clampNum(raw.kopFontSizeLine1, 8, 28, d.kopFontSizeLine1),
    kopFontSizeLine2: clampNum(raw.kopFontSizeLine2, 9, 32, d.kopFontSizeLine2),
    kopFontSizeLine3: clampNum(raw.kopFontSizeLine3, 10, 36, d.kopFontSizeLine3),
    kopFontSizeAddress: clampNum(raw.kopFontSizeAddress, 6, 16, d.kopFontSizeAddress),

    fontFamily,
    titleFontSize: clampNum(raw.titleFontSize, 8, 22, d.titleFontSize),
    bodyFontSize: clampNum(raw.bodyFontSize, 6.5, 16, d.bodyFontSize),
    signatureFontSize: clampNum(raw.signatureFontSize, 7, 16, d.signatureFontSize),

    showSignatures: asBool(raw.showSignatures, d.showSignatures),
    signaturePlace: asStr(raw.signaturePlace, d.signaturePlace),
    signatureLeftLabel: asStr(raw.signatureLeftLabel, d.signatureLeftLabel),
    signatureLeftTitle: asStr(raw.signatureLeftTitle, d.signatureLeftTitle),
    signatureLeftName: asStr(raw.signatureLeftName, d.signatureLeftName),
    signatureRightTitleDaily: asStr(raw.signatureRightTitleDaily, d.signatureRightTitleDaily),
    signatureRightNameDaily: asStr(raw.signatureRightNameDaily, d.signatureRightNameDaily),
    signatureSpaceMm: clampNum(raw.signatureSpaceMm, 6, 40, d.signatureSpaceMm),
  };
}

export function resolvePaperSizeMm(ps: PrintSettings): {
  widthMm: number;
  heightMm: number;
  baseWidthCm: number;
  baseHeightCm: number;
  label: string;
} {
  let baseWidthCm = ps.paperWidthCm;
  let baseHeightCm = ps.paperHeightCm;
  if (ps.paperPreset !== 'custom') {
    const p = PAPER_PRESETS[ps.paperPreset];
    baseWidthCm = p.widthCm;
    baseHeightCm = p.heightCm;
  }
  const isLandscape = ps.orientation === 'landscape';
  const widthMm = Math.round((isLandscape ? baseHeightCm : baseWidthCm) * 10 * 10) / 10;
  const heightMm = Math.round((isLandscape ? baseWidthCm : baseHeightCm) * 10 * 10) / 10;
  const presetLabel = ps.paperPreset === 'custom' ? 'Kustom' : ps.paperPreset;
  const orientLabel = isLandscape ? 'Landscape' : 'Portrait';
  return {
    widthMm,
    heightMm,
    baseWidthCm,
    baseHeightCm,
    label: `${presetLabel} ${orientLabel} (${widthMm / 10} × ${heightMm / 10} cm)`,
  };
}

export function cmToMm(cm: number): number {
  return Math.round(cm * 10 * 10) / 10;
}

export function cmToTwips(cm: number): number {
  return Math.round(cm * 566.929);
}

export function resolveKopContent(settings: AppSettings | null, ps: PrintSettings) {
  const isSupiturang =
    !settings?.villageName || settings.villageName.toUpperCase().includes('SUPITURANG');
  const rawAddr = settings?.addressText?.trim() || '';
  const defaultAddress =
    isSupiturang &&
    (!rawAddr || rawAddr.toLowerCase().startsWith('kantor pemerintah desa supiturang'))
      ? DEFAULT_KOP_ADDRESS
      : rawAddr || DEFAULT_KOP_ADDRESS;

  return {
    line1:
      ps.kopLine1.trim() ||
      `PEMERINTAH ${(settings?.regencyName || 'KABUPATEN LUMAJANG').toUpperCase()}`,
    line2: ps.kopLine2.trim() || (settings?.districtName || 'KECAMATAN PRONOJIWO').toUpperCase(),
    line3: ps.kopLine3.trim() || (settings?.villageName || 'DESA SUPITURANG').toUpperCase(),
    addressLine: ps.kopAddress.trim() || defaultAddress,
    emailLine: ps.kopEmail.trim(),
    postalLine: ps.kopPostal.trim(),
    place:
      ps.signaturePlace.trim() ||
      (isSupiturang
        ? 'Supiturang'
        : (settings?.villageName || 'Supiturang').replace(/^desa\s+/i, '').trim() || 'Supiturang'),
    leftLabel: ps.signatureLeftLabel.trim() || 'Mengetahui,',
    leftTitle: ps.signatureLeftTitle.trim() || settings?.headTitle || 'KEPALA DESA SUPITURANG',
    leftName: ps.signatureLeftName.trim() || settings?.headName || 'NURUL YAKIN PRIBADI',
    rightTitleDaily: ps.signatureRightTitleDaily.trim() || 'Admin / Sekretaris Desa',
    rightNameDaily:
      ps.signatureRightNameDaily.trim() || '( ........................................ )',
  };
}

export function getCssFontFamily(fontFamily: PrintSettings['fontFamily']): string {
  if (fontFamily === 'serif') return '"Times New Roman", Times, Georgia, serif';
  if (fontFamily === 'modern') return 'Calibri, "Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
  return 'Arial, Helvetica, sans-serif';
}

export function getDocxFontFamily(fontFamily: PrintSettings['fontFamily']): string {
  if (fontFamily === 'serif') return 'Times New Roman';
  if (fontFamily === 'modern') return 'Calibri';
  return 'Arial';
}

export function getPdfFontFamily(fontFamily: PrintSettings['fontFamily']): 'helvetica' | 'times' {
  return fontFamily === 'serif' ? 'times' : 'helvetica';
}

export function formatMarginsSummary(ps: PrintSettings): string {
  const fmt = (n: number) => String(n).replace('.', ',');
  return `${fmt(ps.marginTopCm)}/${fmt(ps.marginBottomCm)}/${fmt(ps.marginLeftCm)}/${fmt(ps.marginRightCm)} cm`;
}

export function parsePrintSettingsJson(jsonText: string | null | undefined): PrintSettings {
  if (!jsonText) return { ...DEFAULT_PRINT_SETTINGS };
  try {
    const parsed = JSON.parse(jsonText) as Partial<PrintSettings>;
    return resolvePrintSettings(parsed);
  } catch {
    return { ...DEFAULT_PRINT_SETTINGS };
  }
}
