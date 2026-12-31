import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageOrientation,
  Paragraph,
  SectionType,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  formatAttendanceStatusDisplay,
  formatDailySummaryLine,
  formatIndonesianDateClient,
  formatIndonesianPeriodClient,
  getJakartaHolidayInfoClient,
  getSessionToken,
  summarizeDailyAttendanceRows,
} from './api.ts';
import {
  cmToMm,
  cmToTwips,
  getDocxFontFamily,
  getPdfFontFamily,
  resolveKopContent,
  resolvePaperSizeMm,
  resolvePrintSettings,
} from './printSettings.ts';
import type {
  AdminAttendanceRow,
  AppSettings,
  MonthlyEvaluationData,
  PerformanceReport,
  PrintSettings,
} from './types.ts';

interface LoadedImage {
  dataUrl: string;
  bytes: Uint8Array;
  format: 'PNG' | 'JPEG';
  docxType: 'png' | 'jpg';
  width: number;
  height: number;
}

interface LayoutMetrics {
  ps: PrintSettings;
  pageW: number; // mm
  pageH: number; // mm
  marginTop: number; // mm
  marginBottom: number; // mm
  marginLeft: number; // mm
  marginRight: number; // mm
  contentW: number; // mm
  contentCenterX: number; // mm
  pdfFont: 'helvetica' | 'times';
  docxFont: string;
  orientation: 'portrait' | 'landscape';
}

const DEFAULT_LOGO = '/assets/aistudio/Lambang_Kabupaten_Lumajang_f6bc338d.png';

function getMetrics(settings: AppSettings | null, override?: PrintSettings): LayoutMetrics {
  const ps = override ?? resolvePrintSettings(settings?.printSettings);
  const paper = resolvePaperSizeMm(ps);
  const marginTop = cmToMm(ps.marginTopCm);
  const marginBottom = cmToMm(ps.marginBottomCm);
  const marginLeft = cmToMm(ps.marginLeftCm);
  const marginRight = cmToMm(ps.marginRightCm);
  const contentW = Math.max(40, paper.widthMm - marginLeft - marginRight);
  return {
    ps,
    pageW: paper.widthMm,
    pageH: paper.heightMm,
    marginTop,
    marginBottom,
    marginLeft,
    marginRight,
    contentW,
    contentCenterX: marginLeft + contentW / 2,
    pdfFont: getPdfFontFamily(ps.fontFamily),
    docxFont: getDocxFontFamily(ps.fontFamily),
    orientation: ps.orientation,
  };
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function fetchImageAsAsset(url: string, requireAuth = false): Promise<LoadedImage | null> {
  try {
    const headers = new Headers();
    if (requireAuth) {
      const token = getSessionToken();
      if (token) headers.set('Authorization', `Bearer ${token}`);
    }
    const res = await fetch(url, { headers });
    if (!res.ok) return null;
    const blob = await res.blob();
    const mime = (blob.type || '').toLowerCase();

    const objUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gagal membaca dimensi gambar'));
        el.src = objUrl;
      });
      const width = img.naturalWidth || 400;
      const height = img.naturalHeight || 400;
      const isPng = mime.includes('png') || url.toLowerCase().endsWith('.png');
      const isJpeg = mime.includes('jpeg') || mime.includes('jpg') || url.toLowerCase().endsWith('.jpg');

      if (isPng || isJpeg) {
        const arrBuf = await blob.arrayBuffer();
        const bytes = new Uint8Array(arrBuf);
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(blob);
        });
        return {
          dataUrl,
          bytes,
          format: isPng ? 'PNG' : 'JPEG',
          docxType: isPng ? 'png' : 'jpg',
          width,
          height,
        };
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      const bin = atob(dataUrl.split(',')[1] || '');
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return {
        dataUrl,
        bytes,
        format: 'JPEG',
        docxType: 'jpg',
        width,
        height,
      };
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return null;
  }
}

async function convertToGrayscale(asset: LoadedImage): Promise<LoadedImage> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return asset;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memproses logo grayscale'));
      el.src = asset.dataUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || asset.width;
    canvas.height = img.naturalHeight || asset.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return asset;
    ctx.drawImage(img, 0, 0);
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      d[i] = lum;
      d[i + 1] = lum;
      d[i + 2] = lum;
    }
    ctx.putImageData(imgData, 0, 0);
    const dataUrl = canvas.toDataURL('image/png');
    const bin = atob(dataUrl.split(',')[1] || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return {
      dataUrl,
      bytes,
      format: 'PNG',
      docxType: 'png',
      width: canvas.width,
      height: canvas.height,
    };
  } catch {
    return asset;
  }
}

async function loadLogo(
  settings: AppSettings | null,
  ps: PrintSettings,
): Promise<LoadedImage | null> {
  if (!ps.showKop || !ps.showLogo) return null;
  const url = settings?.logoUrl || DEFAULT_LOGO;
  let img = await fetchImageAsAsset(url, false);
  if (!img && url !== DEFAULT_LOGO) {
    img = await fetchImageAsAsset(DEFAULT_LOGO, false);
  }
  if (!img) return null;
  return ps.logoColorMode === 'grayscale' ? convertToGrayscale(img) : img;
}

function fitDimensions(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number,
): { w: number; h: number } {
  if (!srcW || !srcH) return { w: maxW, h: maxH };
  const ratio = Math.min(maxW / srcW, maxH / srcH);
  return { w: Number((srcW * ratio).toFixed(2)), h: Number((srcH * ratio).toFixed(2)) };
}

function getLastTableY(doc: jsPDF, fallback: number): number {
  const maybe = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return typeof maybe?.finalY === 'number' ? maybe.finalY : fallback;
}

function createPdfDoc(m: LayoutMetrics): jsPDF {
  return new jsPDF({
    orientation: m.orientation,
    unit: 'mm',
    format: [m.pageW, m.pageH],
  });
}

function ptToMm(pt: number): number {
  return pt * 0.352778;
}

