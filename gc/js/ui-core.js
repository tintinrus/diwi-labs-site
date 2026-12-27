// Core screen rendering: shared drawing helpers, editor, welcome dialog, design picker, get-photo.
import { SPRITES, hit, hitArr } from './config.js';
import { PAPERS, CARD_RECTS, cardAspect, DEFAULT_TEXT, findObject } from './model.js';
import { bmpW, bmpH } from './assets.js';

export const C = {
  face: '#d4d0c8', faceLight: '#ece9d8', white: '#ffffff', black: '#000000', gray: '#808080',
  ink: '#101010', blue: '#0000ff', titleTop: '#2f62d6', titleBot: '#1c47b5', border: '#8d8b88',
  win: '#ece9e2', btnText: '#000000', disabled: '#9b9b9b',
};
export const FONT = '11px "Microsoft Sans Serif", Tahoma, Arial, sans-serif';
export const FONT_B = 'bold 11px "Microsoft Sans Serif", Tahoma, Arial, sans-serif';

export function ff(px, bold = false, italic = false, family = '"Microsoft Sans Serif", Tahoma, Arial, sans-serif') {
  return `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${px}px ${family}`;
}

// ---------- region registry ----------
export function addRegion(app, r) {
  if (r.layer === undefined) r.layer = app.currentLayer || 0;
  app.regions.push(r);
  return r;
}

// ---------- basic drawing ----------
export function setFont(ctx, font, fill = '#000', align = 'left', baseline = 'alphabetic') {
  ctx.font = font; ctx.fillStyle = fill; ctx.textAlign = align; ctx.textBaseline = baseline;
}

export function drawText(ctx, text, x, y, opts = {}) {
  const { font = FONT, fill = '#000', align = 'left', baseline = 'alphabetic', maxWidth } = opts;
  ctx.font = font; ctx.fillStyle = fill; ctx.textAlign = align; ctx.textBaseline = baseline;
  if (maxWidth) ctx.fillText(String(text), x, y, maxWidth); else ctx.fillText(String(text), x, y);
}

export function ellipsize(ctx, text, maxW) {
  let s = String(text ?? '');
  if (ctx.measureText(s).width <= maxW) return s;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s + '…';
}

export function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y); ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y); ctx.closePath();
}

// Win95/98-style 3D button used for small dialog controls drawn in code.
export function drawClassicButton(ctx, r, label, state = 'normal', opts = {}) {
  const [x, y, w, h] = r;
  const disabled = state === 'disabled', pressed = state === 'pressed';
  // outer dark border
  ctx.fillStyle = disabled ? '#c9c6c0' : '#3b3b3b'; ctx.fillRect(x, y, w, h);
  // light/dark bevel
  ctx.fillStyle = pressed ? '#8a8a8a' : '#ffffff';
  ctx.fillRect(x + 1, y + 1, w - 2, 1); ctx.fillRect(x + 1, y + 1, 1, h - 2);
  ctx.fillStyle = pressed ? '#ffffff' : '#5c5a57';
  ctx.fillRect(x + 1, y + h - 2, w - 2, 1); ctx.fillRect(x + w - 2, y + 1, 1, h - 2);
  // face
  const fx = x + 2, fy = y + 2, fw = w - 4, fh = h - 4;
  const g = ctx.createLinearGradient(0, fy, 0, fy + fh);
  if (disabled) { g.addColorStop(0, '#e6e4df'); g.addColorStop(1, '#d9d6d0'); }
  else if (pressed) { g.addColorStop(0, '#cfccc5'); g.addColorStop(1, '#dedbd4'); }
  else { g.addColorStop(0, '#fbfbf8'); g.addColorStop(0.55, '#efede8'); g.addColorStop(1, '#e0ddd6'); }
  ctx.fillStyle = g; ctx.fillRect(fx, fy, fw, fh);
  if (state === 'hover' && !disabled && !pressed) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(fx, fy, fw, fh); }
  if (opts.default && !disabled) { ctx.strokeStyle = '#2f6fd0'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); }
  ctx.font = opts.font || FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = disabled ? '#8f8d8a' : '#000';
  const ty = y + h / 2 + (pressed ? 1 : 0) + (opts.textDy || 0);
  let tx = x + w / 2 + (pressed ? 1 : 0);
  if (opts.square && label) {
    // draw square (not square caps) on toggled buttons via rects for B / I
    const cxp = tx, typ = ty;
    ctx.fillStyle = disabled ? '#8f8d8a' : '#000';
    ctx.font = FONT_B; ctx.fillText(label, cxp, typ + 0.5);
  } else ctx.fillText(label || '', tx, ty);
}

export function drawSunkenBox(ctx, x, y, w, h, fill = '#fff') {
  ctx.fillStyle = '#7d7b78'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#c8c5bf'; ctx.fillRect(x + 1, y + 1, w - 1, h - 1);
  ctx.fillStyle = fill; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
}

export function drawCheckbox(ctx, x, y, size, checked, state = 'normal') {
  ctx.fillStyle = '#5b5b5b'; ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 1, y + 1, size - 2, size - 2);
  ctx.fillStyle = '#f1f0ec'; ctx.fillRect(x + 1, y + 1, size - 2, 1); ctx.fillRect(x + 1, y + 1, 1, size - 2);
  ctx.strokeStyle = '#d2d0cb'; ctx.lineWidth = 1; ctx.strokeRect(x + 1.5, y + 1.5, size - 3, size - 3);
  if (checked) {
    ctx.save(); ctx.strokeStyle = '#0b0b0b'; ctx.lineWidth = Math.max(2, size * 0.17); ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(x + size * 0.17, y + size * 0.5); ctx.lineTo(x + size * 0.4, y + size * 0.78); ctx.lineTo(x + size * 0.9, y + size * 0.12);
    ctx.stroke(); ctx.restore();
  }
}

export function drawCombo(ctx, r, text, state = 'normal') {
  const [x, y, w, h] = r;
  // outer frame gradient blue-gray like the original XP combo
  const disabled = state === 'disabled';
  ctx.fillStyle = disabled ? '#c9c7c2' : '#3c5a9a'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = disabled ? '#e9e7e2' : '#ffffff'; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = '#f4f3ef'; ctx.fillRect(x + 1, y + 1, w - 2, 1);
  ctx.strokeStyle = disabled ? '#b5b2ac' : '#223b73'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  // arrow box
  const aw = Math.min(22, h - 2);
  const ax = x + w - aw - 1, ay = y + 1, ah = h - 2;
  const g = ctx.createLinearGradient(0, ay, 0, ay + ah);
  if (disabled) { g.addColorStop(0, '#dedcd7'); g.addColorStop(1, '#cfccc6'); }
  else { g.addColorStop(0, '#f4f4f1'); g.addColorStop(0.5, '#e3e1dc'); g.addColorStop(1, '#cfccc6'); }
  ctx.fillStyle = g; ctx.fillRect(ax, ay, aw, ah);
  ctx.strokeStyle = disabled ? '#b5b2ac' : '#5c5a57'; ctx.beginPath(); ctx.moveTo(ax + 0.5, ay); ctx.lineTo(ax + 0.5, ay + ah); ctx.stroke();
  // arrow triangle
  const cx = ax + aw / 2, cy = ay + ah / 2;
  ctx.fillStyle = disabled ? '#9a9893' : '#2a2a2a';
  ctx.beginPath(); ctx.moveTo(cx - 4, cy - 2); ctx.lineTo(cx + 4, cy - 2); ctx.lineTo(cx, cy + 3); ctx.closePath(); ctx.fill();
  // text
  ctx.save(); ctx.beginPath(); ctx.rect(x + 3, y + 1, w - aw - 6, h - 2); ctx.clip();
  drawText(ctx, text, x + 4, y + h / 2 + 1, { font: disabled ? FONT : FONT, fill: disabled ? '#8f8d8a' : '#000', baseline: 'middle' });
  ctx.restore();
}

// Draw a generic drop-down list (used for combo popups drawn in code).
export function drawList(ctx, r, items, opts = {}) {
  const { selected = -1, hover = -1, rowH = 21, font = FONT, highlight = '#0000ff', bg = '#e6e6e6', scrollbar = true } = opts;
  const [x, y, w, h] = r;
  ctx.fillStyle = '#5c5a57'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#f4f4f4'; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  const sbW = scrollbar ? 19 : 0;
  const ix = x + 2, iy = y + 2, iw = w - 4 - sbW - 1, ih = h - 4;
  ctx.fillStyle = bg; ctx.fillRect(ix, iy, iw, ih);
  ctx.save(); ctx.beginPath(); ctx.rect(ix, iy, iw, ih); ctx.clip();
  for (let i = 0; i < items.length; i++) {
    const ry = iy + i * rowH;
    if (ry > iy + ih) break;
    if (i === hover) { ctx.fillStyle = '#d6e4fb'; ctx.fillRect(ix, ry, iw, rowH); }
    if (i === selected) { ctx.fillStyle = highlight; ctx.fillRect(ix, ry, iw, rowH); }
    let label = items[i];
    if (label && typeof label === 'object') label = label.label;
    const col = i === selected ? '#ffffff' : '#000000';
    ctx.font = font; ctx.fillStyle = i === uniqueRow(items, i) ? col : col; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const t = ellipsize(ctx, label ?? '', iw - 10);
    ctx.fillText(t, ix + 5, ry + rowH / 2 + 1);
    ctx.fillStyle = 'rgba(120,120,120,0.35)'; ctx.fillRect(ix, ry + rowH - 1, iw, 1);
  }
  ctx.restore();
  if (scrollbar) drawScrollbarV(ctx, { x: ix + iw + 1, y: iy, w: sbW, h: ih }, { thumb: 0.5, thumbSize: 0.35 });
}
function uniqueRow(items, i) { return i; }

