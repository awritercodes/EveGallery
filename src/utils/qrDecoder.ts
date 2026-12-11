import jsQR from 'jsqr';

function scanCanvasRegion(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): string | null {
  if (w < 24 || h < 24) return null;
  try {
    const imgData = ctx.getImageData(x, y, w, h);
    const result = jsQR(imgData.data, w, h, {
      inversionAttempts: 'attemptBoth',
    });
    const text = result?.data?.trim();
    return text || null;
  } catch {
    return null;
  }
}

/**
 * Decodes QR codes from a poster image data URL by scanning the full frame
 * plus overlapping sub-regions (corners / lower half where register QRs typically sit).
 */
export async function extractQrUrlsFromDataUrl(dataUrl: string): Promise<string[]> {
  if (typeof document === 'undefined' || !dataUrl) return [];

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('QR image load failed'));
      el.src = dataUrl;
    });

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return [];

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return [];
    ctx.drawImage(img, 0, 0, w, h);

    const regions: Array<[number, number, number, number]> = [
      [0, 0, w, h],
      [0, Math.floor(h * 0.45), w, Math.ceil(h * 0.55)],
      [Math.floor(w * 0.45), Math.floor(h * 0.45), Math.ceil(w * 0.55), Math.ceil(h * 0.55)],
      [0, Math.floor(h * 0.45), Math.ceil(w * 0.55), Math.ceil(h * 0.55)],
      [Math.floor(w * 0.45), 0, Math.ceil(w * 0.55), Math.ceil(h * 0.55)],
    ];

    const found = new Set<string>();
    for (const [rx, ry, rw, rh] of regions) {
      const decoded = scanCanvasRegion(ctx, rx, ry, rw, rh);
      if (decoded && /^https?:\/\//i.test(decoded)) {
        found.add(decoded);
      }
    }

    return Array.from(found);
  } catch {
    return [];
  }
}
