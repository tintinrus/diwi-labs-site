// Deterministic Canvas-2D card composition engine. Preview and export share this exact code path.
import { CARD_RECTS, cardAspect, DEFAULT_TEXT } from './model.js';
import { clamp } from './util.js';

const maskCache = new Map(); // key: maskRel -> {x,y,w,h} normalized photo region (luma >= 128)
const bitmapSize = (b) => ({ w: b.width || b.naturalWidth || 0, h: b.height || b.naturalHeight || 0 });

export function loadAssetBitmap(assets, rel) {
  if (!rel) return Promise.resolve(null);
  try { return Promise.resolve(assets.bitmap(rel)).catch(() => null); } catch (e) { return Promise.resolve(null); }
}

// Design placement inside the card, normalized (x,y,w,h as fractions of card). contain (bestFit) or cover.
export function designRectNorm(design, aspect, bestFit = true) {
  if (!design) return { x: 0, y: 0, w: 1, h: 1 };
  const da = (design.width || 1) / (design.height || 1);
  if (bestFit) {
    // contain: whole design visible, uniform scale, centered
    let w, h;
    if (da > aspect) { w = 1; h = aspect / da; } else { h = 1; w = da / aspect; }
    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  }
  // cover: fill the card, crop overflow, centered
  let w, h;
  if (da > aspect) { h = 1; w = da / aspect; } else { w = 1; h = aspect / da; }
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

// Compute the bounding box (normalized to mask dimensions) of the photo region (luma >= 128).
export async function maskPhotoBox(assets, maskRel) {
  if (maskCache.has(maskRel)) return maskCache.get(maskRel);
  let box = { x: 0, y: 0, w: 1, h: 1 };
  try {
    const bmp = await assets.bitmap(maskRel);
    const { w, h } = bitmapSize(bmp);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 0, w, h).data;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    // sample every pixel for accuracy (masks up to 1950x1350 => 2.6M px, only done once per mask)
    for (let y = 0; y < h; y++) {
      const row = y * w * 4;
      for (let x = 0; x < w; x++) {
        const i = row + x * 4;
        const luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (luma >= 128) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      }
    }
    if (maxX >= minX) box = { x: minX / w, y: minY / h, w: (maxX - minX + 1) / w, h: (maxY - minY + 1) / h };
  } catch (e) { /* keep full box */ }
  maskCache.set(maskRel, box);
  return box;
}

// Default photo frame (normalized to card) given the design and its mask.
export async function defaultPhotoFrame(assets, design, aspect, bestFit = true) {
  if (design && design.mask) {
    const dr = designRectNorm(design, aspect, bestFit);
    const mb = await maskPhotoBox(assets, design.mask);
    return { x: dr.x + mb.x * dr.w, y: dr.y + mb.y * dr.h, w: mb.w * dr.w, h: mb.h * dr.h, fit: 'mask' };
  }
  const w = 0.72; const h = w * aspect; // square frame in card space
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h, fit: 'free' };
}

// ---------- text layout ----------
export const LINE_HEIGHT_FACTOR = 1.18;

export function wrapText(ctx, text, maxWidth) {
  const paragraphs = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const lines = [];
  for (const para of paragraphs) {
    if (para === '') { lines.push(''); continue; }
    const words = para.split(' ');
    let cur = '';
    for (const word of words) {
      const cand = cur ? cur + ' ' + word : word;
      if (ctx.measureText(cand).width <= maxWidth || !cur) {
        if (ctx.measureText(cand).width > maxWidth && !cur) {
          // break an over-long single word by characters
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) { lines.push(chunk); chunk = ch; } else chunk += ch;
          }
          cur = chunk;
        } else cur = cand;
      } else {
        lines.push(cur); cur = word;
      }
    }
    if (cur !== '' || words.length === 1) lines.push(cur);
  }
  return lines.length ? lines : [''];
}

