// Mobile-friendly reflow UI (480 x 900 logical): large preview on top, the six ORIGINAL sidebar cells in a
// horizontal row below it, the five ORIGINAL project buttons in a second horizontal row underneath, and reflowed
// dialogs built from the original visual language (lavender sheet buttons, Win32 combos / checkboxes / trackbars).
// Behaviour is shared with the original layout (same actions/state) — only presentation differs.
import { SPRITES } from './config.js';
import { PAPERS, findObject, DEFAULT_TEXT } from './model.js';
import { bmpW, bmpH } from './assets.js';
import {
  drawText, drawCheckbox, addRegion, buttonState, sprite, ellipsize, roundRectPath,
  drawSelection, getCardBitmap, drawCleanWelcomeBanner,
} from './ui-core.js';

const MW = 480, MH = 900;
const FM = '"Microsoft Sans Serif", Tahoma, Arial, sans-serif';
const F12 = `12px ${FM}`, F13 = `13px ${FM}`, FB13 = `bold 13px ${FM}`, F14 = `14px ${FM}`, FB14 = `bold 14px ${FM}`, F15 = `15px ${FM}`, FB15 = `bold 15px ${FM}`, F16 = `16px ${FM}`, F17 = `17px ${FM}`, FB16 = `bold 16px ${FM}`, FB17 = `bold 17px ${FM}`;

export function computeMobileCardRect(app) {
  const M = app.cfg.layout.mobile;
  const area = app.page === 'inside' ? M.cardInside : M.cardFront;
  const aspect = app.docAspect();
  let w = area.w, h = w / aspect;
  if (h > area.h) { h = area.h; w = h * aspect; }
  return [Math.round(area.x + (area.w - w) / 2), Math.round(area.y + (area.h - h) / 2), Math.round(w), Math.round(h)];
}

function wrapLines(ctx, text, maxW, font) {
  ctx.font = font; const out = [];
  for (const para of String(text || '').split('\n')) {
    if (!para) { out.push(''); continue; }
    let cur = '';
    for (const wd of para.split(' ')) {
      const t = cur ? cur + ' ' + wd : wd;
      if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { out.push(cur); cur = wd; }
    }
    out.push(cur);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
//  ORIGINAL-STYLE CHROME (title bar, background, buttons, combos, sliders)
// ---------------------------------------------------------------------------------------------------------------

// Window title bar: the title tab and caption buttons are cropped from the original editor title bar (sprite rows
// 0..28) and drawn nearest-neighbour so the original pixels stay crisp. Dialog titles are set in the same style.
export function drawOriginalTitleBar(ctx, app, title) {
  const base = sprite(app, SPRITES.editorBase);
  if (base) {
    const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
    // Tile the unlettered stripe section at its native size. The editor tab contains
    // its own lettering and must never show through a dialog's title.
    for (let x = 0; x < MW; x += 16) {
      const width = Math.min(16, MW - x);
      ctx.drawImage(base, 300, 0, width, 28, x, 0, width, 28);
    }
    ctx.imageSmoothingEnabled = sm;
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, 28); g.addColorStop(0, '#f2f2f2'); g.addColorStop(1, '#bdbdbd');
    ctx.fillStyle = g; ctx.fillRect(0, 0, MW, 28); ctx.fillStyle = '#6e6e6e'; ctx.fillRect(0, 27, MW, 1);
  }
  if (title) {
    ctx.save();
    ctx.font = F13;
    const tw = Math.max(118, Math.min(MW - 56, Math.ceil(ctx.measureText(String(title)).width) + 30));
    roundRectPath(ctx, 2.5, 2.5, tw, 25, 5);
    const tg = ctx.createLinearGradient(0, 2, 0, 28); tg.addColorStop(0, '#f8f8f8'); tg.addColorStop(0.55, '#ededed'); tg.addColorStop(1, '#dedede');
    ctx.fillStyle = tg; ctx.fill(); ctx.strokeStyle = '#9e9e9e'; ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.moveTo(6, 4.5); ctx.lineTo(5 + tw - 6, 4.5); ctx.stroke();
    drawText(ctx, title, 16, 15, { font: F13, fill: '#2c2c2c', baseline: 'middle', maxWidth: tw - 26 });
    ctx.restore();
  }
}

function header(ctx, app, title, close) {
  const base = sprite(app, SPRITES.editorBase);
  drawOriginalTitleBar(ctx, app, title);
  if (close) {
    if (base) {
      const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
      ctx.drawImage(base, 766, 0, 34, 28, MW - 34, 0, 34, 28); // original caption "X" button + rounded panel end
      ctx.imageSmoothingEnabled = sm;
    }
    const rid = close.id, rr = [MW - 48, 0, 48, 36];
    if (app.ui.hoverId === rid || app.ui.pressedId === rid) {
      ctx.fillStyle = app.ui.pressedId === rid ? 'rgba(60,60,90,0.16)' : 'rgba(255,255,255,0.30)';
      ctx.fillRect(MW - 31, 4, 22, 20);
    }
    addRegion(app, { id: rid, label: close.label || 'Close', rect: rr, action: close.action, payload: close.payload });
  }
  return 60;
}

function titleStrip(ctx, app) {
  // Keep the original caption glyphs at native size. The browser has no minimize action.
  drawOriginalTitleBar(ctx, app, 'Greeting Card Creator');
  const base = sprite(app, SPRITES.editorBase);
  if (base) {
    const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, 718, 0, 28, 28, 399, 0, 28, 28);
    ctx.drawImage(base, 766, 0, 34, 28, 446, 0, 34, 28);
    ctx.imageSmoothingEnabled = sm;
  }
}

function sheet(ctx, title, close) {
  ctx.fillStyle = '#e8e8e8'; ctx.fillRect(0, 0, MW, MH);
  return header(ctx, app_for_cancel, title, close);
}
let app_for_cancel = null; // set in drawMobileStackEntry wrapper (keeps sheet() signature tiny)

// ORIGINAL lavender "sheet" button (OK / Cancel / Print / Done, as in the original app): grey outer keyline,
// light halo band, #6b6e8c keyline, 2 px white highlight, lavender gradient face (#ebebf3 -> #ccccde),
// two bottom/right inner shade lines, five page-edge grip lines on the left and the original grey label.
function sheetBtn(ctx, rect, label, state = 'normal', opts = {}) {
  const x = Math.round(rect[0]), y = Math.round(rect[1]), w = Math.round(rect[2]), h = Math.round(rect[3]);
  const dis = state === 'disabled', pr = state === 'pressed', hv = state === 'hover';
  ctx.save(); roundRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, opts.radius ?? 5); ctx.clip();
  // halo + keyline rings (pixel rows: outer / band 2 / keyline 1 ... keyline 1 / band 2 / outer)
  ctx.fillStyle = dis ? '#b3b3b3' : '#767679'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = dis ? '#f2f1ef' : '#e4e4e4'; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = dis ? '#a5a5ad' : (pr ? '#585b76' : '#6b6e8c'); ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
  const fx = x + 4, fy = y + 4, fw = w - 8, fh = h - 8;
  const g = ctx.createLinearGradient(0, fy, 0, fy + fh);
  if (dis) { g.addColorStop(0, '#efeeec'); g.addColorStop(0.5, '#e6e5e2'); g.addColorStop(1, '#d8d7d3'); }
  else if (pr) { g.addColorStop(0, '#c6c6db'); g.addColorStop(0.5, '#d0d0e2'); g.addColorStop(1, '#dcdce9'); }
  else { g.addColorStop(0, '#ebebf3'); g.addColorStop(0.25, '#e2e2ef'); g.addColorStop(0.6, '#d6d6e7'); g.addColorStop(1, '#ccccde'); }
  ctx.fillStyle = g; ctx.fillRect(fx, fy, fw, fh);
  if (!pr) {
    // 2 px white inner highlight on top and left
    ctx.fillStyle = dis ? '#f8f7f5' : '#ffffff';
    ctx.fillRect(fx, fy, fw - 1, 2); ctx.fillRect(fx, fy, 2, fh - 1);
    // two inner shade lines above the keyline on the bottom and right (202,202,202 / 170,170,170)
    ctx.fillStyle = dis ? '#c9c8c4' : '#aaaaaa';
    ctx.fillRect(fx + 2, fy + fh - 2, fw - 2, 1); ctx.fillRect(fx + fw - 2, fy + 2, 1, fh - 2);
    ctx.fillStyle = dis ? '#d8d7d3' : '#cacaca';
    ctx.fillRect(fx + 2, fy + fh - 3, fw - 4, 1); ctx.fillRect(fx + fw - 3, fy + 3, 1, fh - 4);
  } else {
    ctx.fillStyle = 'rgba(70,70,100,0.22)'; ctx.fillRect(fx, fy, fw - 1, 2); ctx.fillRect(fx, fy, 2, fh - 1);
  }
  if (hv && !dis) { ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(fx + 2, fy + 2, fw - 4, fh - 4); }
  // five page-edge grip lines immediately right of the highlight (original: 1 px lines every 3 px)
  const gripH = fh - 8;
  if (!pr && gripH >= 14 && w >= 110) {
    ctx.fillStyle = dis ? '#c2c1c7' : '#9899a9';
    const step = Math.max(3, Math.round(h * 0.065)), gx = fx + 2, gy = fy + 2;
    const n = Math.min(5, Math.max(3, Math.floor((w * 0.2) / step)));
    for (let i = 0; i < n; i++) ctx.fillRect(gx + i * step, gy, 1, gripH);
  }
  // original label colour (grey-lavender) centred to the right of the grip zone; optional colour swatch instead
  if (opts.swatch) {
    const sw = Math.max(4, Math.min(w - 36, h - 22)), sx = Math.round(x + (w - sw) / 2), sy = Math.round(y + (h - sw) / 2);
    ctx.fillStyle = opts.swatch; ctx.fillRect(sx, sy, sw, sw);
    ctx.strokeStyle = '#3c3c44'; ctx.lineWidth = 1; ctx.strokeRect(sx - 0.5, sy - 0.5, sw + 1, sw + 1);
  } else {
    const gripZone = (w >= 110 && !pr) ? Math.max(0.14, Math.min(0.22, (fx + 2 + 4 * Math.max(3, Math.round(h * 0.065)) + 6 - x) / w)) : 0;
    const labelCx = x + w * (gripZone + (1 - gripZone) / 2) + (pr ? 1 : 0);
    drawText(ctx, String(label || ''), labelCx, y + h / 2 + 1 + (pr ? 1 : 0), { font: opts.font || F17, fill: dis ? '#9b9aa0' : (hv ? '#57586b' : '#6a6b7d'), align: 'center', baseline: 'middle', maxWidth: w * (1 - gripZone) - 16 });
  }
  ctx.restore();
}

// All code-drawn mobile buttons (OK/Cancel, Save/Open, Change, toolbar, secondary actions) share the ORIGINAL
// lavender sheet-button style: same keyline borders, lavender face, halo band, grip lines and grey-lavender label.
// (Earlier builds drew secondary buttons as grey Win32 faces with black labels, which did not match the app.)
function winBtn(ctx, rect, label, state = 'normal', opts = {}) {
  sheetBtn(ctx, rect, label, state, { font: opts.font || F16, swatch: opts.swatch, radius: opts.radius ?? 4 });
}

function mBtn(app, ctx, id, rect, label, action, opts = {}) {
  const st = buttonState(app, id, !!opts.disabled);
  if (opts.toggle) {
    sheetBtn(ctx, rect, label, opts.toggle === true ? 'pressed' : st, { font: opts.font, swatch: opts.swatch });
    if (opts.toggle === true) { ctx.fillStyle = 'rgba(250,238,168,0.40)'; ctx.fillRect(rect[0] + 5, rect[1] + 5, rect[2] - 10, rect[3] - 10); }
  }
  else winBtn(ctx, rect, label || '', st, { font: opts.font, swatch: opts.swatch });
  addRegion(app, { id, label: typeof label === 'string' && label ? label : (opts.label || id), rect: [rect[0], rect[1], rect[2], rect[3]], action, payload: opts.payload, disabled: !!opts.disabled });
}

