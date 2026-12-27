// Document model, project schema v1, validation and geometry helpers.
import { uid, nowIso, deepClone, canonicalJson } from './util.js';

export const SCHEMA = 'gc-native-project';
export const SCHEMA_VERSION = 1;

export const PAPERS = {
  letter: { id: 'letter', name: 'Letter Size', w: 5100, h: 6600, raw: '5100,6600,5100,6600,0,0,1,22' },
  a4: { id: 'a4', name: 'A4', w: 4960, h: 7015, raw: '4960,7015,4960,7015,0,0,1,0' },
};
export const PAPER_ORDER = ['letter', 'a4'];

// Card (= one folded page / half of the sheet) geometry in logical editor pixels for each paper.
export const CARD_RECTS = {
  letter: { x: 281, y: 77, w: 302, h: 468 },
  a4: { x: 267, y: 77, w: 330, h: 468 },
};
// Physical card (front half of the folded sheet) aspect ratio: width / height.
// Letter paper setting 5100 x 6600 (600 dpi units = 8.5 x 11 in); folding the 11 in width gives a 5.5 x 8.5 in card.
export function cardAspect(paper) {
  const p = PAPERS[paper] || PAPERS.letter;
  return (p.h / 2) / p.w;
}
// Full-resolution print pixel size (300 DPI) for one side of the folded card (portrait 5.5x8.5in / 148.5x210mm).
export function cardExportSize(paper) {
  return paper === 'a4' ? { w: 1754, h: 2480 } : { w: 1650, h: 2550 };
}
// Full unfolded sheet print size (300 DPI, landscape): Letter 11x8.5in, A4 297x210mm.
export function sheetExportSize(paper) {
  return paper === 'a4' ? { w: 3508, h: 2480 } : { w: 3300, h: 2550 };
}

export const DEFAULT_TEXT = {
  font: 'Arial', size: 0.0606, color: '#000000', bold: false, italic: false, align: 'center',
  shadow: { enabled: false, blur: 0.35, opacity: 0.6 },
};

export function createPhotoEntry(assetId, meta) {
  return {
    assetId,
    name: meta.name || 'Photo',
    mime: meta.mime || 'image/jpeg',
    width: meta.width || 0,
    height: meta.height || 0,
    // Normalized rect on the card (top-left x/y, width/height as fractions of card size).
    x: meta.x ?? 0.08, y: meta.y ?? 0.08, w: meta.w ?? 0.84, h: meta.h ?? 0.84,
    rotation: 0, flipH: false,
    brightness: 0, contrast: 0, // -100..100 sliders
    zoom: 1, offsetX: 0, offsetY: 0, // extra content transform inside the frame
    fit: 'mask', // 'mask' (clipped by design mask) or 'free'
  };
}

export function createPage() {
  return {
    designId: null,
    bestFit: true,
    photo: null,
    greeting: null, // { greetingId, visible }
    objects: [], // ordered layers: text | clipart | greeting
    selectedId: null,
    nextLabel: 1,
  };
}

export function createDoc(paper = 'letter', opts = {}) {
  const t = nowIso();
  return {
    schema: SCHEMA,
    version: SCHEMA_VERSION,
    id: uid('doc'),
    name: opts.name || 'Untitled',
    paper: PAPERS[paper] ? paper : 'letter',
    pages: { front: createPage(), inside: createPage() },
    createdAt: t,
    updatedAt: t,
  };
}

export function snapshotOf(doc) {
  return canonicalJson({ ...doc, updatedAt: '', createdAt: '' });
}