export function drawScrollbarV(ctx, r, opts = {}) {
  const { x, y, w, h } = r;
  const { thumb = 0, thumbSize = 0.4, state = 'normal' } = opts;
  ctx.fillStyle = '#f2f2f2'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#8a8a96'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  const b = Math.min(18, w);
  // up button
  drawScrollArrow(ctx, x + 1, y + 1, w - 2, b - 1, 'up');
  // down button
  drawScrollArrow(ctx, x + 1, y + h - b, w - 2, b - 1, 'down');
  // track
  const ty = y + b + 1, th = h - 2 * b - 2;
  ctx.fillStyle = '#f2f2f2'; ctx.fillRect(x + 1, ty, w - 2, th);
  ctx.fillStyle = 'rgba(198,198,204,0.65)';
  for (let yy = ty + 3; yy < ty + th - 2; yy += 3) ctx.fillRect(x + 3, yy, w - 6, 1);
  const minThumb = 16;
  const tH = Math.max(minThumb, Math.min(th, th * thumbSize));
  const tY = ty + Math.max(0, Math.min(th - tH, (th - tH) * thumb));
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, '#ecebf5'); g.addColorStop(0.45, '#d6d4e8'); g.addColorStop(1, '#bcbad6');
  ctx.fillStyle = g; ctx.fillRect(x + 2, tY, w - 4, tH);
  ctx.strokeStyle = '#7e7e9c'; ctx.strokeRect(x + 1.5, tY + 0.5, w - 3, tH - 1);
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(x + 2, tY + 1, 1, tH - 2);
  ctx.fillStyle = 'rgba(120,120,150,0.35)';
  for (let yy = tY + 3; yy < tY + tH - 2; yy += 3) ctx.fillRect(x + 4, yy, w - 8, 1);
}
export function drawScrollArrow(ctx, x, y, w, h, dir, state = 'normal') {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#f6f6f5'); g.addColorStop(0.5, '#e8e8e6'); g.addColorStop(1, '#d9d8d5');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, w - 1, 1); ctx.fillRect(x, y, 1, h - 1);
  ctx.fillStyle = '#7c7a86'; ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x + w - 1, y, 1, h);
  ctx.fillStyle = '#3f3f47';
  const cx = x + w / 2, cy = y + h / 2, s = 3.5;
  ctx.beginPath();
  if (dir === 'up') { ctx.moveTo(cx, cy - s + 1); ctx.lineTo(cx + s, cy + s - 1); ctx.lineTo(cx - s, cy + s - 1); }
  else if (dir === 'down') { ctx.moveTo(cx, cy + s - 1); ctx.lineTo(cx + s, cy - s + 1); ctx.lineTo(cx - s, cy - s + 1); }
  else if (dir === 'left') { ctx.moveTo(cx - s + 1, cy); ctx.lineTo(cx + s - 1, cy - s); ctx.lineTo(cx + s - 1, cy + s); }
  else { ctx.moveTo(cx + s - 1, cy); ctx.lineTo(cx - s + 1, cy - s); ctx.lineTo(cx - s + 1, cy + s); }
  ctx.closePath(); ctx.fill();
}

// XP-style caption bar for dialogs drawn in code.
export function drawCaption(ctx, r, title, opts = {}) {
  const [x, y, w, h] = r;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, opts.top || '#3d74e0'); g.addColorStop(0.5, opts.mid || '#2a5bd0'); g.addColorStop(1, opts.bot || '#1c47b5');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
  drawText(ctx, title, x + 8, y + h / 2 + 1, { font: 'bold 11px Tahoma, "Microsoft Sans Serif", Arial, sans-serif', fill: '#ffffff', baseline: 'middle' });
  if (opts.close !== false) {
    const s = 14; const cx = x + w - s - 5, cy = y + Math.round((h - s) / 2);
    xpCaptionButton(ctx, cx, cy, s, 'close');
    return [cx - 2, cy - 2, s + 4, s + 4];
  }
  return null;
}
export function xpCaptionButton(ctx, x, y, s, kind) {
  const g = ctx.createLinearGradient(0, y, 0, y + s);
  g.addColorStop(0, '#6f9ef0'); g.addColorStop(0.5, '#3d74e0'); g.addColorStop(1, '#2251c0');
  roundRectPath(ctx, x, y, s, s, 2.5); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4; ctx.lineCap = 'butt';
  ctx.beginPath();
  if (kind === 'close') { ctx.moveTo(x + 3.5, y + 3.5); ctx.lineTo(x + s - 3.5, y + s - 3.5); ctx.moveTo(x + s - 3.5, y + 3.5); ctx.lineTo(x + 3.5, y + s - 3.5); }
  else { ctx.moveTo(x + 3, y + s / 2); ctx.lineTo(x + s - 3, y + s / 2); }
  ctx.stroke();
}

// Window panel for code-drawn dialogs (XP-ish light frame with caption).
export function drawWindow(ctx, r, title, opts = {}) {
  const [x, y, w, h] = r;
  const capH = opts.capH ?? 21;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#6f6f6f'; ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.fillStyle = opts.face || '#ece9e2'; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.strokeStyle = '#ffffff'; ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  const closeRect = drawCaption(ctx, [x, y, w, capH], title, opts);
  return { close: closeRect };
}

// Standard button styled after the original lavender "sheet" buttons (pixel samples from the reference captures):
// grey outer keyline, light halo band, #6b6e8c keyline, white inner highlight, lavender face #ebebf3 -> #ccccde,
// #cacaca / #aaaaaa bottom shade lines, five #9899a9 page-edge ridge lines and the original grey-lavender label.
export function xpButton(ctx, r, label, state = 'normal', opts = {}) {
  const x = Math.round(r[0]), y = Math.round(r[1]), w = Math.max(1, Math.round(r[2])), h = Math.max(1, Math.round(r[3]));
  const disabled = state === 'disabled', pressed = state === 'pressed', hover = state === 'hover';
  const big = h >= 28;
  const band = big ? 2 : 1;        // halo band thickness
  const hi = big ? 2 : 1;          // white inner highlight thickness
  const rad = Math.min(opts.radius ?? (big ? 4 : 3), Math.floor(Math.min(w, h) / 4));
  const kx = x + 1 + band, ky = y + 1 + band, kw = w - 2 - band * 2, kh = h - 2 - band * 2;
  const ix = kx + 1, iy = ky + 1, iw = kw - 2, ih = kh - 2;
  const font = opts.font || FONT;
  if (iw < 5 || ih < 5) {
    // tiny buttons: simple keyline + lavender face + label
    roundRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, rad);
    ctx.fillStyle = disabled ? '#a5a5ad' : '#6b6e8c'; ctx.fill();
    roundRectPath(ctx, x + 1.5, y + 1.5, w - 3, h - 3, Math.max(0, rad - 1));
    ctx.fillStyle = disabled ? '#e9e8e5' : '#dcdce9'; ctx.fill();
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = disabled ? '#9b9aa0' : '#6a6b7d';
    ctx.fillText(label || '', x + w / 2 + (pressed ? 1 : 0), y + h / 2 + 1 + (pressed ? 1 : 0));
    return;
  }
  ctx.save();
  roundRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, rad); ctx.clip();
  // outer keyline + light halo band + main lavender keyline
  ctx.fillStyle = disabled ? '#b3b3b3' : (pressed ? '#5d5f62' : '#767679'); ctx.fillRect(x, y, w, h);
  ctx.fillStyle = disabled ? '#f2f1ef' : '#e4e4e4'; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = disabled ? '#a5a5ad' : (pressed ? '#585b76' : '#6b6e8c'); ctx.fillRect(kx, ky, kw, kh);
  // face
  const g = ctx.createLinearGradient(0, iy, 0, iy + ih);
  if (disabled) { g.addColorStop(0, '#efeeec'); g.addColorStop(0.5, '#e6e5e2'); g.addColorStop(1, '#d8d7d3'); }
  else if (pressed) { g.addColorStop(0, '#c6c6db'); g.addColorStop(0.5, '#d0d0e2'); g.addColorStop(1, '#dcdce9'); }
  else { g.addColorStop(0, '#ebebf3'); g.addColorStop(0.3, '#e0e0ee'); g.addColorStop(0.7, '#d4d4e5'); g.addColorStop(1, '#ccccde'); }
  ctx.fillStyle = g; ctx.fillRect(ix, iy, iw, ih);
  if (!pressed) {
    ctx.fillStyle = disabled ? '#f8f7f5' : '#ffffff';
    ctx.fillRect(ix, iy, iw, hi); ctx.fillRect(ix, iy, hi, ih);
    ctx.fillStyle = disabled ? '#d2d2cf' : '#aaaaaa';
    ctx.fillRect(ix + hi, iy + ih - hi, iw - hi, hi); ctx.fillRect(ix + iw - hi, iy + hi, hi, ih - hi);
    ctx.fillStyle = disabled ? '#d8d7d3' : '#cacaca';
    ctx.fillRect(ix + hi, iy + ih - hi - 1, iw - hi * 2, 1); ctx.fillRect(ix + iw - hi - 1, iy + hi, 1, ih - hi * 2);
  } else {
    ctx.fillStyle = 'rgba(70,70,100,0.22)'; ctx.fillRect(ix, iy, iw, hi); ctx.fillRect(ix, iy, hi, ih);
  }
  if (hover && !disabled) { ctx.fillStyle = 'rgba(255,255,255,0.20)'; ctx.fillRect(ix + 2, iy + 2, iw - 4, ih - 4); }
  // five page-edge ridge lines right after the highlight (1 px, every 3 px)
  let gripEnd = ix + hi;
  if (!opts.noRidges && w >= 56 && h >= 20) {
    const n = Math.min(5, Math.max(2, Math.floor((w * 0.2) / 3)));
    ctx.fillStyle = disabled ? '#c2c1c7' : '#9899a9';
    const gx = ix + hi + (big ? 1 : 0), gy = iy + hi + 2, gh = Math.max(2, ih - hi * 2 - 4);
    for (let i = 0; i < n; i++) { const lx = gx + i * 3; ctx.fillRect(lx, gy, 1, gh); gripEnd = lx; }
  }
  ctx.restore();
  // label: original grey-lavender ink, centred to the right of the grip zone
  const zoneLeft = (gripEnd > ix + hi) ? gripEnd + 5 : x + 2;
  const cx = (zoneLeft + x + w - 3) / 2 + (pressed ? 1 : 0);
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = disabled ? '#9b9aa0' : (hover ? '#57586b' : '#6a6b7d');
  ctx.fillText(label || '', cx, y + h / 2 + 1 + (pressed ? 1 : 0));
  if (opts.focus) {
    ctx.save(); ctx.strokeStyle = 'rgba(30,30,30,0.75)'; ctx.setLineDash([1, 1]); ctx.strokeRect(x + 4.5, y + 4.5, w - 9, h - 9); ctx.restore();
  }
}

