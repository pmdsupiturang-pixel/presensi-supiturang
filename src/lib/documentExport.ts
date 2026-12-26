import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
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
  formatIndonesianDateClient,
  formatIndonesianPeriodClient,
  getJakartaHolidayInfoClient,
  getSessionToken,
} from './api.ts';
import type {
  AdminAttendanceRow,
  AppSettings,
  MonthlyEvaluationData,
  PerformanceReport,
} from './types.ts';

interface LoadedImage {
  dataUrl: string;
  bytes: Uint8Array;
  format: 'PNG' | 'JPEG';
  docxType: 'png' | 'jpg';
  width: number;
  height: number;
}

const DEFAULT_LOGO = '/assets/aistudio/Lambang_Kabupaten_Lumajang_f6bc338d.png';
const DEFAULT_KOP_ADDRESS = 'Jl. Ampera No. 87 Dusun Gumukmas. Telp.(033).Fax.(0334).';
const DEFAULT_KOP_EMAIL = 'pmdsupiturang@gmail.com';
const DEFAULT_KOP_POSTAL = 'Supiturang, Pronojiwo 67374';

// Official F4 / Folio dimensions & requested margins
const F4_WIDTH_MM = 210;
const F4_HEIGHT_MM = 330;
const MARGIN_TOP_MM = 20; // 2 cm
const MARGIN_BOTTOM_MM = 20; // 2 cm
const MARGIN_LEFT_MM = 25; // 2.5 cm
const MARGIN_RIGHT_MM = 20; // 2 cm
const CONTENT_W_MM = F4_WIDTH_MM - MARGIN_LEFT_MM - MARGIN_RIGHT_MM; // 165 mm
const CONTENT_CENTER_X = MARGIN_LEFT_MM + CONTENT_W_MM / 2; // 107.5 mm

