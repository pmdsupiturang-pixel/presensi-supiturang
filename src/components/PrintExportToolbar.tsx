import { useState } from 'react';
import { ArrowLeft, FileDown, FileText, Printer } from 'lucide-react';

interface PrintExportToolbarProps {
  backLabel: string;
  onBack: () => void;
  onExportPdf: () => Promise<void>;
  onExportWord: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function PrintExportToolbar({
  backLabel,
  onBack,
  onExportPdf,
  onExportWord,
  onNotify,
}: PrintExportToolbarProps) {
  const [busyPdf, setBusyPdf] = useState(false);
  const [busyWord, setBusyWord] = useState(false);

  async function handlePdf() {
    setBusyPdf(true);
    try {
      await onExportPdf();
      onNotify('success', 'Dokumen PDF F4 (21 × 33 cm) berhasil diunduh.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuat file PDF.');
    } finally {
      setBusyPdf(false);
    }
  }

  async function handleWord() {
    setBusyWord(true);
    try {
      await onExportWord();
      onNotify('success', 'Dokumen Word (.docx) berhasil diunduh.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuat file Word.');
    } finally {
      setBusyWord(false);
    }
  }

  function handleBrowserPrint() {
    try {
      window.print();
    } catch {
      onNotify(
        'error',
        'Cetak langsung dibatasi oleh pratinjau browser. Silakan gunakan tombol Unduh PDF atau Unduh Word (.docx).',
      );
    }
  }

  return (
    <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
      >
        <ArrowLeft className="h-4 w-4" />
        {backLabel}
      </button>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busyPdf || busyWord}
          onClick={handlePdf}
          className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50 whitespace-nowrap"
        >
          <FileDown className="h-4 w-4" />
          {busyPdf ? 'Menyiapkan PDF...' : 'Unduh PDF'}
        </button>

        <button
          type="button"
          disabled={busyPdf || busyWord}
          onClick={handleWord}
          className="inline-flex items-center gap-2 rounded-lg border border-[#14532D] bg-white px-4 py-2 text-sm font-semibold text-[#14532D] hover:bg-emerald-50 disabled:opacity-50 whitespace-nowrap"
        >
          <FileText className="h-4 w-4" />
          {busyWord ? 'Menyiapkan Word...' : 'Unduh Word (.docx)'}
        </button>

        <button
          type="button"
          onClick={handleBrowserPrint}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <Printer className="h-4 w-4" />
          Cetak Browser
        </button>
      </div>
    </div>
  );
}