function drawPdfKopSurat(
  doc: jsPDF,
  settings: AppSettings | null,
  logo: LoadedImage | null,
  m: LayoutMetrics,
): number {
  const { ps } = m;
  if (!ps.showKop) return m.marginTop;

  const kop = resolveKopContent(settings, ps);
  const topY = m.marginTop;
  const weight = ps.kopBold ? 'bold' : 'normal';

  const cap1Mm = ptToMm(ps.kopFontSizeLine1) * 0.72;
  const line1Y = topY + cap1Mm + 0.1;
  const line2Y = line1Y + ptToMm(ps.kopFontSizeLine2) * 1.07;
  const line3Y = line2Y + ptToMm(ps.kopFontSizeLine3) * 1.04;
  const addrY = line3Y + ptToMm(ps.kopFontSizeAddress) * 1.48;

  let cursorY = addrY;
  const hasEmail = Boolean(kop.emailLine);
  const hasPostal = Boolean(kop.postalLine);
  let emailY = cursorY;
  let postalY = cursorY;
  if (hasEmail) {
    emailY = cursorY + ptToMm(ps.kopFontSizeAddress) * 1.25;
    cursorY = emailY;
  }
  if (hasPostal) {
    postalY = cursorY + ptToMm(ps.kopFontSizeAddress) * 1.22;
    cursorY = postalY;
  }

  const textBottomY = cursorY + ptToMm(ps.kopFontSizeAddress) * 0.28;
  const logoTargetH = Math.max(14, textBottomY - topY);

  if (logo) {
    const fitted = fitDimensions(logo.width, logo.height, 26, logoTargetH);
    const logoOffsetY = (logoTargetH - fitted.h) / 2;
    doc.addImage(logo.dataUrl, logo.format, m.marginLeft, topY + logoOffsetY, fitted.w, fitted.h);
  }

  // Always center letterhead text over the FULL content width (same center as bottom border)
  const textCenterX = m.contentCenterX;
  doc.setFont(m.pdfFont, weight);
  doc.setTextColor(0, 0, 0);

  doc.setFontSize(ps.kopFontSizeLine1);
  doc.text(kop.line1, textCenterX, line1Y, { align: 'center' });

  doc.setFontSize(ps.kopFontSizeLine2);
  doc.text(kop.line2, textCenterX, line2Y, { align: 'center' });

  doc.setFontSize(ps.kopFontSizeLine3);
  doc.text(kop.line3, textCenterX, line3Y, { align: 'center' });

  doc.setFont(m.pdfFont, 'normal');
  doc.setFontSize(ps.kopFontSizeAddress);
  doc.text(kop.addressLine, textCenterX, addrY, { align: 'center' });

  if (hasEmail) {
    const prefix = 'email: ';
    const emailW = doc.getTextWidth(kop.emailLine);
    const prefixW = doc.getTextWidth(prefix);
    const startX = textCenterX - (prefixW + emailW) / 2;
    doc.setTextColor(0, 0, 0);
    doc.text(prefix, startX, emailY);
    doc.setTextColor(0, 0, 255);
    doc.text(kop.emailLine, startX + prefixW, emailY);
    doc.setDrawColor(0, 0, 255);
    doc.setLineWidth(0.2);
    doc.line(startX + prefixW, emailY + 0.5, startX + prefixW + emailW, emailY + 0.5);
    doc.setTextColor(0, 0, 0);
  }

  if (hasPostal) {
    doc.setTextColor(0, 0, 0);
    doc.text(kop.postalLine, textCenterX, postalY, { align: 'center' });
  }

  const lineBottom = textBottomY + 2.4;
  if (ps.kopBorderStyle === 'double') {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.7);
    doc.line(m.marginLeft, lineBottom, m.pageW - m.marginRight, lineBottom);
    doc.setLineWidth(0.25);
    doc.line(m.marginLeft, lineBottom + 1.2, m.pageW - m.marginRight, lineBottom + 1.2);
    doc.setTextColor(15, 23, 42);
    return lineBottom + 6.5;
  }
  if (ps.kopBorderStyle === 'single') {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.5);
    doc.line(m.marginLeft, lineBottom, m.pageW - m.marginRight, lineBottom);
    doc.setTextColor(15, 23, 42);
    return lineBottom + 5.5;
  }
  doc.setTextColor(15, 23, 42);
  return lineBottom + 3.5;
}

function drawPdfSignatures(
  doc: jsPDF,
  m: LayoutMetrics,
  startY: number,
  leftTop: string,
  leftRole: string,
  leftName: string,
  rightTop: string,
  rightRole: string,
  rightName: string,
) {
  if (!m.ps.showSignatures) return;
  const sigSpace = m.ps.signatureSpaceMm;
  const totalH = sigSpace + 14;
  let y = startY;
  if (y + totalH > m.pageH - m.marginBottom) {
    doc.addPage();
    y = m.marginTop + 4;
  }
  const leftX = m.marginLeft + m.contentW * 0.23;
  const rightX = m.marginLeft + m.contentW * 0.77;
  doc.setFont(m.pdfFont, 'normal');
  doc.setFontSize(m.ps.signatureFontSize);
  doc.text(leftTop, leftX, y, { align: 'center' });
  doc.text(rightTop, rightX, y, { align: 'center' });
  doc.setFont(m.pdfFont, 'bold');
  doc.text(leftRole, leftX, y + 4.8, { align: 'center' });
  doc.text(rightRole, rightX, y + 4.8, { align: 'center' });

  const nameY = y + 6.5 + sigSpace;
  doc.text(leftName, leftX, nameY, { align: 'center' });
  doc.text(rightName, rightX, nameY, { align: 'center' });
  const lw = doc.getTextWidth(leftName);
  const rw = doc.getTextWidth(rightName);
  doc.setLineWidth(0.25);
  doc.line(leftX - lw / 2, nameY + 1, leftX + lw / 2, nameY + 1);
  doc.line(rightX - rw / 2, nameY + 1, rightX + rw / 2, nameY + 1);
}

// ---------- DOCX Helpers ----------
const THIN_BORDER = { style: BorderStyle.SINGLE, size: 4, color: '1E293B' };
const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const ALL_NO_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
  insideHorizontal: NO_BORDER,
  insideVertical: NO_BORDER,
};
const ALL_TABLE_BORDERS = {
  top: THIN_BORDER,
  bottom: THIN_BORDER,
  left: THIN_BORDER,
  right: THIN_BORDER,
  insideHorizontal: THIN_BORDER,
  insideVertical: THIN_BORDER,
};

function buildDocxKopSurat(
  settings: AppSettings | null,
  logo: LoadedImage | null,
  m: LayoutMetrics,
): Table | null {
  const { ps, docxFont } = m;
  if (!ps.showKop) return null;

  const kop = resolveKopContent(settings, ps);
  const linesCountExtra = (kop.emailLine ? 1 : 0) + (kop.postalLine ? 1 : 0);
  const targetH = Math.round(
    (ps.kopFontSizeLine1 + ps.kopFontSizeLine2 + ps.kopFontSizeLine3) * 1.45 +
      ps.kopFontSizeAddress * (1.6 + linesCountExtra * 1.35),
  );

  const logoCellChildren: Paragraph[] = [];
  if (logo && ps.showLogo) {
    const fitted = fitDimensions(logo.width, logo.height, 92, Math.max(58, targetH));
    logoCellChildren.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { before: 0, after: 0 },
        children: [
          new ImageRun({
            data: logo.bytes,
            type: logo.docxType,
            transformation: { width: Math.round(fitted.w), height: Math.round(fitted.h) },
          }),
        ],
      }),
    );
  } else {
    logoCellChildren.push(new Paragraph({ text: '' }));
  }

  const textParagraphs: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 10, line: Math.round(ps.kopFontSizeLine1 * 17) },
      children: [
        new TextRun({
          text: kop.line1,
          font: docxFont,
          bold: ps.kopBold,
          size: Math.round(ps.kopFontSizeLine1 * 2),
          color: '000000',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 10, line: Math.round(ps.kopFontSizeLine2 * 16) },
      children: [
        new TextRun({
          text: kop.line2,
          font: docxFont,
          bold: ps.kopBold,
          size: Math.round(ps.kopFontSizeLine2 * 2),
          color: '000000',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 40, line: Math.round(ps.kopFontSizeLine3 * 15) },
      children: [
        new TextRun({
          text: kop.line3,
          font: docxFont,
          bold: ps.kopBold,
          size: Math.round(ps.kopFontSizeLine3 * 2),
          color: '000000',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 10, line: Math.round(ps.kopFontSizeAddress * 24) },
      children: [
        new TextRun({
          text: kop.addressLine,
          font: docxFont,
          size: Math.round(ps.kopFontSizeAddress * 2),
          color: '000000',
        }),
      ],
    }),
  ];

  if (kop.emailLine) {
    textParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 10, line: Math.round(ps.kopFontSizeAddress * 24) },
        children: [
          new TextRun({
            text: 'email: ',
            font: docxFont,
            size: Math.round(ps.kopFontSizeAddress * 2),
            color: '000000',
          }),
          new TextRun({
            text: kop.emailLine,
            font: docxFont,
            size: Math.round(ps.kopFontSizeAddress * 2),
            color: '0000FF',
            underline: {},
          }),
        ],
      }),
    );
  }

  if (kop.postalLine) {
    textParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0, line: Math.round(ps.kopFontSizeAddress * 23) },
        children: [
          new TextRun({
            text: kop.postalLine,
            font: docxFont,
            size: Math.round(ps.kopFontSizeAddress * 2),
            color: '000000',
          }),
        ],
      }),
    );
  }

  const bottomBorder =
    ps.kopBorderStyle === 'double'
      ? { style: BorderStyle.DOUBLE, size: 12, color: '000000' }
      : ps.kopBorderStyle === 'single'
        ? { style: BorderStyle.SINGLE, size: 8, color: '000000' }
        : NO_BORDER;

  const sidePct = ps.showLogo && logo ? 14 : 0;
  const midPct = 100 - sidePct * 2;
  const rowCells: TableCell[] =
    sidePct > 0
      ? [
          new TableCell({
            width: { size: sidePct, type: WidthType.PERCENTAGE },
            verticalAlign: 'center',
            borders: ALL_NO_BORDERS,
            margins: { bottom: 90 },
            children: logoCellChildren,
          }),
          new TableCell({
            width: { size: midPct, type: WidthType.PERCENTAGE },
            verticalAlign: 'center',
            borders: ALL_NO_BORDERS,
            margins: { bottom: 90 },
            children: textParagraphs,
          }),
          new TableCell({
            width: { size: sidePct, type: WidthType.PERCENTAGE },
            verticalAlign: 'center',
            borders: ALL_NO_BORDERS,
            margins: { bottom: 90 },
            children: [new Paragraph({ text: '' })],
          }),
        ]
      : [
          new TableCell({
            width: { size: 100, type: WidthType.PERCENTAGE },
            verticalAlign: 'center',
            borders: ALL_NO_BORDERS,
            margins: { bottom: 90 },
            children: textParagraphs,
          }),
        ];

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: NO_BORDER,
      left: NO_BORDER,
      right: NO_BORDER,
      insideHorizontal: NO_BORDER,
      insideVertical: NO_BORDER,
      bottom: bottomBorder,
    },
    rows: [new TableRow({ children: rowCells })],
  });
}