function resolveKopAddress(settings: AppSettings | null): {
  isSupiturang: boolean;
  addressLine: string;
} {
  const isSupiturang =
    !settings?.villageName || settings.villageName.toUpperCase().includes('SUPITURANG');
  const rawAddr = settings?.addressText?.trim() || '';
  const addressLine =
    isSupiturang &&
    (!rawAddr || rawAddr.toLowerCase().startsWith('kantor pemerintah desa supiturang'))
      ? DEFAULT_KOP_ADDRESS
      : rawAddr || DEFAULT_KOP_ADDRESS;
  return { isSupiturang, addressLine };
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

    // Load into HTMLImageElement to read natural dimensions & normalize webp -> png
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

      // Keep PNG as PNG (preserves transparency!), convert WebP to JPEG for universal PDF/DOCX compatibility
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

      // Normalize WebP or unknown type via canvas to JPEG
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

async function loadLogo(settings: AppSettings | null): Promise<LoadedImage | null> {
  const url = settings?.logoUrl || DEFAULT_LOGO;
  let img = await fetchImageAsAsset(url, false);
  if (!img && url !== DEFAULT_LOGO) {
    img = await fetchImageAsAsset(DEFAULT_LOGO, false);
  }
  return img ? convertToGrayscale(img) : null;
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

function drawPdfKopSurat(
  doc: jsPDF,
  settings: AppSettings | null,
  logo: LoadedImage | null,
): number {
  const { isSupiturang, addressLine } = resolveKopAddress(settings);
  const topY = MARGIN_TOP_MM;

  if (logo) {
    const fitted = fitDimensions(logo.width, logo.height, 22, 28);
    doc.addImage(logo.dataUrl, logo.format, MARGIN_LEFT_MM, topY, fitted.w, fitted.h);
  }

  const textAreaLeft = logo ? MARGIN_LEFT_MM + 24 : MARGIN_LEFT_MM;
  const textAreaW = F4_WIDTH_MM - textAreaLeft - MARGIN_RIGHT_MM;
  const textCenterX = textAreaLeft + textAreaW / 2;

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(13.5);
  doc.text(
    `PEMERINTAH ${(settings?.regencyName || 'KABUPATEN LUMAJANG').toUpperCase()}`,
    textCenterX,
    topY + 5,
    { align: 'center' },
  );
  doc.setFontSize(17);
  doc.text(
    (settings?.districtName || 'KECAMATAN PRONOJIWO').toUpperCase(),
    textCenterX,
    topY + 11.5,
    { align: 'center' },
  );
  doc.setFontSize(20);
  doc.text(
    (settings?.villageName || 'DESA SUPITURANG').toUpperCase(),
    textCenterX,
    topY + 19,
    { align: 'center' },
  );

  doc.setFontSize(8.5);
  doc.text(addressLine, textCenterX, topY + 23.8, { align: 'center' });

  let lineBottom = topY + 26.5;
  if (isSupiturang) {
    const prefix = 'email: ';
    const emailW = doc.getTextWidth(DEFAULT_KOP_EMAIL);
    const prefixW = doc.getTextWidth(prefix);
    const startX = textCenterX - (prefixW + emailW) / 2;
    doc.setTextColor(0, 0, 0);
    doc.text(prefix, startX, topY + 27.6);
    doc.setTextColor(0, 0, 255);
    doc.text(DEFAULT_KOP_EMAIL, startX + prefixW, topY + 27.6);
    doc.setDrawColor(0, 0, 255);
    doc.setLineWidth(0.2);
    doc.line(startX + prefixW, topY + 28.2, startX + prefixW + emailW, topY + 28.2);
    doc.setTextColor(0, 0, 0);
    doc.text(DEFAULT_KOP_POSTAL, textCenterX, topY + 31.4, { align: 'center' });
    lineBottom = topY + 34.2;
  }

  // Double horizontal line separating letterhead from document body
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.7);
  doc.line(MARGIN_LEFT_MM, lineBottom, F4_WIDTH_MM - MARGIN_RIGHT_MM, lineBottom);
  doc.setLineWidth(0.25);
  doc.line(MARGIN_LEFT_MM, lineBottom + 1.2, F4_WIDTH_MM - MARGIN_RIGHT_MM, lineBottom + 1.2);
  doc.setTextColor(15, 23, 42);
  return lineBottom + 7.5;
}

function drawPdfSignatures(
  doc: jsPDF,
  startY: number,
  leftTop: string,
  leftRole: string,
  leftName: string,
  rightTop: string,
  rightRole: string,
  rightName: string,
) {
  let y = startY;
  if (y + 38 > F4_HEIGHT_MM - MARGIN_BOTTOM_MM) {
    doc.addPage();
    y = MARGIN_TOP_MM + 4;
  }
  const leftX = MARGIN_LEFT_MM + CONTENT_W_MM * 0.23;
  const rightX = MARGIN_LEFT_MM + CONTENT_W_MM * 0.77;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(leftTop, leftX, y, { align: 'center' });
  doc.text(rightTop, rightX, y, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text(leftRole, leftX, y + 5, { align: 'center' });
  doc.text(rightRole, rightX, y + 5, { align: 'center' });

  doc.text(leftName, leftX, y + 27, { align: 'center' });
  doc.text(rightName, rightX, y + 27, { align: 'center' });
  const lw = doc.getTextWidth(leftName);
  const rw = doc.getTextWidth(rightName);
  doc.setLineWidth(0.25);
  doc.line(leftX - lw / 2, y + 28, leftX + lw / 2, y + 28);
  doc.line(rightX - rw / 2, y + 28, rightX + rw / 2, y + 28);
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

function buildDocxKopSurat(settings: AppSettings | null, logo: LoadedImage | null): Table {
  const { isSupiturang, addressLine } = resolveKopAddress(settings);
  const logoCellChildren: Paragraph[] = [];
  if (logo) {
    const fitted = fitDimensions(logo.width, logo.height, 74, 96);
    logoCellChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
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
      spacing: { after: 20 },
      children: [
        new TextRun({
          text: `PEMERINTAH ${(settings?.regencyName || 'KABUPATEN LUMAJANG').toUpperCase()}`,
          font: 'Arial',
          size: 28, // 14pt
          color: '000000',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 20 },
      children: [
        new TextRun({
          text: (settings?.districtName || 'KECAMATAN PRONOJIWO').toUpperCase(),
          font: 'Arial',
          size: 36, // 18pt
          color: '000000',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: (settings?.villageName || 'DESA SUPITURANG').toUpperCase(),
          font: 'Arial',
          size: 42, // 21pt
          color: '000000',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 20 },
      children: [
        new TextRun({
          text: addressLine,
          font: 'Arial',
          size: 18, // 9pt
          color: '000000',
        }),
      ],
    }),
  ];

  if (isSupiturang) {
    textParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 20 },
        children: [
          new TextRun({ text: 'email: ', font: 'Arial', size: 18, color: '000000' }),
          new TextRun({
            text: DEFAULT_KOP_EMAIL,
            font: 'Arial',
            size: 18,
            color: '0000FF',
            underline: {},
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 0 },
        children: [
          new TextRun({
            text: DEFAULT_KOP_POSTAL,
            font: 'Arial',
            size: 18,
            color: '000000',
          }),
        ],
      }),
    );
  }

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: NO_BORDER,
      left: NO_BORDER,
      right: NO_BORDER,
      insideHorizontal: NO_BORDER,
      insideVertical: NO_BORDER,
      bottom: { style: BorderStyle.DOUBLE, size: 12, color: '000000' },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 16, type: WidthType.PERCENTAGE },
            verticalAlign: 'center',
            borders: ALL_NO_BORDERS,
            children: logoCellChildren,
          }),
          new TableCell({
            width: { size: 84, type: WidthType.PERCENTAGE },
            verticalAlign: 'center',
            borders: ALL_NO_BORDERS,
            margins: { bottom: 120 },
            children: textParagraphs,
          }),
        ],
      }),
    ],
  });
}

