// Secondary dialogs: Write Message, Clip Art, Greetings, Print, Options, Save As, Open, Send, confirm/msg boxes.
import { SPRITES } from './config.js';
import { PAPERS } from './model.js';
import { bmpW, bmpH } from './assets.js';
import {
  FONT, FONT_B, addRegion, drawText, ellipsize, roundRectPath, drawCheckbox, drawList, drawScrollbarV,
  xpButton, drawWindow, buttonState, actionButton, sprite, drawSprite, drawImageContain, capitalize,
} from './ui-core.js';

const PALETTE = [
  '#000000', '#404040', '#808080', '#c0c0c0', '#ffffff', '#7f0000', '#ff0000', '#ff8000',
  '#ffff00', '#80ff00', '#008000', '#00ff80', '#00ffff', '#0080ff', '#0000ff', '#8000ff',
];

// =====================================================================================
//  WRITE MESSAGE
// =====================================================================================
export function drawMessage(app, ctx, e) {
  const L = app.cfg.layout.message;
  const d = L.dialog;
  const base = sprite(app, SPRITES.writeMessage);
  if (base) ctx.drawImage(base, d.x, d.y, d.w, d.h);
  else { ctx.fillStyle = '#ece9e2'; ctx.fillRect(d.x, d.y, d.w, d.h); }

  const abs = (r) => [d.x + r.x, d.y + r.y, r.w, r.h];
  // dynamic texts in combos
  const fr = abs(L.font), sr = abs(L.size);
  // repaint combo interiors so dynamic text overrides the sample bitmap text
  drawText(ctx, e.font, fr[0] + 5, fr[1] + 15, { font: FONT, fill: '#111', baseline: 'middle' });
  drawText(ctx, String(e.sizePt), sr[0] + 6, sr[1] + 15, { font: FONT, fill: '#111', baseline: 'middle' });

  const reg = (id, label, r, action, payload, extra = {}) => addRegion(app, { id, label, rect: abs(r), action, payload, ...extra });
  reg('msg:font', 'Font', L.font, 'msgFontList');
  reg('msg:size', 'Size', L.size, 'msgSizeList');
  reg('msg:bold', 'Bold', L.bold, 'msgBold');
  reg('msg:italic', 'Italic', L.italic, 'msgItalic');
  reg('msg:align-left', 'Align left', L.alignLeft, 'msgAlign', 'left');
  reg('msg:align-center', 'Align center', L.alignCenter, 'msgAlign', 'center');
  reg('msg:align-right', 'Align right', L.alignRight, 'msgAlign', 'right');
  reg('msg:color', 'Color', L.color, 'msgColorPalette');
  // active toggles: subtle pressed overlays
  const press = (r, on) => {
    if (!on) return;
    const [x, y, w, h] = abs(r);
    ctx.save(); ctx.globalAlpha = 0.18; ctx.fillStyle = '#5a78c8'; roundRectPath(ctx, x + 2, y + 2, w - 4, h - 4, 2); ctx.fill(); ctx.restore();
  };
  press(L.bold, e.bold); press(L.italic, e.italic);
  press(L.alignLeft, e.align === 'left'); press(L.alignCenter, e.align === 'center'); press(L.alignRight, e.align === 'right');
  // Retain the original spectrum icon and show the selected ink below it.
  const cr = abs(L.color);
  ctx.fillStyle = e.color; ctx.fillRect(cr[0] + 4, cr[1] + cr[3] + 1, cr[2] - 8, 3);

  // text area: real DOM textarea is layered on top; paint opaque backdrop to hide sample text baked in the bitmap
  const tr = abs(L.text);
  ctx.fillStyle = '#f0f0f0'; ctx.fillRect(tr[0], tr[1], tr[2], tr[3]);
  ctx.strokeStyle = '#8a8884'; ctx.strokeRect(tr[0] + 0.5, tr[1] + 0.5, tr[2] - 1, tr[3] - 1);
  // Only mount the real DOM textarea while the message dialog is on top (popup lists must not be covered by it).
  if (app.top() === e) app.textInputs.push({
    key: 'message:text', rect: [tr[0] + 1, tr[1] + 1, tr[2] - 2, tr[3] - 2], value: e.text, multiline: true, className: 'gc-input message',
    fontFamily: `"${e.font}", Arial, sans-serif`, fontSize: Math.max(12, Math.min(28, Math.round(e.sizePt * 0.92))) + 'px',
    fontWeight: e.bold ? 'bold' : 'normal', fontStyle: e.italic ? 'italic' : 'normal', color: e.color,
  });

  // shadow checkbox
  const sc = abs(L.shadowCheck);
  drawCheckbox(ctx, sc[0], sc[1], sc[2], !!e.shadow.enabled);
  reg('msg:shadowCheck', 'Shadow', { x: L.shadowCheck.x - 3, y: L.shadowCheck.y - 3, w: L.shadowLabel.x + L.shadowLabel.w - L.shadowCheck.x + 6, h: L.shadowCheck.h + 6 }, 'msgToggleShadow');

  if (e.shadow.enabled) {
    const [x, y, w, h] = abs(L.preview);
    ctx.fillStyle = '#fff'; ctx.fillRect(x + 2, y + 1, w - 4, h - 4);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,' + e.shadow.opacity + ')';
    ctx.shadowBlur = e.shadow.blur * 8;
    ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 3;
    drawText(ctx, 'A', x + w / 2, y + h / 2, { font: 'bold 30px Arial', align: 'center', baseline: 'middle' });
    ctx.restore();
  }
  // sliders (blur / opacity)
  const drawSlider = (r, value, id, label) => {
    const [x, y, w, h] = abs(r);
    // The resource already contains the recessed, striped track.
    const tx = Math.round(x + 4 + Math.max(0, Math.min(1, value)) * (w - 20));
    ctx.fillStyle = '#babddb'; ctx.fillRect(tx, y + 2, 12, h - 4);
    ctx.strokeStyle = '#6b6e8c'; ctx.strokeRect(tx + 0.5, y + 2.5, 11, h - 5);
    ctx.fillStyle = '#fff'; ctx.fillRect(tx + 1, y + 3, 1, h - 6);
    ctx.fillRect(tx + 6, y + 5, 1, h - 10);
    addRegion(app, { id, label, rect: [x, y - 2, w, h + 4], action: 'msgSlider', payload: id === 'msg:blur' ? 'blur' : 'opacity', regionKind: 'slider', track: [x + 10, w - 20], float: true });
  };
  const disabledShadow = !e.shadow.enabled;
  ctx.save(); if (disabledShadow) ctx.globalAlpha = 0.55;
  drawSlider(L.blur, e.shadow.blur, 'msg:blur', 'Blur');
  drawSlider(L.opacity, e.shadow.opacity, 'msg:opacity', 'Opacity');
  ctx.restore();

  // OK / Cancel (base has the art; register; hover/pressed sheen)
  const okR = abs(L.ok), caR = abs(L.cancel);
  addRegion(app, { id: 'msg:ok', label: 'OK', rect: okR, action: 'messageOk' });
  addRegion(app, { id: 'msg:cancel', label: 'Cancel', rect: caR, action: 'messageCancel' });
  const sheen = (r, id) => {
    if (app.ui.hoverId !== id && app.ui.pressedId !== id) return;
    ctx.save(); ctx.globalAlpha = app.ui.pressedId === id ? 0.22 : 0.12; ctx.fillStyle = app.ui.pressedId === id ? '#555' : '#fff';
    roundRectPath(ctx, r[0] + 4, r[1] + 4, r[2] - 8, r[3] - 8, 3); ctx.fill(); ctx.restore();
  };
  sheen(okR, 'msg:ok'); sheen(caR, 'msg:cancel');
}