function cell(
  text: string,
  opts: {
    bold?: boolean;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    shade?: boolean;
    size?: number;
    colSpan?: number;
    font?: string;
  } = {},
): TableCell {
  return new TableCell({
    columnSpan: opts.colSpan,
    shading: opts.shade
      ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F5F9' }
      : undefined,
    margins: { top: 75, bottom: 75, left: 95, right: 95 },
    children: [
      new Paragraph({
        alignment: opts.align ?? AlignmentType.LEFT,
        children: [
          new TextRun({ text, font: opts.font, bold: opts.bold, size: opts.size ?? 18 }),
        ],
      }),
    ],
  });
}

function buildDocxSignatures(
  m: LayoutMetrics,
  leftTop: string,
  leftRole: string,
  leftName: string,
  rightTop: string,
  rightRole: string,
  rightName: string,
): Table | null {
  if (!m.ps.showSignatures) return null;
  const sigHalfPt = Math.round(m.ps.signatureFontSize * 2);
  const spaceTwips = Math.round(m.ps.signatureSpaceMm * 56.7);
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: ALL_NO_BORDERS,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: ALL_NO_BORDERS,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: leftTop, font: m.docxFont, size: sigHalfPt })],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: spaceTwips },
                children: [
                  new TextRun({ text: leftRole, font: m.docxFont, bold: true, size: sigHalfPt }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: leftName,
                    font: m.docxFont,
                    bold: true,
                    underline: {},
                    size: sigHalfPt,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: ALL_NO_BORDERS,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: rightTop, font: m.docxFont, size: sigHalfPt })],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: spaceTwips },
                children: [
                  new TextRun({ text: rightRole, font: m.docxFont, bold: true, size: sigHalfPt }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: rightName,
                    font: m.docxFont,
                    bold: true,
                    underline: {},
                    size: sigHalfPt,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildDocProperties(m: LayoutMetrics) {
  const { ps } = m;
  const paper = resolvePaperSizeMm(ps);
  const portraitWT = cmToTwips(paper.baseWidthCm);
  const portraitHT = cmToTwips(paper.baseHeightCm);
  return {
    page: {
      size: {
        width: m.orientation === 'landscape' ? portraitHT : portraitWT,
        height: m.orientation === 'landscape' ? portraitWT : portraitHT,
        orientation:
          m.orientation === 'landscape' ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
      },
      margin: {
        top: cmToTwips(ps.marginTopCm),
        bottom: cmToTwips(ps.marginBottomCm),
        left: cmToTwips(ps.marginLeftCm),
        right: cmToTwips(ps.marginRightCm),
      },
    },
  };
}

// =========================================================================
// 1. DAILY ATTENDANCE EXPORT (PDF & DOCX)
// =========================================================================

export async function exportDailyAttendancePdf(
  settings: AppSettings | null,
  date: string,
  rows: AdminAttendanceRow[],
  printSettings?: PrintSettings,
) {
  const m = getMetrics(settings, printSettings);
  const kop = resolveKopContent(settings, m.ps);
  const logo = await loadLogo(settings, m.ps);
  const doc = createPdfDoc(m);
  const y = drawPdfKopSurat(doc, settings, logo, m);

  doc.setFont(m.pdfFont, 'bold');
  doc.setFontSize(m.ps.titleFontSize);
  doc.text('REKAPITULASI PRESENSI HARIAN PERANGKAT DESA', m.contentCenterX, y + 2, {
    align: 'center',
  });
  doc.setFont(m.pdfFont, 'normal');
  doc.setFontSize(Math.max(7.5, m.ps.bodyFontSize));
  const holidayInfo = getJakartaHolidayInfoClient(date);
  doc.text(
    `Tanggal: ${formatIndonesianDateClient(date)} · Zona Waktu: Asia/Jakarta (WIB)${holidayInfo.isWeekend && holidayInfo.holidayLabel ? ` · ${holidayInfo.holidayLabel}` : ''}`,
    m.contentCenterX,
    y + 7.2,
    { align: 'center' },
  );

  autoTable(doc, {
    startY: y + 11.5,
    margin: { top: m.marginTop, bottom: m.marginBottom, left: m.marginLeft, right: m.marginRight },
    head: [['No', 'NRP / ID', 'Nama', 'Jabatan', 'Jam Masuk', 'Jam Pulang', 'Keterangan']],
    body: rows.map((r) => [
      String(r.no),
      r.nrp,
      r.fullName,
      r.positionLabel,
      r.checkInTime,
      r.checkOutTime,
      [formatAttendanceStatusDisplay(r.status, r.workDate || date), r.notes].filter(Boolean).join(' — '),
    ]),
    styles: {
      font: m.pdfFont,
      fontSize: Math.max(6.5, m.ps.bodyFontSize - 0.6),
      cellPadding: 1.9,
      textColor: [15, 23, 42],
      lineColor: [30, 41, 59],
      lineWidth: 0.2,
    },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { cellWidth: 28 },
      4: { halign: 'center', cellWidth: 16 },
      5: { halign: 'center', cellWidth: 16 },
    },
  });

  const afterTable = getLastTableY(doc, y + 30);
  const dailySummaryText = `Ringkasan: ${formatDailySummaryLine(summarizeDailyAttendanceRows(rows, date))}`;
  doc.setFont(m.pdfFont, 'bold');
  doc.setFontSize(Math.max(6.5, m.ps.bodyFontSize - 1.1));
  doc.setTextColor(15, 23, 42);
  doc.text(dailySummaryText, m.marginLeft, afterTable + 4.8);
  doc.setFont(m.pdfFont, 'normal');
  doc.setFontSize(Math.max(6.5, m.ps.bodyFontSize - 1.3));
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Keterangan Kode Status: H = Hadir · DL = Dinas Luar · S = Sakit · I = Izin · A = Alpha (Tanpa Keterangan) · C = Cuti · Sabtu & Minggu = Hari Libur',
    m.marginLeft,
    afterTable + 8.8,
  );
  doc.setTextColor(15, 23, 42);

  drawPdfSignatures(
    doc,
    m,
    afterTable + 18,
    kop.leftLabel,
    kop.leftTitle,
    kop.leftName,
    `${kop.place}, ${formatIndonesianDateClient(date)}`,
    kop.rightTitleDaily,
    kop.rightNameDaily,
  );

  doc.save(`rekap-presensi-supiturang-${date}.pdf`);
}