function cell(
  text: string,
  opts: { bold?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; shade?: boolean; size?: number; colSpan?: number } = {},
): TableCell {
  return new TableCell({
    columnSpan: opts.colSpan,
    shading: opts.shade
      ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F5F9' }
      : undefined,
    margins: { top: 80, bottom: 80, left: 100, right: 100 },
    children: [
      new Paragraph({
        alignment: opts.align ?? AlignmentType.LEFT,
        children: [new TextRun({ text, bold: opts.bold, size: opts.size ?? 19 })],
      }),
    ],
  });
}

function buildDocxSignatures(
  leftTop: string,
  leftRole: string,
  leftName: string,
  rightTop: string,
  rightRole: string,
  rightName: string,
): Table {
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
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: leftTop, size: 20 })] }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: leftRole, bold: true, size: 20 })] }),
              new Paragraph({ text: '' }),
              new Paragraph({ text: '' }),
              new Paragraph({ text: '' }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: leftName, bold: true, underline: {}, size: 20 })] }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: ALL_NO_BORDERS,
            children: [
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: rightTop, size: 20 })] }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: rightRole, bold: true, size: 20 })] }),
              new Paragraph({ text: '' }),
              new Paragraph({ text: '' }),
              new Paragraph({ text: '' }),
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: rightName, bold: true, underline: {}, size: 20 })] }),
            ],
          }),
        ],
      }),
    ],
  });
}

function a4DocProperties() {
  return {
    page: {
      size: {
        // F4 / Folio in twips: 210mm x 330mm (21 x 33 cm)
        width: 11906,
        height: 18709,
      },
      // Margins: top 2cm (1134), bottom 2cm (1134), left 2.5cm (1417), right 2cm (1134)
      margin: { top: 1134, bottom: 1134, left: 1417, right: 1134 },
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
) {
  const logo = await loadLogo(settings);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [F4_WIDTH_MM, F4_HEIGHT_MM] });
  let y = drawPdfKopSurat(doc, settings, logo);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('REKAPITULASI PRESENSI HARIAN PERANGKAT DESA', CONTENT_CENTER_X, y + 2, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const holidayInfo = getJakartaHolidayInfoClient(date);
  doc.text(
    `Tanggal: ${formatIndonesianDateClient(date)} · Zona Waktu: Asia/Jakarta (WIB)${holidayInfo.isWeekend && holidayInfo.holidayLabel ? ` · ${holidayInfo.holidayLabel}` : ''}`,
    CONTENT_CENTER_X,
    y + 7.5,
    { align: 'center' },
  );

  autoTable(doc, {
    startY: y + 12,
    margin: { top: MARGIN_TOP_MM, bottom: MARGIN_BOTTOM_MM, left: MARGIN_LEFT_MM, right: MARGIN_RIGHT_MM },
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
    styles: { fontSize: 8.2, cellPadding: 2.1, textColor: [15, 23, 42], lineColor: [30, 41, 59], lineWidth: 0.2 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { cellWidth: 28 },
      4: { halign: 'center', cellWidth: 16 },
      5: { halign: 'center', cellWidth: 16 },
    },
  });

  const afterTable = getLastTableY(doc, y + 30);
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Keterangan Kode Status: H = Hadir · DL = Dinas Luar · S = Sakit · I = Izin · A = Alpha (Tanpa Keterangan) · C = Cuti · Sabtu & Minggu = Hari Libur',
    MARGIN_LEFT_MM,
    afterTable + 5,
  );
  doc.setTextColor(15, 23, 42);

  drawPdfSignatures(
    doc,
    afterTable + 16,
    'Mengetahui,',
    settings?.headTitle || 'KEPALA DESA SUPITURANG',
    settings?.headName || 'NURUL YAKIN PRIBADI',
    `Supiturang, ${formatIndonesianDateClient(date)}`,
    'Admin / Sekretaris Desa',
    '( ........................................ )',
  );

  doc.save(`rekap-presensi-supiturang-${date}.pdf`);
}