// The original formatting controls use letterforms for B and I, and ruled
// alignment icons. Draw the icons as vectors on the same sheet-button face
// with the original grey-lavender ink.
function formatBtn(app, ctx, id, rect, kind, action, on, payload) {
  const state = buttonState(app, id, false);
  sheetBtn(ctx, rect, '', on ? 'pressed' : state);
  if (on) { ctx.fillStyle = 'rgba(250,238,168,0.40)'; ctx.fillRect(rect[0] + 5, rect[1] + 5, rect[2] - 10, rect[3] - 10); }
  const [x, y, w, h] = rect, cx = x + w / 2, cy = y + h / 2;
  const ink = on ? '#4c4d61' : '#5c5d70';
  if (kind === 'bold' || kind === 'italic') {
    drawText(ctx, kind === 'bold' ? 'B' : 'I', cx, cy + 1, {
      font: kind === 'bold' ? 'bold 19px Georgia, serif' : 'italic bold 19px Georgia, serif',
      fill: ink, align: 'center', baseline: 'middle',
    });
  } else {
    ctx.fillStyle = ink;
    for (let i = 0; i < 4; i++) {
      const len = i % 2 ? 13 : 20;
      const left = kind === 'left' ? cx - 10 : kind === 'right' ? cx + 10 - len : cx - len / 2;
      ctx.fillRect(Math.round(left), Math.round(cy - 8 + i * 5), len, 2);
    }
  }
  const labels = { bold: 'Bold', italic: 'Italic', left: 'Align left', center: 'Align center', right: 'Align right' };
  addRegion(app, { id, label: labels[kind], rect, action, payload });
}

// Win32 combo box in the original palette: dark keyline, lavender inner ring, light field, raised arrow button.
function combo(app, ctx, id, rect, text, action, opts = {}) {
  const x = Math.round(rect[0]), y = Math.round(rect[1]), w = Math.round(rect[2]), h = Math.round(rect[3]);
  ctx.fillStyle = '#5a5a64'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#d1cfe5'; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = '#5a5a64'; ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
  ctx.fillStyle = opts.disabled ? '#efefef' : '#e6e6e6'; ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
  // arrow button (square-ish, inset 2px from the ring)
  const as = h - 12, ax = x + w - 6 - as, ay = y + 6;
  ctx.fillStyle = '#5a5a64'; ctx.fillRect(ax - 1, ay - 1, as + 2, as + 2);
  const ag = ctx.createLinearGradient(0, ay, 0, ay + as); ag.addColorStop(0, '#f3f3f3'); ag.addColorStop(0.5, '#e5e5e5'); ag.addColorStop(1, '#cfcfcf');
  ctx.fillStyle = ag; ctx.fillRect(ax, ay, as, as);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(ax, ay, as, 1); ctx.fillRect(ax, ay, 1, as);
  ctx.fillStyle = '#9b9b9b'; ctx.fillRect(ax, ay + as - 1, as, 1); ctx.fillRect(ax + as - 1, ay, 1, as);
  const cx = ax + as / 2, cy = ay + as / 2 + 1, s = Math.max(5, Math.round(as * 0.2));
  ctx.fillStyle = opts.disabled ? '#9a9a9a' : '#2f2f38';
  ctx.beginPath(); ctx.moveTo(cx - s, cy - Math.round(s * 0.5)); ctx.lineTo(cx + s, cy - Math.round(s * 0.5)); ctx.lineTo(cx, cy + Math.round(s * 0.62)); ctx.closePath(); ctx.fill();
  drawText(ctx, String(text ?? ''), x + 14, y + h / 2 + 1, { font: opts.font || F16, fill: opts.disabled ? '#8a8a8a' : '#111111', baseline: 'middle', maxWidth: ax - x - 26 });
  if (action) addRegion(app, { id, label: opts.label || id, rect: [x, y, w, h], action, payload: opts.payload, disabled: !!opts.disabled });
}

// Small classic square arrow button (pager / stage arrows) — same bevel as winBtn with a crisp triangle glyph.
function arrowBtn(app, ctx, id, rect, dir, action, payload, disabled, label) {
  const st = buttonState(app, id, !!disabled);
  winBtn(ctx, rect, '', st);
  const [x, y, w, h] = rect; const cx = x + w / 2, cy = y + h / 2, s = Math.min(10, Math.round(Math.min(w, h) * 0.2));
  ctx.fillStyle = disabled ? '#9b9aa0' : '#5c5d70';
  ctx.beginPath();
  if (dir === 'up') { ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s, cy + Math.round(s * 0.6)); ctx.lineTo(cx - s, cy + Math.round(s * 0.6)); }
  else if (dir === 'left') { ctx.moveTo(cx - s, cy); ctx.lineTo(cx + Math.round(s * 0.6), cy - s); ctx.lineTo(cx + Math.round(s * 0.6), cy + s); }
  else if (dir === 'right') { ctx.moveTo(cx + s, cy); ctx.lineTo(cx - Math.round(s * 0.6), cy - s); ctx.lineTo(cx - Math.round(s * 0.6), cy + s); }
  else { ctx.moveTo(cx - s, cy - Math.round(s * 0.6)); ctx.lineTo(cx + s, cy - Math.round(s * 0.6)); ctx.lineTo(cx, cy + s); }
  ctx.closePath(); ctx.fill();
  addRegion(app, { id, label: label || dir, rect: [rect[0], rect[1], rect[2], rect[3]], action, payload, disabled: !!disabled });
}

// Sunken list box / group box in the original Win32 look.
function sunken(ctx, x, y, w, h, fill = '#ffffff') {
  ctx.fillStyle = '#6f6f6f'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#b8b8b8'; ctx.fillRect(x + 1, y + 1, w - 2, 1); ctx.fillRect(x + 1, y + 1, 1, h - 2);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x + w - 2, y + 1, 1, h - 2); ctx.fillRect(x + 1, y + h - 2, w - 1, 1);
  ctx.fillStyle = fill; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
}
function groupBox(ctx, x, y, w, h, fill = '#e8e8e8') {
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y, 1, h);
  ctx.fillStyle = '#8a8a8a'; ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x + w - 1, y, 1, h);
  ctx.fillStyle = fill; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
}

// Original slider appearance: a lavender ruled track and a raised rectangular thumb.
function mSlider(app, ctx, o) {
  // o: { id, label, x, y, w, h, value(0..1), action, payload, float, min, max, valueText }
  const { id, label, x, y, w, h } = o;
  const ty = Math.round(y + h / 2);
  drawText(ctx, label, x, ty + 1, { font: F15, fill: '#111', baseline: 'middle' });
  const tx = x + 104, tw = w - 104 - 62;
  const th = 22, top = ty - th / 2;
  ctx.fillStyle = '#5f5d7a'; ctx.fillRect(tx, top, tw, th);
  ctx.fillStyle = '#f6f5fa'; ctx.fillRect(tx + 1, top + 1, tw - 2, th - 2);
  ctx.fillStyle = '#c5c3dc'; ctx.fillRect(tx + 3, top + 3, tw - 6, th - 6);
  ctx.fillStyle = '#aaa8c6';
  for (let yy = top + 6; yy < top + th - 3; yy += 3) ctx.fillRect(tx + 3, yy, tw - 6, 1);
  const val = Math.max(0, Math.min(1, o.value));
  const travel = tw - 24, kx = Math.round(tx + 12 + val * travel);
  // raised thumb
  const tw2 = 15, th2 = th + 4, ty2 = top - 2;
  ctx.fillStyle = '#4b4b7a'; ctx.fillRect(kx - Math.floor(tw2 / 2) - 1, ty2, tw2 + 2, th2);
  const tg = ctx.createLinearGradient(0, ty2 + 1, 0, ty2 + th2 - 1); tg.addColorStop(0, '#fbfbfb'); tg.addColorStop(0.5, '#ececec'); tg.addColorStop(1, '#d2d2d2');
  ctx.fillStyle = tg; ctx.fillRect(kx - Math.floor(tw2 / 2), ty2 + 1, tw2, th2 - 2);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(kx - Math.floor(tw2 / 2), ty2 + 1, tw2, 1); ctx.fillRect(kx - Math.floor(tw2 / 2), ty2 + 1, 1, th2 - 2);
  ctx.fillStyle = '#9a9a9a'; ctx.fillRect(kx - Math.floor(tw2 / 2), ty2 + th2 - 2, tw2, 1); ctx.fillRect(kx + Math.ceil(tw2 / 2) - 1, ty2 + 1, 1, th2 - 2);
  ctx.fillStyle = '#a6a4bb'; ctx.fillRect(kx - 2, ty - 6, 1, 12); ctx.fillRect(kx + 1, ty - 6, 1, 12);
  if (o.valueText !== undefined) drawText(ctx, o.valueText, x + w, ty + 1, { font: F14, fill: '#222', align: 'right', baseline: 'middle' });
  const r = { id, label, rect: [tx - 10, y, tw + 20, h], action: o.action, payload: o.payload, regionKind: 'slider', _custom: true, track: [tx + 12, travel] };
  if (o.float) r.float = true; else { r.min = o.min ?? 0; r.max = o.max ?? 100; }
  addRegion(app, r);
}

// Bottom row: two large ORIGINAL-style sheet buttons (Cancel left, OK right).
function bottomPair(app, ctx, cId, cLabel, cAction, oId, oLabel, oAction, opts = {}) {
  sheetBtn(ctx, [16, 818, 208, 58], cLabel, buttonState(app, cId, false));
  addRegion(app, { id: cId, label: cLabel, rect: [16, 818, 208, 58], action: cAction, payload: opts.cancelPayload });
  sheetBtn(ctx, [256, 818, 208, 58], oLabel, buttonState(app, oId, !!opts.okDisabled));
  addRegion(app, { id: oId, label: oLabel, rect: [256, 818, 208, 58], action: oAction, payload: opts.okPayload, disabled: !!opts.okDisabled });
}
// Bottom row with classic gray buttons (browser-native dialogs: Save As, Open, Send, Help, confirmations).
function bottomWin(app, ctx, cId, cLabel, cAction, oId, oLabel, oAction, opts = {}) {
  mBtn(app, ctx, cId, [16, 818, 208, 58], cLabel, cAction);
  mBtn(app, ctx, oId, [256, 818, 208, 58], oLabel, oAction, { disabled: !!opts.okDisabled, payload: opts.okPayload, font: FB15 });
}

// Full-screen scrollable list page (categories, albums, papers, drafts). Returns the pager info.
function listPage(app, ctx, items, opts = {}) {
  const top = opts.top ?? 40, rowH = opts.rowH ?? 46, footer = opts.footerH ?? 0;
  const y0 = top, avail = MH - y0 - footer - 14;
  const rowHUse = Math.min(rowH, Math.floor(avail / Math.max(1, Math.min(items.length, opts.maxRows || items.length))));
  const rows = Math.max(1, Math.floor(avail / rowHUse));
  const total = items.length, pages = Math.max(1, Math.ceil(total / rows));
  const page = Math.max(0, Math.min(pages - 1, opts.page || 0));
  const start = page * rows;
  sunken(ctx, 10, y0 - 4, MW - 20, Math.min(rows, Math.max(1, total - start)) * rowHUse + 10, '#ffffff');
  for (let i = 0; i < Math.min(rows, total - start); i++) {
    const it = items[start + i]; const ry = y0 + 2 + i * rowHUse;
    if (it.selected) { ctx.fillStyle = '#316ac5'; ctx.fillRect(13, ry, MW - 26, rowHUse - 2); }
    drawText(ctx, it.label, 26, ry + rowHUse / 2 + 1, { font: it.disabled ? F15 : F16, fill: it.selected ? '#ffffff' : (it.disabled ? '#999' : (it.muted ? '#666' : '#111')), baseline: 'middle', maxWidth: MW - 52 });
    if (it.sublabel) drawText(ctx, it.sublabel, MW - 26, ry + rowHUse / 2 + 1, { font: F13, fill: it.selected ? '#dbe6ff' : '#666', align: 'right', baseline: 'middle' });
    if (opts.action) addRegion(app, { id: `${opts.idPrefix || 'mlist'}:${start + i}`, label: it.label, rect: [12, ry, MW - 24, rowHUse - 2], action: opts.action, payload: it.payload });
  }
  if (pages > 1) {
    arrowBtn(app, ctx, 'mlist:up', [16, MH - 72, 48, 44], 'left', 'mListPage', -1, page <= 0, 'Previous page');
    arrowBtn(app, ctx, 'mlist:down', [MW - 64, MH - 72, 48, 44], 'right', 'mListPage', 1, page >= pages - 1, 'Next page');
    drawText(ctx, `${page + 1} / ${pages}`, MW / 2, MH - 49, { font: F15, fill: '#111', align: 'center', baseline: 'middle' });
  }
  return { page, pages, rows };
}

