// Local photo decoding with EXIF orientation handling. Nothing here touches the network.
import { readFileAsArrayBuffer } from './util.js';

export class PhotoError extends Error {
  constructor(message, code = 'error') { super(message); this.name = 'PhotoError'; this.code = code; }
}

export const MAX_PHOTO_BYTES = 64 * 1024 * 1024; // 64 MB safety limit for browser memory
const HEIC_RE = /\.(heic|heif)$/i;

export function fileExtension(name) {
  const m = /\.([A-Za-z0-9]+)$/.exec(String(name || ''));
  return m ? m[1].toLowerCase() : '';
}

// Returns EXIF orientation (1..8) for a JPEG ArrayBuffer, or 1 when absent/unreadable.
export function readExifOrientation(buffer) {
  try {
    const dv = new DataView(buffer);
    if (dv.byteLength < 4 || dv.getUint16(0) !== 0xFFD8) return 1;
    let off = 2;
    while (off + 4 <= dv.byteLength) {
      const marker = dv.getUint16(off);
      if ((marker & 0xFF00) !== 0xFF00) break;
      const len = dv.getUint16(off + 2);
      if (marker === 0xFFE1 && len >= 8) {
        if (dv.getUint32(off + 4) === 0x45786966) { // "Exif"
          const tiff = off + 10;
          if (tiff + 8 > dv.byteLength) return 1;
          const little = dv.getUint16(tiff) === 0x4949;
          const get16 = (p) => dv.getUint16(p, little);
          const get32 = (p) => dv.getUint32(p, little);
          if (get16(tiff + 2) !== 0x002A) return 1;
          const ifd = tiff + get32(tiff + 4);
          if (ifd + 2 > dv.byteLength) return 1;
          const n = get16(ifd);
          for (let i = 0; i < n; i++) {
            const e = ifd + 2 + i * 12;
            if (e + 12 > dv.byteLength) break;
            if (get16(e) === 0x0112) {
              const v = get16(e + 8);
              return v >= 1 && v <= 8 ? v : 1;
            }
          }
          return 1;
        }
      }
      if (marker === 0xFFDA) break;
      off += 2 + len;
    }
  } catch (e) { /* ignore malformed EXIF */ }
  return 1;
}

function makeCanvas(w, h) {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  return c;
}

async function toBitmap(source, w, h) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(source); } catch (e) { /* fall through */ }
  }
  return source;
}

// Apply EXIF orientation manually to a raw (unrotated) bitmap/canvas. Orientation 6 = rotate 90° CW to display.
async function applyOrientation(src, sw, sh, orientation) {
  let w = sw, h = sh;
  if (orientation >= 5 && orientation <= 8) { w = sh; h = sw; }
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  switch (orientation) {
    case 2: ctx.translate(w, 0); ctx.scale(-1, 1); break;
    case 3: ctx.translate(w, h); ctx.rotate(Math.PI); break;
    case 4: ctx.translate(0, h); ctx.scale(1, -1); break;
    case 5: ctx.rotate(Math.PI / 2); ctx.scale(1, -1); break;
    case 6: ctx.translate(w, 0); ctx.rotate(Math.PI / 2); break;
    case 7: ctx.translate(w, h); ctx.rotate(Math.PI / 2); ctx.scale(-1, 1); break;
    case 8: ctx.translate(0, h); ctx.rotate(-Math.PI / 2); break;
    default: break;
  }
  ctx.drawImage(src, 0, 0, sw, sh);
  return toBitmap(c, w, h);
}

// Decode a File/Blob into an upright bitmap. Throws PhotoError with a user-facing message.
export async function decodePhoto(blob, name = 'photo') {
  if (!blob || !blob.size) throw new PhotoError('The selected file is empty.', 'empty');
  if (blob.size > MAX_PHOTO_BYTES) {
    throw new PhotoError('This photo is too large to open in the browser (limit 64 MB). Try a smaller image.', 'too-large');
  }
  const ext = fileExtension(name);
  const type = (blob.type || '').toLowerCase();
  const maybeHeic = type.includes('heic') || type.includes('heif') || HEIC_RE.test(name);
  let orientation = 1;
  try {
    const head = blob.slice(0, 256 * 1024);
    const buf = await readFileAsArrayBuffer(head);
    orientation = readExifOrientation(buf);
  } catch (e) { orientation = 1; }

  // Primary path: createImageBitmap with orientation applied by the browser.
  if (typeof createImageBitmap === 'function' && !maybeHeic) {
    try {
      const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      if (bmp.width > 0 && bmp.height > 0) return finish(bmp, bmp.width, bmp.height, blob, name, orientation, true);
      if (bmp.close) bmp.close();
    } catch (e) { /* try fallbacks below */ }
  }

  // Fallback 1: <img> element (browsers apply EXIF orientation to images automatically).
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('decode failed'));
      img.src = url;
    });
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('decode failed');
    return finish(img, img.naturalWidth, img.naturalHeight, blob, name, orientation, true);
  } catch (e) {
    if (maybeHeic) throw new PhotoError('HEIC/HEIF photos cannot be decoded by this browser. Please export the photo as JPEG or PNG and try again.', 'heic');
    throw new PhotoError('This file could not be decoded as an image. Choose a JPEG, PNG, GIF, WebP or BMP photo.', 'corrupt');
  } finally {
    // Keep the URL alive briefly for <img> fallback pixels; revoke later.
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

function finish(bitmap, width, height, blob, name, orientation, browserOriented) {
  return { bitmap, width, height, mime: blob.type || 'image/jpeg', name: name || 'Photo', size: blob.size, exifOrientation: orientation, browserOriented };
}

// For callers that can only provide a raw ImageData (tests), no-op placeholder.
export function closePhoto(photo) {
  try { if (photo && photo.bitmap && typeof photo.bitmap.close === 'function') photo.bitmap.close(); } catch (e) { /* ignore */ }
}
