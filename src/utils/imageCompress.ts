export interface CompressedImageResult {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
}

export async function compressImageMax1200(
  source: File | Blob | string,
  maxWidth = 1200,
  quality = 0.85
): Promise<CompressedImageResult> {
  const objectUrl =
    typeof source === 'string' ? source : URL.createObjectURL(source);
  const shouldRevoke = typeof source !== 'string';

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load poster image for compression.'));
      el.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;

    const scale = naturalW > maxWidth ? maxWidth / naturalW : 1;
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const mimeType = 'image/jpeg';
    const dataUrl = canvas.toDataURL(mimeType, quality);

    return {
      dataUrl,
      mimeType,
      width: targetW,
      height: targetH,
    };
  } finally {
    if (shouldRevoke) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