export function buttonState(app, id, disabled) {
  if (disabled) return 'disabled';
  if (app.ui.pressedId === id) return 'pressed';
  if (app.ui.hoverId === id) return 'hover';
  return 'normal';
}

// Register + draw a code-drawn button.
export function actionButton(app, ctx, { id, rect, label, action, payload, disabled = false, default: def = false, font, focus = false, visibleLabel }) {
  const state = buttonState(app, id, disabled);
  xpButton(ctx, rect, visibleLabel ?? label, state, { default: def, font, focus: (focus || app.ui.focusId === id) && !disabled });
  addRegion(app, { id, label, rect: [rect[0], rect[1], rect[2], rect[3]], action, payload, disabled });
  return state;
}

export function clipText(ctx, text, x, y, maxW) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y - 12, maxW, 24); ctx.clip();
  drawText(ctx, text, x, y, { baseline: 'middle' });
  ctx.restore();
}

// ---------- async sprite helper ----------
export function sprite(app, n) {
  const rel = `ui/img/${String(n).padStart(4, '0')}.png`;
  const bm = app.assets.spriteResolved(rel);
  if (bm) return bm;
  const pending = app.assets.mem.get(rel);
  if (!pending) {
    app.assets.bitmap(rel).then(() => app.invalidate()).catch(() => {});
  }
  return null;
}

export function drawSprite(ctx, app, n, x, y, w, h) {
  const bm = sprite(app, n);
  if (!bm) return false;
  ctx.drawImage(bm, x, y, w ?? bmpW(bm), h ?? bmpH(bm));
  return true;
}

// =====================================================================================
//  CARD PLATE (stacked paper back + shadows) and composed card drawing
// =====================================================================================
const PLATE = {
  left: [199, 199, 198, 197, 195, 193, 190, 186, 182, 177, 174, 171, 155], // x0-12 .. x0-1 (last = border)
  right: [170, 199, 210, 220, 229, 234, 238, 240, 167, 190, 195, 197, 199, 199, 199, 199], // x0+w ...
  top: [199, 197], // y0-2..y0-1
  bottom: [150, 177, 188, 139, 151, 160, 169, 176, 183, 188, 193, 196, 197, 198, 199, 199, 199, 199, 199, 199], // y0+h...
};
export function drawPaperBackdrop(ctx, paperId, rect) {
  const [x0, y0, w, h] = rect; // front page rect, e.g. [281, 77, 302, 468]
  const B = 199;
  const gray = (v) => `rgb(${v},${v},${v})`;
  // Clear only the rectangle occupied by the base bitmap's older card plate; the soft shadow tail below it
  // (part of the original workspace backdrop) is kept untouched.
  ctx.fillStyle = gray(B); ctx.fillRect(x0 - 22, y0 - 5, w + 44, h + 20);
  // back sheet: bottom strips + soft shadow rows
  ctx.fillStyle = gray(177); ctx.fillRect(x0 + 1, y0 + h, w + 7, 1);
  ctx.fillStyle = gray(188); ctx.fillRect(x0 + 1, y0 + h + 1, w + 7, 1);
  ctx.fillStyle = gray(139); ctx.fillRect(x0 + 1, y0 + h + 2, w + 8, 1);
  const bot = [151, 160, 169, 176, 183, 188, 193, 196, 197, 198, 199];
  for (let i = 0; i < bot.length; i++) { ctx.fillStyle = gray(bot[i]); ctx.fillRect(x0, y0 + h + 3 + i, w + 13, 1); }
  // left soft shadow columns (x0-11 .. x0-1)
  const left = [198, 197, 195, 193, 190, 186, 182, 177, 174, 171, 155];
  for (let i = 0; i < left.length; i++) { ctx.fillStyle = gray(left[i]); ctx.fillRect(x0 - 11 + i, y0, 1, h + 4); }
  ctx.fillStyle = gray(199); ctx.fillRect(x0 - 12, y0 - 1, 12, 1);
  // back sheet: right strips (x0+w+1 ..) + edge + outer shadow
  const rv = [199, 210, 220, 229, 234, 238, 240];
  for (let i = 0; i < rv.length; i++) { ctx.fillStyle = gray(rv[i]); ctx.fillRect(x0 + w + 1 + i, y0 + 1, 1, h + 3); }
  ctx.fillStyle = gray(167); ctx.fillRect(x0 + w + 8, y0 + 1, 1, h + 3);
  const rs = [190, 195, 197, 199, 199];
  for (let i = 0; i < rs.length; i++) { ctx.fillStyle = gray(rs[i]); ctx.fillRect(x0 + w + 9 + i, y0 + 2, 10, h + 12); }
  // front sheet: white face, 1px border columns/rows around it
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x0, y0, w, h - 1);
  ctx.fillStyle = gray(170); ctx.fillRect(x0 + w, y0, 1, h);
  ctx.fillStyle = gray(150); ctx.fillRect(x0, y0 + h - 1, w, 1);
  // top-right corner tidy: restore background above the right strips
  ctx.fillStyle = gray(199); ctx.fillRect(x0 + w + 1, y0 - 6, 20, 7);
  // bottom-right corner of the plate
  ctx.fillStyle = gray(199); ctx.fillRect(x0 + w + 13, y0 + h + 8, 10, 10);
}

export function cardRect(app) {
  const L = app.cfg.layout.editor;
  if (app.orientation && app.orientation() === 'landscape') return (L.cardsLandscape && L.cardsLandscape[app.doc.paper]) || (L.cardsLandscape && L.cardsLandscape.letter) || [200, 150, 462, 312];
  return L.cards[app.doc.paper] || L.cards.letter;
}
export function cardRectForPaper(app, paper) {
  return app.cfg.layout.editor.cards[paper] || app.cfg.layout.editor.cards.letter;
}

export function getCardBitmap(app, pageName = app.page) {
  const key = `${app.doc.paper}|${pageName}|${app.renderEpoch}`;
  const entry = app.cardViews[`${pageName}`];
  if (entry && entry.paper === app.doc.paper && entry.epoch === app.renderEpoch) return entry.canvas;
  return entry && entry.canvas ? entry.canvas : null; // show previous while recomposing
}

// Touch/zoom-aware selection handle metrics: hit radii stay ~22 CSS px even when the 800x600 or mobile canvas is scaled down.
export function selectionMetrics(app) {
  const s = Math.max(0.2, app.scale || 1); // CSS px per logical px
  const touch = !!(app.cfg && (app.cfg.mobile || app.cfg.mobileLayout));
  const tol = Math.max(9, 22 / s);        // logical px hit radius (~22 CSS px on phones)
  const hs = touch ? 14 : 7;              // visible handle square (logical px)
  const stem = touch ? 36 : 24;           // stem length above the box
  const rotR = touch ? 9 : 5;             // rotation knob radius
  return { tol, hs, stem, rotR, touch };
}

// Keep the mobile rotation handle on the card, clear of the surrounding tools.
// Coordinates are local to the rotated selection and shared with hit testing.
export function selectionKnob(app, rect, obj) {
  const m = selectionMetrics(app), [x, y, w, h] = rect;
  const hh = obj.h * h / 2, pad = m.touch ? 5 : 2.5;
  const distance = hh + pad + m.stem + m.rotR;
  const top = { x: 0, y: -distance, anchorY: -hh - pad };
  if (!m.touch) return top;
  const cx = x + (obj.x + obj.w / 2) * w, cy = y + (obj.y + obj.h / 2) * h;
  const angle = (obj.rotation || 0) * Math.PI / 180, ca = Math.cos(angle), sa = Math.sin(angle);
  const toWorld = (ly) => [cx - ly * sa, cy + ly * ca];
  const margin = m.rotR + 2;
  const fits = ([px, py]) => px >= x + margin && px <= x + w - margin && py >= y + margin && py <= y + h - margin;
  if (fits(toWorld(top.y))) return top;
  const bottom = { x: 0, y: distance, anchorY: hh + pad };
  if (fits(toWorld(bottom.y))) return bottom;
  // A selection can fill the card. Place its handle at the nearest visible
  // position within the card when neither side has room for the full stem.
  const [px, py] = toWorld(top.y);
  const qx = Math.max(x + margin, Math.min(x + w - margin, px)) - cx;
  const qy = Math.max(y + margin, Math.min(y + h - margin, py)) - cy;
  return { x: qx * ca + qy * sa, y: -qx * sa + qy * ca, anchorY: top.anchorY };
}