export function drawMessagePopup(app, ctx, entry) {
  const m = app.findStack('message');
  if (!m) return;
  const L = app.cfg.layout.message; const d = L.dialog;
  // click anywhere outside the popup list closes it
  addRegion(app, { id: 'msgpopup:catcher', label: 'Close list', rect: [0, 0, app.W, app.H], action: 'closeMsgPopup' });
  if (entry.kind === 'font') {
    const fonts = app.fontList || ['Arial', 'Arial Black', 'Comic Sans MS', 'Courier New', 'Georgia', 'Impact', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
    const r = [d.x + L.font.x, d.y + L.font.y + L.font.h, L.font.w, Math.min(fonts.length, 9) * 18 + 4];
    drawList(ctx, r, fonts, { selected: fonts.indexOf(m.font), hover: m.popupHover ?? -1, rowH: 18, highlight: '#316ac5' });
    fonts.forEach((f, i) => addRegion(app, { id: `mfont:${i}`, label: f, rect: [r[0] + 2, r[1] + 2 + i * 18, r[2] - 24, 18], action: 'msgPickFont', payload: f }));
  } else if (entry.kind === 'size') {
    const sizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 42, 48, 60, 72];
    const r = [d.x + L.size.x, d.y + L.size.y + L.size.h, 60, Math.min(sizes.length, 9) * 18 + 4];
    const sel = sizes.indexOf(m.sizePt);
    const sc = Math.max(0, Math.min(sizes.length - 9, (sel < 0 ? 0 : sel) - 2));
    drawList(ctx, r, sizes.slice(sc, sc + 9), { selected: sel - sc, hover: (m.popupHover ?? -1), rowH: 18, highlight: '#316ac5' });
    sizes.slice(sc, sc + 9).forEach((s, i) => addRegion(app, { id: `msize:${i}`, label: String(s), rect: [r[0] + 2, r[1] + 2 + i * 18, r[2] - 24, 18], action: 'msgPickSize', payload: s }));
  } else if (entry.kind === 'color') {
    const cols = 8, rows = 2, sw = 18, sh = 18;
    const r = [d.x + L.color.x - cols * sw + 26, d.y + L.color.y + L.color.h, cols * sw + 8, rows * sh + 8];
    ctx.fillStyle = '#5c5a57'; ctx.fillRect(r[0] - 1, r[1] - 1, r[2] + 2, r[3] + 2);
    ctx.fillStyle = '#ece9e2'; ctx.fillRect(r[0], r[1], r[2], r[3]);
    PALETTE.forEach((c, i) => {
      const cx = r[0] + 4 + (i % cols) * sw, cy = r[1] + 4 + Math.floor(i / cols) * sh;
      ctx.fillStyle = c; ctx.fillRect(cx, cy, sw - 2, sh - 2);
      ctx.strokeStyle = c.toLowerCase() === String(m.color).toLowerCase() ? '#ff00ff' : '#555'; ctx.strokeRect(cx + 0.5, cy + 0.5, sw - 3, sh - 3);
      addRegion(app, { id: `mcol:${i}`, label: c, rect: [cx, cy, sw - 2, sh - 2], action: 'msgPickColor', payload: c });
    });
  }
}

// =====================================================================================
//  CLIP ART PICKER
// =====================================================================================
export function clipItems(e) {
  return e.items || [];
}

// Keep the original unscaled window resources. Paint only dynamic labels, button
// states, scroll thumbs and album content at their native positions.
function resourceButton(app, ctx, d, r, key, id, label, action, disabled = false) {
  const rect = [d.x + r.x, d.y + r.y, r.w, r.h];
  const state = buttonState(app, id, disabled);
  const index = { pressed: 0, disabled: 1, hover: 2, normal: 3 }[state];
  drawSprite(ctx, app, SPRITES.dialogButtons[key][index], rect[0], rect[1]);
  addRegion(app, { id, label, rect, action, disabled });
}

function albumHeader(app, ctx, L, prefix, text) {
  const d = L.dialog;
  const clip = prefix === 'clip';
  const r = clip ? L.category : L.album;
  ctx.font = '13px Tahoma, Arial, sans-serif';
  drawText(ctx, ellipsize(ctx, text, r.w - 36), d.x + r.x + 6, d.y + r.y + 15,
    { font: ctx.font, baseline: 'middle' });
  addRegion(app, { id: clip ? 'clip:category' : 'greet:album', label: clip ? 'Clip art album' : 'Greeting album',
    rect: [d.x + r.x, d.y + r.y, r.w, r.h], action: clip ? 'clipartAlbumList' : 'greetingsAlbumList' });
  for (const [key, name] of [['add', 'Add'], ['del', 'Delete'], ['sort', 'Sort']]) {
    resourceButton(app, ctx, d, L[key], key, prefix + ':' + name.toLowerCase(), name, 'disabledControl', true);
  }
}

