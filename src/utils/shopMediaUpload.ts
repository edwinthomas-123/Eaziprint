/**
 * Client-side hardened image validator, resizer & compressor for Shop Logo,
 * Shop Banner, and Shop Nameboard photos.
 *
 * Security safeguards:
 * - Strict extension allowlist (.jpg, .jpeg, .png, .webp) — blocks SVG, HTML, JS, PHP, EXE, etc.
 * - Strict MIME allowlist (image/jpeg, image/png, image/webp) — blocks image/svg+xml & spoofing
 * - Magic-byte header verification against actual file bytes
 * - Max raw file size cap (10 MB) before decoding
 * - Canvas re-encoding strips embedded metadata, EXIF, and polyglot payloads
 */

const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const SAFE_SHOP_IMAGE_ACCEPT = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';

interface ResizeOptions {
  maxWidth: number;
  maxHeight: number;
  quality: number;
  maxDataUrlBytes: number;
  preferTransparentPng?: boolean;
}

function getFileExtension(fileName: string): string {
  const clean = String(fileName || '').trim().toLowerCase();
  const dotIdx = clean.lastIndexOf('.');
  return dotIdx >= 0 ? clean.slice(dotIdx) : '';
}

function hasValidImageMagicBytes(bytes: Uint8Array): 'jpeg' | 'png' | 'webp' | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }

  return null;
}

export async function validateSafeImageFile(file: File): Promise<'jpeg' | 'png' | 'webp'> {
  if (!file || typeof file.size !== 'number' || file.size <= 0) {
    throw new Error('Selected file is empty or invalid.');
  }

  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error('Image is too large. Please upload a JPG, PNG, or WebP photo under 10 MB.');
  }

  const ext = getFileExtension(file.name);
  if (!ext || !ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
    throw new Error('Only JPG, PNG, and WebP photos are allowed for security (SVG and other files are blocked).');
  }

  const mime = String(file.type || '').toLowerCase();
  if (mime && !ALLOWED_IMAGE_MIMES.has(mime)) {
    throw new Error('Invalid image format. Please choose a genuine JPG, PNG, or WebP image.');
  }

  // Double-check against executable double extensions like "photo.php.jpg" or "shell.js.png"
  const lowerName = String(file.name || '').toLowerCase();
  if (/\.(php|phtml|js|mjs|cjs|ts|html|htm|svg|xml|exe|bat|cmd|sh|ps1|py|jar|zip|rar)\./i.test(lowerName)) {
    throw new Error('Suspicious filename rejected for security. Please rename the image and try again.');
  }

  const headerBuf = await file.slice(0, 16).arrayBuffer();
  const detected = hasValidImageMagicBytes(new Uint8Array(headerBuf));
  if (!detected) {
    throw new Error('This file is not a valid JPG, PNG, or WebP image. Fake or renamed files are blocked for security.');
  }

  return detected;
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
      reject(new Error('Could not read the selected image file. Please try a genuine JPG, PNG, or WebP image.'));
    };
    img.src = objectUrl;
  });
}

async function compressImageToDataUrl(file: File, options: ResizeOptions): Promise<string> {
  const detectedFormat = await validateSafeImageFile(file);

  const img = await loadImageFromFile(file);
  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);

  // Guard against extreme image-bomb dimensions
  if (srcW > 12000 || srcH > 12000) {
    throw new Error('Image resolution is too large. Please resize it below 12000×12000 pixels.');
  }

  const scale = Math.min(1, options.maxWidth / srcW, options.maxHeight / srcH);
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not available in this browser.');
  }

  const keepAlpha = Boolean(options.preferTransparentPng && (detectedFormat === 'png' || detectedFormat === 'webp'));

  if (!keepAlpha) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let dataUrl = '';
  const mimeCandidates = keepAlpha
    ? ['image/webp', 'image/png', 'image/jpeg']
    : ['image/webp', 'image/jpeg'];

  for (const mime of mimeCandidates) {
    let q = options.quality;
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

export async function prepareShopNameboardDataUrl(file: File): Promise<string> {
  return compressImageToDataUrl(file, {
    maxWidth: 960,
    maxHeight: 640,
    quality: 0.8,
    maxDataUrlBytes: 140_000,
    preferTransparentPng: false,
  });
}