export async function exportDailyAttendanceWord(
  settings: AppSettings | null,
  date: string,
  rows: AdminAttendanceRow[],
) {
  const logo = await loadLogo(settings);
  const tableRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        cell('No', { bold: true, shade: true, align: AlignmentType.CENTER, size: 18 }),
        cell('NRP / ID', { bold: true, shade: true, size: 18 }),
        cell('Nama', { bold: true, shade: true, size: 18 }),
        cell('Jabatan', { bold: true, shade: true, size: 18 }),
        cell('Jam Masuk', { bold: true, shade: true, align: AlignmentType.CENTER, size: 18 }),
        cell('Jam Pulang', { bold: true, shade: true, align: AlignmentType.CENTER, size: 18 }),
        cell('Keterangan', { bold: true, shade: true, size: 18 }),
      ],
    }),
    ...rows.map(
      (r) =>
        new TableRow({
          children: [
            cell(String(r.no), { align: AlignmentType.CENTER, size: 17 }),
            cell(r.nrp, { size: 17 }),
            cell(r.fullName, { bold: true, size: 17 }),
            cell(r.positionLabel, { size: 17 }),
            cell(r.checkInTime, { align: AlignmentType.CENTER, size: 17 }),
            cell(r.checkOutTime, { align: AlignmentType.CENTER, size: 17 }),
            cell([formatAttendanceStatusDisplay(r.status, r.workDate || date), r.notes].filter(Boolean).join(' — '), { size: 17 }),
          ],
        }),
    ),
  ];

  const holidayInfo = getJakartaHolidayInfoClient(date);
  const doc = new Document({
    sections: [
      {
        properties: a4DocProperties(),
        children: [
          buildDocxKopSurat(settings, logo),
          new Paragraph({ text: '' }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: 'REKAPITULASI PRESENSI HARIAN PERANGKAT DESA',
                bold: true,
                size: 24,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `Tanggal: ${formatIndonesianDateClient(date)} · Zona Waktu: Asia/Jakarta (WIB)${holidayInfo.isWeekend && holidayInfo.holidayLabel ? ` · ${holidayInfo.holidayLabel}` : ''}`,
                size: 19,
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
            spacing: { before: 140, after: 320 },
            children: [
              new TextRun({
                text: 'Keterangan Kode Status: H = Hadir · DL = Dinas Luar · S = Sakit · I = Izin · A = Alpha (Tanpa Keterangan) · C = Cuti · Sabtu & Minggu = Hari Libur',
                size: 15,
                color: '475569',
              }),
            ],
          }),
          buildDocxSignatures(
            'Mengetahui,',
            settings?.headTitle || 'KEPALA DESA SUPITURANG',
            settings?.headName || 'NURUL YAKIN PRIBADI',
            `Supiturang, ${formatIndonesianDateClient(date)}`,
            'Admin / Sekretaris Desa',
            '( ........................................ )',
          ),
        ],
      },
    ],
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
) {
  const [logo, photo] = await Promise.all([
    loadLogo(settings),
    report.photoMediaId ? fetchImageAsAsset(`/api/media/${report.photoMediaId}`, true) : null,
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [F4_WIDTH_MM, F4_HEIGHT_MM] });
  let y = drawPdfKopSurat(doc, settings, logo);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('LAPORAN KINERJA HARIAN PERANGKAT DESA', CONTENT_CENTER_X, y + 2, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Tanggal Kegiatan: ${formatIndonesianDateClient(report.reportDate)} · Bagian ${report.section}`,
    CONTENT_CENTER_X,
    y + 7.5,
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
    startY: y + 12,
    margin: { top: MARGIN_TOP_MM, bottom: MARGIN_BOTTOM_MM, left: MARGIN_LEFT_MM, right: MARGIN_RIGHT_MM },
    body: infoRows,
    styles: { fontSize: 9, cellPadding: 2.5, textColor: [15, 23, 42], lineColor: [51, 65, 85], lineWidth: 0.2 },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 46 },
    },
  });

  y = getLastTableY(doc, y + 80) + 6;

  if (photo) {
    const fitted = fitDimensions(photo.width, photo.height, 136, 90);
    if (y + fitted.h + 18 > F4_HEIGHT_MM - MARGIN_BOTTOM_MM) {
      doc.addPage();
      y = MARGIN_TOP_MM + 4;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Dokumentasi Kegiatan', MARGIN_LEFT_MM, y);
    const imgX = MARGIN_LEFT_MM + (CONTENT_W_MM - fitted.w) / 2;
    doc.addImage(photo.dataUrl, photo.format, imgX, y + 3, fitted.w, fitted.h);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`${formatIndonesianDateClient(report.reportDate)} · ${report.title}`, CONTENT_CENTER_X, y + fitted.h + 8, {
      align: 'center',
    });
    y += fitted.h + 16;
  }

  drawPdfSignatures(
    doc,
    y + 6,
    'Mengetahui,',
    settings?.headTitle || 'KEPALA DESA SUPITURANG',
    settings?.headName || 'NURUL YAKIN PRIBADI',
    `Supiturang, ${formatIndonesianDateClient(report.reportDate)}`,
    report.userPositionLabel,
    report.userName,
  );

  doc.save(`laporan-kinerja-${report.reportDate}-${report.id}.pdf`);
}

export async function exportSingleReportWord(
  settings: AppSettings | null,
  report: PerformanceReport,
) {
  const [logo, photo] = await Promise.all([
    loadLogo(settings),
    report.photoMediaId ? fetchImageAsAsset(`/api/media/${report.photoMediaId}`, true) : null,
  ]);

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

  const children: (Paragraph | Table)[] = [
    buildDocxKopSurat(settings, logo),
    new Paragraph({ text: '' }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [new TextRun({ text: 'LAPORAN KINERJA HARIAN PERANGKAT DESA', bold: true, size: 24 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `Tanggal Kegiatan: ${formatIndonesianDateClient(report.reportDate)} · Bagian ${report.section}`,
          size: 19,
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
                margins: { top: 80, bottom: 80, left: 100, right: 100 },
                children: [new Paragraph({ children: [new TextRun({ text: k, bold: true, size: 19 })] })],
              }),
              new TableCell({
                width: { size: 68, type: WidthType.PERCENTAGE },
                margins: { top: 80, bottom: 80, left: 100, right: 100 },
                children: [new Paragraph({ children: [new TextRun({ text: v, size: 19 })] })],
              }),
            ],
          }),
      ),
    }),
  ];

  if (photo) {
    const fitted = fitDimensions(photo.width, photo.height, 440, 290);
    children.push(
      new Paragraph({
        spacing: { before: 220, after: 80 },
        children: [new TextRun({ text: 'Dokumentasi Kegiatan', bold: true, size: 20 })],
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
        spacing: { before: 60, after: 200 },
        children: [
          new TextRun({
            text: `${formatIndonesianDateClient(report.reportDate)} · ${report.title}`,
            size: 17,
            color: '475569',
          }),
        ],
      }),
    );
  } else {
    children.push(new Paragraph({ text: '' }));
  }

  children.push(
    buildDocxSignatures(
      'Mengetahui,',
      settings?.headTitle || 'KEPALA DESA SUPITURANG',
      settings?.headName || 'NURUL YAKIN PRIBADI',
      `Supiturang, ${formatIndonesianDateClient(report.reportDate)}`,
      report.userPositionLabel,
      report.userName,
    ),
  );

  const doc = new Document({
    sections: [{ properties: a4DocProperties(), children }],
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
) {
  const logo = await loadLogo(settings);
  const loadedPhotos = await Promise.all(
    data.photos.map(async (p) => ({
      meta: p,
      img: await fetchImageAsAsset(`/api/media/${p.photoMediaId}`, true),
    })),
  );

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [F4_WIDTH_MM, F4_HEIGHT_MM] });
  let y = drawPdfKopSurat(doc, settings, logo);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('LEMBAR EVALUASI KINERJA BULANAN PERANGKAT DESA', CONTENT_CENTER_X, y + 2, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Periode: ${formatIndonesianPeriodClient(data.period)}`, CONTENT_CENTER_X, y + 7.5, {
    align: 'center',
  });

  autoTable(doc, {
    startY: y + 11,
    margin: { top: MARGIN_TOP_MM, bottom: MARGIN_BOTTOM_MM, left: MARGIN_LEFT_MM, right: MARGIN_RIGHT_MM },
    theme: 'plain',
    body: [
      ['Pemerintah Desa', `: ${settings?.villageName || 'Desa Supiturang'}`],
      ['Nama Perangkat', `: ${data.subject.fullName}`],
      ['NRP', `: ${data.subject.nrp || '-'}`],
      ['Jabatan', `: ${data.subject.positionLabel}`],
    ],
    styles: { fontSize: 9, cellPadding: 1.2, textColor: [15, 23, 42] },
    columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold' } },
  });

  y = getLastTableY(doc, y + 32) + 5;

  // Bagian A
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Bagian A. Pelaksanaan Tupoksi Sesuai Jabatan (Perbup Lumajang No. 35 Tahun 2016)', MARGIN_LEFT_MM, y);
  autoTable(doc, {
    startY: y + 2.5,
    margin: { top: MARGIN_TOP_MM, bottom: MARGIN_BOTTOM_MM, left: MARGIN_LEFT_MM, right: MARGIN_RIGHT_MM },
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
    styles: { fontSize: 7.6, cellPadding: 1.9, textColor: [15, 23, 42], lineColor: [30, 41, 59], lineWidth: 0.2 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', halign: 'center' },
    columnStyles: { 0: { halign: 'center', cellWidth: 8 }, 3: { halign: 'center', cellWidth: 13 }, 4: { halign: 'center', cellWidth: 22 } },
  });

  y = getLastTableY(doc, y + 20) + 6;

  // Bagian B
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Bagian B. Tugas Lain yang Diberikan Kepala Desa', MARGIN_LEFT_MM, y);
  autoTable(doc, {
    startY: y + 2.5,
    margin: { top: MARGIN_TOP_MM, bottom: MARGIN_BOTTOM_MM, left: MARGIN_LEFT_MM, right: MARGIN_RIGHT_MM },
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
    styles: { fontSize: 7.6, cellPadding: 1.9, textColor: [15, 23, 42], lineColor: [30, 41, 59], lineWidth: 0.2 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', halign: 'center' },
    columnStyles: { 0: { halign: 'center', cellWidth: 8 }, 3: { halign: 'center', cellWidth: 13 }, 4: { halign: 'center', cellWidth: 22 } },
  });

  y = getLastTableY(doc, y + 20) + 6;

  // Ringkasan Penilaian
  autoTable(doc, {
    startY: y,
    margin: { top: MARGIN_TOP_MM, bottom: MARGIN_BOTTOM_MM, left: MARGIN_LEFT_MM, right: MARGIN_RIGHT_MM },
    body: [
      [
        `Total Laporan: ${data.ratingSummary.totalReports}  ·  Sudah Dinilai: ${data.ratingSummary.ratedCount}  ·  Belum Dinilai: ${data.ratingSummary.unratedCount}  ·  Rata-rata: ${
          data.ratingSummary.averageScore !== null
            ? `${data.ratingSummary.averageScore} (${data.ratingSummary.averageCategory})`
            : 'Belum dinilai'
        }\n${data.ratingSummary.formulaExplanation}`,
      ],
    ],
    styles: { fontSize: 7.5, cellPadding: 2.3, textColor: [15, 23, 42], lineColor: [51, 65, 85], lineWidth: 0.2, fillColor: [248, 250, 252] },
  });

  y = getLastTableY(doc, y + 18) + 6;

  // Bagian C
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Bagian C. Rekapitulasi Kehadiran Bulanan', MARGIN_LEFT_MM, y);
  autoTable(doc, {
    startY: y + 2.5,
    margin: { top: MARGIN_TOP_MM, bottom: MARGIN_BOTTOM_MM, left: MARGIN_LEFT_MM, right: MARGIN_RIGHT_MM },
    head: [['Hari Kerja', 'Hadir (Presensi)', 'Izin / Cuti', 'Tanpa Alasan', 'Persentase Kehadiran']],
    body: [
      [
        data.sectionC.workingDaysDisplay,
        String(data.sectionC.presentCount),
        data.sectionC.leaveCountDisplay,
        data.sectionC.alphaCountDisplay,
        data.sectionC.percentageDisplay,
      ],
    ],
    styles: { fontSize: 8.5, cellPadding: 2.5, halign: 'center', textColor: [15, 23, 42], lineColor: [30, 41, 59], lineWidth: 0.2 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
  });

  y = getLastTableY(doc, y + 18) + 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const splitFormula = doc.splitTextToSize(data.sectionC.formulaExplanation, CONTENT_W_MM);
  doc.text(splitFormula, MARGIN_LEFT_MM, y);
  doc.setTextColor(15, 23, 42);

  drawPdfSignatures(
    doc,
    y + splitFormula.length * 3.5 + 12,
    'Mengetahui / Menilai,',
    settings?.headTitle || 'KEPALA DESA SUPITURANG',
    settings?.headName || 'NURUL YAKIN PRIBADI',
    `Supiturang, ${formatIndonesianPeriodClient(data.period)}`,
    data.subject.positionLabel,
    data.subject.fullName,
  );

  // Lampiran Dokumentasi Foto
  const validPhotos = loadedPhotos.filter((p) => p.img !== null);
  if (validPhotos.length > 0) {
    doc.addPage();
    let py = drawPdfKopSurat(doc, settings, logo);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('LAMPIRAN DOKUMENTASI FOTO KEGIATAN', CONTENT_CENTER_X, py + 2, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      `${data.subject.fullName} (${data.subject.positionLabel}) · Periode ${formatIndonesianPeriodClient(data.period)}`,
      CONTENT_CENTER_X,
      py + 7,
      { align: 'center' },
    );
    py += 14;

    const colW = 79;
    const gap = CONTENT_W_MM - colW * 2; // 7mm
    const cellH = 74;
    validPhotos.forEach((item, idx) => {
      const col = idx % 2;
      if (col === 0 && py + cellH > F4_HEIGHT_MM - MARGIN_BOTTOM_MM) {
        doc.addPage();
        py = MARGIN_TOP_MM;
      }
      const x = MARGIN_LEFT_MM + col * (colW + gap);
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.25);
      doc.rect(x, py, colW, cellH);

      const fitted = fitDimensions(item.img!.width, item.img!.height, colW - 4, 52);
      const ix = x + (colW - fitted.w) / 2;
      const iy = py + 2 + (52 - fitted.h) / 2;
      doc.addImage(item.img!.dataUrl, item.img!.format, ix, iy, fitted.w, fitted.h);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(
        `Bagian ${item.meta.section} · ${formatIndonesianDateClient(item.meta.reportDate)}`,
        x + 3,
        py + 58,
      );
      doc.setFont('helvetica', 'normal');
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
) {
  const logo = await loadLogo(settings);
  const loadedPhotos = await Promise.all(
    data.photos.map(async (p) => ({
      meta: p,
      img: await fetchImageAsAsset(`/api/media/${p.photoMediaId}`, true),
    })),
  );

  const children: (Paragraph | Table)[] = [
    buildDocxKopSurat(settings, logo),
    new Paragraph({ text: '' }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({ text: 'LEMBAR EVALUASI KINERJA BULANAN PERANGKAT DESA', bold: true, size: 24 }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [
        new TextRun({ text: `Periode: ${formatIndonesianPeriodClient(data.period)}`, size: 19, color: '334155' }),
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
                children: [new Paragraph({ children: [new TextRun({ text: k, bold: true, size: 19 })] })],
              }),
              new TableCell({
                width: { size: 74, type: WidthType.PERCENTAGE },
                borders: ALL_NO_BORDERS,
                children: [new Paragraph({ children: [new TextRun({ text: `: ${v}`, size: 19 })] })],
              }),
            ],
          }),
      ),
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_3,
      spacing: { before: 220, after: 80 },
      children: [
        new TextRun({
          text: 'Bagian A. Pelaksanaan Tupoksi Sesuai Jabatan (Perbup Lumajang No. 35 Tahun 2016)',
          bold: true,
          size: 20,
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
            cell('No', { bold: true, shade: true, align: AlignmentType.CENTER, size: 17 }),
            cell('Tupoksi & Rujukan', { bold: true, shade: true, size: 17 }),
            cell('Rincian Kegiatan', { bold: true, shade: true, size: 17 }),
            cell('Jumlah', { bold: true, shade: true, align: AlignmentType.CENTER, size: 17 }),
            cell('Penilaian', { bold: true, shade: true, align: AlignmentType.CENTER, size: 17 }),
            cell('Tanggal Sumber', { bold: true, shade: true, size: 17 }),
          ],
        }),
        ...(data.sectionA.length === 0
          ? [new TableRow({ children: [cell('Belum ada laporan Bagian A pada periode ini.', { colSpan: 6, align: AlignmentType.CENTER, size: 17 })] })]
          : data.sectionA.map(
              (r, i) =>
                new TableRow({
                  children: [
                    cell(String(i + 1), { align: AlignmentType.CENTER, size: 16 }),
                    cell(`${r.tupoksiCode ? `${r.tupoksiCode} · ` : ''}${r.tupoksiTitle}${r.legalReference ? ` (${r.legalReference})` : ''}`, { size: 16 }),
                    cell(r.activityTitle, { size: 16 }),
                    cell(String(r.totalQuantity), { align: AlignmentType.CENTER, bold: true, size: 16 }),
                    cell(`${r.averageLabel}${r.averageScore !== null ? ` (${r.averageScore})` : ''}`, { align: AlignmentType.CENTER, size: 16 }),
                    cell(r.sourceReports.map((s) => `${s.reportDate} (${s.quantity})`).join(', '), { size: 15 }),
                  ],
                }),
            )),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_3,
      spacing: { before: 220, after: 80 },
      children: [new TextRun({ text: 'Bagian B. Tugas Lain yang Diberikan Kepala Desa', bold: true, size: 20 })],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: ALL_TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            cell('No', { bold: true, shade: true, align: AlignmentType.CENTER, size: 17 }),
            cell('Tugas Kepala Desa', { bold: true, shade: true, size: 17 }),
            cell('Kegiatan Dilakukan', { bold: true, shade: true, size: 17 }),
            cell('Jumlah', { bold: true, shade: true, align: AlignmentType.CENTER, size: 17 }),
            cell('Penilaian', { bold: true, shade: true, align: AlignmentType.CENTER, size: 17 }),
            cell('Tanggal Sumber', { bold: true, shade: true, size: 17 }),
          ],
        }),
        ...(data.sectionB.length === 0
          ? [new TableRow({ children: [cell('Belum ada laporan Bagian B pada periode ini.', { colSpan: 6, align: AlignmentType.CENTER, size: 17 })] })]
          : data.sectionB.map(
              (r, i) =>
                new TableRow({
                  children: [
                    cell(String(i + 1), { align: AlignmentType.CENTER, size: 16 }),
                    cell(r.tupoksiTitle, { bold: true, size: 16 }),
                    cell(r.activityTitle, { size: 16 }),
                    cell(String(r.totalQuantity), { align: AlignmentType.CENTER, bold: true, size: 16 }),
                    cell(`${r.averageLabel}${r.averageScore !== null ? ` (${r.averageScore})` : ''}`, { align: AlignmentType.CENTER, size: 16 }),
                    cell(r.sourceReports.map((s) => `${s.reportDate} (${s.quantity})`).join(', '), { size: 15 }),
                  ],
                }),
            )),
      ],
    }),
    new Paragraph({
      spacing: { before: 160, after: 100 },
      children: [
        new TextRun({ text: 'Ringkasan Penilaian: ', bold: true, size: 18 }),
        new TextRun({
          text: `Total ${data.ratingSummary.totalReports} · Sudah Dinilai ${data.ratingSummary.ratedCount} · Belum Dinilai ${data.ratingSummary.unratedCount} · Rata-rata: ${
            data.ratingSummary.averageScore !== null
              ? `${data.ratingSummary.averageScore} (${data.ratingSummary.averageCategory})`
              : 'Belum dinilai'
          }`,
          size: 18,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 160 },
      children: [new TextRun({ text: data.ratingSummary.formulaExplanation, size: 15, color: '475569' })],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_3,
      spacing: { before: 120, after: 80 },
      children: [new TextRun({ text: 'Bagian C. Rekapitulasi Kehadiran Bulanan', bold: true, size: 20 })],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: ALL_TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            cell('Hari Kerja', { bold: true, shade: true, align: AlignmentType.CENTER, size: 18 }),
            cell('Hadir (Presensi)', { bold: true, shade: true, align: AlignmentType.CENTER, size: 18 }),
            cell('Izin / Cuti', { bold: true, shade: true, align: AlignmentType.CENTER, size: 18 }),
            cell('Tanpa Alasan', { bold: true, shade: true, align: AlignmentType.CENTER, size: 18 }),
            cell('Persentase Kehadiran', { bold: true, shade: true, align: AlignmentType.CENTER, size: 18 }),
          ],
        }),
        new TableRow({
          children: [
            cell(data.sectionC.workingDaysDisplay, { align: AlignmentType.CENTER, size: 18 }),
            cell(String(data.sectionC.presentCount), { align: AlignmentType.CENTER, bold: true, size: 18 }),
            cell(data.sectionC.leaveCountDisplay, { align: AlignmentType.CENTER, size: 18 }),
            cell(data.sectionC.alphaCountDisplay, { align: AlignmentType.CENTER, size: 18 }),
            cell(data.sectionC.percentageDisplay, { align: AlignmentType.CENTER, bold: true, size: 18 }),
          ],
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 80, after: 280 },
      children: [new TextRun({ text: data.sectionC.formulaExplanation, size: 15, color: '475569' })],
    }),
    buildDocxSignatures(
      'Mengetahui / Menilai,',
      settings?.headTitle || 'KEPALA DESA SUPITURANG',
      settings?.headName || 'NURUL YAKIN PRIBADI',
      `Supiturang, ${formatIndonesianPeriodClient(data.period)}`,
      data.subject.positionLabel,
      data.subject.fullName,
    ),
  ];

  // Lampiran Dokumentasi Foto (section / lembar baru terpisah di Word)
  const docSections: {
    properties: ReturnType<typeof a4DocProperties> & { type?: (typeof SectionType)[keyof typeof SectionType] };
    children: (Paragraph | Table)[];
  }[] = [{ properties: a4DocProperties(), children }];

  const validPhotos = loadedPhotos.filter((p) => p.img !== null);
  if (validPhotos.length > 0) {
    const appendixChildren: (Paragraph | Table)[] = [
      buildDocxKopSurat(settings, logo),
      new Paragraph({ text: '' }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [new TextRun({ text: 'LAMPIRAN DOKUMENTASI FOTO KEGIATAN', bold: true, size: 22 })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
        children: [
          new TextRun({
            text: `${data.subject.fullName} (${data.subject.positionLabel}) · Periode ${formatIndonesianPeriodClient(data.period)}`,
            size: 18,
            color: '334155',
          }),
        ],
      }),
    ];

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
                bold: true,
                size: 16,
              }),
            ],
          }),
          new Paragraph({
            children: [new TextRun({ text: item.meta.title, size: 16 })],
          }),
        ];
        if (item.meta.locationText) {
          captionChildren.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: `Lokasi: ${item.meta.locationText}`,
                  size: 14,
                  color: '475569',
                }),
              ],
            }),
          );
        }
        return new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          margins: { top: 100, bottom: 100, left: 100, right: 100 },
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
        ...a4DocProperties(),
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
