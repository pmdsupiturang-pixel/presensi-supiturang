import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { fetchAuthorizedBlobUrl } from '../lib/api.ts';

interface AuthImageProps {
  mediaId: string | null | undefined;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function AuthImage({ mediaId, alt, className = 'w-full h-48 object-contain', fallbackLabel }: AuthImageProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setUrl(null);
    setFailed(false);

    if (!mediaId) return;

    fetchAuthorizedBlobUrl(`/api/media/${mediaId}`)
      .then((blobUrl) => {
        if (!active) {
          URL.revokeObjectURL(blobUrl);
          return;
        }
        createdUrl = blobUrl;
        setUrl(blobUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [mediaId]);

  if (!mediaId || failed) {
    return (
      <div className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
        <ImageOff className="h-5 w-5 text-slate-400" />
        <span>{fallbackLabel || (failed ? 'Foto gagal dimuat' : 'Tidak ada foto')}</span>
      </div>
    );
  }

  if (!url) {
    return <div className="h-32 w-full animate-pulse rounded-lg bg-slate-100" aria-label="Memuat foto..." />;
  }

  return (
    <img
      src={url}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