// =====================================================================================
//  MOBILE EDITOR
// =====================================================================================
export function drawMobileEditor(app, ctx) {
  const M = app.cfg.layout.mobile;
  const page = app.doc.pages[app.page];
  const enabled = !!app.doc.pages.front.designId;
  ctx.fillStyle = '#e9e9e9'; ctx.fillRect(0, 0, MW, MH);
  titleStrip(ctx, app);
  for (const [rid, r] of [['win:help', M.help], ['win:close', M.close]]) {
    if (app.ui.hoverId === rid || app.ui.pressedId === rid) {
      ctx.fillStyle = app.ui.pressedId === rid ? 'rgba(60,60,90,0.16)' : 'rgba(255,255,255,0.32)'; ctx.fillRect(r.x + 1, r.y, r.w - 2, r.h - 1);
    }
  }
  addRegion(app, { id: 'win:help', label: 'Help', rect: [M.help.x, M.help.y, M.help.w, M.help.h], action: 'openHelp' });
  addRegion(app, { id: 'win:close', label: 'Close', rect: [M.close.x, M.close.y, M.close.w, M.close.h], action: 'requestClose' });

  // page heading, as on the original editor: small bold centered caption directly under the title bar
  drawText(ctx, app.page === 'inside' ? 'Inside' : 'Front', 226, 50, { font: 'bold 14px Tahoma, "Microsoft Sans Serif", Arial, sans-serif', fill: '#3d3d3d', align: 'center', baseline: 'middle' });

  if (app.page === 'inside') {
    // greeting bar
    const B = M.insideBar;
    groupBox(ctx, B.x, B.y, B.w, B.h, '#f3f2ee');
    const greetingOn = !!(page.greeting && page.greeting.visible !== false);
    drawCheckbox(ctx, B.x + 12, B.y + Math.round((B.h - 22) / 2), 22, greetingOn);
    drawText(ctx, 'Greeting', B.x + 40, B.y + B.h / 2 + 1, { font: F15, fill: '#111', baseline: 'middle' });
    addRegion(app, { id: 'greetingCheck', label: 'Greeting', rect: [B.x + 2, B.y + 1, 140, B.h - 2], action: 'toggleGreeting' });
    mBtn(app, ctx, 'greetingChange', [B.x + B.w - 124, B.y + 1, 118, B.h - 2], 'Change', 'openGreetings', { disabled: !greetingOn, font: F15 });
    // format toolbar
    const T = M.toolbar;
    const def = app.textDefaults;
    const tgt = app.tbTarget().obj;
    const cur = tgt || def;
    const sizePt = Math.round((cur.size || DEFAULT_TEXT.size) * 5.5 * 72);
    combo(app, ctx, 'tb:font', [T.x, T.y, 258, 52], cur.font || 'Arial', 'tbFont', { label: 'Font' });
    combo(app, ctx, 'tb:size', [T.x + 266, T.y, 96, 52], String(sizePt), 'tbSize', { label: 'Font size' });
    mBtn(app, ctx, 'tb:color', [T.x + 370, T.y, 86, 52], '', 'tbColor', { swatch: cur.color || '#000', label: 'Text color' });
    const formats = [['bold', 'tbBold', !!cur.bold], ['italic', 'tbItalic', !!cur.italic],
      ['left', 'tbAlignLeft', (cur.align || 'center') === 'left'],
      ['center', 'tbAlignCenter', (cur.align || 'center') === 'center'],
      ['right', 'tbAlignRight', (cur.align || 'center') === 'right']];
    formats.forEach(([kind, action, on], i) => {
      formatBtn(app, ctx, `tb:${kind}`, [T.x + i * 92, T.y + 60, 88, 52], kind, action, on);
    });
  }

  const rect = computeMobileCardRect(app);
  // paper stack: white sheet + simple offset shadow sheet (as on the original desk)
  ctx.fillStyle = '#c9c7c2'; ctx.fillRect(rect[0] + 5, rect[1] + 5, rect[2], rect[3]);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(rect[0], rect[1], rect[2], rect[3]);
  const bmp = getCardBitmap(app, app.page);
  if (bmp) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, rect[0], rect[1], rect[2], rect[3]); }
  ctx.strokeStyle = '#8f8d88'; ctx.lineWidth = 1; ctx.strokeRect(rect[0] - 0.5, rect[1] - 0.5, rect[2] + 1, rect[3] + 1);

  // inside page text placeholders (same normalized boxes as the original layout): the top title box and the large
  // lower message box both open Write Message; text created from the lower box is tagged slot 'inside-lower'.
  if (app.page === 'inside') {
    const [x0, y0, w, h] = rect;
    const hasTop = (page.objects || []).some((o) => o.type === 'text' && o.slot !== 'inside-lower');
    const hasLower = (page.objects || []).some((o) => o.type === 'text' && o.slot === 'inside-lower');
    const drawTextPh = (ph, selected, centered) => {
      const rx = x0 + ph.x * w, ry = y0 + ph.y * h, rw = ph.w * w, rh = ph.h * h;
      ctx.save(); ctx.setLineDash([6, 4]); ctx.strokeStyle = '#3b3b3b'; ctx.lineWidth = 1.5; ctx.strokeRect(Math.round(rx) + 0.5, Math.round(ry) + 0.5, Math.round(rw), Math.round(rh)); ctx.setLineDash([]);
      // measure the label and shrink the font so it always fits inside the dashed box (centred lower box in particular)
      const label = 'ENTER TEXT HERE.';
      let fs = Math.max(12, Math.round(h * (centered ? 0.045 : 0.045)));
      const setFont = () => { ctx.font = `bold ${fs}px Arial, sans-serif`; return ctx.measureText(label).width; };
      let tw = setFont();
      if (tw > rw - 18) { fs = Math.max(9, Math.floor(fs * (rw - 18) / tw)); tw = setFont(); }
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      if (centered) {
        const tx = rx + (rw - tw) / 2, ty = ry + (rh - fs - 8) / 2;
        if (selected) { ctx.fillStyle = '#2f78f0'; ctx.fillRect(tx - 5, ty, tw + 10, fs + 8); ctx.fillStyle = '#ffffff'; ctx.fillText(label, tx, ty + (fs + 8) / 2 + 1); }
        else { ctx.fillStyle = '#1d4fd8'; ctx.fillText(label, tx, ty + (fs + 8) / 2 + 1); }
      } else if (selected) { ctx.fillStyle = '#2f78f0'; ctx.fillRect(rx + 2, ry + rh * 0.14, tw + 10, fs + 8); ctx.fillStyle = '#ffffff'; ctx.fillText(label, rx + 7, ry + rh * 0.14 + (fs + 8) / 2 + 1); }
      else { ctx.fillStyle = '#1d4fd8'; ctx.fillText(label, rx + 7, ry + rh * 0.14 + (fs + 8) / 2 + 1); }
      ctx.restore();
      return [rx, ry, rw, rh];
    };
    if (!hasTop) {
      const [rx, ry, rw, rh] = drawTextPh({ x: 0.105, y: 0.065, w: 0.78, h: 0.125 }, page.selectedId === 'placeholder-text', false);
      addRegion(app, { id: 'inside-placeholder-text', label: 'Add Title', rect: [rx, ry, rw, rh], action: 'insidePlaceholderText', payload: 'top', regionKind: 'overlay' });
    }
    if (!hasLower) {
      const [rx, ry, rw, rh] = drawTextPh({ x: 0.24, y: 0.47, w: 0.52, h: 0.33 }, page.selectedId === 'placeholder-text-lower', true);
      addRegion(app, { id: 'inside-placeholder-text-lower', label: 'Add Text', rect: [rx, ry, rw, rh], action: 'insidePlaceholderText', payload: 'lower', regionKind: 'overlay' });
    }
  }

  // selection overlay + the ORIGINAL Flip / Trash bitmap buttons (disabled art until something is selected)
  const sel = page.selectedId ? (page.selectedId === 'photo' ? page.photo : findObject(page, page.selectedId)) : null;
  if (sel) drawSelection(ctx, app, rect, sel);
  {
    const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = true;
    const fl = SPRITES.flip; const fr = [M.flip.x, M.flip.y, M.flip.w, M.flip.h];
    const fim = sprite(app, sel ? (app.ui.pressedId === 'm:flip' ? fl.pressed : app.ui.hoverId === 'm:flip' ? fl.hover : fl.normal) : fl.disabled);
    if (fim) ctx.drawImage(fim, fr[0], fr[1], fr[2], fr[3]);
    addRegion(app, { id: 'm:flip', label: 'Flip', rect: fr, action: 'flip', disabled: !sel });
    const tr = SPRITES.trash; const trr = [M.del.x, M.del.y, M.del.w, M.del.h];
    const tim = sprite(app, sel ? (app.ui.pressedId === 'm:delete' ? tr.pressed : app.ui.hoverId === 'm:delete' ? tr.hover : tr.normal) : tr.disabled);
    if (tim) ctx.drawImage(tim, trr[0], trr[1], trr[2], trr[3]);
    addRegion(app, { id: 'm:delete', label: 'Delete', rect: trr, action: 'delete', disabled: !sel });
    ctx.imageSmoothingEnabled = sm;
  }
  // card region (selection/move/resize/rotate)
  addRegion(app, { id: 'card', label: 'Card preview', rect: [rect[0], rect[1], rect[2], rect[3]], action: 'cardClick', regionKind: 'card', passThrough: true });

  // ---- tools row: the ORIGINAL six sidebar cells, identical artwork — laid out horizontally instead of
  // vertically. Each cell sprite is 108x81 and is drawn as an 80x60 tile (6 x 80 = 480 logical px wide).
  const toolNames = app.page === 'inside' ? (M.cellsInside || app.cfg.layout.editor.cellsInside) : app.cfg.layout.editor.cellsFront;
  const toolLabels = app.page === 'inside'
    ? ['Select Design', 'Get Photo', 'Add Title', 'Import Clip Art', 'Show Front', 'Print Preview']
    : ['Select Design', 'Get Photo', 'Add Title', 'Import Clip Art', 'Show Inside', 'Print Preview'];
  const Trow = M.tools; const cw = MW / 6, ch = 60, ty = Trow.y + 1;
  ctx.fillStyle = '#e6e6e6'; ctx.fillRect(0, Trow.y, MW, Trow.h);
  ctx.fillStyle = '#b9b9b9'; ctx.fillRect(0, Trow.y, MW, 1);
  for (let i = 0; i < toolNames.length; i++) {
    const name = toolNames[i]; const on = name === 'selectDesign' || enabled;
    const id = `cell:${name}`; const bx = Math.round(i * cw);
    const st = on ? ((app.ui.pressedId === id || app.ui.hoverId === id) ? 'hover' : 'normal') : 'disabled';
    const ids = SPRITES.cells[name] || SPRITES.cells.selectDesign;
    const bm = sprite(app, st === 'normal' ? ids[3] : st === 'hover' ? ids[2] : ids[1]);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (bm) ctx.drawImage(bm, bx, ty, cw, ch);
    else { ctx.fillStyle = on ? '#ececec' : '#e2e0dc'; ctx.fillRect(bx, ty, cw, ch); }
    addRegion(app, { id, label: toolLabels[i], rect: [bx, ty, cw, ch], action: 'tool', payload: name, regionKind: 'cell', disabled: !on });
  }

  // ---- project actions row: the ORIGINAL five right-column button bitmaps (86x31 each), now side by side ----
  const Arow = M.actions;
  const acts = [['new', 'New'], ['open', 'Open'], ['saveAs', 'Save As'], ['send', 'Send'], ['options', 'Options']];
  const bw = 86, bh = 31;
  ctx.fillStyle = '#e7e7e7'; ctx.fillRect(0, Arow.y, MW, Arow.h);
  ctx.fillStyle = '#b9b9b9'; ctx.fillRect(0, Arow.y, MW, 1);
  acts.forEach(([name, label], i) => {
    const r = [Math.round(i * MW / 5 + (MW / 5 - bw) / 2), Arow.y + Math.floor((Arow.h - bh) / 2), bw, bh];
    const ids = SPRITES.rightButtons[name];
    const reg = `btn:${name}`;
    let sid = ids[1];
    if (app.ui.pressedId === reg) sid = ids[2]; else if (app.ui.hoverId === reg) sid = ids[0];
    const bm = sprite(app, sid);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (bm) ctx.drawImage(bm, r[0], r[1], bw, bh);
    // The artwork stays at its original size while the whole column responds to touch.
    addRegion(app, { id: reg, label, rect: [i * MW / 5, Arow.y, MW / 5, Arow.h], action: name, regionKind: 'button' });
  });
}