function albumScroll(app, ctx, L, prefix, scroll, max, rows) {
  const vertical = prefix === 'clip';
  const sb = L.scrollbar, x = L.dialog.x + sb.x, y = L.dialog.y + sb.y;
  const span = (vertical ? sb.h : sb.w) - 56;
  const size = Math.max(24, Math.round(span * rows / (max + rows)));
  const offset = 28 + Math.round((span - size) * scroll / Math.max(max, 1));
  const thumb = vertical ? [x + 4, y + offset, 20, size] : [x + offset, y + 4, size, 20];
  const [tx, ty, tw, th] = thumb;
  const g = ctx.createLinearGradient(tx, ty, vertical ? tx + tw : tx, vertical ? ty : ty + th);
  g.addColorStop(0, '#e3e4f2'); g.addColorStop(1, '#abafcd');
  ctx.fillStyle = g; ctx.fillRect(...thumb);
  ctx.strokeStyle = '#696b85'; ctx.strokeRect(tx + 0.5, ty + 0.5, tw - 1, th - 1);
  for (const dir of [-1, 1]) {
    const shift = dir > 0 ? span + 28 : 0;
    const rect = [x + (vertical ? 0 : shift), y + (vertical ? shift : 0), 28, 28];
    addRegion(app, { id: prefix + (dir > 0 ? ':sbDown' : ':sbUp'), rect,
      label: (dir > 0 ? 'More ' : 'Previous ') + (vertical ? 'clips' : 'greetings'),
      action: vertical ? 'clipartScroll' : 'greetingsScroll', payload: dir,
      disabled: dir > 0 ? scroll >= max : scroll <= 0 });
  }
}

export function drawClipart(app, ctx, e) {
  const L = app.cfg.layout.clipart; const d = L.dialog;
  const base = sprite(app, SPRITES.clipArtBase);
  if (base) ctx.drawImage(base, d.x, d.y, d.w, d.h);
  else { ctx.fillStyle = '#ece9e2'; ctx.fillRect(d.x, d.y, d.w, d.h); }
  const cats = app.assets.clipCategories || [];
  const cat = cats.find((c) => c.id === e.category) || cats[0];
  const all = (app.assets.clipsByCategory.get(cat ? cat.id : '') || []);
  const G = L.grid;
  const visibleRows = G.rows || 4;
  const maxScroll = Math.max(0, Math.ceil(all.length / G.cols) - visibleRows);
  const scroll = Math.max(0, Math.min(maxScroll, e.scroll || 0));

  albumHeader(app, ctx, L, 'clip', cat?.name || '');

  // thumbnail grid (4 x 4)
  const gx = d.x + G.x, gy = d.y + G.y;
  for (let r = 0; r < visibleRows; r++) {
    for (let c = 0; c < G.cols; c++) {
      const idx = (scroll + r) * G.cols + c;
      const tx = gx + c * (G.cw + G.gx), ty = gy + r * (G.ch + G.gy);
      ctx.fillStyle = '#5b5b5b'; ctx.fillRect(tx, ty, G.cw, G.ch);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(tx + 1, ty + 1, G.cw - 2, G.ch - 2);
      if (idx >= all.length) continue;
      const clip = all[idx];
      const tb = app.clipThumb(clip);
      if (tb) {
        const m = 3; const s = Math.min((G.cw - 2 * m) / bmpW(tb), (G.ch - 2 * m) / bmpH(tb));
        const dw = bmpW(tb) * s, dh = bmpH(tb) * s;
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(tb, tx + (G.cw - dw) / 2, ty + (G.ch - dh) / 2, dw, dh);
      }
      const selected = e.selected === clip.id;
      const hot = app.ui.hoverId === `clip:${idx}`;
      if (selected) { ctx.strokeStyle = '#ed00ff'; ctx.strokeRect(tx + 0.5, ty + 0.5, G.cw - 1, G.ch - 1); }
      else if (hot) { ctx.strokeStyle = '#6ea2f0'; ctx.strokeRect(tx - 0.5, ty - 0.5, G.cw + 1, G.ch + 1); }
      addRegion(app, { id: `clip:${idx}`, label: capitalize(clip.name), rect: [tx, ty, G.cw, G.ch], action: 'clipartSelect', payload: clip.id, dblclick: 'clipartStage' });
    }
  }
  albumScroll(app, ctx, L, 'clip', scroll, maxScroll, visibleRows);

  // preview of the highlighted clip
  const pr = L.preview;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(d.x + pr.x, d.y + pr.y, pr.w, pr.h);
  ctx.strokeStyle = '#5b5b5b'; ctx.strokeRect(d.x + pr.x + 0.5, d.y + pr.y + 0.5, pr.w - 1, pr.h - 1);
  const selClip = e.selected ? app.assets.clips.get(e.selected) : null;
  if (selClip) {
    const bm = app.clipFull(selClip);
    if (bm) drawImageContain(ctx, bm, [d.x + pr.x + 5, d.y + pr.y + 5, pr.w - 10, pr.h - 10]);
  }

  // staging tray
  const S = L.slots;
  for (let i = 0; i < S.count; i++) {
    const sx = d.x + S.x + i * S.pitch, sy = d.y + S.y;
    ctx.fillStyle = '#8f8d99'; ctx.fillRect(sx - 1, sy - 1, S.w + 2, S.h + 2);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(sx, sy, S.w, S.h);
    const cid = e.staged && e.staged[i];
    if (cid) {
      const meta = app.assets.clips.get(cid);
      const tb = meta ? app.clipThumb(meta) : null;
      if (tb) { const m = 5; const s = Math.min((S.w - 2 * m) / bmpW(tb), (S.h - 2 * m) / bmpH(tb)); ctx.drawImage(tb, sx + (S.w - bmpW(tb) * s) / 2, sy + (S.h - bmpH(tb) * s) / 2, bmpW(tb) * s, bmpH(tb) * s); }
      addRegion(app, { id: `slot:${i}`, label: `Staged clip art ${i + 1}`, rect: [sx, sy, S.w, S.h], action: 'clipartSlotClick', payload: i });
      if (e.selectedSlot === i) { ctx.strokeStyle = '#b02fe0'; ctx.lineWidth = 2; ctx.strokeRect(sx - 1, sy - 1, S.w + 2, S.h + 2); ctx.lineWidth = 1; }
    } else addRegion(app, { id: `slot:${i}`, label: `Empty staging slot ${i + 1}`, rect: [sx, sy, S.w, S.h], disabled: true, action: 'disabledControl' });
  }
  resourceButton(app, ctx, d, L.arrows.down, 'down', 'clip:stageDown', 'Stage selected clip art', 'clipartStage', !e.selected || e.staged.length >= S.count);
  resourceButton(app, ctx, d, L.arrows.up, 'up', 'clip:stageUp', 'Remove selected clip art', 'clipartUnstage', !e.staged.length || e.selectedSlot == null);
  resourceButton(app, ctx, d, L.ok, 'ok', 'clip:ok', 'OK', 'clipartOk', !e.staged.length);
  resourceButton(app, ctx, d, L.cancel, 'cancel', 'clip:cancel', 'Cancel', 'clipartCancel');
}

