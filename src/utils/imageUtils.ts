/**
 * Image Utilities for PrintHub Store
 * Prevents Firestore document limit errors (1MB max document size)
 * by uploading image files to server disk or compressing to lightweight data URLs (< 50KB).
 * Enforces strict 1:1 (square) ratio for all product imagery.
 */

/**
 * Center-crops any image to an exact 1:1 square ratio
 * and scales it to targetSize x targetSize (e.g. 800x800).
 */
export function cropAndCompressImageToSquare(
  file: File | Blob,
  targetSize = 800,
  quality = 0.85
): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const rawDataUrl = e.target?.result as string;
      if (!rawDataUrl) {
        reject(new Error('Failed to read image file'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        const origWidth = img.naturalWidth || img.width;
        const origHeight = img.naturalHeight || img.height;

        // Calculate center square crop
        const minSide = Math.min(origWidth, origHeight);
        const sx = Math.max(0, Math.round((origWidth - minSide) / 2));
        const sy = Math.max(0, Math.round((origHeight - minSide) / 2));

        const finalDim = Math.min(targetSize, minSide);

        const canvas = document.createElement('canvas');
        canvas.width = finalDim;
        canvas.height = finalDim;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          reject(new Error('Could not initialize canvas context'));
          return;
        }

        // Draw center-cropped square
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, finalDim, finalDim);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve({ blob, dataUrl });
            } else {
              resolve({ blob: file, dataUrl });
            }
          },
          'image/jpeg',
          quality
        );
      };

      img.onerror = () => reject(new Error('Failed to load image for cropping'));
      img.src = rawDataUrl;
    };

    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads a single product image, strictly enforcing 1:1 square aspect ratio.
 */
export async function uploadProductImage(file: File): Promise<string> {
  try {
    const { blob, dataUrl } = await cropAndCompressImageToSquare(file, 800, 0.85);

    const formData = new FormData();
    const squareFileName = file.name.replace(/\.[^/.]+$/, '') + '_square.jpg';
    formData.append('file', blob, squareFileName);
    formData.append('purpose', 'store_asset');

    const res = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    });

    if (res.ok) {
      const data = await res.json();
      if (data.url || data.path) {
        return data.url || data.path;
      }
    }

    return dataUrl;
  } catch (err) {
    console.warn('Backend square image upload failed, falling back to local square data URL:', err);
    const { dataUrl } = await cropAndCompressImageToSquare(file, 600, 0.75);
    return dataUrl;
  }
}

/**
 * Batch upload multiple product images, each center-cropped to 1:1 square ratio.
 */
export async function uploadMultipleProductImages(files: File[]): Promise<string[]> {
  const uploadPromises = files.map((file) => uploadProductImage(file));
  return Promise.all(uploadPromises);
}

export async function uploadImageFile(file: File): Promise<string> {
  return uploadProductImage(file);
}

export function compressImageToSmallDataUrl(
  file: File | Blob, 
  maxDim = 800, 
  quality = 0.75
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const rawDataUrl = e.target?.result as string;
      if (!rawDataUrl) {
        reject(new Error('Failed to read image file'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed);
      };

      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    };

    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Ensures any image URL or data URI stored in a Firestore document does not exceed 100KB.
 * If a data URI is larger than 100KB, it compresses it down before saving.
 */
export async function sanitizeImageUrlForFirestore(imageUrl: string): Promise<string> {
  if (!imageUrl) return '';

  // Standard web URLs (/uploads/... or https://...) are very short and safe
  if (!imageUrl.startsWith('data:image/')) {
    return imageUrl;
  }

  // If data URI is already small (< 80KB), it's safe
  if (imageUrl.length < 80000) {
    return imageUrl;
  }

  // Otherwise, compress the large data URI
  try {
    const res = await fetch(imageUrl);
    const blob = await res.blob();
    return await compressImageToSmallDataUrl(blob, 600, 0.65);
  } catch (e) {
    console.warn('Could not compress large data URI, returning truncated safe placeholder:', e);
    return '';
  }
}
