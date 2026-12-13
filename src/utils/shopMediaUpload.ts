/**
 * Client-side image resizer & compressor for Shop Logo and Shop Banner.
 * Produces compact data URLs stored directly on the shop profile so uploads
 * work instantaneously on both static hosts (Vercel / custom domains) and
 * full-stack servers without relying on /api/upload or ephemeral server disk.
 */

interface ResizeOptions {
  maxWidth: number;
  maxHeight: number;
  quality: number;
  maxDataUrlBytes: number;
  preferTransparentPng?: boolean;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image file. Please try a JPG, PNG, or WebP image.'));
    };
    img.src = objectUrl;
  });
}

async function compressImageToDataUrl(file: File, options: ResizeOptions): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }

  const img = await loadImageFromFile(file);
  const scale = Math.min(
    1,
    options.maxWidth / Math.max(1, img.naturalWidth || img.width),
    options.maxHeight / Math.max(1, img.naturalHeight || img.height)
  );
  const targetW = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const targetH = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not available in this browser.');
  }

  const isPngOrWebp = file.type === 'image/png' || file.type === 'image/webp';
  const keepAlpha = Boolean(options.preferTransparentPng && isPngOrWebp);

  if (!keepAlpha) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Try WebP first (much smaller & supports transparency), fall back to JPEG
  let quality = options.quality;
  let dataUrl = '';

  const mimeCandidates = keepAlpha
    ? ['image/webp', 'image/png', 'image/jpeg']
    : ['image/webp', 'image/jpeg'];

  for (const mime of mimeCandidates) {
    let q = quality;
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = mime === 'image/png' ? canvas.toDataURL(mime) : canvas.toDataURL(mime, q);
      if (candidate.startsWith(`data:${mime}`) && candidate.length <= options.maxDataUrlBytes) {
        return candidate;
      }
      dataUrl = candidate;
      if (mime === 'image/png') break;
      q = Math.max(0.45, q - 0.1);
    }
  }

  if (dataUrl && dataUrl.length <= options.maxDataUrlBytes * 1.35) {
    return dataUrl;
  }

  // Final smaller fallback for very complex photos
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = Math.max(1, Math.round(targetW * 0.72));
  smallCanvas.height = Math.max(1, Math.round(targetH * 0.72));
  const sCtx = smallCanvas.getContext('2d');
  if (sCtx) {
    sCtx.fillStyle = '#ffffff';
    sCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
    sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
    return smallCanvas.toDataURL('image/jpeg', 0.72);
  }

  return dataUrl;
}

export async function prepareShopLogoDataUrl(file: File): Promise<string> {
  return compressImageToDataUrl(file, {
    maxWidth: 256,
    maxHeight: 256,
    quality: 0.84,
    maxDataUrlBytes: 60_000,
    preferTransparentPng: true,
  });
}

export async function prepareShopBannerDataUrl(file: File): Promise<string> {
  return compressImageToDataUrl(file, {
    maxWidth: 960,
    maxHeight: 380,
    quality: 0.8,
    maxDataUrlBytes: 120_000,
    preferTransparentPng: false,
  });
}