export function measureTextLayout(ctx, obj, cardW) {
  const px = Math.max(1, (obj.size || DEFAULT_TEXT.size) * cardW);
  const style = `${obj.italic ? 'italic ' : ''}${obj.bold ? 'bold ' : ''}${px}px "${obj.font || 'Arial'}", "Microsoft Sans Serif", Arial, sans-serif`;
  ctx.save();
  ctx.font = style;
  const lines = wrapText(ctx, obj.text, Math.max(px, (obj.w || 0.6) * cardW));
  let maxW = 0; for (const l of lines) maxW = Math.max(maxW, ctx.measureText(l).width);
  ctx.restore();
  return { lines, fontPx: px, font: style, lineHeight: px * LINE_HEIGHT_FACTOR, maxW };
}

export function textObjectHeightNorm(ctx, obj, cardW, cardH) {
  const layout = measureTextLayout(ctx, obj, cardW);
  return (Math.max(1, layout.lines.length) * layout.lineHeight) / cardH;
}

function drawTextObject(ctx, obj, W, H) {
  const layout = measureTextLayout(ctx, obj, W);
  const w = obj.w * W;
  const fw = obj.w * W, fh = Math.max(layout.lineHeight * layout.lines.length, obj.h * H);
  ctx.save();
  // transform around the object's stored box center
  const cx = (obj.x + obj.w / 2) * W, cy = (obj.y + obj.h / 2) * H;
  ctx.translate(cx, cy);
  if (obj.rotation) ctx.rotate(obj.rotation * Math.PI / 180);
  if (obj.flipH) ctx.scale(-1, 1);
  ctx.translate(-fw / 2, -fh / 2);
  ctx.font = layout.font;
  ctx.textBaseline = 'middle';
  const align = obj.align || 'center';
  ctx.textAlign = align;
  const tx = align === 'left' ? 0 : align === 'right' ? fw : fw / 2;
  ctx.fillStyle = obj.color || '#000000';
  const sh = obj.shadow || {};
  if (sh.enabled) {
    ctx.shadowColor = `rgba(0,0,0,${clamp(Number(sh.opacity) || 0, 0, 1)})`;
    ctx.shadowBlur = Math.max(0, (Number(sh.blur) || 0) * layout.fontPx * 0.6);
    ctx.shadowOffsetX = Math.max(1, layout.fontPx * 0.045);
    ctx.shadowOffsetY = Math.max(1, layout.fontPx * 0.045);
  }
  for (let i = 0; i < layout.lines.length; i++) {
    const y = layout.lineHeight * (i + 0.5);
    ctx.fillText(layout.lines[i], tx, y);
  }
  ctx.restore();
}

function drawBitmapObject(ctx, bmp, obj, W, H) {
  const { w: bw, h: bh } = bitmapSize(bmp);
  if (!bw || !bh) return;
  const fw = obj.w * W, fh = obj.h * H;
  // contain inside the box
  const s = Math.min(fw / bw, fh / bh);
  const dw = bw * s, dh = bh * s;
  ctx.save();
  const cx = (obj.x + obj.w / 2) * W, cy = (obj.y + obj.h / 2) * H;
  ctx.translate(cx, cy);
  if (obj.rotation) ctx.rotate(obj.rotation * Math.PI / 180);
  if (obj.flipH) ctx.scale(-1, 1);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

// Load every bitmap needed for a page composition.
export async function loadPageAssets(assets, doc, pageName) {
  const page = doc.pages[pageName];
  const out = { design: null, mask: null, clips: {}, greetings: {}, profile: {} };
  const design = page.designId ? assets.designs.get(page.designId) : null;
  if (design) {
    out.designMeta = design;
    out.design = await loadAssetBitmap(assets, design.src);
    if (design.mask) {
      out.maskMeta = (assets.catalog?.masks || []).find((m) => m.id === design.mask || m.src === design.mask) || null;
      out.mask = await loadAssetBitmap(assets, design.mask);
    }
  }
  for (const o of page.objects || []) {
    if (o.type === 'clipart') {
      const meta = assets.clips.get(o.clipId);
      if (meta && !out.clips[o.clipId]) out.clips[o.clipId] = await loadAssetBitmap(assets, meta.src);
    } else if (o.type === 'greeting') {
      const meta = assets.greetings.get(o.greetingId);
      if (meta && !out.greetings[o.greetingId]) out.greetings[o.greetingId] = await loadAssetBitmap(assets, meta.src);
    }
  }
  return out;
}

function applyPhotoFilter(ctx, x, y, w, h, brightness, contrast) {
  if (!brightness && !contrast) return;
  const ix = Math.max(0, Math.floor(x)), iy = Math.max(0, Math.floor(y));
  const iw = Math.min(ctx.canvas.width - ix, Math.ceil(w + (x - ix))), ih = Math.min(ctx.canvas.height - iy, Math.ceil(h + (y - iy)));
  if (iw <= 0 || ih <= 0) return;
  const img = ctx.getImageData(ix, iy, iw, ih);
  const d = img.data;
  const b = 1 + clamp(brightness, -100, 100) / 100; // 0..2
  const k = 1 + clamp(contrast, -100, 100) / 100;   // 0..2
  const off = 128 * (1 - k);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    d[i] = clamp(d[i] * b * k + off, 0, 255);
    d[i + 1] = clamp(d[i + 1] * b * k + off, 0, 255);
    d[i + 2] = clamp(d[i + 2] * b * k + off, 0, 255);
  }
  ctx.putImageData(img, ix, iy);
}