// Selection frame + handles (drawn only in the editor, never inside exported output).
export function drawSelection(ctx, app, rect, obj) {
  const [x0, y0, w, h] = rect;
  if (!obj) return;
  const m = selectionMetrics(app);
  const o = obj;
  const cx = x0 + (o.x + o.w / 2) * w, cy = y0 + (o.y + o.h / 2) * h;
  const fw = o.w * w, fh = o.h * h;
  const pad = m.touch ? 5 : 2.5;
  ctx.save();
  if (m.touch) { ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip(); }
  ctx.translate(cx, cy);
  if (o.rotation) ctx.rotate(o.rotation * Math.PI / 180);
  ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = m.touch ? 2 : 1; ctx.setLineDash(m.touch ? [6, 4] : [3, 3]);
  ctx.strokeRect(-fw / 2 - pad, -fh / 2 - pad, fw + pad * 2, fh + pad * 2);
  ctx.setLineDash([]);
  const hs = m.hs;
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = m.touch ? 2 : 1;
  for (const [hx, hy] of [[-fw / 2 - pad - hs / 2, -fh / 2 - pad - hs / 2], [fw / 2 + pad - hs / 2, -fh / 2 - pad - hs / 2], [-fw / 2 - pad - hs / 2, fh / 2 + pad - hs / 2], [fw / 2 + pad - hs / 2, fh / 2 + pad - hs / 2]]) {
    roundRectPath(ctx, hx, hy, hs, hs, m.touch ? 3 : 0);
    ctx.fill(); ctx.stroke();
  }
  // rotation stem + knob above the box
  const knob = selectionKnob(app, rect, o);
  ctx.beginPath(); ctx.moveTo(0, knob.anchorY); ctx.lineTo(knob.x, knob.y); ctx.lineWidth = m.touch ? 2 : 1; ctx.stroke();
  ctx.beginPath(); ctx.arc(knob.x, knob.y, m.rotR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(knob.x, knob.y, Math.max(1.5, m.rotR * 0.3), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// =====================================================================================
//  EDITOR
// =====================================================================================
// The original window frame carries the old product name in its title tab. Repaint the left part of the title bar
// with the same stripe texture and a neutral tab ("Greeting Card Creator") so no third-party branding is shown.
export function paintCleanDesktopTitlebar(ctx, base) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (base) ctx.drawImage(base, 300, 0, 1, 28, 7, 0, 198, 28);
  else { ctx.fillStyle = '#e8e8e8'; ctx.fillRect(7, 0, 198, 28); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 205, 1); }
  ctx.imageSmoothingEnabled = true;
  roundRectPath(ctx, 6.5, 6.5, 185, 21, 4);
  const g = ctx.createLinearGradient(0, 7, 0, 27);
  g.addColorStop(0, '#fbfbfb'); g.addColorStop(0.35, '#eaeaea'); g.addColorStop(0.75, '#dbdbdb'); g.addColorStop(1, '#c9c9c9');
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#909090'; ctx.lineWidth = 1; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.moveTo(10, 8.5); ctx.lineTo(188, 8.5); ctx.stroke();
  drawText(ctx, 'Greeting Card Creator', 18, 17.5, { font: '12px "Microsoft Sans Serif", Tahoma, Arial, sans-serif', fill: '#4c4c4c', baseline: 'middle' });
  ctx.restore();
}

// Clean welcome banner: repaint the branded logo strip of the welcome dialog (sprite 741) with its own striped
// background, keep the greeting-card illustration, and draw neutral "Welcome to / Greeting Card Creator" wording.
export function drawCleanWelcomeBanner(ctx, bm, dx, dy) {
  if (!bm) return;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  // tile the unlettered stripe column of the same bitmap across the banner interior (sprite x 9..417, y 7..126)
  ctx.drawImage(bm, 14, 7, 1, 119, dx + 9, dy + 7, 408, 119);
  // restore the original greeting-card illustration on the right of the banner (sprite x 277..399, y 8..124)
  ctx.drawImage(bm, 277, 8, 122, 116, dx + 277, dy + 8, 122, 116);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#7b5ba6';
  ctx.font = 'italic 23px Georgia, "Times New Roman", serif';
  ctx.fillText('Welcome to', dx + 34, dy + 50);
  let fs = 22;
  const title = 'Greeting Card Creator';
  const font = () => `bold ${fs}px "Microsoft Sans Serif", Tahoma, Arial, sans-serif`;
  ctx.font = font();
  let tw = ctx.measureText(title).width;
  if (tw > 226) { fs = Math.max(14, Math.floor(fs * 226 / tw)); ctx.font = font(); tw = ctx.measureText(title).width; }
  ctx.fillStyle = '#66468f';
  ctx.fillText(title, dx + 34, dy + 86);
  ctx.fillStyle = '#b7a3d0'; ctx.fillRect(dx + 34, dy + 101, Math.min(226, Math.round(tw)), 1);
  ctx.restore();
}

export function drawEditor(app, ctx) {
  const L = app.cfg.layout.editor;
  const base = sprite(app, SPRITES.editorBase);
  if (base) ctx.drawImage(base, 0, 0);
  else { ctx.fillStyle = '#c7c7c7'; ctx.fillRect(0, 0, 800, 600); }
  paintCleanDesktopTitlebar(ctx, base);

  const page = app.doc.pages[app.page];
  const enabled = !!app.doc.pages.front.designId;
  // Page heading: the base bitmap already carries "Front"; for the inside view replace it with "Inside".
  if (app.page === 'inside' && base) {
    ctx.drawImage(base, 250, 34, 140, 28, 361, 34, 140, 28);
    drawText(ctx, 'Inside', 431, 50, { font: 'bold 12px Tahoma, "Microsoft Sans Serif", Arial, sans-serif', fill: '#3d3d3d', align: 'center', baseline: 'middle' });
  } else if (app.page === 'inside') {
    drawText(ctx, 'Inside', 431, 50, { font: 'bold 12px Tahoma, Arial, sans-serif', fill: '#2f2f2f', align: 'center', baseline: 'middle' });
  }

  // --- sidebar cells ---
  const cellNames = app.page === 'inside' ? L.cellsInside : L.cellsFront;
  cellNames.forEach((name, i) => {
    const isSelect = name === 'selectDesign';
    const on = isSelect || enabled;
    const reg = `cell:${name}`;
    let state = on ? 'normal' : 'disabled';
    if (on && app.ui.pressedId === reg) state = 'hover';
    else if (on && app.ui.hoverId === reg) state = 'hover';
    const ids = SPRITES.cells[name] || SPRITES.cells.selectDesign;
    const spriteId = state === 'normal' ? ids[3] : state === 'hover' ? ids[2] : ids[1];
    const cy = L.cells.ys[i];
    const bm = sprite(app, spriteId);
    if (bm) ctx.drawImage(bm, L.cells.x, cy, L.cells.w, L.cells.h);
    // The Show Front/Show Inside cell label differs; cells art already carries the right label.
    const labels = app.page === 'inside'
      ? ['Select Design', 'Get Photo', 'Add Title', 'Import Clip Art', 'Show Front', 'Print Preview']
      : ['Select Design', 'Get Photo', 'Add Title', 'Import Clip Art', 'Show Inside', 'Print Preview'];
    if (on) addRegion(app, { id: reg, label: labels[i], rect: [L.cells.x + 6, cy + 2, L.cells.w - 10, L.cells.h - 4], action: 'tool', payload: name, regionKind: 'cell', enabled: true });
  });

  // --- right column buttons ---
  L.rightNames.forEach((name, i) => {
    const ids = SPRITES.rightButtons[name];
    const r = [L.right.x, L.right.ys[i], L.right.w, L.right.h];
    const reg = `btn:${name}`;
    let sid = ids[1];
    if (app.ui.pressedId === reg) sid = ids[2];
    else if (app.ui.hoverId === reg) sid = ids[0];
    const bm = sprite(app, sid);
    if (bm) ctx.drawImage(bm, r[0], r[1], r[2], r[3]);
    const names = { new: 'New', open: 'Open', saveAs: 'Save As', send: 'Send', options: 'Options' };
    addRegion(app, { id: reg, label: names[name], rect: r, action: name, regionKind: 'button' });
  });
  if (app.cfg.features.quickPngButton) {
    const q = L.quickPng;
    actionButton(app, ctx, { id: 'btn:quickPng', rect: [q.x, q.y, q.w, q.h], label: 'Export PNG', action: 'quickPng' });
  }

  // --- top-right Flip / Trash ---
  const sel = page.selectedId ? findObject(page, page.selectedId) : null;
  {
    const fl = SPRITES.flip; const r = [L.flip.x, L.flip.y, L.flip.w, L.flip.h];
    const reg = 'btn:flip';
    const bm = sprite(app, sel ? (app.ui.pressedId === reg ? fl.pressed : app.ui.hoverId === reg ? fl.hover : fl.normal) : fl.disabled);
    if (bm) ctx.drawImage(bm, r[0], r[1], r[2], r[3]);
    addRegion(app, { id: reg, label: 'Flip', rect: r, action: 'flip', disabled: !sel });
    const tr = SPRITES.trash; const rr = [L.trash.x, L.trash.y, L.trash.w, L.trash.h];
    const reg2 = 'btn:trash';
    const bm2 = sprite(app, sel ? (app.ui.pressedId === reg2 ? tr.pressed : app.ui.hoverId === reg2 ? tr.hover : tr.normal) : tr.disabled);
    if (bm2) ctx.drawImage(bm2, rr[0], rr[1], rr[2], rr[3]);
    addRegion(app, { id: reg2, label: 'Delete', rect: rr, action: 'delete', disabled: !sel });
  }

  // --- workspace / card ---
  const rect = cardRect(app);
  drawPaperBackdrop(ctx, app.doc.paper, rect);

  // Inside page flap (open card look): draw flap + crease to the left of the card page.
  if (app.page === 'inside') {
    const flapW = Math.round(rect[2] * 0.145);
    const fx = rect[0] - flapW;
    // cover the plate ring left of the card with workspace + flap
    ctx.fillStyle = '#c7c7c7'; ctx.fillRect(rect[0] - 16, rect[1] - 2, 16 + 1, rect[3] + 14);
    const g = ctx.createLinearGradient(fx, 0, rect[0], 0);
    g.addColorStop(0, '#f3f2f0'); g.addColorStop(0.22, '#ffffff'); g.addColorStop(0.55, '#e7e5e2'); g.addColorStop(0.8, '#f2f0ee'); g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g; ctx.fillRect(fx, rect[1], flapW, rect[3]);
    ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.fillRect(fx, rect[1], 1, rect[3]);
    ctx.fillStyle = 'rgba(120,120,120,0.28)'; ctx.fillRect(rect[0] - 2, rect[1], 1, rect[3]);
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(rect[0] - 1, rect[1], 1, rect[3]);
    // flap top slant
    ctx.fillStyle = '#f6f5f3'; ctx.beginPath(); ctx.moveTo(fx + 8, rect[1] - 8); ctx.lineTo(rect[0], rect[1]); ctx.lineTo(fx, rect[1]); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.moveTo(fx + 8, rect[1] - 8); ctx.lineTo(rect[0], rect[1]); ctx.lineTo(fx, rect[1]); ctx.stroke();
    ctx.fillStyle = '#b9b7b3'; ctx.fillRect(fx + 8, rect[1] - 8, 2, rect[3] + 8);
  }

  // composed card bitmap
  const bmp = getCardBitmap(app, app.page);
  if (bmp) {
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    // The paper plate keeps the 1px front-sheet border visible on the right and bottom edges.
    ctx.drawImage(bmp, rect[0], rect[1], rect[2], rect[3] - 1);
  }

  // Inside page placeholders when nothing has been added yet
  if (app.page === 'inside') drawInsideOverlay(app, ctx, rect, page);

  // selection overlay
  if (sel) {
    if (sel === page.photo) {
      const ph = page.photo;
      drawSelectionInPage(ctx, app, rect, { x: ph.x, y: ph.y, w: ph.w, h: ph.h, rotation: ph.rotation, type: 'photo' });
    } else {
      drawSelectionInPage(ctx, app, rect, sel);
    }
  }

  // Clickable card region (object selection + drag)
  addRegion(app, { id: 'card', label: 'Card preview', rect: [rect[0], rect[1], rect[2], rect[3]], action: 'cardClick', regionKind: 'card', passThrough: true });

  // Inside page: Greeting checkbox + Change + bottom toolbar
  if (app.page === 'inside') drawInsideControls(app, ctx, L);
}

function drawSelectionInPage(ctx, app, rect, o) {
  // for text objects, compute rendered height from layout if possible; stored h is kept in sync by editor
  drawSelection(ctx, app, rect, o);
}

// Draw inside-page text placeholder and greeting default if no objects yet.
function drawInsideOverlay(app, ctx, rect, page) {
  // Inside page text placeholders: the top title box and the large lower message box both open Write Message.
  // Text created from the lower box carries slot 'inside-lower' (see main.js messageOk).
  const [x0, y0, w, h] = rect;
  const hasTop = (page.objects || []).some((o) => o.type === 'text' && o.slot !== 'inside-lower');
  const hasLower = (page.objects || []).some((o) => o.type === 'text' && o.slot === 'inside-lower');
  const drawPh = (ph, label, selected, centered) => {
    const rx = x0 + ph.x * w, ry = y0 + ph.y * h, rw = ph.w * w, rh = ph.h * h;
    ctx.save();
    ctx.setLineDash([3, 3]); ctx.strokeStyle = '#3b3b3b'; ctx.lineWidth = 1; ctx.strokeRect(Math.round(rx) + 0.5, Math.round(ry) + 0.5, Math.round(rw), Math.round(rh));
    ctx.setLineDash([]);
    let fs = Math.max(10, Math.round(h * (centered ? 0.036 : 0.028)));
    const setFont = () => { ctx.font = `bold ${fs}px Arial, sans-serif`; return ctx.measureText(label).width; };
    let tw = setFont();
    if (tw > rw - 18) { fs = Math.max(8, Math.floor(fs * (rw - 18) / tw)); tw = setFont(); }
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    if (centered) {
      const tx = rx + (rw - tw) / 2, ty = ry + (rh - fs - 7) / 2;
      if (selected) { ctx.fillStyle = '#2f78f0'; ctx.fillRect(tx - 5, ty, tw + 10, fs + 7); ctx.fillStyle = '#ffffff'; ctx.fillText(label, tx, ty + (fs + 7) / 2 + 1); }
      else { ctx.fillStyle = '#1d4fd8'; ctx.fillText(label, tx, ty + (fs + 7) / 2 + 1); }
    } else if (selected) {
      ctx.fillStyle = '#2f78f0'; ctx.fillRect(rx + 2, ry + rh * 0.14, tw + 8, fs + 7);
      ctx.fillStyle = '#ffffff'; ctx.fillText(label, rx + 6, ry + rh * 0.14 + (fs + 7) / 2 + 1);
    } else {
      ctx.fillStyle = '#1d4fd8'; ctx.fillText(label, rx + 6, ry + rh * 0.14 + (fs + 7) / 2 + 1);
    }
    ctx.restore();
    return [rx, ry, rw, rh];
  };
  if (!hasTop) {
    const ph = { x: 0.105, y: 0.065, w: 0.78, h: 0.125 };
    const [rx, ry, rw, rh] = drawPh(ph, 'ENTER TEXT HERE.', page.selectedId === 'placeholder-text', false);
    addRegion(app, { id: 'inside-placeholder-text', label: 'Add Title', rect: [rx, ry, rw, rh], action: 'insidePlaceholderText', payload: 'top', regionKind: 'overlay' });
  }
  if (!hasLower) {
    const ph = { x: 0.24, y: 0.47, w: 0.52, h: 0.33 };
    const [rx, ry, rw, rh] = drawPh(ph, 'ENTER TEXT HERE.', page.selectedId === 'placeholder-text-lower', true);
    addRegion(app, { id: 'inside-placeholder-text-lower', label: 'Add Text', rect: [rx, ry, rw, rh], action: 'insidePlaceholderText', payload: 'lower', regionKind: 'overlay' });
  }
}

function drawInsideControls(app, ctx, L) {
  const g = L.insideGreeting;
  // panel behind Greeting checkbox + Change (light strip so controls read clearly)
  ctx.fillStyle = 'rgba(236,234,228,0.92)'; ctx.fillRect(g.check.x - 6, g.check.y - 8, Math.max(g.change.x + g.change.w, g.label.x + g.label.w) - g.check.x + 12, 26);
  ctx.strokeStyle = 'rgba(140,138,134,0.6)'; ctx.strokeRect(g.check.x - 5.5, g.check.y - 7.5, Math.max(g.change.x + g.change.w, g.label.x + g.label.w) - g.check.x + 11, 25);
  const greetingOn = !!(app.doc.pages.inside.greeting && app.doc.pages.inside.greeting.visible !== false);
  drawCheckbox(ctx, g.check.x, g.check.y, Math.min(g.check.w, 14), greetingOn, buttonState(app, 'greetingCheck', false));
  drawText(ctx, 'Greeting', g.label.x, g.label.y + g.label.h / 2 + 1, { font: FONT, fill: '#111', baseline: 'middle' });
  addRegion(app, { id: 'greetingCheck', label: 'Greeting', rect: [g.check.x - 3, g.check.y - 3, g.label.x + g.label.w - g.check.x + 6, g.check.h + 6], action: 'toggleGreeting' });
  actionButton(app, ctx, { id: 'greetingChange', rect: [g.change.x, g.change.y, g.change.w, g.change.h], label: 'Change', action: 'openGreetings', disabled: !greetingOn });

  // bottom format toolbar (font, size, B, I, align, color) — operates on selected text / defaults
  const tbY = 566;
  ctx.fillStyle = '#ecebe6'; ctx.fillRect(181, tbY, 501, 31);
  ctx.strokeStyle = '#a9a7a3'; ctx.strokeRect(180.5, tbY - 0.5, 502, 32);
  const def = app.textDefaults;
  const tgt = app.state.selectedText ? findObject(app.doc.pages[app.page], app.state.selectedText) : null;
  const cur = tgt || def;
  const fontR = [184, tbY + 4, 216, 23];
  ctx.fillStyle = '#fff'; ctx.fillRect(fontR[0], fontR[1], fontR[2], fontR[3]); ctx.strokeStyle = '#7a7874'; ctx.strokeRect(fontR[0] + 0.5, fontR[1] + 0.5, fontR[2] - 1, fontR[3] - 1);
  drawText(ctx, cur.font || 'Arial', fontR[0] + 5, fontR[1] + 12, { baseline: 'middle' });
  ctx.fillStyle = '#dcd9d3'; ctx.fillRect(fontR[0] + fontR[2] - 20, fontR[1] + 1, 19, fontR[3] - 2); drawScrollArrow(ctx, fontR[0] + fontR[2] - 20, fontR[1] + 4, 19, 15, 'down');
  addRegion(app, { id: 'tb:font', label: 'Font', rect: fontR, action: 'tbFont' });
  const sizeR = [407, tbY + 4, 40, 23];
  ctx.fillStyle = '#fff'; ctx.fillRect(sizeR[0], sizeR[1], sizeR[2], sizeR[3]); ctx.strokeStyle = '#7a7874'; ctx.strokeRect(sizeR[0] + 0.5, sizeR[1] + 0.5, sizeR[2] - 1, sizeR[3] - 1);
  const sizePx = Math.round((cur.size || DEFAULT_TEXT.size) * 5.5 * 72);
  drawText(ctx, String(sizePx), sizeR[0] + 6, sizeR[1] + 12, { baseline: 'middle' });
  addRegion(app, { id: 'tb:size', label: 'Font size', rect: sizeR, action: 'tbSize' });
  const mk = (id, x, label, action, on) => {
    const r = [x, tbY + 4, 21, 22];
    const st = on ? 'pressed' : buttonState(app, id, false);
    xpButton(ctx, r, label, st, { radius: 2, noRidges: true, font: id === 'tb:bold' ? FONT_B : (id === 'tb:italic' ? 'italic ' + FONT : FONT) });
    if (on) { ctx.fillStyle = 'rgba(250,238,168,0.40)'; ctx.fillRect(r[0] + 2, r[1] + 2, r[2] - 4, r[3] - 4); }
    addRegion(app, { id, label, rect: r, action });
  };
  mk('tb:bold', 454, 'B', 'tbBold', !!cur.bold);
  mk('tb:italic', 478, 'I', 'tbItalic', !!cur.italic);
  mk('tb:left', 507, 'L', 'tbAlignLeft', (cur.align || 'center') === 'left');
  mk('tb:center', 531, 'C', 'tbAlignCenter', (cur.align || 'center') === 'center');
  mk('tb:right', 555, 'R', 'tbAlignRight', (cur.align || 'center') === 'right');
  const colR = [582, tbY + 4, 22, 22];
  ctx.fillStyle = cur.color || '#000'; ctx.fillRect(colR[0] + 2, colR[1] + 2, 18, 18); ctx.strokeStyle = '#555'; ctx.strokeRect(colR[0] + 1.5, colR[1] + 1.5, 19, 19);
  addRegion(app, { id: 'tb:color', label: 'Text color', rect: colR, action: 'tbColor' });
}

// =====================================================================================
//  WELCOME DIALOG
// =====================================================================================
export function drawWelcome(app, ctx, entry) {
  const L = app.cfg.layout.welcome;
  const paper = PAPERS[entry.paper] || PAPERS.letter;
  const d = L.dialog;
  const bm = sprite(app, SPRITES.welcomeDialog);
  if (bm) ctx.drawImage(bm, d.x, d.y, d.w, d.h);
  else { ctx.fillStyle = '#e9e8e2'; ctx.fillRect(d.x, d.y, d.w, d.h); }
  if (bm) drawCleanWelcomeBanner(ctx, bm, d.x, d.y);
  // paper selection text
  drawText(ctx, paper.name, L.combo.x + 4, L.combo.y + 15, { font: FONT, fill: '#111', baseline: 'middle' });
  addRegion(app, { id: 'welcome:paper', label: 'Select your paper type', rect: [L.combo.x, L.combo.y, L.combo.w, L.combo.h], action: 'toggleWelcomePaper' });
  // Checkbox: the dialog bitmap already carries the box and label; overlay the box to show the checked state.
  ctx.fillStyle = '#ffffff'; ctx.fillRect(L.check.x, L.check.y, L.check.w, L.check.h);
  drawCheckbox(ctx, L.check.x, L.check.y, L.check.w, !!entry.dontShow);
  addRegion(app, { id: 'welcome:dontShow', label: "Don't Show Again", rect: [L.check.x - 4, L.check.y - 5, 116, 24], action: 'toggleDontShow' });
  // OK (sprite state from dialog; hover draws hover variant not available — keep base)
  addRegion(app, { id: 'welcome:ok', label: 'OK', rect: [L.ok.x, L.ok.y, L.ok.w, L.ok.h], action: 'welcomeOk' });
  // Tooltip-style hover feedback (subtle): none
}

export function drawWelcomePaperList(app, ctx, entry) {
  const L = app.cfg.layout.welcome.list;
  // Golden layout: the list opens over the combo field; rows are [Letter Size, (blank), A4, blank x3] (row 2 = A4).
  const items = [PAPERS.letter.name, '', PAPERS.a4.name, '', '', ''];
  const sel = entry.paper === 'a4' ? 2 : 0;
  const r = [L.x, L.y, L.w, L.rows * L.rowH];
  ctx.fillStyle = '#5c5a57'; ctx.fillRect(r[0] - 1, r[1] - 6, r[2] + 2, r[3] + 7);
  ctx.fillStyle = '#f4f3f1'; ctx.fillRect(r[0], r[1] - 5, r[2], r[3] + 5);
  ctx.fillStyle = '#e6e6e6'; ctx.fillRect(r[0] + 1, r[1], r[2] - 2, r[3]);
  for (let i = 0; i < L.rows; i++) {
    const ry = r[1] + i * L.rowH;
    const hot = entry.hoverRow === i;
    if (hot && items[i]) { ctx.fillStyle = '#316ac5'; ctx.fillRect(r[0] + 1, ry, r[2] - 2, L.rowH); }
    ctx.fillStyle = '#5b5b5b'; ctx.fillRect(r[0] + 1, ry - 1, r[2] - 2, 1);
    if (items[i]) {
      drawText(ctx, items[i], r[0] + 8, ry + L.rowH / 2 + 1, { font: FONT, fill: hot ? '#ffffff' : (i === sel ? '#0000ff' : '#000000'), baseline: 'middle' });
      addRegion(app, { id: `welcomeRow:${i}`, label: items[i], rect: [r[0], ry, r[2] - 34, L.rowH], action: 'pickWelcomePaper', payload: i === 2 ? 'a4' : 'letter' });
    }
  }
  // the combo arrow (topmost hit region over the first row) closes the dropdown again
  const C0 = app.cfg.layout.welcome.combo;
  addRegion(app, { id: 'welcome:paperClose', label: 'Close paper type list', rect: [C0.x + C0.w - 34, C0.y, 34, C0.h], action: 'closeWelcomePaperList' });
}

// =====================================================================================
//  SELECT DESIGN (full-screen picker)
// =====================================================================================
export function designItemsFor(app, entry) {
  const orientation = entry.orientation === 'landscape' ? 'landscape' : 'portrait';
  const list = app.assets.designsByCategory.get(entry.category + '|' + orientation) || [];
  return list;
}

export function drawDesign(app, ctx, entry) {
  const L = app.cfg.layout.design;
  const base = sprite(app, SPRITES.pickerBase);
  if (base) ctx.drawImage(base, 0, 0);
  else { ctx.fillStyle = '#eee'; ctx.fillRect(0, 0, 800, 600); }

  const cats = app.assets.categories || [];
  const cat = cats.find((c) => c.id === entry.category) || cats[0];
  const items = designItemsFor(app, entry);
  const selIdx = entry.selected ? items.findIndex((d) => d.id === entry.selected) : -1;
  const scroll = entry.scroll || 0;
  const maxScroll = Math.max(0, items.length - 4);

  // category combo text
  if (entry.categoryListOpen) {
    // combo field shows selected
  } else {
    drawText(ctx, cat ? cat.name : '', L.category.x + 4, L.category.y + 14, { font: FONT, fill: '#111', baseline: 'middle' });
  }
  addRegion(app, { id: 'design:category', label: 'Design category', rect: [L.category.x, L.category.y, L.category.w, L.category.h], action: 'toggleCategoryList', disabled: !!entry.categoryListOpen });

  // paper combo text
  drawText(ctx, PAPERS[entry.paper]?.name || 'Letter Size', L.paper.x + 4, L.paper.y + 12, { font: FONT, fill: '#111', baseline: 'middle' });
  addRegion(app, { id: 'design:paper', label: 'Paper type', rect: [L.paper.x, L.paper.y, L.paper.w, L.paper.h], action: 'toggleDesignPaper', disabled: !!entry.paperListOpen });

  // Read-only albums in the original: Add / Delete / Acquire / Sort are the ORIGINAL disabled button art baked in
  // the picker sprite — only register their (disabled) regions, never paint over them.
  for (const [id, r, label] of [['design:add', L.add, 'Add'], ['design:delete', L.del, 'Delete'], ['design:acquire', L.acquire, 'Acquire'], ['design:sort', L.sort, 'Sort']]) {
    addRegion(app, { id, label, rect: [r.x, r.y, r.w, r.h], disabled: true, action: 'disabledControl' });
  }

  // ---- thumbnails (tiles styled from the original captures: white bevel tiles on #e6e6e6, dark keyline, soft shadow) ----
  const T = L.thumbs;
  ctx.fillStyle = '#e6e6e6'; ctx.fillRect(22, 155, 118, 392);
  const tileW = 90, tileH = 91;
  const drawTile = (tx, ty, fill, shadow = true) => {
    if (shadow) {
      ctx.fillStyle = 'rgb(176,176,176)'; ctx.fillRect(tx + 1, ty + tileH + 1, tileW - 1, 1);
      ctx.fillStyle = 'rgb(210,210,210)'; ctx.fillRect(tx + 1, ty + tileH + 2, tileW - 1, 1);
      ctx.fillStyle = 'rgb(229,229,229)'; ctx.fillRect(tx + 1, ty + tileH + 3, tileW - 1, 1);
      ctx.fillStyle = 'rgb(176,176,176)'; ctx.fillRect(tx + tileW + 1, ty + 1, 1, tileH);
      ctx.fillStyle = 'rgb(210,210,210)'; ctx.fillRect(tx + tileW + 2, ty + 1, 1, tileH);
    }
    ctx.fillStyle = '#5b5b5b'; ctx.fillRect(tx, ty, tileW, tileH);
    ctx.fillStyle = '#e6e6e6'; ctx.fillRect(tx + 1, ty + 1, tileW - 2, tileH - 2);
    ctx.fillStyle = fill; ctx.fillRect(tx + 2, ty + 2, tileW - 4, tileH - 4);
    ctx.fillStyle = 'rgba(0,0,0,0.06)'; ctx.fillRect(tx + 2, ty + 2, tileW - 4, 1); ctx.fillRect(tx + 2, ty + 2, 1, tileH - 4);
  };
  for (let i = 0; i < 4; i++) {
    const idx = scroll + i;
    const by = Math.round(T.y + i * T.pitch);
    const tx = T.x;
    if (idx >= items.length) { drawTile(tx, by, '#e6e6e6'); continue; }
    const d = items[idx];
    const selected = idx === selIdx;
    const hot = app.ui.hoverId === `thumb:${idx}`;
    drawTile(tx, by, '#e6e6e6');
    const tb = app.thumbCache.get(d.id);
    if (tb) {
      const pad = 4; const availW = tileW - pad * 2, availH = tileH - pad * 2;
      const s = Math.min(availW / bmpW(tb), availH / bmpH(tb));
      const dw = bmpW(tb) * s, dh = bmpH(tb) * s;
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tb, tx + (tileW - dw) / 2, by + (tileH - dh) / 2, dw, dh);
    } else app.loadThumb(d);
    if (hot && !selected) { ctx.strokeStyle = '#7ea6f0'; ctx.lineWidth = 1; ctx.strokeRect(tx - 0.5, by - 0.5, tileW + 1, tileH + 1); }
    if (selected) {
      ctx.strokeStyle = '#b02fe0'; ctx.lineWidth = 2; ctx.strokeRect(tx - 1, by - 1, tileW + 2, tileH + 2);
      ctx.lineWidth = 1;
    }
    addRegion(app, { id: `thumb:${idx}`, label: `${d.name} (${d.categoryName})`, rect: [tx, by, tileW, tileH], action: 'selectThumb', payload: idx });
  }
  // tooltip for the selected tile is drawn after all tiles so it sits on top of the next tile
  if (selIdx >= 0 && selIdx >= scroll && selIdx < scroll + 4) {
    const d = items[selIdx]; const tt = L.tooltip; const name = d.name;
    const by = Math.round(T.y + (selIdx - scroll) * T.pitch);
    ctx.font = FONT; const tw = ctx.measureText(name).width + 12;
    const tx = Math.round(T.x + (tileW - tw) / 2), ty = by + tileH + 1;
    ctx.fillStyle = '#ffffe0'; ctx.fillRect(tx - 0.5, ty - 0.5, tw + 1, tt.h + 1);
    ctx.strokeStyle = '#3d3d3d'; ctx.strokeRect(tx - 0.5, ty - 0.5, tw + 1, tt.h + 1);
    drawText(ctx, name, tx + 6, ty + tt.h / 2 + 1, { font: FONT, fill: '#111', baseline: 'middle' });
  }
  // scrollbar
  const sb = L.scrollbar;
  drawScrollbarV(ctx, sb, { thumb: maxScroll ? scroll / maxScroll : 0, thumbSize: items.length ? Math.min(1, 4 / items.length) : 1 });
  addRegion(app, { id: 'design:sbUp', label: 'Scroll up', rect: [sb.x, sb.y, sb.w, 20], action: 'designScroll', payload: -1, disabled: scroll <= 0 });
  addRegion(app, { id: 'design:sbDown', label: 'Scroll down', rect: [sb.x, sb.y + sb.h - 20, sb.w, 20], action: 'designScroll', payload: 1, disabled: scroll >= maxScroll });
  addRegion(app, { id: 'design:sbTrack', label: 'Scroll gallery', rect: [sb.x, sb.y + 22, sb.w, sb.h - 44], action: 'designScrollTrack', regionKind: 'scrollTrack' });

  // ---- preview ----
  const prev = entry.orientation === 'landscape' ? drawLandscapePreview(app, ctx, entry, L) : drawPortraitPreview(app, ctx, entry, L);

  // ---- orientation buttons ----
  drawOrientationButton(app, ctx, 'portrait', L.orientPortrait, entry.orientation !== 'landscape');
  drawOrientationButton(app, ctx, 'landscape', L.orientLandscape, entry.orientation === 'landscape');

  // ---- Best Fit (the label text is part of the base bitmap; overlay only the functional checkbox) ----
  const bfOn = entry.bestFit !== false;
  drawCheckbox(ctx, L.bestFit.x, L.bestFit.y, 15, bfOn, buttonState(app, 'design:bestFit', false));
  addRegion(app, { id: 'design:bestFit', label: 'Best Fit', rect: [L.bestFit.x - 3, L.bestFit.y - 4, L.bestFitLabel.x + L.bestFitLabel.w - L.bestFit.x + 6, 26], action: 'toggleBestFit' });

  // ---- Edit button: the base bitmap already carries the original disabled Edit art. Once a design is applied the
  // original enabled it (lavender face, dark keyline, no page ridges) — paint exactly that over the same rect.
  const canEdit = !!app.doc.pages.front.designId;
  const eR = [L.edit.x, L.edit.y, L.edit.w, L.edit.h];
  if (canEdit) xpButton(ctx, eR, 'Edit', buttonState(app, 'design:edit', false), { radius: 2, noRidges: true, font: '12px "Microsoft Sans Serif", Tahoma, Arial, sans-serif' });
  else if (app.ui.hoverId === 'design:edit') { ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(eR[0] + 3, eR[1] + 3, eR[2] - 6, eR[3] - 6); }
  addRegion(app, { id: 'design:edit', label: 'Edit', rect: eR, action: 'editSelected', disabled: false });

  // ---- OK / Cancel ----
  drawSpriteButton(app, ctx, 'design:ok', L.ok, 'OK', 'designOk');
  drawSpriteButton(app, ctx, 'design:cancel', L.cancel, 'Cancel', 'designCancel');
}