export async function exportDailyAttendanceWord(
  settings: AppSettings | null,
  date: string,
  rows: AdminAttendanceRow[],
  printSettings?: PrintSettings,
) {
  const m = getMetrics(settings, printSettings);
  const kop = resolveKopContent(settings, m.ps);
  const logo = await loadLogo(settings, m.ps);
  const bodyHalf = Math.round(m.ps.bodyFontSize * 2);
  const headHalf = Math.max(13, bodyHalf - 1);
  const titleHalf = Math.round(m.ps.titleFontSize * 2);

  const tableRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        cell('No', { bold: true, shade: true, align: AlignmentType.CENTER, size: headHalf, font: m.docxFont }),
        cell('NRP / ID', { bold: true, shade: true, size: headHalf, font: m.docxFont }),
        cell('Nama', { bold: true, shade: true, size: headHalf, font: m.docxFont }),
        cell('Jabatan', { bold: true, shade: true, size: headHalf, font: m.docxFont }),
        cell('Jam Masuk', { bold: true, shade: true, align: AlignmentType.CENTER, size: headHalf, font: m.docxFont }),
        cell('Jam Pulang', { bold: true, shade: true, align: AlignmentType.CENTER, size: headHalf, font: m.docxFont }),
        cell('Keterangan', { bold: true, shade: true, size: headHalf, font: m.docxFont }),
      ],
    }),
    ...rows.map(
      (r) =>
        new TableRow({
          children: [
            cell(String(r.no), { align: AlignmentType.CENTER, size: Math.max(12, bodyHalf - 1), font: m.docxFont }),
            cell(r.nrp, { size: Math.max(12, bodyHalf - 1), font: m.docxFont }),
            cell(r.fullName, { bold: true, size: Math.max(12, bodyHalf - 1), font: m.docxFont }),
            cell(r.positionLabel, { size: Math.max(12, bodyHalf - 1), font: m.docxFont }),
            cell(r.checkInTime, { align: AlignmentType.CENTER, size: Math.max(12, bodyHalf - 1), font: m.docxFont }),
            cell(r.checkOutTime, { align: AlignmentType.CENTER, size: Math.max(12, bodyHalf - 1), font: m.docxFont }),
            cell(
              [formatAttendanceStatusDisplay(r.status, r.workDate || date), r.notes].filter(Boolean).join(' — '),
              { size: Math.max(12, bodyHalf - 1), font: m.docxFont },
            ),
          ],
        }),
    ),
  ];

  const holidayInfo = getJakartaHolidayInfoClient(date);
  const children: (Paragraph | Table)[] = [];
  const kopTable = buildDocxKopSurat(settings, logo, m);
  if (kopTable) children.push(kopTable, new Paragraph({ text: '' }));

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: 'REKAPITULASI PRESENSI HARIAN PERANGKAT DESA',
          font: m.docxFont,
          bold: true,
          size: titleHalf,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: `Tanggal: ${formatIndonesianDateClient(date)} · Zona Waktu: Asia/Jakarta (WIB)${holidayInfo.isWeekend && holidayInfo.holidayLabel ? ` · ${holidayInfo.holidayLabel}` : ''}`,
          font: m.docxFont,
          size: bodyHalf,
          color: '334155',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: ALL_TABLE_BORDERS,
      rows: tableRows,
    }),
    new Paragraph({
      spacing: { before: 120, after: 40 },
      children: [
        new TextRun({
          text: `Ringkasan: ${formatDailySummaryLine(summarizeDailyAttendanceRows(rows, date))}`,
          font: m.docxFont,
          bold: true,
          size: Math.max(12, bodyHalf - 2),
          color: '0F172A',
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 40, after: 260 },
      children: [
        new TextRun({
          text: 'Keterangan Kode Status: H = Hadir · DL = Dinas Luar · S = Sakit · I = Izin · A = Alpha (Tanpa Keterangan) · C = Cuti · Sabtu & Minggu = Hari Libur',
          font: m.docxFont,
          size: Math.max(12, bodyHalf - 3),
          color: '475569',
        }),
      ],
    }),
  );

  const sigTable = buildDocxSignatures(
    m,
    kop.leftLabel,
    kop.leftTitle,
    kop.leftName,
    `${kop.place}, ${formatIndonesianDateClient(date)}`,
    kop.rightTitleDaily,
    kop.rightNameDaily,
  );
  if (sigTable) children.push(sigTable);

  const doc = new Document({
    sections: [{ properties: buildDocProperties(m), children }],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `rekap-presensi-supiturang-${date}.docx`);
}

// =========================================================================
// 2. SINGLE REPORT EXPORT (PDF & DOCX)
// =========================================================================

export async function exportSingleReportPdf(
  settings: AppSettings | null,
  report: PerformanceReport,
  printSettings?: PrintSettings,
) {
  const m = getMetrics(settings, printSettings);
  const kop = resolveKopContent(settings, m.ps);
  const [logo, photo] = await Promise.all([
    loadLogo(settings, m.ps),
    report.photoMediaId ? fetchImageAsAsset(`/api/media/${report.photoMediaId}`, true) : null,
  ]);
  const doc = createPdfDoc(m);
  let y = drawPdfKopSurat(doc, settings, logo, m);

  doc.setFont(m.pdfFont, 'bold');
  doc.setFontSize(m.ps.titleFontSize);
  doc.text('LAPORAN KINERJA HARIAN PERANGKAT DESA', m.contentCenterX, y + 2, { align: 'center' });
  doc.setFont(m.pdfFont, 'normal');
  doc.setFontSize(Math.max(7.5, m.ps.bodyFontSize));
  doc.text(
    `Tanggal Kegiatan: ${formatIndonesianDateClient(report.reportDate)} · Bagian ${report.section}`,
    m.contentCenterX,
    y + 7.2,
    { align: 'center' },
  );

  const infoRows: string[][] = [
    ['Nama Perangkat', report.userName],
    ['Jabatan', report.userPositionLabel],
    ['NRP', report.userNrp || '-'],
    [
      'Kategori',
      report.section === 'A'
        ? 'Bagian A — Tupoksi Sesuai Jabatan (Perbup Lumajang No. 35 Tahun 2016)'
        : 'Bagian B — Tugas Lain yang Diberikan Kepala Desa',
    ],
  ];
  if (report.section === 'A') {
    infoRows.push(['Tupoksi', `${report.tupoksiCode ? `${report.tupoksiCode} · ` : ''}${report.tupoksiTitle || '-'}`]);
    infoRows.push(['Rujukan Pasal', report.legalReference || '-']);
    infoRows.push(['Rincian Kegiatan', report.activityTitle || '-']);
  } else {
    infoRows.push(['Penugasan Kepala Desa', report.assignmentSource || '-']);
  }
  infoRows.push(['Judul / Capaian', report.title]);
  infoRows.push(['Rincian Kegiatan Dilakukan', report.details]);
  infoRows.push(['Jumlah Kegiatan', String(report.quantity)]);
  if (report.locationText) infoRows.push(['Lokasi', report.locationText]);
  if (report.lat !== null && report.lng !== null) {
    infoRows.push(['Koordinat GPS', `${report.lat.toFixed(6)}, ${report.lng.toFixed(6)}`]);
  }
  infoRows.push(['Penilaian Admin', report.rating || 'Belum dinilai']);
  infoRows.push(['Catatan Penilaian', report.ratingNote || '-']);

  autoTable(doc, {
    startY: y + 11.5,
    margin: { top: m.marginTop, bottom: m.marginBottom, left: m.marginLeft, right: m.marginRight },
    body: infoRows,
    styles: {
      font: m.pdfFont,
      fontSize: m.ps.bodyFontSize,
      cellPadding: 2.3,
      textColor: [15, 23, 42],
      lineColor: [51, 65, 85],
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 46 },
    },
  });

  y = getLastTableY(doc, y + 75) + 6;

  if (photo) {
    const fitted = fitDimensions(photo.width, photo.height, Math.min(136, m.contentW - 10), 86);
    if (y + fitted.h + 18 > m.pageH - m.marginBottom) {
      doc.addPage();
      y = m.marginTop + 4;
    }
    doc.setFont(m.pdfFont, 'bold');
    doc.setFontSize(m.ps.bodyFontSize);
    doc.text('Dokumentasi Kegiatan', m.marginLeft, y);
    const imgX = m.marginLeft + (m.contentW - fitted.w) / 2;
    doc.addImage(photo.dataUrl, photo.format, imgX, y + 3, fitted.w, fitted.h);
    doc.setFont(m.pdfFont, 'normal');
    doc.setFontSize(Math.max(7, m.ps.bodyFontSize - 0.5));
    doc.text(`${formatIndonesianDateClient(report.reportDate)} · ${report.title}`, m.contentCenterX, y + fitted.h + 8, {
      align: 'center',
    });
    y += fitted.h + 15;
  }

  drawPdfSignatures(
    doc,
    m,
    y + 5,
    kop.leftLabel,
    kop.leftTitle,
    kop.leftName,
    `${kop.place}, ${formatIndonesianDateClient(report.reportDate)}`,
    report.userPositionLabel,
    report.userName,
  );

  doc.save(`laporan-kinerja-${report.reportDate}-${report.id}.pdf`);
}