// =====================================================================================
//  MOBILE DIALOGS
// =====================================================================================
export function drawMobileStackEntry(app, ctx, entry) {
  app_for_cancel = app;
  switch (entry.type) {
    case 'welcome': return drawWelcomeM(app, ctx, entry);
    case 'welcomePaperList': return drawWelcomePaperListM(app, ctx, entry);
    case 'design': return drawDesignM(app, ctx, entry);
    case 'designCategoryList': return drawDesignCategoryListM(app, ctx, entry);
    case 'designPaperList': return drawDesignPaperListM(app, ctx, entry);
    case 'photo': return drawPhotoM(app, ctx, entry);
    case 'message': return drawMessageM(app, ctx, entry);
    case 'msgPopup': return drawMsgPopupM(app, ctx, entry);
    case 'tbPopup': return drawMsgPopupM(app, ctx, entry);
    case 'clipart': return drawClipartM(app, ctx, entry);
    case 'clipartAlbumList': return drawClipartAlbumListM(app, ctx, entry);
    case 'greetings': return drawGreetingsM(app, ctx, entry);
    case 'greetingsAlbumList': return drawGreetingsAlbumListM(app, ctx, entry);
    case 'print': return drawPrintM(app, ctx, entry);
    case 'printPaperList': return drawPrintPaperListM(app, ctx, entry);
    case 'options': return drawOptionsM(app, ctx, entry);
    case 'saveas': return drawSaveAsM(app, ctx, entry);
    case 'open': return drawOpenM(app, ctx, entry);
    case 'send': return drawSendM(app, ctx, entry);
    case 'help': return drawHelpM(app, ctx, entry);
    case 'confirm': return drawConfirmM(app, ctx, entry);
    case 'msgbox': return drawMsgBoxM(app, ctx, entry);
    default: return false;
  }
}

// ---------------- Welcome ----------------
function drawWelcomeM(app, ctx, e) {
  ctx.fillStyle = '#e8e8e8'; ctx.fillRect(0, 0, MW, MH);
  const d = { x: 26, y: 238, w: 428, h: 320 };
  const bm = sprite(app, SPRITES.welcomeDialog);
  ctx.fillStyle = 'rgba(0,0,0,0.20)'; ctx.fillRect(d.x + 4, d.y + 4, d.w, d.h);
  ctx.fillStyle = '#55576e'; ctx.fillRect(d.x, d.y, d.w, d.h);
  ctx.fillStyle = '#d0cfe1'; ctx.fillRect(d.x + 2, d.y + 2, d.w - 4, d.h - 4);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(d.x + 4, d.y + 4, d.w - 8, d.h - 8);
  ctx.fillStyle = '#e8e8e6'; ctx.fillRect(d.x + 6, d.y + 6, d.w - 12, d.h - 12);
  // Only the original welcome illustration is used, at its native size.
  // Controls are drawn separately so their labels and hit areas remain clear.
  if (bm) {
    const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bm, 6, 6, 415, 125, d.x + 6, d.y + 6, 415, 125);
    ctx.imageSmoothingEnabled = sm;
    drawCleanWelcomeBanner(ctx, bm, d.x, d.y);
  }
  drawText(ctx, 'SELECT YOUR PAPER TYPE:', d.x + 18, d.y + 153, { font: FB14, fill: '#333', baseline: 'middle' });
  combo(app, ctx, 'welcome:paper', [d.x + 16, d.y + 166, d.w - 32, 48], (PAPERS[e.paper] || PAPERS.letter).name, 'toggleWelcomePaper', { label: 'Select your paper type' });
  drawCheckbox(ctx, d.x + 18, d.y + 244, 22, !!e.dontShow);
  drawText(ctx, "Don't Show Again", d.x + 48, d.y + 256, { font: F15, fill: '#222', baseline: 'middle' });
  addRegion(app, { id: 'welcome:dontShow', label: "Don't Show Again", rect: [d.x + 10, d.y + 232, 205, 48], action: 'toggleDontShow' });
  const ok = [d.x + d.w - 126, d.y + 242, 108, 52];
  sheetBtn(ctx, ok, 'OK', buttonState(app, 'welcome:okBig', false), { font: F16 });
  addRegion(app, { id: 'welcome:okBig', label: 'OK', rect: ok, action: 'welcomeOk' });
}

function drawWelcomePaperListM(app, ctx, e) {
  const w = app.findStack('welcome'); if (!w) return;
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 0, MW, MH);
  addRegion(app, { id: 'm:listBackdrop', label: 'Close list', rect: [0, 0, MW, MH], action: 'closeWelcomePaperList' });
  drawOriginalTitleBar(ctx, app, 'Select paper type');
  for (const [rid, r] of [['win:close', [MW - 32, 2, 24, 25]]]) {
    if (app.ui.hoverId === rid || app.ui.pressedId === rid) { ctx.fillStyle = 'rgba(60,60,90,0.16)'; ctx.fillRect(r[0] + 1, r[1] + 1, r[2] - 2, r[3] - 2); }
    addRegion(app, { id: 'mlist:close', label: 'Close', rect: r, action: 'closeWelcomePaperList' });
  }
  const items = [{ label: 'Letter Size', payload: 'letter', selected: w.paper !== 'a4' }, { label: 'A4', payload: 'a4', selected: w.paper === 'a4' }];
  ctx.fillStyle = '#e8e8e8'; ctx.fillRect(0, 28, MW, MH - 28);
  listPage(app, ctx, items, { action: 'pickWelcomePaper', top: 44, rowH: 58, idPrefix: 'mlist' });
}

// ---------------- Design picker ----------------
function orientBtn(app, ctx, kind, rect, selected) {
  // ORIGINAL orientation toggle artwork (derived from the original picker sprite), drawn at its native 46x42 size
  const rel = `ui/derived/orient-${kind}-${selected ? 'pressed' : 'normal'}.png`;
  const bm = app.assets.spriteResolved(rel);
  if (bm) { ctx.imageSmoothingEnabled = true; ctx.drawImage(bm, rect[0], rect[1], rect[2], rect[3]); }
  else if (!app.assets.mem.get(rel)) app.assets.bitmap(rel).then(() => app.invalidate()).catch(() => {});
  addRegion(app, { id: `design:orient:${kind}`, label: kind === 'portrait' ? 'Portrait' : 'Landscape', rect: [rect[0] - 4, rect[1] - 5, 54, 52], action: 'setOrientation', payload: kind });
}

function drawDesignM(app, ctx, e) {
  sheet(ctx, 'Select Design', { id: 'design:cancel', label: 'Cancel', action: 'designCancel' });
  const cats = app.assets.categories || [];
  const cat = cats.find((c) => c.id === e.category) || cats[0];
  const orient = e.orientation === 'landscape' ? 'landscape' : 'portrait';
  const items = app.assets.designsByCategory.get(e.category + '|' + orient) || [];
  const perPage = 4; const pages = Math.max(1, Math.ceil(items.length / perPage));
  const selIdx = e.selected ? items.findIndex((d) => d.id === e.selected) : -1;
  const scroll = Math.max(0, Math.min((pages - 1) * perPage, Math.floor((e.scroll || 0) / perPage) * perPage));
  const showPage = Math.floor(scroll / perPage);

  // row 1: ORIGINAL-style combo box + the ORIGINAL portrait / landscape toggle buttons (native 46x42 art)
  combo(app, ctx, 'designM:category', [12, 36, 286, 52], cat ? cat.name : 'Category', 'toggleCategoryList', { label: 'Design category' });
  orientBtn(app, ctx, 'portrait', [312, 41, 46, 42], orient !== 'landscape');
  orientBtn(app, ctx, 'landscape', [366, 41, 46, 42], orient === 'landscape');
  // row 2: paper type combo + Best Fit checkbox (original checkbox art)
  combo(app, ctx, 'designM:paper', [12, 92, 286, 48], (PAPERS[e.paper] || PAPERS.letter).name, 'toggleDesignPaper', { label: 'Paper type' });
  const bf = e.bestFit !== false;
  drawCheckbox(ctx, 314, 104, 22, bf, buttonState(app, 'design:bestFit', false));
  drawText(ctx, 'Best Fit', 344, 116, { font: F16, fill: '#111', baseline: 'middle' });
  addRegion(app, { id: 'design:bestFit', label: 'Best Fit', rect: [306, 92, 150, 48], action: 'toggleBestFit' });

  // preview
  const area = [10, 144, 460, 398];
  ctx.fillStyle = '#c7c7c7'; ctx.fillRect(area[0], area[1], area[2], area[3]);
  ctx.strokeStyle = '#8f8f8f'; ctx.strokeRect(area[0] + 0.5, area[1] + 0.5, area[2] - 1, area[3] - 1);
  const designId = e.selected || app.doc.pages.front.designId || null;
  const aspect = orient === 'landscape' ? (462 / 312) : (PAPERS[e.paper] || PAPERS.letter).h / 2 / (PAPERS[e.paper] || PAPERS.letter).w;
  let cw = area[2] - 40, ch = cw / aspect; if (ch > area[3] - 30) { ch = area[3] - 30; cw = ch * aspect; }
  const cx = Math.round(area[0] + (area[2] - cw) / 2), cy = Math.round(area[1] + (area[3] - ch) / 2);
  ctx.fillStyle = '#a9a8a6'; ctx.fillRect(cx + 5, cy + 5, cw, ch);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(cx, cy, cw, ch);
  if (designId) {
    const key = `m|${designId}|${e.paper}|${e.bestFit !== false}|${orient}|${Math.round(cw)}`;
    const cv = app.previewCanvas(key, () => app.renderDesignPreview(designId, e.paper, e.bestFit !== false, orient === 'landscape'));
    if (cv) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(cv, cx, cy, cw, ch); }
  } else {
    drawText(ctx, orient === 'landscape' ? 'Choose a design below' : 'Choose a design below', cx + cw / 2, cy + ch / 2, { font: F15, fill: '#6a6a6a', align: 'center', baseline: 'middle' });
  }
  ctx.strokeStyle = '#8c8b88'; ctx.strokeRect(cx - 0.5, cy - 0.5, cw + 1, ch + 1);

  // thumbnails: 4 large original-style tiles (white, dark keyline, hard shadow, magenta selection outline)
  const tilesY = 552, tw = 108, th = 104, gap = (MW - 24 - 4 * tw) / 3;
  for (let i = 0; i < perPage; i++) {
    const idx = scroll + i; const tx = Math.round(12 + i * (tw + gap)), ty = tilesY;
    ctx.fillStyle = '#a8a8a8'; ctx.fillRect(tx + 3, ty + th, tw, 2); ctx.fillRect(tx + tw, ty + 3, 2, th);
    ctx.fillStyle = '#5b5b5b'; ctx.fillRect(tx - 1, ty - 1, tw + 2, th + 2);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(tx, ty, tw, th);
    ctx.strokeStyle = '#d5d3cf'; ctx.strokeRect(tx + 2.5, ty + 2.5, tw - 5, th - 5);
    const d = items[idx];
    if (d) {
      const tb = app.thumbCache.get(d.id);
      if (tb) { const s = Math.min((tw - 10) / bmpW(tb), (th - 10) / bmpH(tb)); const dw = bmpW(tb) * s, dh = bmpH(tb) * s; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(tb, tx + (tw - dw) / 2, ty + (th - dh) / 2, dw, dh); }
      else app.loadThumb(d);
      if (e.selected === d.id) { ctx.strokeStyle = '#b02fe0'; ctx.lineWidth = 3; ctx.strokeRect(tx - 1.5, ty - 1.5, tw + 3, th + 3); ctx.lineWidth = 1; }
      addRegion(app, { id: `thumb:${idx}`, label: `${d.name} (${d.categoryName})`, rect: [tx, ty, tw, th], action: 'selectThumb', payload: idx });
    }
  }
  const selD = selIdx >= 0 ? items[selIdx] : null;
  drawText(ctx, selD ? selD.name : '', MW / 2, 676, { font: F14, fill: '#222', align: 'center', baseline: 'middle', maxWidth: 420 });
  // pager: original-style square arrow buttons + range text
  arrowBtn(app, ctx, 'design:sbUp', [16, 696, 54, 54], 'up', 'mDesignPage', -1, showPage <= 0, 'Previous designs');
  drawText(ctx, items.length ? `${scroll + 1}–${Math.min(items.length, scroll + perPage)} of ${items.length}` : 'No designs', MW / 2, 723, { font: F15, fill: '#111', align: 'center', baseline: 'middle' });
  arrowBtn(app, ctx, 'design:sbDown', [MW - 70, 696, 54, 54], 'down', 'mDesignPage', 1, showPage >= pages - 1, 'Next designs');
  bottomPair(app, ctx, 'design:cancel', 'Cancel', 'designCancel', 'design:ok', 'OK', 'designOk');
}