export class ProjectError extends Error {
  constructor(message, code = 'invalid') { super(message); this.name = 'ProjectError'; this.code = code; }
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const num = (v, d, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const bool = (v, d = false) => (typeof v === 'boolean' ? v : d);
const str = (v, d = '', max = 4000) => (typeof v === 'string' ? v.slice(0, max) : d);

function normalizeObject(o) {
  if (!isObj(o)) return null;
  const id = str(o.id, '', 80) || uid('obj');
  const common = {
    id,
    x: num(o.x, 0.3, -2, 3), y: num(o.y, 0.3, -2, 3),
    w: num(o.w, 0.4, 0.01, 3), h: num(o.h, 0.1, 0.01, 3),
    rotation: num(o.rotation, 0, -3600, 3600),
    flipH: bool(o.flipH, false),
  };
  if (o.type === 'text') {
    const sh = isObj(o.shadow) ? o.shadow : {};
    const out = {
      ...common, type: 'text', name: str(o.name, 'Text', 80),
      text: str(o.text, '', 2000),
      font: str(o.font, DEFAULT_TEXT.font, 80) || DEFAULT_TEXT.font,
      size: num(o.size, DEFAULT_TEXT.size, 0.006, 0.4),
      color: /^#[0-9a-fA-F]{6}$/.test(String(o.color)) ? String(o.color) : DEFAULT_TEXT.color,
      bold: bool(o.bold, false), italic: bool(o.italic, false),
      align: ['left', 'center', 'right'].includes(o.align) ? o.align : 'center',
      shadow: { enabled: bool(sh.enabled, false), blur: num(sh.blur, 0.35, 0, 2), opacity: num(sh.opacity, 0.6, 0, 1) },
    };
    // Remember the inside-page lower message slot so its placeholder does not come back after saving/reloading.
    if (o.slot === 'inside-lower') out.slot = 'inside-lower';
    return out;
  }
  if (o.type === 'clipart') {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(String(o.clipId))) return null;
    return { ...common, type: 'clipart', name: str(o.name, 'Clip Art', 80), clipId: String(o.clipId) };
  }
  if (o.type === 'greeting') {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(String(o.greetingId))) return null;
    return { ...common, type: 'greeting', name: str(o.name, 'Greeting', 80), greetingId: String(o.greetingId) };
  }
  return null;
}

function normalizePage(p) {
  const out = createPage();
  if (!isObj(p)) return out;
  if (typeof p.designId === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(p.designId)) out.designId = p.designId;
  out.bestFit = bool(p.bestFit, true);
  if (isObj(p.photo) && typeof p.photo.assetId === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(p.photo.assetId)) {
    const ph = p.photo;
    out.photo = {
      assetId: ph.assetId, name: str(ph.name, 'Photo', 200), mime: str(ph.mime, 'image/jpeg', 80),
      width: num(ph.width, 0, 0, 100000), height: num(ph.height, 0, 0, 100000),
      x: num(ph.x, 0.08, -3, 4), y: num(ph.y, 0.08, -3, 4), w: num(ph.w, 0.84, 0.01, 6), h: num(ph.h, 0.84, 0.01, 6),
      rotation: num(ph.rotation, 0, -3600, 3600), flipH: bool(ph.flipH, false),
      brightness: num(ph.brightness, 0, -100, 100), contrast: num(ph.contrast, 0, -100, 100),
      zoom: num(ph.zoom, 1, 0.1, 20), offsetX: num(ph.offsetX, 0, -5, 5), offsetY: num(ph.offsetY, 0, -5, 5),
      fit: ph.fit === 'free' ? 'free' : 'mask',
    };
  }
  if (isObj(p.greeting) && typeof p.greeting.greetingId === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(p.greeting.greetingId)) {
    out.greeting = { greetingId: p.greeting.greetingId, visible: bool(p.greeting.visible, true), auto: bool(p.greeting.auto, false) };
  }
  if (Array.isArray(p.objects)) {
    for (const o of p.objects.slice(0, 60)) {
      const n = normalizeObject(o);
      if (n) out.objects.push(n);
    }
  }
  out.nextLabel = Math.max(1, Math.floor(num(p.nextLabel, 1, 1, 999)));
  const sel = str(p.selectedId, '', 80);
  if (sel && (out.photo && sel === 'photo' || out.objects.some((o) => o.id === sel))) out.selectedId = sel;
  return out;
}