export async function exportSingleReportWord(
  settings: AppSettings | null,
  report: PerformanceReport,
  printSettings?: PrintSettings,
) {
  const m = getMetrics(settings, printSettings);
  const kop = resolveKopContent(settings, m.ps);
  const [logo, photo] = await Promise.all([
    loadLogo(settings, m.ps),
    report.photoMediaId ? fetchImageAsAsset(`/api/media/${report.photoMediaId}`, true) : null,
  ]);
  const bodyHalf = Math.round(m.ps.bodyFontSize * 2);
  const titleHalf = Math.round(m.ps.titleFontSize * 2);

  const rows: [string, string][] = [
    ['Nama Perangkat', report.userName],
    ['Jabatan', report.userPositionLabel],
    ['NRP', report.userNrp || '-'],
    [
      'Kategori',
      report.section === 'A'
        ? 'Bagian A — Tupoksi Sesuai Jabatan (Perbup Lumajang No. 35 Tahun 2016)'
        : 'Bagian B — Tugas Lain yang Diberikan Kepala Desa',
    ],
  ];
  if (report.section === 'A') {
    rows.push(['Tupoksi', `${report.tupoksiCode ? `${report.tupoksiCode} · ` : ''}${report.tupoksiTitle || '-'}`]);
    rows.push(['Rujukan Pasal', report.legalReference || '-']);
    rows.push(['Rincian Kegiatan', report.activityTitle || '-']);
  } else {
    rows.push(['Penugasan Kepala Desa', report.assignmentSource || '-']);
  }
  rows.push(['Judul / Capaian', report.title]);
  rows.push(['Rincian Kegiatan Dilakukan', report.details]);
  rows.push(['Jumlah Kegiatan', String(report.quantity)]);
  if (report.locationText) rows.push(['Lokasi', report.locationText]);
  if (report.lat !== null && report.lng !== null) {
    rows.push(['Koordinat GPS', `${report.lat.toFixed(6)}, ${report.lng.toFixed(6)}`]);
  }
  rows.push(['Penilaian Admin', report.rating || 'Belum dinilai']);
  rows.push(['Catatan Penilaian', report.ratingNote || '-']);

  const children: (Paragraph | Table)[] = [];
  const kopTable = buildDocxKopSurat(settings, logo, m);
  if (kopTable) children.push(kopTable, new Paragraph({ text: '' }));

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({ text: 'LAPORAN KINERJA HARIAN PERANGKAT DESA', font: m.docxFont, bold: true, size: titleHalf }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: `Tanggal Kegiatan: ${formatIndonesianDateClient(report.reportDate)} · Bagian ${report.section}`,
          font: m.docxFont,
          size: bodyHalf,
          color: '334155',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: ALL_TABLE_BORDERS,
      rows: rows.map(
        ([k, v]) =>
          new TableRow({
            children: [
              new TableCell({
                width: { size: 32, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' },
                margins: { top: 75, bottom: 75, left: 95, right: 95 },
                children: [new Paragraph({ children: [new TextRun({ text: k, font: m.docxFont, bold: true, size: bodyHalf })] })],
              }),
              new TableCell({
                width: { size: 68, type: WidthType.PERCENTAGE },
                margins: { top: 75, bottom: 75, left: 95, right: 95 },
                children: [new Paragraph({ children: [new TextRun({ text: v, font: m.docxFont, size: bodyHalf })] })],
              }),
            ],
          }),
      ),
    }),
  );

  if (photo) {
    const fitted = fitDimensions(photo.width, photo.height, 440, 290);
    children.push(
      new Paragraph({
        spacing: { before: 200, after: 70 },
        children: [new TextRun({ text: 'Dokumentasi Kegiatan', font: m.docxFont, bold: true, size: bodyHalf })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new ImageRun({
            data: photo.bytes,
            type: photo.docxType,
            transformation: { width: Math.round(fitted.w), height: Math.round(fitted.h) },
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 60, after: 180 },
        children: [
          new TextRun({
            text: `${formatIndonesianDateClient(report.reportDate)} · ${report.title}`,
            font: m.docxFont,
            size: Math.max(13, bodyHalf - 2),
            color: '475569',
          }),
        ],
      }),
    );
  } else {
    children.push(new Paragraph({ text: '' }));
  }

  const sigTable = buildDocxSignatures(
    m,
    kop.leftLabel,
    kop.leftTitle,
    kop.leftName,
    `${kop.place}, ${formatIndonesianDateClient(report.reportDate)}`,
    report.userPositionLabel,
    report.userName,
  );
  if (sigTable) children.push(sigTable);

  const doc = new Document({
    sections: [{ properties: buildDocProperties(m), children }],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `laporan-kinerja-${report.reportDate}-${report.id}.docx`);
}

// =========================================================================
// 3. MONTHLY EVALUATION EXPORT (PDF & DOCX)
// =========================================================================

export async function exportMonthlyEvaluationPdf(
  settings: AppSettings | null,
  data: MonthlyEvaluationData,
  printSettings?: PrintSettings,
) {
  const m = getMetrics(settings, printSettings);
  const kop = resolveKopContent(settings, m.ps);
  const logo = await loadLogo(settings, m.ps);
  const loadedPhotos = await Promise.all(
    data.photos.map(async (p) => ({
      meta: p,
      img: await fetchImageAsAsset(`/api/media/${p.photoMediaId}`, true),
    })),
  );

  const doc = createPdfDoc(m);
  let y = drawPdfKopSurat(doc, settings, logo, m);
  const tblFont = Math.max(6.2, m.ps.bodyFontSize - 1.2);

  doc.setFont(m.pdfFont, 'bold');
  doc.setFontSize(m.ps.titleFontSize);
  doc.text('LEMBAR EVALUASI KINERJA BULANAN PERANGKAT DESA', m.contentCenterX, y + 2, {
    align: 'center',
  });
  doc.setFont(m.pdfFont, 'normal');
  doc.setFontSize(Math.max(7.5, m.ps.bodyFontSize));
  doc.text(`Periode: ${formatIndonesianPeriodClient(data.period)}`, m.contentCenterX, y + 7.2, {
    align: 'center',
  });

  autoTable(doc, {
    startY: y + 10.5,
    margin: { top: m.marginTop, bottom: m.marginBottom, left: m.marginLeft, right: m.marginRight },
    theme: 'plain',
    body: [
      ['Pemerintah Desa', `: ${settings?.villageName || 'Desa Supiturang'}`],
      ['Nama Perangkat', `: ${data.subject.fullName}`],
      ['NRP', `: ${data.subject.nrp || '-'}`],
      ['Jabatan', `: ${data.subject.positionLabel}`],
    ],
    styles: { font: m.pdfFont, fontSize: m.ps.bodyFontSize, cellPadding: 1.1, textColor: [15, 23, 42] },
    columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold' } },
  });

  y = getLastTableY(doc, y + 30) + 4.5;

  // Bagian A
  doc.setFont(m.pdfFont, 'bold');
  doc.setFontSize(m.ps.bodyFontSize + 0.5);
  doc.text('Bagian A. Pelaksanaan Tupoksi Sesuai Jabatan (Perbup Lumajang No. 35 Tahun 2016)', m.marginLeft, y);
  autoTable(doc, {
    startY: y + 2.2,
    margin: { top: m.marginTop, bottom: m.marginBottom, left: m.marginLeft, right: m.marginRight },
    head: [['No', 'Tupoksi & Rujukan', 'Rincian Kegiatan', 'Jumlah', 'Penilaian', 'Tanggal Sumber']],
    body:
      data.sectionA.length === 0
        ? [['-', 'Belum ada laporan Bagian A pada periode ini.', '', '', '', '']]
        : data.sectionA.map((row, i) => [
            String(i + 1),
            `${row.tupoksiCode ? `${row.tupoksiCode} · ` : ''}${row.tupoksiTitle}${row.legalReference ? `\n${row.legalReference}` : ''}`,
            row.activityTitle,
            String(row.totalQuantity),
            `${row.averageLabel}${row.averageScore !== null ? ` (${row.averageScore})` : ''}`,
            row.sourceReports.map((s) => `${s.reportDate} (${s.quantity})`).join(', '),
          ]),
    styles: { font: m.pdfFont, fontSize: tblFont, cellPadding: 1.8, textColor: [15, 23, 42], lineColor: [30, 41, 59], lineWidth: 0.2 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', halign: 'center' },
    columnStyles: { 0: { halign: 'center', cellWidth: 8 }, 3: { halign: 'center', cellWidth: 13 }, 4: { halign: 'center', cellWidth: 22 } },
  });

  y = getLastTableY(doc, y + 20) + 5;

  // Bagian B
  doc.setFont(m.pdfFont, 'bold');
  doc.setFontSize(m.ps.bodyFontSize + 0.5);
  doc.text('Bagian B. Tugas Lain yang Diberikan Kepala Desa', m.marginLeft, y);
  autoTable(doc, {
    startY: y + 2.2,
    margin: { top: m.marginTop, bottom: m.marginBottom, left: m.marginLeft, right: m.marginRight },
    head: [['No', 'Tugas Kepala Desa', 'Kegiatan Dilakukan', 'Jumlah', 'Penilaian', 'Tanggal Sumber']],
    body:
      data.sectionB.length === 0
        ? [['-', 'Belum ada laporan Bagian B pada periode ini.', '', '', '', '']]
        : data.sectionB.map((row, i) => [
            String(i + 1),
            row.tupoksiTitle,
            row.activityTitle,
            String(row.totalQuantity),
            `${row.averageLabel}${row.averageScore !== null ? ` (${row.averageScore})` : ''}`,
            row.sourceReports.map((s) => `${s.reportDate} (${s.quantity})`).join(', '),
          ]),
    styles: { font: m.pdfFont, fontSize: tblFont, cellPadding: 1.8, textColor: [15, 23, 42], lineColor: [30, 41, 59], lineWidth: 0.2 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', halign: 'center' },
    columnStyles: { 0: { halign: 'center', cellWidth: 8 }, 3: { halign: 'center', cellWidth: 13 }, 4: { halign: 'center', cellWidth: 22 } },
  });

  y = getLastTableY(doc, y + 20) + 5;

  // Ringkasan Penilaian
  autoTable(doc, {
    startY: y,
    margin: { top: m.marginTop, bottom: m.marginBottom, left: m.marginLeft, right: m.marginRight },
    body: [
      [
        `Total Laporan: ${data.ratingSummary.totalReports}  ·  Sudah Dinilai: ${data.ratingSummary.ratedCount}  ·  Belum Dinilai: ${data.ratingSummary.unratedCount}  ·  Rata-rata: ${
          data.ratingSummary.averageScore !== null
            ? `${data.ratingSummary.averageScore} (${data.ratingSummary.averageCategory})`
            : 'Belum dinilai'
        }\n${data.ratingSummary.formulaExplanation}`,
      ],
    ],
    styles: { font: m.pdfFont, fontSize: tblFont, cellPadding: 2.1, textColor: [15, 23, 42], lineColor: [51, 65, 85], lineWidth: 0.2, fillColor: [248, 250, 252] },
  });

  y = getLastTableY(doc, y + 18) + 5;

  // Bagian C
  doc.setFont(m.pdfFont, 'bold');
  doc.setFontSize(m.ps.bodyFontSize + 0.5);
  doc.text('Bagian C. Rekapitulasi Kehadiran Bulanan', m.marginLeft, y);
  const pdfDlCount = data.sectionC.recordedBreakdown?.dinasLuar ?? 0;
  const pdfOfficeHadirCount = Math.max(0, data.sectionC.presentCount - pdfDlCount);
  autoTable(doc, {
    startY: y + 2.2,
    margin: { top: m.marginTop, bottom: m.marginBottom, left: m.marginLeft, right: m.marginRight },
    head: [['Hari Kerja', 'Hadir (Kantor)', 'Dinas Luar (DL)', 'Izin / Cuti', 'Tanpa Alasan', 'Persentase Kehadiran']],
    body: [
      [
        data.sectionC.workingDaysDisplay,
        String(pdfOfficeHadirCount),
        String(pdfDlCount),
        data.sectionC.leaveCountDisplay,
        data.sectionC.alphaCountDisplay,
        data.sectionC.percentageDisplay,
      ],
    ],
    styles: { font: m.pdfFont, fontSize: Math.max(7, m.ps.bodyFontSize - 0.5), cellPadding: 2.3, halign: 'center', textColor: [15, 23, 42], lineColor: [30, 41, 59], lineWidth: 0.2 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
  });

  y = getLastTableY(doc, y + 18) + 3.8;
  doc.setFont(m.pdfFont, 'normal');
  doc.setFontSize(Math.max(6.5, tblFont));
  doc.setTextColor(71, 85, 105);
  const splitFormula = doc.splitTextToSize(data.sectionC.formulaExplanation, m.contentW);
  doc.text(splitFormula, m.marginLeft, y);
  doc.setTextColor(15, 23, 42);

  drawPdfSignatures(
    doc,
    m,
    y + splitFormula.length * 3.4 + 10,
    kop.leftLabel,
    kop.leftTitle,
    kop.leftName,
    `${kop.place}, ${formatIndonesianPeriodClient(data.period)}`,
    data.subject.positionLabel,
    data.subject.fullName,
  );

  // Lampiran Dokumentasi Foto
  const validPhotos = loadedPhotos.filter((p) => p.img !== null);
  if (validPhotos.length > 0) {
    doc.addPage();
    let py = drawPdfKopSurat(doc, settings, logo, m);
    doc.setFont(m.pdfFont, 'bold');
    doc.setFontSize(Math.max(9.5, m.ps.titleFontSize - 0.5));
    doc.text('LAMPIRAN DOKUMENTASI FOTO KEGIATAN', m.contentCenterX, py + 2, { align: 'center' });
    doc.setFont(m.pdfFont, 'normal');
    doc.setFontSize(Math.max(7.5, m.ps.bodyFontSize));
    doc.text(
      `${data.subject.fullName} (${data.subject.positionLabel}) · Periode ${formatIndonesianPeriodClient(data.period)}`,
      m.contentCenterX,
      py + 7,
      { align: 'center' },
    );
    py += 13;

    const gap = 6;
    const colW = (m.contentW - gap) / 2;
    const cellH = 74;
    validPhotos.forEach((item, idx) => {
      const col = idx % 2;
      if (col === 0 && py + cellH > m.pageH - m.marginBottom) {
        doc.addPage();
        py = m.marginTop;
      }
      const x = m.marginLeft + col * (colW + gap);
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.25);
      doc.rect(x, py, colW, cellH);

      const fitted = fitDimensions(item.img!.width, item.img!.height, colW - 4, 52);
      const ix = x + (colW - fitted.w) / 2;
      const iy = py + 2 + (52 - fitted.h) / 2;
      doc.addImage(item.img!.dataUrl, item.img!.format, ix, iy, fitted.w, fitted.h);

      doc.setFont(m.pdfFont, 'bold');
      doc.setFontSize(7.5);
      doc.text(
        `Bagian ${item.meta.section} · ${formatIndonesianDateClient(item.meta.reportDate)}`,
        x + 3,
        py + 58,
      );
      doc.setFont(m.pdfFont, 'normal');
      const titleLines = doc.splitTextToSize(item.meta.title, colW - 6).slice(0, 2);
      doc.text(titleLines, x + 3, py + 62);
      if (item.meta.locationText) {
        doc.setFontSize(6.8);
        doc.setTextColor(71, 85, 105);
        const locLines = doc.splitTextToSize(`Lokasi: ${item.meta.locationText}`, colW - 6).slice(0, 1);
        doc.text(locLines, x + 3, py + 69.5);
        doc.setTextColor(15, 23, 42);
      }
      if (col === 1) py += cellH + 6;
    });
  }

  const safeName = data.subject.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`evaluasi-bulanan-${safeName}-${data.period}.pdf`);
}

export async function exportMonthlyEvaluationWord(
  settings: AppSettings | null,
  data: MonthlyEvaluationData,
  printSettings?: PrintSettings,
) {
  const m = getMetrics(settings, printSettings);
  const kop = resolveKopContent(settings, m.ps);
  const logo = await loadLogo(settings, m.ps);
  const loadedPhotos = await Promise.all(
    data.photos.map(async (p) => ({
      meta: p,
      img: await fetchImageAsAsset(`/api/media/${p.photoMediaId}`, true),
    })),
  );
  const bodyHalf = Math.round(m.ps.bodyFontSize * 2);
  const titleHalf = Math.round(m.ps.titleFontSize * 2);
  const tblHalf = Math.max(12, bodyHalf - 2);

  const children: (Paragraph | Table)[] = [];
  const kopTable = buildDocxKopSurat(settings, logo, m);
  if (kopTable) children.push(kopTable, new Paragraph({ text: '' }));

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: 'LEMBAR EVALUASI KINERJA BULANAN PERANGKAT DESA',
          font: m.docxFont,
          bold: true,
          size: titleHalf,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [
        new TextRun({
          text: `Periode: ${formatIndonesianPeriodClient(data.period)}`,
          font: m.docxFont,
          size: bodyHalf,
          color: '334155',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: ALL_NO_BORDERS,
      rows: [
        ['Pemerintah Desa', settings?.villageName || 'Desa Supiturang'],
        ['Nama Perangkat', data.subject.fullName],
        ['NRP', data.subject.nrp || '-'],
        ['Jabatan', data.subject.positionLabel],
      ].map(
        ([k, v]) =>
          new TableRow({
            children: [
              new TableCell({
                width: { size: 26, type: WidthType.PERCENTAGE },
                borders: ALL_NO_BORDERS,
                children: [new Paragraph({ children: [new TextRun({ text: k, font: m.docxFont, bold: true, size: bodyHalf })] })],
              }),
              new TableCell({
                width: { size: 74, type: WidthType.PERCENTAGE },
                borders: ALL_NO_BORDERS,
                children: [new Paragraph({ children: [new TextRun({ text: `: ${v}`, font: m.docxFont, size: bodyHalf })] })],
              }),
            ],
          }),
      ),
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_3,
      spacing: { before: 180, after: 70 },
      children: [
        new TextRun({
          text: 'Bagian A. Pelaksanaan Tupoksi Sesuai Jabatan (Perbup Lumajang No. 35 Tahun 2016)',
          font: m.docxFont,
          bold: true,
          size: bodyHalf + 1,
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: ALL_TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            cell('No', { bold: true, shade: true, align: AlignmentType.CENTER, size: tblHalf, font: m.docxFont }),
            cell('Tupoksi & Rujukan', { bold: true, shade: true, size: tblHalf, font: m.docxFont }),
            cell('Rincian Kegiatan', { bold: true, shade: true, size: tblHalf, font: m.docxFont }),
            cell('Jumlah', { bold: true, shade: true, align: AlignmentType.CENTER, size: tblHalf, font: m.docxFont }),
            cell('Penilaian', { bold: true, shade: true, align: AlignmentType.CENTER, size: tblHalf, font: m.docxFont }),
            cell('Tanggal Sumber', { bold: true, shade: true, size: tblHalf, font: m.docxFont }),
          ],
        }),
        ...(data.sectionA.length === 0
          ? [new TableRow({ children: [cell('Belum ada laporan Bagian A pada periode ini.', { colSpan: 6, align: AlignmentType.CENTER, size: tblHalf, font: m.docxFont })] })]
          : data.sectionA.map(
              (r, i) =>
                new TableRow({
                  children: [
                    cell(String(i + 1), { align: AlignmentType.CENTER, size: tblHalf, font: m.docxFont }),
                    cell(`${r.tupoksiCode ? `${r.tupoksiCode} · ` : ''}${r.tupoksiTitle}${r.legalReference ? ` (${r.legalReference})` : ''}`, { size: tblHalf, font: m.docxFont }),
                    cell(r.activityTitle, { size: tblHalf, font: m.docxFont }),
                    cell(String(r.totalQuantity), { align: AlignmentType.CENTER, bold: true, size: tblHalf, font: m.docxFont }),
                    cell(`${r.averageLabel}${r.averageScore !== null ? ` (${r.averageScore})` : ''}`, { align: AlignmentType.CENTER, size: tblHalf, font: m.docxFont }),
                    cell(r.sourceReports.map((s) => `${s.reportDate} (${s.quantity})`).join(', '), { size: Math.max(12, tblHalf - 1), font: m.docxFont }),
                  ],
                }),
            )),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_3,
      spacing: { before: 180, after: 70 },
      children: [new TextRun({ text: 'Bagian B. Tugas Lain yang Diberikan Kepala Desa', font: m.docxFont, bold: true, size: bodyHalf + 1 })],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: ALL_TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            cell('No', { bold: true, shade: true, align: AlignmentType.CENTER, size: tblHalf, font: m.docxFont }),
            cell('Tugas Kepala Desa', { bold: true, shade: true, size: tblHalf, font: m.docxFont }),
            cell('Kegiatan Dilakukan', { bold: true, shade: true, size: tblHalf, font: m.docxFont }),
            cell('Jumlah', { bold: true, shade: true, align: AlignmentType.CENTER, size: tblHalf, font: m.docxFont }),
            cell('Penilaian', { bold: true, shade: true, align: AlignmentType.CENTER, size: tblHalf, font: m.docxFont }),
            cell('Tanggal Sumber', { bold: true, shade: true, size: tblHalf, font: m.docxFont }),
          ],
        }),
        ...(data.sectionB.length === 0
          ? [new TableRow({ children: [cell('Belum ada laporan Bagian B pada periode ini.', { colSpan: 6, align: AlignmentType.CENTER, size: tblHalf, font: m.docxFont })] })]
          : data.sectionB.map(
              (r, i) =>
                new TableRow({
                  children: [
                    cell(String(i + 1), { align: AlignmentType.CENTER, size: tblHalf, font: m.docxFont }),
                    cell(r.tupoksiTitle, { bold: true, size: tblHalf, font: m.docxFont }),
                    cell(r.activityTitle, { size: tblHalf, font: m.docxFont }),
                    cell(String(r.totalQuantity), { align: AlignmentType.CENTER, bold: true, size: tblHalf, font: m.docxFont }),
                    cell(`${r.averageLabel}${r.averageScore !== null ? ` (${r.averageScore})` : ''}`, { align: AlignmentType.CENTER, size: tblHalf, font: m.docxFont }),
                    cell(r.sourceReports.map((s) => `${s.reportDate} (${s.quantity})`).join(', '), { size: Math.max(12, tblHalf - 1), font: m.docxFont }),
                  ],
                }),
            )),
      ],
    }),
    new Paragraph({
      spacing: { before: 140, after: 90 },
      children: [
        new TextRun({ text: 'Ringkasan Penilaian: ', font: m.docxFont, bold: true, size: tblHalf + 1 }),
        new TextRun({
          text: `Total ${data.ratingSummary.totalReports} · Sudah Dinilai ${data.ratingSummary.ratedCount} · Belum Dinilai ${data.ratingSummary.unratedCount} · Rata-rata: ${
            data.ratingSummary.averageScore !== null
              ? `${data.ratingSummary.averageScore} (${data.ratingSummary.averageCategory})`
              : 'Belum dinilai'
          }`,
          font: m.docxFont,
          size: tblHalf + 1,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 140 },
      children: [new TextRun({ text: data.ratingSummary.formulaExplanation, font: m.docxFont, size: Math.max(12, tblHalf - 1), color: '475569' })],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_3,
      spacing: { before: 110, after: 70 },
      children: [new TextRun({ text: 'Bagian C. Rekapitulasi Kehadiran Bulanan', font: m.docxFont, bold: true, size: bodyHalf + 1 })],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: ALL_TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            cell('Hari Kerja', { bold: true, shade: true, align: AlignmentType.CENTER, size: bodyHalf, font: m.docxFont }),
            cell('Hadir (Kantor)', { bold: true, shade: true, align: AlignmentType.CENTER, size: bodyHalf, font: m.docxFont }),
            cell('Dinas Luar (DL)', { bold: true, shade: true, align: AlignmentType.CENTER, size: bodyHalf, font: m.docxFont }),
            cell('Izin / Cuti', { bold: true, shade: true, align: AlignmentType.CENTER, size: bodyHalf, font: m.docxFont }),
            cell('Tanpa Alasan', { bold: true, shade: true, align: AlignmentType.CENTER, size: bodyHalf, font: m.docxFont }),
            cell('Persentase Kehadiran', { bold: true, shade: true, align: AlignmentType.CENTER, size: bodyHalf, font: m.docxFont }),
          ],
        }),
        new TableRow({
          children: [
            cell(data.sectionC.workingDaysDisplay, { align: AlignmentType.CENTER, size: bodyHalf, font: m.docxFont }),
            cell(String(Math.max(0, data.sectionC.presentCount - (data.sectionC.recordedBreakdown?.dinasLuar ?? 0))), { align: AlignmentType.CENTER, bold: true, size: bodyHalf, font: m.docxFont }),
            cell(String(data.sectionC.recordedBreakdown?.dinasLuar ?? 0), { align: AlignmentType.CENTER, bold: true, size: bodyHalf, font: m.docxFont }),
            cell(data.sectionC.leaveCountDisplay, { align: AlignmentType.CENTER, size: bodyHalf, font: m.docxFont }),
            cell(data.sectionC.alphaCountDisplay, { align: AlignmentType.CENTER, size: bodyHalf, font: m.docxFont }),
            cell(data.sectionC.percentageDisplay, { align: AlignmentType.CENTER, bold: true, size: bodyHalf, font: m.docxFont }),
          ],
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 80, after: 240 },
      children: [new TextRun({ text: data.sectionC.formulaExplanation, font: m.docxFont, size: Math.max(12, tblHalf - 1), color: '475569' })],
    }),
  );

  const sigTable = buildDocxSignatures(
    m,
    kop.leftLabel,
    kop.leftTitle,
    kop.leftName,
    `${kop.place}, ${formatIndonesianPeriodClient(data.period)}`,
    data.subject.positionLabel,
    data.subject.fullName,
  );
  if (sigTable) children.push(sigTable);

  const docProps = buildDocProperties(m);
  const docSections: {
    properties: ReturnType<typeof buildDocProperties> & {
      type?: (typeof SectionType)[keyof typeof SectionType];
    };
    children: (Paragraph | Table)[];
  }[] = [{ properties: docProps, children }];

  const validPhotos = loadedPhotos.filter((p) => p.img !== null);
  if (validPhotos.length > 0) {
    const appendixChildren: (Paragraph | Table)[] = [];
    const appendixKop = buildDocxKopSurat(settings, logo, m);
    if (appendixKop) appendixChildren.push(appendixKop, new Paragraph({ text: '' }));
    appendixChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [
          new TextRun({ text: 'LAMPIRAN DOKUMENTASI FOTO KEGIATAN', font: m.docxFont, bold: true, size: Math.max(18, titleHalf - 1) }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 180 },
        children: [
          new TextRun({
            text: `${data.subject.fullName} (${data.subject.positionLabel}) · Periode ${formatIndonesianPeriodClient(data.period)}`,
            font: m.docxFont,
            size: bodyHalf,
            color: '334155',
          }),
        ],
      }),
    );

    for (let i = 0; i < validPhotos.length; i += 2) {
      const pair = validPhotos.slice(i, i + 2);
      const cells = pair.map((item) => {
        const fitted = fitDimensions(item.img!.width, item.img!.height, 260, 175);
        const captionChildren: Paragraph[] = [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new ImageRun({
                data: item.img!.bytes,
                type: item.img!.docxType,
                transformation: { width: Math.round(fitted.w), height: Math.round(fitted.h) },
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 80 },
            children: [
              new TextRun({
                text: `Bagian ${item.meta.section} · ${formatIndonesianDateClient(item.meta.reportDate)}`,
                font: m.docxFont,
                bold: true,
                size: tblHalf,
              }),
            ],
          }),
          new Paragraph({
            children: [new TextRun({ text: item.meta.title, font: m.docxFont, size: tblHalf })],
          }),
        ];
        if (item.meta.locationText) {
          captionChildren.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: `Lokasi: ${item.meta.locationText}`,
                  font: m.docxFont,
                  size: Math.max(12, tblHalf - 2),
                  color: '475569',
                }),
              ],
            }),
          );
        }
        return new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          margins: { top: 95, bottom: 95, left: 95, right: 95 },
          children: captionChildren,
        });
      });
      if (cells.length === 1) {
        cells.push(
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: ALL_NO_BORDERS,
            children: [new Paragraph({ text: '' })],
          }),
        );
      }
      appendixChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: ALL_TABLE_BORDERS,
          rows: [new TableRow({ children: cells })],
        }),
        new Paragraph({ text: '' }),
      );
    }

    docSections.push({
      properties: {
        ...docProps,
        type: SectionType.NEXT_PAGE,
      },
      children: appendixChildren,
    });
  }

  const doc = new Document({ sections: docSections });
  const blob = await Packer.toBlob(doc);
  const safeName = data.subject.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  triggerBlobDownload(blob, `evaluasi-bulanan-${safeName}-${data.period}.docx`);
}