function drawOrientationButton(app, ctx, kind, r, selected) {
  const rel = `ui/derived/orient-${kind}-${selected ? 'pressed' : 'normal'}.png`;
  const bm = app.assets.spriteResolved(rel);
  const rect = [r.x, r.y, r.w, r.h];
  if (bm) ctx.drawImage(bm, r.x, r.y, r.w, r.h);
  else if (!app.assets.mem.get(rel)) app.assets.bitmap(rel).then(() => app.invalidate()).catch(() => {});
  addRegion(app, { id: `design:orient:${kind}`, label: kind === 'portrait' ? 'Portrait' : 'Landscape', rect, action: 'setOrientation', payload: kind });
}

function drawEditButton(ctx, app, r, state) {
  // raised rounded button like the original
  const [x, y, w, h] = [r.x, r.y, r.w, r.h];
  roundRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 3);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  if (state === 'disabled') { g.addColorStop(0, '#f4f3f0'); g.addColorStop(1, '#e3e1dc'); }
  else { g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#f0eee9'); g.addColorStop(1, '#dcd9d3'); }
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = state === 'disabled' ? '#b6b4af' : '#8a8884'; ctx.lineWidth = 1; ctx.stroke();
  drawText(ctx, 'Edit', x + w / 2, y + h / 2 + 1, { font: FONT, fill: state === 'disabled' ? '#a3a19c' : '#111', align: 'center', baseline: 'middle' });
}

