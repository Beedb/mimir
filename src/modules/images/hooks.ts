import { useEffect, useState } from 'react';
import { getImageBlob } from '@/core/images/repository';
import { imageSize, makeThumb } from '@/core/images/render';
import type { ImageProbe } from '@/core/images/repository';
import { NO_EDIT } from '@/core/images/types';

/** URL temporária do arquivo original (revogada ao desmontar). */
export function useFileUrl(fileId: string | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!fileId) return;
    let alive = true;
    let made: string | null = null;
    getImageBlob({ fileId })
      .then((b) => {
        if (!alive) return;
        made = URL.createObjectURL(b);
        setUrl(made);
      })
      .catch(() => alive && setUrl(null));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [fileId]);
  return url;
}

export const browserProbe: ImageProbe = async (blob) => {
  const { width, height } = await imageSize(blob);
  return { width, height, thumb: await makeThumb(blob, NO_EDIT) };
};

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