// Validate untrusted project JSON (from file or browser draft) into a clean document.
export function normalizeDoc(input) {
  if (!isObj(input)) throw new ProjectError('This file is not a Greeting Card Creator project.');
  if (input.schema !== SCHEMA) throw new ProjectError('The file is not a Greeting Card Creator project file.');
  if (input.version !== SCHEMA_VERSION) throw new ProjectError('This project file version is not supported by this build.');
  if (!isObj(input.pages) || !isObj(input.pages.front) || !isObj(input.pages.inside)) {
    throw new ProjectError('The project file is damaged (missing pages).');
  }
  const t = nowIso();
  const doc = {
    schema: SCHEMA, version: SCHEMA_VERSION,
    id: str(input.id, '', 80) || uid('doc'),
    name: (str(input.name, 'Untitled', 80) || 'Untitled').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ''),
    paper: PAPERS[input.paper] ? input.paper : 'letter',
    pages: { front: normalizePage(input.pages.front), inside: normalizePage(input.pages.inside) },
    createdAt: str(input.createdAt, t, 40), updatedAt: t,
  };
  if (isObj(input.assets)) {
    const assets = {};
    for (const [k, v] of Object.entries(input.assets)) {
      if (!/^[A-Za-z0-9_-]{1,60}$/.test(k) || !isObj(v)) continue;
      if (typeof v.data !== 'string' || !/^[A-Za-z0-9+/=]{8,}$/.test(v.data) && !v.data.startsWith('data:')) continue;
      assets[k] = { mime: str(v.mime, 'image/jpeg', 80), name: str(v.name, 'Photo', 200), width: num(v.width, 0, 0, 100000), height: num(v.height, 0, 0, 100000), data: v.data };
    }
    doc.assets = assets;
  }
  return doc;
}

// ----- object helpers -----
export function activePageName(app) { return app.page === 'inside' ? 'inside' : 'front'; }
export function getPage(doc, name) { return doc.pages[name]; }

export function findObject(page, id) {
  if (!page || !id) return null;
  if (id === 'photo') return page.photo;
  return page.objects.find((o) => o.id === id) || null;
}

export function removeObject(page, id) {
  if (id === 'photo') { page.photo = null; if (page.selectedId === 'photo') page.selectedId = null; return true; }
  const i = page.objects.findIndex((o) => o.id === id);
  if (i >= 0) { page.objects.splice(i, 1); if (page.selectedId === id) page.selectedId = null; return true; }
  return false;
}

export function nextLabel(page, base) {
  const n = page.nextLabel || 1;
  page.nextLabel = n + 1;
  return `${base} ${n}`;
}

// ----- hit testing in normalized page coordinates (used for selecting objects) -----
export function objectRect(o) {
  // For text objects the height is derived from content when rendering; stored h is a fallback.
  return { x: o.x, y: o.y, w: o.w, h: o.h };
}

export function pointInRotatedRect(px, py, r, margin = 0) {
  // r: {x,y,w,h,rotation} normalized; rotation in degrees around rect center.
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const a = -(r.rotation || 0) * Math.PI / 180;
  const dx = px - cx, dy = py - cy;
  const lx = dx * Math.cos(a) - dy * Math.sin(a);
  const ly = dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(lx) <= r.w / 2 + margin && Math.abs(ly) <= r.h / 2 + margin;
}

// Project file object (with embedded assets) built from doc + asset store.
export async function serializeProject(doc, assetStore) {
  const out = deepClone({ ...doc, updatedAt: nowIso() });
  const assets = {};
  const needed = new Set();
  for (const pg of Object.values(doc.pages)) if (pg.photo) needed.add(pg.photo.assetId);
  for (const id of needed) {
    const a = assetStore.get(id);
    if (!a) continue; // validated on save: caller checks for missing assets first
    assets[id] = {
      mime: a.mime || 'image/jpeg', name: a.name || 'Photo', width: a.width || 0, height: a.height || 0,
      data: a.base64 || null,
    };
    if (!assets[id].data) {
      const buf = new Uint8Array(await a.blob.arrayBuffer());
      let s = ''; const chunk = 0x8000;
      for (let i = 0; i < buf.length; i += chunk) s += String.fromCharCode.apply(null, buf.subarray(i, i + chunk));
      assets[id].data = btoa(s);
      a.base64 = assets[id].data;
    }
  }
  out.assets = assets;
  delete out.exportedWith;
  return out;
}