export function drawClipartAlbumList(app, ctx) {
  const c = app.findStack('clipart'); if (!c) return;
  const L = app.cfg.layout.clipart; const d = L.dialog;
  const cats = app.assets.clipCategories || [];
  const items = cats.map((x) => x.name);
  const r = [d.x + L.category.x, d.y + L.category.y + L.category.h, L.category.w, items.length * 20 + 6];
  const sel = cats.findIndex((x) => x.id === c.category);
  drawList(ctx, r, items, { selected: sel, hover: c.albumHover ?? -1, rowH: 20, scrollbar: false, highlight: '#316ac5' });
  items.forEach((n, i) => addRegion(app, { id: `clipalbum:${i}`, label: n, rect: [r[0] + 2, r[1] + 2 + i * 20, r[2] - 4, 20], action: 'clipartPickAlbum', payload: cats[i].id }));
}

// =====================================================================================
//  GREETINGS PICKER
// =====================================================================================
export function drawGreetings(app, ctx, e) {
  const L = app.cfg.layout.greetings; const d = L.dialog;
  const base = sprite(app, SPRITES.greetingsBase);
  if (base) ctx.drawImage(base, d.x, d.y, d.w, d.h);
  else { ctx.fillStyle = '#ece9e2'; ctx.fillRect(d.x, d.y, d.w, d.h); }
  const albums = app.assets.greetingAlbums || [];
  const album = albums.find((a) => a.id === e.album) || albums[1] || albums[0];
  const all = album ? (app.assets.greetingsByAlbum.get(album.id) || []) : [];
  const G = L.grid; const visibleRows = 4;
  const maxScroll = Math.max(0, Math.ceil(all.length / G.cols) - visibleRows);
  const scroll = Math.max(0, Math.min(maxScroll, e.scroll || 0));

  albumHeader(app, ctx, L, 'greet', album?.name || '');

  // greeting tiles: 3 columns x 4 rows
  const gx = d.x + G.x, gy = d.y + G.y;
  for (let r = 0; r < visibleRows; r++) {
    for (let c = 0; c < G.cols; c++) {
      const idx = (scroll + r) * G.cols + c;
      const tx = gx + c * (G.cw + G.gx), ty = gy + r * (G.ch + G.gy);
      ctx.fillStyle = '#5b5b5b'; ctx.fillRect(tx, ty, G.cw, G.ch);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(tx + 1, ty + 1, G.cw - 2, G.ch - 2);
      if (idx >= all.length) continue;
      const g = all[idx];
      const tb = app.greetingThumb(g);
      if (tb) {
        const m = 2; const s = Math.min((G.cw - 2 * m) / bmpW(tb), (G.ch - 2 * m) / bmpH(tb));
        const dw = bmpW(tb) * s, dh = bmpH(tb) * s;
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(tb, tx + (G.cw - dw) / 2, ty + (G.ch - dh) / 2, dw, dh);
      }
      const selected = e.selected === g.id;
      if (selected) { ctx.strokeStyle = '#ed00ff'; ctx.strokeRect(tx + 0.5, ty + 0.5, G.cw - 1, G.ch - 1); }
      else if (app.ui.hoverId === `greet:${idx}`) { ctx.strokeStyle = '#6ea2f0'; ctx.strokeRect(tx - 0.5, ty - 0.5, G.cw + 1, G.ch + 1); }
      addRegion(app, { id: `greet:${idx}`, label: 'Greeting ' + capitalize(g.name), rect: [tx, ty, G.cw, G.ch], action: 'greetingSelect', payload: g.id, dblclick: 'greetingsOk' });
    }
  }
  albumScroll(app, ctx, L, 'greet', scroll, maxScroll, visibleRows);
  resourceButton(app, ctx, d, L.ok, 'ok', 'greet:ok', 'OK', 'greetingsOk', !e.selected);
  resourceButton(app, ctx, d, L.cancel, 'cancel', 'greet:cancel', 'Cancel', 'greetingsCancel');
}

export function drawGreetingsAlbumList(app, ctx) {
  const g = app.findStack('greetings'); if (!g) return;
  const L = app.cfg.layout.greetings; const d = L.dialog;
  const albums = app.assets.greetingAlbums || [];
  const items = albums.map((x) => x.name);
  const r = [d.x + L.album.x, d.y + L.album.y + L.album.h, L.album.w, items.length * 20 + 6];
  const sel = albums.findIndex((x) => x.id === g.album);
  drawList(ctx, r, items, { selected: sel, hover: g.albumHover ?? -1, rowH: 20, scrollbar: false, highlight: '#316ac5' });
  items.forEach((n, i) => addRegion(app, { id: `greetalbum:${i}`, label: n, rect: [r[0] + 2, r[1] + 2 + i * 20, r[2] - 4, 20], action: 'greetingsPickAlbum', payload: albums[i].id }));
}