// Buttons whose artwork already exists in the full-screen base bitmap: register + optional pressed overlay.
function drawSpriteButton(app, ctx, id, r, label, action, disabled = false) {
  const rect = [r.x, r.y, r.w, r.h];
  addRegion(app, { id, label, rect, action, disabled });
  if (!disabled && (app.ui.pressedId === id || app.ui.hoverId === id)) {
    // subtle hover/pressed sheen consistent with XP-style buttons
    const x = r.x, y = r.y, w = r.w, h = r.h;
    ctx.save(); ctx.globalAlpha = app.ui.pressedId === id ? 0.22 : 0.12; ctx.fillStyle = app.ui.pressedId === id ? '#8c8a86' : '#ffffff';
    roundRectPath(ctx, x + 3, y + 3, w - 6, h - 6, 3); ctx.fill(); ctx.restore();
  }
}

function drawPortraitPreview(app, ctx, entry, L) {
  const prev = L.preview;
  const rect = cardRectForPaper(app, entry.paper);
  drawPreviewPlate(ctx, rect);
  // composed preview (design + default greeting not visible on front)
  const key = `${entry.selected || app.doc.pages.front.designId || 'none'}|${entry.paper}|${entry.bestFit !== false}|${entry.orientation}`;
  const cv = app.previewCanvas(key, () => app.renderDesignPreview(entry.selected || app.doc.pages.front.designId, entry.paper, entry.bestFit !== false));
  if (cv) {
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cv, rect[0], rect[1], rect[2], rect[3]);
  }
  // A design already chosen in the doc + a new selection replaces it; show old design if none selected but doc has one
  if (!entry.selected && !app.doc.pages.front.designId) { /* blank */ }
  return rect;
}