function drawDesignCategoryListM(app, ctx, e) {
  const d = app.findStack('design'); if (!d) return;
  sheet(ctx, 'Choose a category', { id: 'm:listClose', label: 'Close', action: 'closeCategoryList' });
  const cats = app.assets.categories || [];
  const items = [{ label: '[New Album]', payload: '[New Album]', muted: true }, ...cats.map((c) => ({ label: c.name, payload: c.name, selected: c.id === d.category }))];
  listPage(app, ctx, items, { action: 'pickCategory', top: 42, rowH: 45, page: e._page || 0, idPrefix: 'catRow', footerH: 62, maxRows: 15 });
}

function drawDesignPaperListM(app, ctx) {
  const d = app.findStack('design'); if (!d) return;
  sheet(ctx, 'Paper type', { id: 'm:listClose', label: 'Close', action: 'closeDesignPaperList' });
  const items = [{ label: 'Letter Size', payload: 'letter', selected: d.paper !== 'a4' }, { label: 'A4', payload: 'a4', selected: d.paper === 'a4' }];
  listPage(app, ctx, items, { action: 'pickDesignPaper', top: 44, rowH: 60, idPrefix: 'mlist' });
  bottomPair(app, ctx, 'm:paperCancel', 'Cancel', 'closeDesignPaperList', 'design:ok', 'OK', 'designOk', { okDisabled: false });
}

// ---------------- Get Photo ----------------
function drawPhotoM(app, ctx, e) {
  sheet(ctx, 'Get Photo', { id: 'photo:cancel', label: 'Cancel', action: 'photoCancel' });
  const pending = e.pending;
  mBtn(app, ctx, 'photo:add', [12, 36, 224, 56], pending ? 'Choose Another Photo…' : 'Add Photo…', 'photoPickFile', { font: FB15, disabled: !!e.busy });
  mBtn(app, ctx, 'photo:zoom', [244, 36, 104, 56], `Zoom ${e.zoom && e.zoom !== 1 ? e.zoom + 'x' : '1x'}`, 'photoZoom', { font: FB15 });
  // current photo tile
  const tr = [358, 36, 110, 56];
  sunken(ctx, tr[0], tr[1], tr[2], tr[3], '#f4f4f4');
  if (e.thumbCanvas) { const c = e.thumbCanvas; const s = Math.min((tr[2] - 12) / c.width, (tr[3] - 12) / c.height); ctx.drawImage(c, tr[0] + (tr[2] - c.width * s) / 2, tr[1] + (tr[3] - c.height * s) / 2, c.width * s, c.height * s); }
  else drawText(ctx, 'No photo', tr[0] + tr[2] / 2, tr[1] + tr[3] / 2 + 1, { font: F13, fill: '#777', align: 'center', baseline: 'middle' });

  // preview area
  const area = [10, 98, 460, 386];
  ctx.fillStyle = '#c7c7c7'; ctx.fillRect(area[0], area[1], area[2], area[3]);
  ctx.strokeStyle = '#8f8f8f'; ctx.strokeRect(area[0] + 0.5, area[1] + 0.5, area[2] - 1, area[3] - 1);
  const aspect = app.docAspect(); let cw = area[2] - 30, ch = cw / aspect; if (ch > area[3] - 24) { ch = area[3] - 24; cw = ch * aspect; }
  const cx = Math.round(area[0] + (area[2] - cw) / 2), cy = Math.round(area[1] + (area[3] - ch) / 2);
  ctx.fillStyle = '#a9a8a6'; ctx.fillRect(cx + 5, cy + 5, cw, ch);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(cx, cy, cw, ch);
  const previewOk = !!(pending || e.photo || e.thumbCanvas);
  if (previewOk) {
    const cv = e.thumbCanvas ? app.photoPreviewCanvas : app.previewCanvas(`mphoto|${app.renderEpoch}`, () => app.renderPhotoPreview(e));
    if (cv) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(cv, cx, cy, cw, ch); }
  }
  ctx.strokeStyle = '#8c8b88'; ctx.strokeRect(cx - 0.5, cy - 0.5, cw + 1, ch + 1);

  // status line (one line only, never under the sliders)
  if (e.busy) drawText(ctx, 'Opening photo…', MW / 2, 506, { font: F15, fill: '#1d4f9a', align: 'center', baseline: 'middle' });
  else if (e.error) drawText(ctx, ellipsize(ctx, e.error, 450), MW / 2, 506, { font: F14, fill: '#b00000', align: 'center', baseline: 'middle' });
  else if (pending) drawText(ctx, ellipsize(ctx, 'Selected: ' + e.pending.name, 450), MW / 2, 506, { font: F14, fill: '#222', align: 'center', baseline: 'middle' });
  else drawText(ctx, 'Tap “Add Photo…” to choose a photo from this device. It never leaves your phone.', MW / 2, 506, { font: F14, fill: '#333', align: 'center', baseline: 'middle', maxWidth: 452 });

  // classic trackbars: Brightness / Contrast
  const b = e.brightness ?? 0, c = e.contrast ?? 0;
  mSlider(app, ctx, { id: 'photo:bright', label: 'Brightness', x: 14, y: 532, w: 452, h: 54, value: (b + 100) / 200, action: 'slider', payload: 'photo:bright', min: -100, max: 100, valueText: String(b) });
  mSlider(app, ctx, { id: 'photo:contrast', label: 'Contrast', x: 14, y: 594, w: 452, h: 54, value: (c + 100) / 200, action: 'slider', payload: 'photo:contrast', min: -100, max: 100, valueText: String(c) });
  drawText(ctx, 'Brightness and contrast are previewed on the card; Zoom cycles 1×, 1.5×, 2× and 3×.', MW / 2, 668, { font: F13, fill: '#555', align: 'center', baseline: 'middle', maxWidth: 452 });

  bottomPair(app, ctx, 'photo:cancel', 'Cancel', 'photoCancel', 'photo:ok', pending ? 'Use Photo' : 'OK', 'photoOk', { okDisabled: !pending });
}

// ---------------- Write Message ----------------
function drawMessageM(app, ctx, e) {
  sheet(ctx, 'Write Message', { id: 'msg:cancel', label: 'Cancel', action: 'messageCancel' });
  // row 1: font combo, size combo, colour button
  combo(app, ctx, 'msg:font', [12, 36, 254, 50], e.font, 'msgFontList', { label: 'Font' });
  combo(app, ctx, 'msg:size', [274, 36, 104, 50], String(e.sizePt), 'msgSizeList', { label: 'Font size' });
  mBtn(app, ctx, 'msg:color', [386, 36, 82, 50], '', 'msgColorPalette', { swatch: e.color, label: 'Text color' });
  // row 2: B / I / align left-center-right
  const formats = [['msg:bold', 'bold', 'msgBold', !!e.bold], ['msg:italic', 'italic', 'msgItalic', !!e.italic],
    ...['left', 'center', 'right'].map((a) => ['msg:align-' + a, a, 'msgAlign', e.align === a, a])];
  formats.forEach(([id, kind, action, on, payload], i) => {
    formatBtn(app, ctx, id, [12 + i * 92, 94, 88, 52], kind, action, on, payload);
  });
  // text area (DOM textarea is mounted on top by the app)
  const tr = [12, 154, 456, 248];
  sunken(ctx, tr[0], tr[1], tr[2], tr[3], '#ffffff');
  if (app.top() === e) app.textInputs.push({
    key: 'message:text', rect: [tr[0] + 8, tr[1] + 8, tr[2] - 16, tr[3] - 16], value: e.text, multiline: true, className: 'gc-input message',
    fontFamily: `"${e.font}", Arial, sans-serif`, fontSize: '22px', fontWeight: e.bold ? 'bold' : 'normal', fontStyle: e.italic ? 'italic' : 'normal', color: e.color, lineHeight: '1.3',
  });
  // shadow checkbox row
  groupBox(ctx, 12, 414, 456, 52, '#f1f0ed');
  drawCheckbox(ctx, 24, 429, 22, !!e.shadow.enabled, buttonState(app, 'msg:shadowCheck', false));
  drawText(ctx, 'Shadow', 56, 441, { font: F16, fill: '#111', baseline: 'middle' });
  addRegion(app, { id: 'msg:shadowCheck', label: 'Shadow', rect: [12, 414, 180, 52], action: 'msgToggleShadow' });
  // blur / opacity trackbars
  mSlider(app, ctx, { id: 'msg:blur', label: 'Blur', x: 14, y: 474, w: 452, h: 54, value: e.shadow.blur, action: 'msgSlider', payload: 'blur', float: true, valueText: Math.round((e.shadow.blur || 0) * 100) + '%' });
  mSlider(app, ctx, { id: 'msg:opacity', label: 'Opacity', x: 14, y: 536, w: 452, h: 54, value: e.shadow.opacity, action: 'msgSlider', payload: 'opacity', float: true, valueText: Math.round((e.shadow.opacity || 0) * 100) + '%' });
  bottomPair(app, ctx, 'msg:cancel', 'Cancel', 'messageCancel', 'msg:ok', 'OK', 'messageOk');
}