// =====================================================================================
//  PRINT PREVIEW / PRINT
// =====================================================================================
export function drawPrint(app, ctx, e) {
  const L = app.cfg.layout.print;
  const base = sprite(app, SPRITES.printCardEmpty);
  if (base) ctx.drawImage(base, 0, 0);
  else { ctx.fillStyle = '#ece9e2'; ctx.fillRect(0, 0, 800, 600); }
  const area = [L.preview.x, L.preview.y, L.preview.w, L.preview.h];
  const drawPage = (bmp, x, y, w, h) => drawImageContain(ctx, bmp, [x, y, w, h]);
  const front = app.exportPreviews.front, inside = app.exportPreviews.inside;
  const frontQ = app.exportPreviews.frontQ, insideQ = app.exportPreviews.insideQ;
  const sel = e.pageSelection || 'both';
  if (sel === 'quarter') {
    // 1/4 Fold (bi-fold): portrait sheet, 2x2 quadrants. Bottom-left = front cover, bottom-right = inside.
    const paperAspect = app.doc.paper === 'a4' ? 210 / 297 : 8.5 / 11;
    const sh = 352, sw = Math.round(sh * paperAspect);
    const sx = area[0] + Math.round((area[2] - sw) / 2), sy = area[1] + Math.round((area[3] - sh) / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(sx + 4, sy + 4, sw, sh);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(sx, sy, sw, sh);
    ctx.strokeStyle = '#9a9894'; ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
    const qw = sw / 2, qh = sh / 2;
    drawPage(frontQ || front, sx, sy + qh, qw, qh);
    drawPage(insideQ || inside, sx + qw, sy + qh, qw, qh);
    ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = '#8f8db0'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx, sy + qh + 0.5); ctx.lineTo(sx + sw, sy + qh + 0.5); ctx.moveTo(sx + qw + 0.5, sy); ctx.lineTo(sx + qw + 0.5, sy + sh); ctx.stroke(); ctx.restore();
  } else {
    const aspect = app.doc.paper === 'a4' ? 210 / 297 : 8.5 / 11;
    const sheetW = sel === 'both' ? 450 : Math.round(380 * aspect);
    const sheetH = sel === 'both' ? Math.round(sheetW * aspect) : 380;
    const sx = area[0] + Math.round((area[2] - sheetW) / 2), sy = area[1] + Math.round((area[3] - sheetH) / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(sx + 4, sy + 4, sheetW, sheetH);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(sx, sy, sheetW, sheetH);
    ctx.strokeStyle = '#9a9894'; ctx.strokeRect(sx + 0.5, sy + 0.5, sheetW - 1, sheetH - 1);
    const halfW = sheetW / 2;
    if (sel === 'inside') drawPage(inside, sx, sy, sheetW, sheetH);
    else if (sel === 'front') drawPage(front, sx, sy, sheetW, sheetH);
    else {
      drawPage(front, sx, sy, halfW, sheetH);
      ctx.save();
      ctx.translate(sx + sheetW, sy + sheetH);
      ctx.rotate(Math.PI);
      drawPage(inside, 0, 0, halfW, sheetH);
      ctx.restore();
      ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = '#9a98b8'; ctx.beginPath(); ctx.moveTo(sx + halfW + 0.5, sy); ctx.lineTo(sx + halfW + 0.5, sy + sheetH); ctx.stroke(); ctx.restore();
    }
  }
  const captions = {
    both: 'The inside prints upside down on the right for folding.',
    front: 'Front cover on one sheet',
    inside: 'Inside on one sheet',
    quarter: 'Front cover at bottom left, inside at bottom right',
  };
  const mid = area[0] + area[2] / 2;
  drawText(ctx, captions[sel], mid, 494, { font: FONT, fill: '#333', align: 'center', baseline: 'middle' });
  if (sel === 'quarter') drawText(ctx, 'Fold the top half behind, then fold the right half behind.', mid, 512,
    { font: FONT, fill: '#555', align: 'center', baseline: 'middle' });

  const p = L.paper;
  drawText(ctx, PAPERS[app.doc.paper].name, p.x + 6, p.y + 11, { font: FONT, fill: '#111', baseline: 'middle' });
  addRegion(app, { id: 'print:paper', label: 'Paper type', rect: [p.x, p.y, p.w, p.h], action: 'printTogglePaper' });

  // clean style list inside the original left panel (fully covers the bitmap's baked FRONT / INSIDE / disabled 1/4 Fold rows)
  ctx.fillStyle = '#e6e6e6'; ctx.fillRect(26, 160, 139, 182);
  const opts = [
    ['front', 'Front (1/2 Fold)'],
    ['inside', 'Inside (1/2 Fold)'],
    ['both', 'Both on one sheet'],
    ['quarter', '1/4 Fold (bi-fold)'],
  ];
  opts.forEach(([val, label], i) => {
    const ry = 176 + i * 40;
    const on = sel === val;
    ctx.fillStyle = '#f6f6f4'; ctx.beginPath(); ctx.arc(42, ry, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#55534f'; ctx.lineWidth = 1.3; ctx.stroke();
    if (on) { ctx.fillStyle = '#1f4fd0'; ctx.beginPath(); ctx.arc(42, ry, 3.4, 0, Math.PI * 2); ctx.fill(); }
    drawText(ctx, label, 54, ry + 1, { font: on ? FONT_B : FONT, fill: '#161616', baseline: 'middle', maxWidth: 106 });
    addRegion(app, { id: 'print:opt:' + val, label, rect: [28, ry - 13, 135, 26], action: 'printSetPage', payload: val });
  });
  // the bitmap's Copies spinners and Printer Setup button are inert art in a browser — make them explain where those live now
  addRegion(app, { id: 'print:copiesDown', label: 'Copies − (use browser print dialog)', rect: [50, 90, 29, 27], action: 'printInfo', payload: 'Use your browser’s print dialog to choose the number of copies.' });
  addRegion(app, { id: 'print:copiesUp', label: 'Copies + (use browser print dialog)', rect: [112, 90, 28, 27], action: 'printInfo', payload: 'Use your browser’s print dialog to choose the number of copies.' });
  addRegion(app, { id: 'print:setup', label: 'Printer Setup (use browser print dialog)', rect: [50, 121, 90, 31], action: 'printInfo', payload: 'Printer setup is handled by your browser’s print dialog.' });

  // The stock Print and Done art is already part of the 800×600 frame.
  const origin = { x: 0, y: 0 };
  if (L.print.x !== 704) {
    // The experimental layout moves this column outside the original frame.
    if (base) ctx.drawImage(base, 698, 350, 95, 80, 698, 476, 95, 80);
  }
  const png = [L.png.x, L.png.y, L.png.w, L.png.h];
  xpButton(ctx, png, 'Save PNG', buttonState(app, 'print:png', false), { radius: 5 });
  addRegion(app, { id: 'print:png', label: 'Save PNG', rect: png, action: 'printSavePng' });
  resourceButton(app, ctx, origin, L.print, 'print', 'print:print', 'Print…', 'printPrint');
  resourceButton(app, ctx, origin, L.done, 'done', 'print:done', 'Done', 'printDone');
  if (e.busy) drawText(ctx, e.busyMsg || 'Preparing print output…', mid, 538, { font: FONT, fill: '#333', align: 'center', baseline: 'middle' });
}

export function drawPrintPaperList(app, ctx) {
  const p = app.cfg.layout.print.paper;
  const L = { x: p.x, y: p.y + p.h, w: p.w, rowH: 21 };
  const items = ['Letter Size', 'A4'];
  const r = [L.x, L.y, L.w, 2 * L.rowH + 4];
  drawList(ctx, r, items, { selected: app.doc.paper === 'a4' ? 1 : 0, hover: app.ui.hoverRow ?? -1, rowH: L.rowH, scrollbar: false });
  items.forEach((n, i) => addRegion(app, { id: `printPaper:${i}`, label: n, rect: [r[0] + 2, r[1] + 2 + i * L.rowH, r[2] - 6, L.rowH], action: 'printPickPaper', payload: i === 0 ? 'letter' : 'a4' }));
}

// =====================================================================================
//  OPTIONS
// =====================================================================================
export function drawOptions(app, ctx, e) {
  const L = app.cfg.layout.options; const d = L.dialog; const BH = L.baseH || 198;
  const base = sprite(app, SPRITES.optionsBase);
  if (base) {
    ctx.drawImage(base, d.x, d.y, 376, BH);
    // The original Options window was only 198 px tall and had no layout setting. Extend the window
    // downward by 54 px with its own frame/texture rows so our Layout row sits in a clean band and
    // every original control (Mail Options, radios, Image Source, OK/Cancel) stays untouched sprite art.
    const EX = 61, y0 = d.y + 180;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, 8, 121, 260, 9, d.x + 8, y0, 260, EX);     // clean dialog texture (between separator and caption)
    ctx.drawImage(base, 268, 178, 101, 9, d.x + 268, y0, 101, EX);  // clean texture below Cancel
    ctx.drawImage(base, 0, 100, 7, 9, d.x, y0, 7, EX);              // left window frame
    ctx.drawImage(base, 369, 178, 7, 9, d.x + 369, y0, 7, EX);      // right window frame
    ctx.drawImage(base, 0, 187, 376, 11, d.x, d.y + 241, 376, 11);  // original bottom frame
  } else {
    ctx.fillStyle = '#e8e8e8'; ctx.fillRect(d.x, d.y, 376, 252);
    ctx.strokeStyle = '#8d8d9a'; ctx.lineWidth = 2; ctx.strokeRect(d.x + 1, d.y + 1, 374, 250); ctx.lineWidth = 1;
  }
  // Radio indicators: painted exactly over the baked (unselected) radio rings; the labels stay original sprite art.
  const radioAt = (cx, cy, on) => {
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(cx, cy, 6.8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#4f4f4f'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(cx, cy, 6.2, 0, Math.PI * 2); ctx.stroke();
    if (on) { ctx.fillStyle = '#111111'; ctx.beginPath(); ctx.arc(cx, cy, 3.1, 0, Math.PI * 2); ctx.fill(); }
  };
  radioAt(d.x + 36.5, d.y + 73, e.mail === 'aol');
  radioAt(d.x + 36.5, d.y + 97, e.mail !== 'aol');
  addRegion(app, { id: 'opt:aol', label: 'AOL Email', rect: [d.x + L.mailAol.x, d.y + L.mailAol.y, L.mailAol.w, L.mailAol.h], action: 'optionsMail', payload: 'aol' });
  addRegion(app, { id: 'opt:mapi', label: 'Other MAPI Compliant Email', rect: [d.x + L.mailMapi.x, d.y + L.mailMapi.y, L.mailMapi.w, L.mailMapi.h], action: 'optionsMail', payload: 'mapi' });
  // Image Source: the sprite's empty combo gets the browser's truthful "No capture device" caption (Twain is unavailable).
  drawText(ctx, 'No capture device', d.x + 37, d.y + 163, { font: FONT, fill: '#757575', baseline: 'middle' });
  addRegion(app, { id: 'opt:imageSource', label: 'Image Source (no capture devices in browser)', rect: [d.x + L.imageSource.x, d.y + L.imageSource.y, L.imageSource.w, L.imageSource.h], disabled: true, action: 'disabledControl' });
  // Layout row in the extension band: click cycles Original → Mobile friendly → Custom demo; applied on OK (reload prompt).
  const names = { original: 'Original 800×600', mobile: 'Mobile friendly', experimental: 'Custom demo' };
  const cur = e.layout || app.cfg.id;
  const lr = [d.x + L.layout.x, d.y + L.layout.y, L.layout.w, L.layout.h];
  drawText(ctx, 'Layout:', d.x + 30, lr[1] + lr[3] / 2 + 1, { font: FONT, fill: '#1a1a1a', baseline: 'middle' });
  xpButton(ctx, lr, names[cur] || cur, buttonState(app, 'opt:layout', false), { radius: 4, noRidges: true, font: FONT });
  addRegion(app, { id: 'opt:layout', label: 'Layout: ' + (names[cur] || cur) + ' (click to cycle)', rect: lr, action: 'optionsCycleLayout' });
  drawText(ctx, '(applied after OK)', d.x + L.layoutNote.x, lr[1] + lr[3] / 2 + 1, { font: '10px "Microsoft Sans Serif", Tahoma, Arial, sans-serif', fill: '#555', baseline: 'middle' });
  // OK / Cancel stay the ORIGINAL bitmap buttons from the Options sprite; just register them at their exact rects
  // and add a soft hover/pressed wash so they still feel live.
  const okR = [d.x + L.ok.x, d.y + L.ok.y, L.ok.w, L.ok.h], caR = [d.x + L.cancel.x, d.y + L.cancel.y, L.cancel.w, L.cancel.h];
  for (const [rid, rr, label, act] of [['opt:ok', okR, 'OK', 'optionsOk'], ['opt:cancel', caR, 'Cancel', 'optionsCancel']]) {
    const hovered = app.ui.hoverId === rid, pressed = app.ui.pressedId === rid;
    if (hovered || pressed) {
      ctx.save(); roundRectPath(ctx, rr[0] + 3, rr[1] + 3, rr[2] - 6, rr[3] - 6, 4);
      ctx.fillStyle = pressed ? 'rgba(60,60,90,0.14)' : 'rgba(255,255,255,0.26)'; ctx.fill(); ctx.restore();
    }
    addRegion(app, { id: rid, label, rect: rr, action: act });
  }
}

// =====================================================================================
//  SAVE AS / OPEN / SEND / HELP
// =====================================================================================
export function drawSaveAs(app, ctx, e) {
  const L = app.cfg.layout.saveas; const d = L.dialog;
  const r = [d.x, d.y, d.w, d.h];
  const win = drawWindow(ctx, r, 'Save As', { face: '#ece9e2' });
  const [x, y, w, h] = r;
  drawText(ctx, 'Save your greeting card project to this device.', x + 18, y + 44, { font: FONT, fill: '#111' });
  drawText(ctx, 'File name:', x + 18, y + 68, { font: FONT, fill: '#111' });
  // input backdrop
  const nr = [d.x + L.name.x, d.y + L.name.y, L.name.w, L.name.h];
  ctx.fillStyle = '#ffffff'; ctx.fillRect(nr[0], nr[1], nr[2], nr[3]);
  ctx.strokeStyle = '#7f9db9'; ctx.strokeRect(nr[0] + 0.5, nr[1] + 0.5, nr[2] - 1, nr[3] - 1);
  if (app.top() === e) app.textInputs.push({ key: 'saveas:name', rect: [nr[0] + 4, nr[1] + 3, nr[2] - 8, nr[3] - 6], value: e.name, multiline: false, className: 'gc-input', fontSize: '12px', selectAll: e.focusName !== false });
  drawText(ctx, 'Format: Greeting Card Creator browser project (.gcf, JSON, schema v1)', x + 18, y + 112, { font: FONT, fill: '#444' });
  // checkbox: also keep copy in browser drafts
  const dr = [d.x + L.drafts.x, d.y + L.drafts.y];
  drawCheckbox(ctx, dr[0], dr[1], 14, e.drafts !== false);
  drawText(ctx, 'Also keep a copy in browser drafts', dr[0] + 20, dr[1] + 8, { font: FONT, fill: '#111', baseline: 'middle' });
  addRegion(app, { id: 'saveas:drafts', label: 'Also keep a copy in browser drafts', rect: [dr[0] - 3, dr[1] - 4, 200, 22], action: 'saveasToggleDrafts' });
  const okR = [d.x + L.ok.x, d.y + L.ok.y, L.ok.w, L.ok.h], caR = [d.x + L.cancel.x, d.y + L.cancel.y, L.cancel.w, L.cancel.h];
  actionButton(app, ctx, { id: 'saveas:ok', rect: okR, label: 'Save', action: 'saveasOk', default: true });
  actionButton(app, ctx, { id: 'saveas:cancel', rect: caR, label: 'Cancel', action: 'saveasCancel' });
  if (win.close) addRegion(app, { id: 'saveas:close', label: 'Close', rect: win.close, action: 'saveasCancel' });
  if (e.error) drawText(ctx, e.error, x + 18, y + 141, { font: FONT, fill: '#b00000', maxWidth: 196 });
}

export function drawOpen(app, ctx, e) {
  const L = app.cfg.layout.open; const d = L.dialog;
  const r = [d.x, d.y, d.w, d.h];
  const win = drawWindow(ctx, r, 'Open Project', { face: '#ece9e2' });
  const [x, y, w, h] = r;
  drawText(ctx, 'Browser drafts', x + 18, y + 36, { font: FONT_B, fill: '#111' });
  const lr = [d.x + L.list.x, d.y + L.list.y, L.list.w, L.list.h];
  ctx.fillStyle = '#ffffff'; ctx.fillRect(lr[0], lr[1], lr[2], lr[3]);
  ctx.strokeStyle = '#7f9db9'; ctx.strokeRect(lr[0] + 0.5, lr[1] + 0.5, lr[2] - 1, lr[3] - 1);
  const drafts = e.drafts || [];
  if (!drafts.length) drawText(ctx, e.loading ? 'Loading…' : 'No browser drafts yet. Use "Open File…" to open a .gcf project.', lr[0] + 10, lr[1] + 20, { font: FONT, fill: '#555' });
  const rowH = 22; const visible = Math.floor((lr[3] - 8) / rowH);
  const selIdx = drafts.findIndex((v) => v.id === e.selected);
  const sc = Math.max(0, Math.min(Math.max(0, drafts.length - visible), (e.scroll || 0)));
  for (let i = 0; i < Math.min(visible, drafts.length - sc); i++) {
    const it = drafts[sc + i]; const idx = sc + i;
    const ry = lr[1] + 4 + i * rowH;
    if (idx === selIdx) { ctx.fillStyle = '#316ac5'; ctx.fillRect(lr[0] + 2, ry, lr[2] - 4, rowH - 1); }
    const label = `${it.name}.gcf  ·  ${(it.updatedAt || '').replace('T', ' ').slice(0, 16)}  ·  ${PAPERS[it.paper]?.name || 'Letter Size'}  ·  ${Math.max(1, Math.round((it.size || 0) / 1024))} KB`;
    ctx.font = FONT; ctx.fillStyle = idx === selIdx ? '#fff' : '#111'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillText(ellipsize(ctx, label, lr[2] - (drafts.length > visible ? 34 : 16)), lr[0] + 8, ry + rowH / 2 + 1);
    addRegion(app, { id: `open:row:${idx}`, label: `Open ${it.name}`, rect: [lr[0] + 2, ry, lr[2] - (drafts.length > visible ? 22 : 4), rowH - 1], action: 'openSelectDraft', payload: it.id, dblclick: 'openDraft' });
  }
  if (drafts.length > visible) {
    for (const dir of [-1, 1]) {
      addRegion(app, { id: dir < 0 ? 'open:up' : 'open:down', label: dir < 0 ? 'Previous drafts' : 'More drafts',
        rect: [lr[0] + lr[2] - 18, lr[1] + (dir < 0 ? 2 : lr[3] - 18), 16, 16],
        action: 'mOpenPage', payload: dir, disabled: dir < 0 ? sc === 0 : sc + visible >= drafts.length });
    }
    drawScrollbarV(ctx, { x: lr[0] + lr[2] - 18, y: lr[1] + 2, w: 16, h: lr[3] - 4 }, { thumb: sc / Math.max(1, drafts.length - visible), thumbSize: visible / drafts.length });
  }
  const fr = [d.x + L.file.x, d.y + L.file.y, L.file.w, L.file.h];
  actionButton(app, ctx, { id: 'open:file', rect: fr, label: 'Open File…', action: 'openChooseFile' });
  const or = [d.x + L.open.x, d.y + L.open.y, L.open.w, L.open.h], cr = [d.x + L.cancel.x, d.y + L.cancel.y, L.cancel.w, L.cancel.h];
  actionButton(app, ctx, { id: 'open:open', rect: or, label: 'Open', action: 'openDraft', default: true, disabled: !e.selected });
  actionButton(app, ctx, { id: 'open:cancel', rect: cr, label: 'Cancel', action: 'openCancel' });
  drawText(ctx, 'Projects opened from a file are validated and stay on this device.', x + 18, y + h - 31, { font: FONT, fill: '#555' });
  if (win.close) addRegion(app, { id: 'open:close', label: 'Close', rect: win.close, action: 'openCancel' });
  if (e.error) drawText(ctx, e.error, x + 18, y + h - 16, { font: FONT, fill: '#b00000', maxWidth: w - 36 });
}

export function drawSend(app, ctx, e) {
  const L = app.cfg.layout.send; const d = L.dialog; const r = [d.x, d.y, d.w, d.h];
  const win = drawWindow(ctx, r, 'Send', { face: '#ece9e2' });
  const [x, y, w, h] = r;
  const lines = [
    'Email sending is not available in the browser build.',
    '',
    'The original program compiled the card and handed it to a',
    'desktop e-mail program (MAPI / AOL). Browsers cannot open that',
    'kind of mail session and this app never sends anything by itself.',
    '',
    'You can export the card as a PNG image and attach it to an',
    'email yourself.',
  ];
  lines.forEach((l, i) => drawText(ctx, l, x + 18, y + 42 + i * 16, { font: i === 0 ? FONT_B : FONT, fill: i === 0 ? '#111' : '#222' }));
  const pr = [d.x + 232, d.y + 148, 84, 28], cr = [d.x + 324, d.y + 148, 46, 28];
  actionButton(app, ctx, { id: 'send:png', rect: pr, label: 'Save PNG…', action: 'sendSavePng', default: true });
  actionButton(app, ctx, { id: 'send:cancel', rect: cr, label: 'Close', action: 'closeTop' });
  if (win.close) addRegion(app, { id: 'send:close', label: 'Close', rect: win.close, action: 'closeTop' });
}

export function drawHelp(app, ctx, e) {
  const L = app.cfg.layout.help; const d = L.dialog; const r = [d.x, d.y, d.w, d.h];
  const win = drawWindow(ctx, r, 'Greeting Card Creator — Help', { face: '#ece9e2' });
  const [x, y] = r;
  const lines = [
    ['Greeting Card Creator - browser-native edition', FONT_B],
    ['', FONT],
    ['1  Select Design   Choose a built-in card design, category, orientation and paper size.', FONT],
    ['2  Get Photo       Pick a local photo from this device. Photos never leave your device.', FONT],
    ['3  Add Title       Add your own wording with font, size, style, alignment, colour and shadow.', FONT],
    ['4  Import Clip Art Add up to five pieces of original clip art to the current page.', FONT],
    ['5  Show Inside     Edit the inside of the card, the built-in greeting and your message.', FONT],
    ['6  Print Preview   Preview the printed sheet, print or save as PDF, or export a PNG.', FONT],
    ['', FONT],
    ['New / Open / Save As   Manage projects. "Save As" downloads a self-contained .gcf project', FONT],
    ['                       file and can also keep a copy in browser drafts (IndexedDB). "Open"', FONT],
    ['                       lists browser drafts and opens .gcf files from this device.', FONT],
    ['Click the card to select a photo, title or clip art. Drag to move; drag a corner handle', FONT],
    ['to resize; drag the round stem to rotate. Use Flip (mirror) or the bin to remove it.', FONT],
    ['Double-click the photo, title or clip art to edit it again. Delete removes the selection.', FONT],
    ['', FONT],
    ['Card renders and project files are generated locally in your browser. No network transfer.', FONT],
  ];
  lines.forEach(([l, f], i) => drawText(ctx, l, x + 18, y + 40 + i * 17, { font: f, fill: i === 0 ? '#1d3f8f' : '#222' }));
  const okR = [d.x + L.ok.x, d.y + L.ok.y, L.ok.w, L.ok.h];
  actionButton(app, ctx, { id: 'help:ok', rect: okR, label: 'OK', action: 'closeTop', default: true });
  if (win.close) addRegion(app, { id: 'help:close', label: 'Close', rect: win.close, action: 'closeTop' });
}

// =====================================================================================
//  CONFIRM (Save changes?) and MESSAGE BOX
// =====================================================================================
function drawAlertIcon(ctx, x, y, kind = 'warn') {
  if (kind === 'warn') {
    ctx.save();
    const grad = ctx.createLinearGradient(0, y, 0, y + 24);
    grad.addColorStop(0, '#ffe66a'); grad.addColorStop(1, '#f4b21c');
    ctx.beginPath(); ctx.moveTo(x + 12, y + 1); ctx.lineTo(x + 24, y + 23); ctx.lineTo(x, y + 23); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = '#9a6b00'; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = '#1a1a1a'; ctx.font = FONT_B; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', x + 12, y + 16);
    ctx.restore();
  } else {
    ctx.save();
    const grad = ctx.createRadialGradient(x + 10, y + 8, 2, x + 12, y + 12, 14);
    grad.addColorStop(0, '#8fc4ff'); grad.addColorStop(1, '#1f5fd6');
    ctx.beginPath(); ctx.arc(x + 12, y + 12, 11, 0, Math.PI * 2); ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = '#17408f'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = FONT_B; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(kind === 'error' ? '×' : 'i', x + 12, y + 13);
    ctx.restore();
  }
}

function wrapLines(ctx, text, maxW, font) {
  ctx.font = font;
  const out = [];
  for (const para of String(text || '').split('\n')) {
    if (!para) { out.push(''); continue; }
    const words = para.split(' '); let cur = '';
    for (const wd of words) {
      const t = cur ? cur + ' ' + wd : wd;
      if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { out.push(cur); cur = wd; }
    }
    out.push(cur);
  }
  return out;
}

// Windows-XP style message box matching the original's look (reference: new-confirmation.png).
export function drawConfirm(app, ctx, e) {
  const L = app.cfg.layout.confirm; const d = L.dialog;
  const r = [d.x, d.y, d.w, d.h];
  const win = drawWindow(ctx, r, e.title || 'Greeting Card Creator', { face: '#f0f0f0', capH: 22 });
  const lines = wrapLines(ctx, e.message || 'The current project has been modified. Do you want to save it?', d.w - 100, FONT);
  drawAlertIcon(ctx, d.x + 22, d.y + 54, e.icon || 'warn');
  lines.slice(0, 4).forEach((l, i) => drawText(ctx, l, d.x + 62, d.y + 60 + i * 15, { font: FONT, fill: '#111' }));
  const labels = e.buttons || ['Yes', 'No', 'Cancel'];
  const rects = { Yes: L.yes, No: L.no, Cancel: L.cancel, OK: L.no };
  labels.forEach((lab) => {
    const rr = rects[lab] || L.no;
    const id = `confirm:${lab}`;
    actionButton(app, ctx, { id, rect: [d.x + rr.x, d.y + rr.y, rr.w, rr.h], label: lab, action: 'confirmChoice', payload: lab, default: e.defaultButton === lab, focus: e.focusButton === lab });
  });
  if (win.close) addRegion(app, { id: 'confirm:close', label: 'Cancel', rect: win.close, action: 'confirmCancel' });
}

export function drawMsgBox(app, ctx, e) {
  const M = app.cfg.layout.msgbox; const d = e.rect || M.dialog;
  const lines = wrapLines(ctx, e.message || '', d.w - 36, FONT);
  const needH = Math.max(114, 70 + lines.length * 15 + 44);
  const r = [d.x, d.y, e.rect ? d.h : Math.max(d.h, needH), d.w];
  const rr = [d.x, d.y, d.w, r[2]];
  drawWindow(ctx, rr, e.title || 'Greeting Card Creator', { face: '#f0f0f0', capH: 22 });
  if (e.icon !== 'none') drawAlertIcon(ctx, d.x + 20, d.y + 52, e.icon || 'info');
  const tx = e.icon === 'none' ? d.x + 18 : d.x + 58;
  lines.slice(0, 8).forEach((l, i) => drawText(ctx, l, tx, d.y + 54 + i * 15, { font: FONT, fill: '#111' }));
  const bw = 78, bh = 26; const bx = d.x + Math.round((d.w - bw) / 2) + (e.okRight ? Math.round(d.w * 0.22) : 0);
  const by = d.y + rr[2] - bh - 14;
  actionButton(app, ctx, { id: 'msgbox:ok', rect: [bx, by, bw, bh], label: e.okLabel || 'OK', action: 'msgboxOk', default: true });
}