function drawLandscapePreview(app, ctx, entry, L) {
  // Landscape orientation: landscape folded card centred in the workspace.
  const prev = L.preview;
  const w = 462, h = 312;
  const rect = [prev.x + Math.round((prev.w - w) / 2), prev.y + Math.round((prev.h - h) / 2), w, h];
  drawPaperBackdrop(ctx, entry.paper, rect);
  const key = `${entry.selected || app.doc.pages.front.designId || 'none'}|${entry.paper}|L|${entry.bestFit !== false}`;
  const cv = app.previewCanvas(key, () => app.renderDesignPreview(entry.selected || app.doc.pages.front.designId, entry.paper, entry.bestFit !== false, true));
  if (cv) {
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cv, rect[0], rect[1], rect[2], rect[3]);
  }
  return rect;
}

function drawPreviewPlate(ctx, rect) {
  drawPaperBackdrop(ctx, null, rect);
}

export function drawDesignCategoryList(app, ctx, entry) {
  // entry belongs to the parent design stack item; receives design state via app.state.designEntry()
  const L = app.cfg.layout.design;
  const d = app.stack.find((s) => s.type === 'design');
  if (!d) return;
  const list = L.categoryList;
  const rows = ['[New Album]', 'Animals', 'Backgrounds', 'Birthday', 'Borders', 'Flowers', 'General', 'Holidays', 'Humor', 'Invites', 'Moving', 'Occasions', 'Professional', 'Romance', 'Sentiments', 'Sports', 'Travel', 'Wedding'];
  const cats = app.assets.categories || [];
  const all = ['[New Album]', ...cats.map((c) => c.name)];
  const selIdx = Math.max(0, all.indexOf(cats.find((c) => c.id === d.category)?.name || 'Animals'));
  const maxScroll = Math.max(0, all.length - list.rows);
  const scroll = Math.max(0, Math.min(maxScroll, d.categoryScroll ?? Math.max(0, selIdx - 1)));
  const r = [list.x, list.y, list.w, list.rows * list.rowH + 4];
  // outer frame
  ctx.fillStyle = '#7a7a8a'; ctx.fillRect(r[0], r[1], r[2], 1); ctx.fillRect(r[0], r[1] + r[3] - 1, r[2], 1); ctx.fillRect(r[0], r[1], 1, r[3]); ctx.fillRect(r[0] + r[2] - 1, r[1], 1, r[3]);
  ctx.fillStyle = '#f0f0f0'; ctx.fillRect(r[0] + 1, r[1] + 1, r[2] - 2, r[3] - 2);
  const itemW = list.itemW;
  for (let i = 0; i < list.rows; i++) {
    const idx = scroll + i;
    if (idx >= all.length) break;
    const name = all[idx];
    const ry = list.y + 2 + i * list.rowH;
    const hot = d.categoryHover === idx;
    const isSel = idx === selIdx;
    ctx.fillStyle = hot ? '#316ac5' : '#e6e6e6';
    ctx.fillRect(list.x + 2, ry, itemW, list.rowH - 1);
    ctx.fillStyle = '#8a8a8a'; ctx.fillRect(list.x + 2, ry + list.rowH - 1, itemW, 1);
    drawText(ctx, name, list.x + 7, ry + list.rowH / 2 + 1, { font: FONT, fill: isSel && !hot ? '#0000ff' : (hot ? '#ffffff' : '#000000'), baseline: 'middle' });
    addRegion(app, { id: `catRow:${idx}`, label: name, rect: [list.x + 2, ry, itemW, list.rowH], action: 'pickCategory', payload: name });
  }
  // scrollbar (right column)
  const sx = list.x + itemW + 2, sy = list.y + 2, sw = list.w - itemW - 5, sh = list.rows * list.rowH + 0;
  drawScrollbarV(ctx, { x: sx, y: sy, w: sw, h: sh }, { thumb: maxScroll ? scroll / maxScroll : 0, thumbSize: Math.min(1, list.rows / all.length) });
  addRegion(app, { id: 'catList:up', label: 'Scroll up', rect: [sx, sy, sw, 18], action: 'categoryScroll', payload: -1, disabled: scroll <= 0 });
  addRegion(app, { id: 'catList:down', label: 'Scroll down', rect: [sx, sy + sh - 18, sw, 18], action: 'categoryScroll', payload: 1, disabled: scroll >= maxScroll });
  // clicking the category combo again closes the list
  addRegion(app, { id: 'design:categoryClose', label: 'Close category list', rect: [L.category.x, L.category.y, L.category.w, L.category.h], action: 'closeCategoryList' });
}