// Draw the photo layer (before masking) on a transparent canvas of size W x H.
function drawPhotoLayer(layer, photo, photoBmp, W, H) {
  const ctx = layer.getContext('2d');
  const { w: iw, h: ih } = bitmapSize(photoBmp);
  if (!iw || !ih) return;
  const fw = photo.w * W, fh = photo.h * H;
  const cx = (photo.x + photo.w / 2) * W, cy = (photo.y + photo.h / 2) * H;
  ctx.save();
  ctx.translate(cx, cy);
  if (photo.rotation) ctx.rotate(photo.rotation * Math.PI / 180);
  ctx.beginPath();
  ctx.rect(-fw / 2, -fh / 2, fw, fh);
  ctx.clip();
  const cover = Math.max(fw / iw, fh / ih) * Math.max(0.05, photo.zoom || 1);
  const dw = iw * cover, dh = ih * cover;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  if (photo.flipH) ctx.scale(-1, 1);
  ctx.drawImage(photoBmp, -dw / 2 + (photo.offsetX || 0) * fw, -dh / 2 + (photo.offsetY || 0) * fh, dw, dh);
  ctx.restore();
  if (photo.brightness || photo.contrast) {
    // apply filter only inside the frame bounding box (axis-aligned bounds of rotated frame)
    const r = Math.hypot(fw, fh) / 2;
    applyPhotoFilter(ctx, cx - r - 1, cy - r - 1, r * 2 + 2, r * 2 + 2, photo.brightness, photo.contrast);
  }
}

// Composite photo over the card using the design mask (luma = photo alpha) when present & fit === 'mask'.
function compositePhoto(card, photoLayer, W, H, maskCanvas) {
  const cctx = card.getContext('2d', { willReadFrequently: true });
  const lctx = photoLayer.getContext('2d', { willReadFrequently: true });
  const cd = cctx.getImageData(0, 0, W, H);
  const ld = lctx.getImageData(0, 0, W, H).data;
  const cdD = cd.data;
  if (maskCanvas) {
    const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
    const md = mctx.getImageData(0, 0, W, H).data;
    for (let i = 0; i < cdD.length; i += 4) {
      const la = ld[i + 3];
      if (la === 0) continue;
      const a = (la / 255) * (md[i] * 0.299 + md[i + 1] * 0.587 + md[i + 2] * 0.114) / 255;
      if (a <= 0) continue;
      const inv = 1 - a;
      cdD[i] = ld[i] * a + cdD[i] * inv;
      cdD[i + 1] = ld[i + 1] * a + cdD[i + 1] * inv;
      cdD[i + 2] = ld[i + 2] * a + cdD[i + 2] * inv;
    }
  } else {
    for (let i = 0; i < cdD.length; i += 4) {
      const a = ld[i + 3] / 255;
      if (a <= 0) continue;
      const inv = 1 - a;
      cdD[i] = ld[i] * a + cdD[i] * inv;
      cdD[i + 1] = ld[i + 1] * a + cdD[i + 1] * inv;
      cdD[i + 2] = ld[i + 2] * a + cdD[i + 2] * inv;
    }
  }
  cctx.putImageData(cd, 0, 0);
}