function drawMsgPopupM(app, ctx, entry) {
  const toolbar = entry.type === 'tbPopup';
  const m = toolbar ? (app.tbTarget().obj || app.textDefaults) : app.findStack('message'); if (!m) return;
  const close = toolbar ? 'tbpopup:close' : 'msgpopup:catcher';
  const closeAction = toolbar ? 'closeTop' : 'closeMsgPopup';
  sheet(ctx, entry.kind === 'font' ? 'Font' : entry.kind === 'size' ? 'Font size' : 'Text colour', { id: close, label: 'Close', action: closeAction });
  if (entry.kind === 'font') {
    const fonts = app.fontList || ['Arial', 'Georgia', 'Times New Roman', 'Verdana'];
    const top = 40, rowH = 48;
    sunken(ctx, 10, top - 4, MW - 20, Math.min(fonts.length, 15) * rowH + 8, '#ffffff');
    fonts.forEach((f, i) => {
      const ry = top + i * rowH;
      if (m.font === f) { ctx.fillStyle = '#316ac5'; ctx.fillRect(13, ry, MW - 26, rowH - 2); }
      drawText(ctx, f, 26, ry + rowH / 2, { font: `18px "${f}", Arial, sans-serif`, fill: m.font === f ? '#ffffff' : '#111', baseline: 'middle' });
      addRegion(app, { id: `${toolbar ? 'tbfont' : 'mfont'}:${i}`, label: f, rect: [12, ry, MW - 24, rowH - 2], action: toolbar ? 'tbPickFont' : 'msgPickFont', payload: f });
    });
  } else if (entry.kind === 'size') {
    const sizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 42, 48, 60, 72];
    const cols = 4, cw = (MW - 24 - 3 * 8) / 4, ch = 56;
    sizes.forEach((s, i) => {
      const cx = Math.round(12 + (i % cols) * (cw + 8)), cy = 40 + Math.floor(i / cols) * (ch + 8);
      const on = (toolbar ? Math.round((m.size || DEFAULT_TEXT.size) * 5.5 * 72) : m.sizePt) === s;
      mBtn(app, ctx, `${toolbar ? 'tbsize' : 'msize'}:${i}`, [cx, cy, cw, ch], String(s), toolbar ? 'tbPickSize' : 'msgPickSize', { toggle: on, payload: s, font: `bold ${Math.min(24, 13 + s / 5)}px ${FM}` });
    });
  } else {
    const PAL = ['#000000', '#404040', '#808080', '#c0c0c0', '#ffffff', '#7f0000', '#ff0000', '#ff8000', '#ffff00', '#80ff00', '#008000', '#00ff80', '#00ffff', '#0080ff', '#0000ff', '#8000ff'];
    const cols = 4, sw = (MW - 24 - 3 * 10) / 4, sh = 64;
    PAL.forEach((c, i) => {
      const cx = Math.round(12 + (i % cols) * (sw + 10)), cy = 40 + Math.floor(i / cols) * (sh + 10);
      ctx.fillStyle = c; ctx.fillRect(cx, cy, sw, sh);
      const sel = c.toLowerCase() === String(m.color).toLowerCase();
      ctx.strokeStyle = sel ? '#ff00ff' : '#333'; ctx.lineWidth = sel ? 4 : 1; ctx.strokeRect(cx - (sel ? 2 : 0.5), cy - (sel ? 2 : 0.5), sw + (sel ? 4 : 1), sh + (sel ? 4 : 1)); ctx.lineWidth = 1;
      addRegion(app, { id: `${toolbar ? 'tbcol' : 'mcol'}:${i}`, label: c, rect: [cx - 2, cy - 2, sw + 4, sh + 4], action: toolbar ? 'tbPickColor' : 'msgPickColor', payload: c });
    });
  }
  const cancelId = toolbar ? 'tbpopup:cancel' : 'msgpopup:cancel';
  sheetBtn(ctx, [136, 818, 208, 58], 'Cancel', buttonState(app, cancelId, false));
  addRegion(app, { id: cancelId, label: 'Cancel', rect: [136, 818, 208, 58], action: closeAction });
}

// ---------------- Clip Art ----------------
function drawClipartM(app, ctx, e) {
  sheet(ctx, 'Clip Art', { id: 'clip:cancel', label: 'Cancel', action: 'clipartCancel' });
  const cats = app.assets.clipCategories || [];
  const cat = cats.find((c) => c.id === e.category) || cats[0];
  const all = app.assets.clipsByCategory.get(cat ? cat.id : '') || [];
  const cols = 4, rows = 4;
  const maxScroll = Math.max(0, Math.ceil(all.length / cols) - rows);
  const scroll = Math.max(0, Math.min(maxScroll, e.scroll || 0));
  // row 1: ORIGINAL-style album combo + square arrow buttons
  combo(app, ctx, 'clip:category', [12, 38, 300, 52], cat ? cat.name : 'Album', 'clipartAlbumList', { label: 'Clip art album' });
  arrowBtn(app, ctx, 'clip:sbUp', [334, 38, 54, 52], 'up', 'clipartScroll', -1, scroll <= 0, 'Scroll clips up');
  arrowBtn(app, ctx, 'clip:sbDown', [398, 38, 54, 52], 'down', 'clipartScroll', 1, scroll >= maxScroll, 'Scroll clips down');
  // grid 4 x 4
  const gy0 = 98, gap = 8, tw = (MW - 24 - 3 * gap) / 4, th = 90;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const idx = (scroll + r) * cols + c; const tx = Math.round(12 + c * (tw + gap)), ty = gy0 + r * (th + gap);
    ctx.fillStyle = '#5b5b5b'; ctx.fillRect(tx - 1, ty - 1, tw + 2, th + 2);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(tx, ty, tw, th);
    ctx.strokeStyle = '#d5d3cf'; ctx.strokeRect(tx + 2.5, ty + 2.5, tw - 5, th - 5);
    if (idx >= all.length) continue;
    const clip = all[idx];
    const tb = app.clipThumb(clip);
    if (tb) { const m = 8; const s = Math.min((tw - 2 * m) / bmpW(tb), (th - 2 * m) / bmpH(tb)); const dw = bmpW(tb) * s, dh = bmpH(tb) * s; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(tb, tx + (tw - dw) / 2, ty + (th - dh) / 2, dw, dh); }
    if (e.selected === clip.id) { ctx.strokeStyle = '#b02fe0'; ctx.lineWidth = 3; ctx.strokeRect(tx - 1.5, ty - 1.5, tw + 3, th + 3); ctx.lineWidth = 1; }
    addRegion(app, { id: `clip:${idx}`, label: clip.name, rect: [tx, ty, tw, th], action: 'clipartSelect', payload: clip.id, dblclick: 'clipartStage' });
  }
  // staging tray (group box): header row with label + arrows, then 5 slots
  const trayY = 500, trayH = 170;
  groupBox(ctx, 10, trayY, MW - 20, trayH, '#e4e4ec');
  drawText(ctx, 'Staging', 24, trayY + 26, { font: FB15, fill: '#222', baseline: 'middle' });
  drawText(ctx, '▼ Add selected  ·  ▲ Remove staged', 24, trayY + 44, { font: F13, fill: '#444', baseline: 'middle' });
  const canStage = !!e.selected, canUnstage = !!(e.staged && e.staged.length && e.selectedSlot != null);
  arrowBtn(app, ctx, 'clip:stageDown', [354, trayY + 8, 54, 52], 'down', 'clipartStage', null, !canStage, 'Add selected clip art to the staging tray');
  arrowBtn(app, ctx, 'clip:stageUp', [412, trayY + 8, 54, 52], 'up', 'clipartUnstage', null, !canUnstage, 'Remove selected clip art from the staging tray');
  const S = { x: 19, y: trayY + 70, w: 82, h: 88, pitch: 90 };
  for (let i = 0; i < 5; i++) {
    const sx = S.x + i * S.pitch, sy = S.y;
    ctx.fillStyle = '#7f7f8c'; ctx.fillRect(sx - 1, sy - 1, S.w + 2, S.h + 2);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(sx, sy, S.w, S.h);
    const cid = e.staged && e.staged[i];
    if (cid) {
      const meta = app.assets.clips.get(cid); const tb = meta ? app.clipThumb(meta) : null;
      if (tb) { const m = 6; const s = Math.min((S.w - 2 * m) / bmpW(tb), (S.h - 2 * m) / bmpH(tb)); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(tb, sx + (S.w - bmpW(tb) * s) / 2, sy + (S.h - bmpH(tb) * s) / 2, bmpW(tb) * s, bmpH(tb) * s); }
      addRegion(app, { id: `slot:${i}`, label: `Staged clip art ${i + 1}`, rect: [sx, sy, S.w, S.h], action: 'clipartSlotClick', payload: i });
      if (e.selectedSlot === i) { ctx.strokeStyle = '#b02fe0'; ctx.lineWidth = 3; ctx.strokeRect(sx - 1.5, sy - 1.5, S.w + 3, S.h + 3); ctx.lineWidth = 1; }
    } else addRegion(app, { id: `slot:${i}`, label: `Empty staging slot ${i + 1}`, rect: [sx, sy, S.w, S.h], disabled: true, action: 'disabledControl' });
  }
  bottomPair(app, ctx, 'clip:cancel', 'Cancel', 'clipartCancel', 'clip:ok', 'OK', 'clipartOk', { okDisabled: !(e.staged && e.staged.length) });
}

function drawClipartAlbumListM(app, ctx, e) {
  const c = app.findStack('clipart'); if (!c) return;
  const cats = app.assets.clipCategories || [];
  sheet(ctx, 'Clip art album', { id: 'm:listClose', label: 'Close', action: 'closeClipAlbumList' });
  listPage(app, ctx, cats.map((x) => ({ label: x.name, payload: x.id, selected: x.id === c.category })), { action: 'clipartPickAlbum', top: 44, rowH: 56, idPrefix: 'mlist' });
}

// ---------------- Greetings ----------------
function drawGreetingsM(app, ctx, e) {
  sheet(ctx, 'Greetings', { id: 'greet:cancel', label: 'Cancel', action: 'greetingsCancel' });
  const albums = app.assets.greetingAlbums || [];
  const album = albums.find((a) => a.id === e.album) || albums[1] || albums[0];
  const all = album ? (app.assets.greetingsByAlbum.get(album.id) || []) : [];
  const cols = 2, rows = 3;
  const maxScroll = Math.max(0, Math.ceil(all.length / cols) - rows);
  const scroll = Math.max(0, Math.min(maxScroll, e.scroll || 0));
  combo(app, ctx, 'greet:album', [12, 38, 300, 52], album ? album.name : 'Album', 'greetingsAlbumList', { label: 'Greeting album' });
  arrowBtn(app, ctx, 'greet:sbUp', [334, 38, 54, 52], 'up', 'greetingsScroll', -1, scroll <= 0, 'Scroll greetings up');
  arrowBtn(app, ctx, 'greet:sbDown', [398, 38, 54, 52], 'down', 'greetingsScroll', 1, scroll >= maxScroll, 'Scroll greetings down');
  const gy0 = 98, gap = 8, tw = (MW - 24 - gap) / 2, th = 128;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const idx = (scroll + r) * cols + c; const tx = Math.round(12 + c * (tw + gap)), ty = gy0 + r * (th + gap);
    ctx.fillStyle = '#5b5b5b'; ctx.fillRect(tx - 1, ty - 1, tw + 2, th + 2);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(tx, ty, tw, th);
    ctx.strokeStyle = '#d9d7d3'; ctx.strokeRect(tx + 2.5, ty + 2.5, tw - 5, th - 5);
    if (idx >= all.length) continue;
    const g = all[idx]; const tb = app.greetingThumb(g);
    if (tb) { const m = 8; const s = Math.min((tw - 2 * m) / bmpW(tb), (th - 2 * m) / bmpH(tb)); const dw = bmpW(tb) * s, dh = bmpH(tb) * s; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(tb, tx + (tw - dw) / 2, ty + (th - dh) / 2, dw, dh); }
    if (e.selected === g.id) { ctx.strokeStyle = '#b02fe0'; ctx.lineWidth = 3; ctx.strokeRect(tx - 1.5, ty - 1.5, tw + 3, th + 3); ctx.lineWidth = 1; }
    addRegion(app, { id: `greet:${idx}`, label: 'Greeting ' + g.name, rect: [tx, ty, tw, th], action: 'greetingSelect', payload: g.id, dblclick: 'greetingsOk' });
  }
  drawText(ctx, all.length ? `${Math.min(all.length, scroll * cols + 1)}–${Math.min(all.length, (scroll + rows) * cols)} of ${all.length}` : 'No greetings', MW / 2, 604, { font: F15, fill: '#111', align: 'center', baseline: 'middle' });
  bottomPair(app, ctx, 'greet:cancel', 'Cancel', 'greetingsCancel', 'greet:ok', 'OK', 'greetingsOk', { okDisabled: !e.selected });
}