export function drawDesignPaperList(app, ctx, entry) {
  const L = app.cfg.layout.design.paperList;
  const d = app.stack.find((s) => s.type === 'design');
  const items = ['Letter Size', 'A4', '', ''];
  const sel = d && d.paper === 'a4' ? 1 : 0;
  const r = [L.x, L.y, L.w, L.rows * L.rowH + 1];
  ctx.fillStyle = '#5c5a57'; ctx.fillRect(r[0], r[1] - 1, r[2] + 1, r[3] + 2);
  ctx.fillStyle = '#e6e6e6'; ctx.fillRect(r[0], r[1], r[2], r[3]);
  for (let i = 0; i < L.rows; i++) {
    const ry = r[1] + i * L.rowH;
    const hot = d && d.paperHover === i;
    if (hot && i < 2) { ctx.fillStyle = '#316ac5'; ctx.fillRect(r[0] + 1, ry, r[2] - 2, L.rowH); }
    ctx.fillStyle = '#b9b9b9'; ctx.fillRect(r[0], ry + L.rowH - 1, r[2], 1);
    if (items[i]) {
      drawText(ctx, items[i], r[0] + 7, ry + L.rowH / 2 + 1, { font: FONT, fill: hot ? '#ffffff' : (i === sel ? '#0000ff' : '#000000'), baseline: 'middle' });
      addRegion(app, { id: `dpaperRow:${i}`, label: items[i], rect: [r[0], ry, r[2], L.rowH], action: 'pickDesignPaper', payload: i === 0 ? 'letter' : 'a4' });
    }
  }
  const PC = app.cfg.layout.design.paper;
  addRegion(app, { id: 'design:paperClose', label: 'Close paper type list', rect: [PC.x, PC.y, PC.w, PC.h], action: 'closeDesignPaperList' });
}

export function capitalize(s) { s = String(s || ''); return s ? s[0].toUpperCase() + s.slice(1) : s; }

// =====================================================================================
//  GET PHOTO (full-screen picker)
// =====================================================================================
export function drawPhoto(app, ctx, entry) {
  const L = app.cfg.layout.photo;
  const base = sprite(app, SPRITES.getPhotoBase);
  if (base) ctx.drawImage(base, 0, 0);
  else { ctx.fillStyle = '#ecebe6'; ctx.fillRect(0, 0, 800, 600); }

  // (the title bar with "Get Photo" is part of the original sprite — no overlay needed)

  // album combo (only our single local album)
  drawText(ctx, entry.albumName || 'New Album1', L.combo.x + 4, L.combo.y + 14, { font: FONT, fill: '#111', baseline: 'middle' });
  addRegion(app, { id: 'photo:combo', label: 'Album', rect: [L.combo.x, L.combo.y, L.combo.w, L.combo.h], action: 'photoAlbums' });
  // Add keeps the base bitmap's enabled button artwork; the other album buttons stay disabled as in the original empty album
  addRegion(app, { id: 'photo:add', label: 'Add (choose a photo from this device)', rect: [L.add.x, L.add.y, L.add.w, L.add.h], action: 'photoPickFile' });
  for (const [id, r, label] of [['photo:delete', L.del, 'Delete'], ['photo:acquire', L.acquire, 'Acquire'], ['photo:sort', L.sort, 'Sort']]) {
    addRegion(app, { id, label, rect: [r.x, r.y, r.w, r.h], disabled: true, action: 'disabledControl' });
  }

  // tiles: one selected local photo (original tile style: white tile on gray list, dark keyline + soft shadow)
  ctx.fillStyle = '#e6e6e6'; ctx.fillRect(22, 155, 118, 392);
  const T = L.tiles;
  const tileW = 90, tileH = 91;
  for (let i = 0; i < 4; i++) {
    const by = Math.round(T.y + i * T.pitch);
    const has = i === 0 && entry.thumbCanvas;
    ctx.fillStyle = 'rgb(176,176,176)'; ctx.fillRect(T.x + 1, by + tileH + 1, tileW - 1, 1);
    ctx.fillStyle = 'rgb(210,210,210)'; ctx.fillRect(T.x + 1, by + tileH + 2, tileW - 1, 1);
    ctx.fillStyle = 'rgb(229,229,229)'; ctx.fillRect(T.x + 1, by + tileH + 3, tileW - 1, 1);
    ctx.fillStyle = 'rgb(176,176,176)'; ctx.fillRect(T.x + tileW + 1, by + 1, 1, tileH);
    ctx.fillStyle = 'rgb(210,210,210)'; ctx.fillRect(T.x + tileW + 2, by + 1, 1, tileH);
    ctx.fillStyle = '#5b5b5b'; ctx.fillRect(T.x, by, tileW, tileH);
    ctx.fillStyle = '#e6e6e6'; ctx.fillRect(T.x + 1, by + 1, tileW - 2, tileH - 2);
    if (has) {
      ctx.fillStyle = '#ffffff'; ctx.fillRect(T.x + 2, by + 2, tileW - 4, tileH - 4);
      const c = entry.thumbCanvas; const pad = 4; const s = Math.min((tileW - pad * 2) / c.width, (tileH - pad * 2) / c.height);
      const dw = c.width * s, dh = c.height * s;
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(c, T.x + (tileW - dw) / 2, by + (tileH - dh) / 2, dw, dh);
      if (entry.selectedTile) { ctx.strokeStyle = '#b02fe0'; ctx.lineWidth = 2; ctx.strokeRect(T.x - 1, by - 1, tileW + 2, tileH + 2); ctx.lineWidth = 1; }
    }
    if (i === 0) addRegion(app, { id: 'photo:tile0', label: has ? 'Selected photo' : 'Add a photo to this album', rect: [T.x, by, tileW, tileH], action: entry.photo ? 'photoSelectTile' : 'photoPickFile' });
  }
  drawScrollbarV(ctx, L.scrollbar, { thumb: 0, thumbSize: 0.25 });

  // preview: current card (with the pending photo preview if chosen)
  const prevKey = entry.thumbCanvas ? 'pending' : 'current';
  const rect = cardRectForPaper(app, entry.paper);
  drawPreviewPlate(ctx, rect);
  const cv = entry.thumbCanvas ? app.photoPreviewCanvas : app.previewCanvas(`photo|${prevKey}|${app.renderEpoch}`, () => app.renderPhotoPreview(entry));
  drawImageContain(ctx, cv, rect);

  // Bottom control strip: repaint it cleanly so the bitmap's baked labels/sliders never collide with ours.
  ctx.fillStyle = '#ecebe6'; ctx.fillRect(112, 557, 584, 40);
  ctx.fillStyle = '#d9d7d2'; ctx.fillRect(112, 557, 584, 1);
  drawPhotoSlider(app, ctx, 'photo:bright', { x: 244, y: 568, w: 172, h: 24 }, entry.brightness ?? 0, 'Brightness');
  drawPhotoSlider(app, ctx, 'photo:contrast', { x: 474, y: 568, w: 166, h: 24 }, entry.contrast ?? 0, 'Contrast');
  const zr = { x: 648, y: 569, w: 48, h: 22 };
  xpButton(ctx, [zr.x, zr.y, zr.w, zr.h], `${entry.zoom && entry.zoom !== 1 ? entry.zoom + '×' : '1×'}`, buttonState(app, 'photo:zoom', false), { radius: 3, noRidges: true });
  addRegion(app, { id: 'photo:zoom', label: 'Zoom photo in (cycles 1x, 1.5x, 2x, 3x)', rect: [zr.x, zr.y, zr.w, zr.h], action: 'photoZoom', _custom: true });
  // status text in the workspace area when no photo yet
  if (!entry.photo && !entry.pending) {
    drawText(ctx, 'Choose Add to pick a photo from this device', 431, 110, { font: FONT, fill: '#555', align: 'center', baseline: 'middle' });
  }
  // OK/Cancel (OK enabled only once a photo is selected)
  const canOk = !!entry.pending;
  xpButton(ctx, [L.ok.x, L.ok.y, L.ok.w, L.ok.h], 'OK', canOk ? buttonState(app, 'photo:ok', false) : 'normal', { radius: 5, default: canOk });
  xpButton(ctx, [L.cancel.x, L.cancel.y, L.cancel.w, L.cancel.h], 'Cancel', buttonState(app, 'photo:cancel', false), { radius: 5 });
  addRegion(app, { id: 'photo:ok', label: 'OK', rect: [L.ok.x, L.ok.y, L.ok.w, L.ok.h], action: 'photoOk', disabled: !canOk });
  addRegion(app, { id: 'photo:cancel', label: 'Cancel', rect: [L.cancel.x, L.cancel.y, L.cancel.w, L.cancel.h], action: 'photoCancel' });
  if (entry.error) drawText(ctx, entry.error, 431, 592, { font: FONT, fill: '#a00000', align: 'center', baseline: 'middle' });
  if (entry.busy) drawText(ctx, 'Opening photo…', 431, 592, { font: FONT, fill: '#333', align: 'center', baseline: 'middle' });
  if (entry.zoom && entry.zoom !== 1) drawText(ctx, `Zoom ${entry.zoom}×`, 663, 592, { font: FONT, fill: '#333', align: 'center', baseline: 'middle' });
}

function drawPhotoSlider(app, ctx, id, r, value, label) {
  const x = r.x, y = r.y, w = r.w, h = r.h;
  // cover base slider art with a consistent track, then draw our thumb
  ctx.fillStyle = '#ecebe6'; ctx.fillRect(x - 2, y, w + 4, h);
  ctx.fillStyle = '#e6e6e6'; ctx.fillRect(x + 1, y + 5, w - 2, h - 10);
  ctx.strokeStyle = '#5f5d7a'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 5.5, w - 1, h - 11);
  ctx.fillStyle = '#c5c3dc'; ctx.fillRect(x + 2, y + 7, w - 4, h - 14);
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x + 2, y + 7, w - 4, 2);
  const t = Math.max(0, Math.min(1, (value + 100) / 200));
  const tx = x + 2 + t * (w - 14);
  ctx.fillStyle = '#f2f1f8'; ctx.fillRect(tx, y + 2, 12, h - 4);
  ctx.strokeStyle = '#4b4b7a'; ctx.strokeRect(tx + 0.5, y + 2.5, 11, h - 5);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(tx + 1, y + 3, 2, h - 6);
  drawText(ctx, label, x - 8, y + h / 2 + 1, { font: FONT, fill: '#222', align: 'right', baseline: 'middle' });
  addRegion(app, { id, label, rect: [x, y, w, h], action: 'slider', regionKind: 'slider', min: -100, max: 100, _custom: true });
}

export function drawImageContain(ctx, img, rect) {
  if (!img) return;
  const [x, y, w, h] = rect;
  const cw = img.width || img.w || 0, ch = img.height || img.h || 0;
  if (!cw || !ch) return;
  const s = Math.min(w / cw, h / ch);
  const dw = cw * s, dh = ch * s;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

export function drawImageCover(ctx, img, x, y, w, h) {
  const cw = img.width, ch = img.height;
  const s = Math.max(w / cw, h / ch);
  const dw = cw * s, dh = ch * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