function canvasOf(w, h) {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

// Render a page of the card into a canvas of the requested pixel size. Returns { canvas, designRect }.
export async function composeCard({ assets, doc, pageName = 'front', paper, width, height, photoBmp = null, aspect: aspectOverride = null }) {
  const page = doc.pages[pageName];
  const paperId = paper || doc.paper;
  const aspect = aspectOverride || cardAspect(paperId);
  const W = Math.max(1, Math.round(width || 600));
  const H = Math.max(1, Math.round(height || Math.round(W / aspect)));
  const loaded = await loadPageAssets(assets, doc, pageName);
  const card = canvasOf(W, H);
  const ctx = card.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  const design = loaded.designMeta;
  const dr = design ? designRectNorm(design, aspect, page.bestFit !== false) : null;
  if (loaded.design) {
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    const x = dr.x * W, y = dr.y * H, w = dr.w * W, h = dr.h * H;
    if (page.bestFit === false && !loaded.mask) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
      ctx.drawImage(loaded.design, x, y, w, h); ctx.restore();
    } else {
      ctx.drawImage(loaded.design, x, y, w, h);
      if (page.bestFit === false && loaded.mask) {
        // crop any design overflow outside the card
      }
    }
  }
  // Photo (masked) layer – placed above the design, below text/clip art/greeting objects.
  if (page.photo && photoBmp) {
    if (photoBmp.image) photoBmp = photoBmp.image;
    const layer = canvasOf(W, H);
    drawPhotoLayer(layer, page.photo, photoBmp, W, H);
    let maskCanvas = null;
    const useMask = page.photo.fit === 'mask' && loaded.mask && dr;
    if (useMask) {
      maskCanvas = canvasOf(W, H);
      const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
      mctx.fillStyle = '#000'; mctx.fillRect(0, 0, W, H);
      mctx.imageSmoothingEnabled = true; mctx.imageSmoothingQuality = 'high';
      // Mask is aligned with the design placement on the card (full design rect, same contain/cover placement).
      const mr = dr;
      mctx.drawImage(loaded.mask, mr.x * W, mr.y * H, mr.w * W, mr.h * H);
    }
    compositePhoto(card, layer, W, H, maskCanvas);
  }
  // Built-in greeting on the inside page (design-dependent default or user-picked via the Greetings dialog).
  if (pageName === 'inside' && page.greeting && page.greeting.visible !== false) {
    const gmeta = assets.greetings.get(page.greeting.greetingId);
    const gbmp = gmeta ? await loadAssetBitmap(assets, gmeta.src) : null;
    if (gbmp) {
      const gw = gbmp.width || gbmp.naturalWidth || 1, gh = gbmp.height || gbmp.naturalHeight || 1;
      const w = 0.82; const h = Math.min(0.66, w * (gh / gw) * aspect);
      const y = 0.25;
      const s = Math.min((w * W) / gw, (h * H) / gh);
      const dw = gw * s, dh = gh * s;
      ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.shadowColor = 'rgba(0,0,0,0.28)'; ctx.shadowBlur = Math.max(1, W * 0.004); ctx.shadowOffsetX = Math.max(1, W * 0.003); ctx.shadowOffsetY = Math.max(1, W * 0.003);
      ctx.drawImage(gbmp, ((1 - w) / 2) * W + (w * W - dw) / 2, y * H + (h * H - dh) / 2, dw, dh);
      ctx.restore();
    }
  }
  // Objects in layer order.
  for (const obj of page.objects || []) {
    if (obj.type === 'greeting') continue;
    if (obj.type === 'clipart') {
      const bmp = loaded.clips[obj.clipId];
      if (bmp) drawBitmapObject(ctx, bmp, obj, W, H);
    } else if (obj.type === 'text') {
      drawTextObject(ctx, obj, W, H);
    }
  }
  return { canvas: card, W, H, designRect: dr, loaded };
}

// Preview helper: card aspect pixel sizes for editor display.
export function previewCardSize(paperId, displayW) {
  const aspect = cardAspect(paperId);
  const w = Math.round(displayW);
  return { w, h: Math.round(w / aspect) };
}