function drawGreetingsAlbumListM(app, ctx, e) {
  const g = app.findStack('greetings'); if (!g) return;
  const albums = app.assets.greetingAlbums || [];
  sheet(ctx, 'Greeting album', { id: 'm:listClose', label: 'Close', action: 'closeGreetAlbumList' });
  listPage(app, ctx, albums.map((x) => ({ label: x.name, payload: x.id, selected: x.id === g.album })), { action: 'greetingsPickAlbum', top: 44, rowH: 56, idPrefix: 'mlist' });
}

// ---------------- Print ----------------
function drawPrintM(app, ctx, e) {
  sheet(ctx, 'Print Card', { id: 'print:done', label: 'Done', action: 'printDone' });
  const sel = e.pageSelection || 'both';
  const opts = [['front', 'Front (1/2 Fold)'], ['inside', 'Inside (1/2 Fold)'], ['both', 'Front + Inside sheet'], ['quarter', '1/4 Fold (bi-fold)']];
  const bw = (MW - 24 - 8) / 2;
  opts.forEach(([val, label], i) => {
    const r = [Math.round(12 + (i % 2) * (bw + 8)), 36 + Math.floor(i / 2) * 52, bw, 52];
    const on = sel === val, cx = r[0] + 14, cy = r[1] + 26;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#55536a'; ctx.lineWidth = 1.5; ctx.stroke();
    if (on) { ctx.fillStyle = '#315bad'; ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill(); }
    drawText(ctx, label, r[0] + 30, cy + 1, { font: F15, fill: '#111', baseline: 'middle' });
    addRegion(app, { id: 'print:opt:' + val, label, rect: r, action: 'printSetPage', payload: val });
  });
  // preview area
  const area = [10, 148, 460, 388];
  ctx.fillStyle = '#c7c7c7'; ctx.fillRect(area[0], area[1], area[2], area[3]);
  ctx.strokeStyle = '#8f8f8f'; ctx.strokeRect(area[0] + 0.5, area[1] + 0.5, area[2] - 1, area[3] - 1);
  const front = app.exportPreviews.front, inside = app.exportPreviews.inside, frontQ = app.exportPreviews.frontQ, insideQ = app.exportPreviews.insideQ;
  const drawPage = (bmp, x, y, w, h) => { if (bmp) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, x, y, w, h); } };
  const drawSheet = (sw, sh, fn) => {
    const sx = Math.round(area[0] + (area[2] - sw) / 2), sy = Math.round(area[1] + (area[3] - sh) / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(sx + 4, sy + 4, sw, sh);
    ctx.fillStyle = '#fff'; ctx.fillRect(sx, sy, sw, sh);
    fn(sx, sy, sw, sh);
    ctx.strokeStyle = '#8c8b88'; ctx.strokeRect(sx - 0.5, sy - 0.5, sw + 1, sh + 1);
  };
  if (sel === 'quarter') {
    const paperAspect = app.doc.paper === 'a4' ? 210 / 297 : 8.5 / 11;
    const sh = 360, sw = Math.round(sh * paperAspect);
    drawSheet(sw, sh, (sx, sy) => {
      const qw = sw / 2, qh = sh / 2;
      drawPage(frontQ || front, sx, sy + qh, qw, qh);
      drawPage(insideQ || inside, sx + qw, sy + qh, qw, qh);
      ctx.save(); ctx.setLineDash([6, 4]); ctx.strokeStyle = '#8f8db0'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(sx, sy + qh + 0.5); ctx.lineTo(sx + sw, sy + qh + 0.5); ctx.moveTo(sx + qw + 0.5, sy); ctx.lineTo(sx + qw + 0.5, sy + sh); ctx.stroke(); ctx.restore();
      drawText(ctx, 'FRONT COVER', sx + qw / 2, sy + qh - 12, { font: 'bold 11px ' + FM, fill: '#5f5f76', align: 'center', baseline: 'middle' });
      drawText(ctx, 'INSIDE', sx + qw * 1.5, sy + qh - 12, { font: 'bold 11px ' + FM, fill: '#5f5f76', align: 'center', baseline: 'middle' });
      drawText(ctx, 'fold behind ↑', sx + qw / 2, sy + 16, { font: '10px ' + FM, fill: '#9d9bb0', align: 'center', baseline: 'middle' });
      drawText(ctx, '1/4 fold', sx + qw * 1.5, sy + 16, { font: '10px ' + FM, fill: '#9d9bb0', align: 'center', baseline: 'middle' });
    });
  } else if (sel === 'front' || sel === 'inside') {
    const sh = 354, sw = Math.round(sh * (app.doc.paper === 'a4' ? 210 / 297 : 8.5 / 11));
    drawSheet(sw, sh, (sx, sy, w, h) => {
      const bmp = sel === 'front' ? front : inside, aspect = bmp ? bmpW(bmp) / bmpH(bmp) : app.docAspect();
      const dw = Math.min(w, h * aspect), dh = dw / aspect;
      drawPage(bmp, sx + (w - dw) / 2, sy + (h - dh) / 2, dw, dh);
    });
  } else {
    const pa = app.doc.paper === 'a4' ? 297 / 210 : 11 / 8.5;
    const sw = 372, sh = Math.round(sw / pa);
    drawSheet(sw, sh, (sx, sy, w, h) => {
      const drawHalf = (bmp, x, rotate = false) => {
        const half = w / 2, aspect = bmp ? bmpW(bmp) / bmpH(bmp) : app.docAspect();
        const dw = Math.min(half, h * aspect), dh = dw / aspect;
        ctx.save();
        if (rotate) { ctx.translate(x + half / 2, sy + h / 2); ctx.rotate(Math.PI); ctx.translate(-x - half / 2, -sy - h / 2); }
        drawPage(bmp, x + (half - dw) / 2, sy + (h - dh) / 2, dw, dh);
        ctx.restore();
      };
      drawHalf(front, sx); drawHalf(inside, sx + w / 2, true);
      ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = '#9a98b8'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sx + w / 2 + 0.5, sy); ctx.lineTo(sx + w / 2 + 0.5, sy + h); ctx.stroke(); ctx.restore();
    });
  }
  const hints = {
    both: 'Front (left half) + Inside (right half) on one landscape sheet. Print double-sided, flip on short edge.',
    front: 'Front side of the folded card.',
    inside: 'Inside of the folded card.',
    quarter: 'Front cover + Inside on one portrait sheet (bottom row). Fold the top half behind, then the right half behind.',
  };
  wrapLines(ctx, hints[sel] || '', area[2] - 16, F14).forEach((l, i) => drawText(ctx, l, MW / 2, 552 + i * 18, { font: F14, fill: '#222', align: 'center', baseline: 'middle' }));
  if (e.busy) drawText(ctx, e.busyMsg || 'Preparing print output…', MW / 2, 636, { font: FB15, fill: '#1d4f9a', align: 'center', baseline: 'middle' });
  // buttons: Print… (primary sheet button), Save PNG (classic), Done (sheet), Paper selector (classic)
  mBtn(app, ctx, 'print:print', [16, 652, 448, 54], 'Print…  (or Save as PDF)', 'printPrint', { sheet: true, font: F16 });
  mBtn(app, ctx, 'print:png', [16, 714, 216, 46], 'Save PNG', 'printSavePng', { font: F15 });
  mBtn(app, ctx, 'print:done', [248, 714, 216, 46], 'Done', 'printDone', { sheet: true, font: F15 });
  combo(app, ctx, 'print:paper', [16, 762, 448, 48], 'Paper: ' + (PAPERS[app.doc.paper] || PAPERS.letter).name, 'printTogglePaper', { label: 'Paper type' });
}

function drawPrintPaperListM(app, ctx) {
  sheet(ctx, 'Paper type', { id: 'm:listClose', label: 'Close', action: 'closePrintPaperList' });
  const items = [{ label: 'Letter Size', payload: 'letter', selected: app.doc.paper !== 'a4' }, { label: 'A4', payload: 'a4', selected: app.doc.paper === 'a4' }];
  listPage(app, ctx, items, { action: 'printPickPaper', top: 44, rowH: 60, idPrefix: 'mlist' });
}

// ---------------- Options ----------------
function drawOptionsM(app, ctx, e) {
  sheet(ctx, 'Options', { id: 'opt:cancel', label: 'Cancel', action: 'optionsCancel' });
  let y = 46;
  drawText(ctx, 'Mail Options:', 20, y, { font: FB15, fill: '#111', baseline: 'middle' }); y += 14;
  for (const [val, label] of [['aol', 'AOL Email'], ['mapi', 'Other MAPI Compliant Email']]) {
    const r = [16, y, MW - 32, 46];
    groupBox(ctx, r[0], r[1], r[2], r[3], e.mail === val ? '#eef2fb' : '#f2f1ee');
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(42, y + 23, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#444'; ctx.lineWidth = 1.5; ctx.stroke();
    if (e.mail === val) { ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(42, y + 23, 5, 0, Math.PI * 2); ctx.fill(); }
    drawText(ctx, label, 64, y + 24, { font: F15, fill: '#111', baseline: 'middle' });
    addRegion(app, { id: val === 'aol' ? 'opt:aol' : 'opt:mapi', label, rect: r, action: 'optionsMail', payload: val });
    y += 54;
  }
  y += 14;
  drawText(ctx, 'Image Source:', 20, y, { font: F15, fill: '#111', baseline: 'middle' });
  combo(app, ctx, 'opt:imageSource', [140, y - 18, 250, 36], 'No capture device', null, { disabled: true, label: 'Image Source (no capture devices in browser)' });
  addRegion(app, { id: 'opt:imageSource', label: 'Image Source (no capture devices in browser)', rect: [140, y - 18, 250, 36], disabled: true, action: 'disabledControl' });
  y += 36;
  drawText(ctx, 'Interface layout', 20, y, { font: FB15, fill: '#111', baseline: 'middle' }); y += 12;
  const cur = e.layout || app.cfg.id;
  for (const [val, title, desc] of [['mobile', 'Mobile friendly', 'Large preview, tools in horizontal rows under it'], ['original', 'Original 800×600', 'Classic desktop layout with side menus'], ['experimental', 'Custom demo (960×640)', 'Enlarged workspace + Export PNG button']]) {
    const on = cur === val;
    const r = [16, y, MW - 32, 60];
    groupBox(ctx, r[0], r[1], r[2], r[3], on ? '#eef2fb' : '#f2f1ee');
    drawCheckbox(ctx, 28, y + 19, 22, on, buttonState(app, 'opt:layout:' + val, false));
    drawText(ctx, title, 60, y + 21, { font: FB15, fill: '#111', baseline: 'middle' });
    drawText(ctx, desc, 60, y + 42, { font: F13, fill: '#444', baseline: 'middle' });
    addRegion(app, { id: 'opt:layout:' + val, label: 'Layout: ' + title, rect: r, action: 'optionsSetLayout', payload: val });
    y += 68;
  }
  bottomPair(app, ctx, 'opt:cancel', 'Cancel', 'optionsCancel', 'opt:ok', 'OK', 'optionsOk');
}

// ---------------- Save As / Open / Send / Help / Confirm / Msgbox ----------------
function drawSaveAsM(app, ctx, e) {
  sheet(ctx, 'Save As', { id: 'saveas:cancel', label: 'Cancel', action: 'saveasCancel' });
  drawText(ctx, 'Save your greeting card project to this device.', 16, 56, { font: F15, fill: '#111', baseline: 'middle' });
  drawText(ctx, 'File name:', 16, 86, { font: F15, fill: '#111', baseline: 'middle' });
  const nr = [16, 98, 448, 54];
  sunken(ctx, nr[0], nr[1], nr[2], nr[3], '#ffffff');
  if (app.top() === e) app.textInputs.push({ key: 'saveas:name', rect: [nr[0] + 8, nr[1] + 8, nr[2] - 16, nr[3] - 16], value: e.name, multiline: false, className: 'gc-input', fontSize: '22px', selectAll: e.focusName !== false });
  drawText(ctx, ellipsize(ctx, 'Saved as “' + (e.name || 'name') + '.gcf” — a self-contained Greeting Card Creator project file (JSON v1).', 448), 16, 178, { font: F13, fill: '#333', baseline: 'middle' });
  groupBox(ctx, 16, 196, MW - 32, 50, '#f2f1ee');
  drawCheckbox(ctx, 28, 210, 22, e.drafts !== false);
  drawText(ctx, 'Also keep a copy in browser drafts', 60, 222, { font: F15, fill: '#111', baseline: 'middle' });
  addRegion(app, { id: 'saveas:drafts', label: 'Also keep a copy in browser drafts', rect: [16, 196, MW - 32, 50], action: 'saveasToggleDrafts' });
  drawText(ctx, 'The file downloads to this device. Nothing is uploaded.', 16, 268, { font: F13, fill: '#444', baseline: 'middle' });
  if (e.error) drawText(ctx, e.error, 16, 708, { font: FB14, fill: '#b00000', baseline: 'middle', maxWidth: 448 });
  bottomWin(app, ctx, 'saveas:cancel', 'Cancel', 'saveasCancel', 'saveas:ok', 'Save', 'saveasOk');
}

function drawOpenM(app, ctx, e) {
  sheet(ctx, 'Open Project', { id: 'open:cancel', label: 'Cancel', action: 'openCancel' });
  const drafts = e.drafts || [];
  drawText(ctx, 'Browser drafts', 16, 46, { font: FB15, fill: '#111', baseline: 'middle' });
  const top = 58, rowH = 58, bottomY = 706;
  const visible = Math.max(1, Math.floor((bottomY - top) / rowH));
  const sc = Math.max(0, Math.min(Math.max(0, drafts.length - visible), e.scroll || 0));
  sunken(ctx, 12, top - 4, MW - 24, Math.max(1, Math.min(visible, Math.max(1, drafts.length))) * rowH + 8, '#ffffff');
  if (!drafts.length) {
    drawText(ctx, e.loading ? 'Loading…' : 'No browser drafts yet.', MW / 2, top + 28, { font: F15, fill: '#444', align: 'center', baseline: 'middle' });
    drawText(ctx, 'Use “Open File…” below to open a .gcf project from this device.', MW / 2, top + 54, { font: F13, fill: '#444', align: 'center', baseline: 'middle', maxWidth: 430 });
  }
  for (let i = 0; i < Math.min(visible, drafts.length - sc); i++) {
    const it = drafts[sc + i]; const idx = sc + i; const ry = top + i * rowH;
    const sel = it.id === e.selected;
    if (sel) { ctx.fillStyle = '#316ac5'; ctx.fillRect(15, ry + 1, MW - 30, rowH - 2); }
    drawText(ctx, ellipsize(ctx, it.name + '.gcf', MW - 64), 26, ry + 20, { font: F15, fill: sel ? '#ffffff' : '#111', baseline: 'middle' });
    const sub = `${(it.updatedAt || '').replace('T', ' ').slice(0, 16)}  ·  ${(PAPERS[it.paper] || PAPERS.letter).name}  ·  ${Math.max(1, Math.round((it.size || 0) / 1024))} KB`;
    drawText(ctx, sub, 26, ry + 40, { font: F12, fill: sel ? '#dbe6ff' : '#555', baseline: 'middle' });
    addRegion(app, { id: `open:row:${idx}`, label: `Open ${it.name}`, rect: [14, ry + 1, MW - 28, rowH - 2], action: 'openSelectDraft', payload: it.id, dblclick: 'openDraft' });
  }
  if (drafts.length > visible) {
    arrowBtn(app, ctx, 'open:up', [16, bottomY - 42, 48, 40], 'up', 'mOpenPage', -1, sc <= 0, 'Previous drafts');
    arrowBtn(app, ctx, 'open:down', [MW - 64, bottomY - 42, 48, 40], 'down', 'mOpenPage', 1, sc + visible >= drafts.length, 'Next drafts');
  }
  if (e.error) drawText(ctx, e.error, 16, 726, { font: FB14, fill: '#b00000', baseline: 'middle', maxWidth: 448 });
  mBtn(app, ctx, 'open:file', [16, 746, 448, 48], 'Open File… (choose a .gcf on this device)', 'openChooseFile', { font: F15 });
  bottomWin(app, ctx, 'open:cancel', 'Cancel', 'openCancel', 'open:open', 'Open', 'openDraft', { okDisabled: !e.selected });
}

function drawSendM(app, ctx, e) {
  sheet(ctx, 'Send', { id: 'send:close', label: 'Close', action: 'closeTop' });
  const lines = [
    'Email sending is not available in the browser build.',
    '',
    'The original program compiled the card and handed it to a desktop e-mail program (MAPI / AOL). Browsers cannot open that kind of mail session, and this app never sends anything by itself.',
    '',
    'You can export the card as a PNG image and attach it to an email yourself.',
  ];
  let y = 52;
  for (const para of lines) {
    if (!para) { y += 10; continue; }
    for (const l of wrapLines(ctx, para, MW - 36, y < 60 ? FB15 : F15)) { drawText(ctx, l, 18, y, { font: y < 60 ? FB15 : F15, fill: '#111', baseline: 'middle' }); y += 21; }
    y += 6;
  }
  mBtn(app, ctx, 'send:png', [16, 330, 448, 52], 'Save PNG of the front…', 'sendSavePng', { sheet: true, font: F16 });
  mBtn(app, ctx, 'send:close2', [16, 394, 448, 46], 'Close', 'closeTop', { font: F15 });
}

function drawHelpM(app, ctx, e) {
  sheet(ctx, 'Greeting Card Creator — Help', { id: 'help:close', label: 'Close', action: 'closeTop' });
  const lines = [
    ['Greeting Card Creator - browser-native edition', FB15],
    ['', F14],
    ['Select Design — choose a design, category, orientation and paper size. Select it, then tap OK.', F14],
    ['Get Photo — pick a local photo (it stays on your device). Adjust brightness, contrast and zoom, then tap Use Photo. Photos become objects you can drag, resize with the corner handles and rotate with the round knob (or pinch with two fingers).', F14],
    ['Add Title — write text with font, size, style, alignment, colour and shadow.', F14],
    ['Import Clip Art — highlight a clip, tap ▼ Stage, then OK.', F14],
    ['Show Inside — edit the inside: greeting, inside text and clip art, with the format toolbar at the top.', F14],
    ['Print Preview — choose Front, Inside, Front + Inside on one sheet, or 1/4 Fold (bi-fold), then Print… or Save PNG.', F14],
    ['New / Open / Save As — projects download as self-contained .gcf files and are kept in browser drafts.', F14],
    ['Two-finger pinch zooms and rotates the selected photo, clip art or title in one undo step.', F14],
    ['Everything runs locally in the browser. Nothing is uploaded.', F14],
  ];
  let y = 50;
  for (const [text, font] of lines) {
    if (!text) { y += 8; continue; }
    for (const l of wrapLines(ctx, text, MW - 36, font)) { drawText(ctx, l, 18, y, { font, fill: font === FB15 ? '#1d3f8f' : '#111', baseline: 'middle' }); y += 20; }
    y += 4;
  }
  sheetBtn(ctx, [136, 818, 208, 58], 'OK', buttonState(app, 'help:ok', false), { font: F16 });
  addRegion(app, { id: 'help:ok', label: 'OK', rect: [136, 818, 208, 58], action: 'closeTop' });
}

function drawConfirmM(app, ctx, e) {
  ctx.fillStyle = '#e8e8e8'; ctx.fillRect(0, 0, MW, MH);
  // dialog window with original title bar (no close button, like a modal task dialog)
  drawOriginalTitleBar(ctx, app, e.title || 'Greeting Card Creator');
  groupBox(ctx, 14, 60, MW - 28, 250, '#f2f1ee');
  if (e.icon !== 'none') {
    ctx.fillStyle = '#f2c21a'; ctx.beginPath(); ctx.moveTo(52, 80); ctx.lineTo(78, 124); ctx.lineTo(26, 124); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8f6400'; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
    drawText(ctx, '!', 52, 108, { font: 'bold 20px Georgia, serif', fill: '#111', align: 'center', baseline: 'middle' });
  }
  let y = 100;
  const lines = wrapLines(ctx, e.message || 'The current project has been modified. Do you want to save it?', MW - 130, F15);
  lines.slice(0, 8).forEach((l) => { drawText(ctx, l, 98, y, { font: F15, fill: '#111', baseline: 'middle' }); y += 22; });
  const labels = e.buttons || ['Yes', 'No', 'Cancel'];
  const n = labels.length, gap = 8, bw = (MW - 32 - (n - 1) * gap) / n;
  labels.forEach((lab, i) => {
    const r = [Math.round(16 + i * (bw + gap)), 340, Math.round(bw), 54];
    mBtn(app, ctx, 'confirm:' + lab, r, lab, 'confirmChoice', { payload: lab, font: F16 });
  });
}

function drawMsgBoxM(app, ctx, e) {
  ctx.fillStyle = '#e8e8e8'; ctx.fillRect(0, 0, MW, MH);
  drawOriginalTitleBar(ctx, app, e.title || 'Greeting Card Creator');
  const d = [14, 64, MW - 28, 420];
  groupBox(ctx, d[0], d[1], d[2], d[3], '#f2f1ee');
  let y = d[1] + 40;
  if (e.icon && e.icon !== 'none') {
    ctx.fillStyle = e.icon === 'error' ? '#ffb0a8' : '#b8d4ff'; ctx.beginPath(); ctx.arc(d[0] + 40, d[1] + 46, 20, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = e.icon === 'error' ? '#a33' : '#3a6fd0'; ctx.lineWidth = 2; ctx.stroke();
    drawText(ctx, e.icon === 'error' ? '!' : 'i', d[0] + 40, d[1] + 47, { font: 'bold 24px Georgia, serif', fill: e.icon === 'error' ? '#8a1a1a' : '#1d3f8f', align: 'center', baseline: 'middle' });
    y = d[1] + 90;
  }
  const lines = wrapLines(ctx, e.message || '', d[2] - 44, F15);
  lines.slice(0, 14).forEach((l) => { drawText(ctx, l, d[0] + 22, y, { font: F15, fill: '#111', baseline: 'middle' }); y += 22; });
  sheetBtn(ctx, [140, 560, 200, 58], e.okLabel || 'OK', buttonState(app, 'msgbox:ok', false), { font: F16 });
  addRegion(app, { id: 'msgbox:ok', label: e.okLabel || 'OK', rect: [140, 560, 200, 58], action: 'msgboxOk' });
}
