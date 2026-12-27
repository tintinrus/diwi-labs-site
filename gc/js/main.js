// Application controller: boot, state machine, input routing, dialogs, persistence, export.
import {
  ORIGINAL_CONFIG, CONFIGS, SPRITES, resolveConfig, hit, hitArr, isMobileViewport,
} from './config.js';
import { drawMobileEditor, drawMobileStackEntry, computeMobileCardRect } from './ui-mobile.js';
import {
  PAPERS, SCHEMA, SCHEMA_VERSION, createDoc, createPage, createPhotoEntry, snapshotOf, normalizeDoc, serializeProject,
  ProjectError, cardAspect, cardExportSize, sheetExportSize, findObject, removeObject, nextLabel, DEFAULT_TEXT, pointInRotatedRect,
} from './model.js';
import { uid, nowIso, clamp, deepClone as clone, sanitizeFileName, downloadBlob, readFileAsArrayBuffer, dataUrlToBlob, base64ToBytes, raf2 } from './util.js';
import { Assets, bmpW, bmpH, UI_BOOT_SPRITES } from './assets.js';
import { composeCard, loadPageAssets, defaultPhotoFrame, maskPhotoBox, designRectNorm, measureTextLayout, wrapText, textObjectHeightNorm, LINE_HEIGHT_FACTOR } from './compose.js';
import { decodePhoto, PhotoError } from './photo.js';
import * as storage from './storage.js';
import { BUNDLED_FONTS } from './fonts.js';
import {
  drawEditor, drawWelcome, drawWelcomePaperList, drawDesign, drawDesignCategoryList, drawDesignPaperList, drawPhoto,
  drawPaperBackdrop, cardRect, cardRectForPaper, drawSelection, addRegion, sprite, capitalize, drawText, FONT, FONT_B, ff,
  selectionMetrics, selectionKnob,
} from './ui-core.js';
import {
  drawMessage, drawMessagePopup, drawClipart, drawClipartAlbumList, drawGreetings, drawGreetingsAlbumList, drawPrint,
  drawPrintPaperList, drawOptions, drawSaveAs, drawOpen, drawSend, drawHelp, drawConfirm, drawMsgBox,
} from './ui-dialogs.js';

const LANDSCAPE_ASPECT = 462 / 312;
const APP_TITLE = 'Greeting Card Creator';
const $ = (id) => document.getElementById(id);

export class App {
  constructor() {
    this.configName = 'original';
    this.cfg = resolveConfig();
    this.mobile = !!this.cfg.mobile;
    this.assets = new Assets('./assets/');
    this.doc = createDoc('letter');
    this.page = 'front';
    this.stack = [];
    this.mode = 'boot';
    this.regions = [];
    this.textInputs = [];
    this.currentLayer = 0;
    this.ui = { hoverId: null, pressedId: null, focusId: null };
    this.drag = null;
    this.state = { selectedText: null, designCategory: 'animals', designOrientation: 'portrait', clipCategory: 'clip-mania' };
    this.photoStore = new Map(); // assetId -> {blob, bitmap, width, height, name, mime, base64?}
    this.renderEpoch = 0;
    this.cardViews = { front: null, inside: null };
    this.previewCache = new Map();
    this.thumbCache = new Map();
    this.greetingThumbCache = new Map();
    this.clipThumbCache = new Map();
    this.clipFullCache = new Map();
    this.exportPreviews = { front: null, inside: null };
    this.toasts = [];
    this.undoStack = []; this.redoStack = [];
    this.dirty = false;
    this.savedSnapshot = '';
    this.fontList = ['Arial', 'Arial Black', 'Comic Sans MS', 'Courier New', 'Georgia', 'Impact', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
    this.textDefaults = { ...DEFAULT_TEXT, shadow: { ...DEFAULT_TEXT.shadow } };
    this._scheduled = false;
    this._composeTimer = null; this._composing = false; this._composePending = false;
    this._autosaveTimer = null;
    this._inputEls = new Map();
    this._renderedInputKeys = new Set();
    this._bound = false;
    this._renderCount = 0;
    this._composeInFlight = 0;
    this._touches = new Map(); // active touch/pen pointers (for two-finger pinch/rotate on objects)
    this.readyPromise = new Promise((resolve) => { this._readyResolve = resolve; });
    this.build = 'native-lab-2026-12-26.7';
  }

  // ------------------------------------------------------------------ boot
  async boot() {
    this.viewport = $('viewport'); this.stage = $('stage'); this.canvas = $('screen'); this.ctx = this.canvas.getContext('2d');
    this.loadingEl = $('loading'); this.relaunchEl = $('relaunch'); this.overlayEl = $('overlay'); this.a11yEl = $('a11y');
    this.filePhoto = $('file-photo'); this.fileProject = $('file-project');
    this.liveEl = $('live');
    // visible loading overlay only when loading takes a moment (show immediately: black viewport with progress bar)
    this.setLoading(true, 0);
    this.applyStageSize();
    this.bindGlobalEvents();
    const fontsPromise = this.ensureFonts();

    await storage.initStorage();
    this.autoSaveEnabled = await storage.getSetting('autosave', true);
    const dontShow = !! (await storage.getSetting('dontShowWelcome', false));
    this.dontShowAtBoot = dontShow;
    const layoutPref = await storage.getSetting('layoutConfig', null);
    // resolve config: URL ?config= beats saved preference; otherwise auto (mobile reflow on phones / portrait touch devices)
    const cfg = resolveConfig(undefined, layoutPref);
    this.mobile = !!cfg.mobile;
    if (cfg.id !== this.cfg.id) { this.cfg = cfg; this.applyStageSize(); }

    try {
      await this.assets.init((loaded, total, label) => {
        this.setLoading(true, total > 0 ? Math.min(1, loaded / total) : null);
      });
    } catch (e) {
      this.showFatal('Could not load the application assets. ' + (e && e.message ? e.message : '') + ' — check your connection and reload.');
      return;
    }
    // Wait for the bundled fonts so the first paint and the first composed card use the real typefaces.
    await Promise.race([fontsPromise, new Promise((r) => setTimeout(r, 3500))]);
    if (!this._fontsLoaded) this._fontsDirty = true;
    this.build = this.assets.build || this.assets.catalog?.build || 'unknown';
    // Restore last draft if any
    let restored = false;
    try {
      const lastId = await storage.getSetting('lastDocId', null);
      if (lastId) {
        const proj = await storage.loadDraft(lastId);
        if (proj) {
          try { await this.adoptProject(proj, { fromDraft: true }); restored = true; } catch (e) { restored = false; }
        }
      }
    } catch (e) { restored = false; }
    if (!restored) {
      this.doc = createDoc('letter');
      this.afterDocReplaced();
      if (!dontShow) this.stack.push(this.makeWelcome());
    } else {
      this.stack = [];
    }
    this.mode = 'running';
    this.relaunchEl.hidden = true;
    this.stage.style.display = '';
    this.canvas.style.visibility = 'visible';
    this.updateCardViews();
    // First paint must succeed before the loading UI disappears or ready resolves.
    this.renderAll();
    this.exposeTestApi();
    if (this._readyResolve) this._readyResolve(true);
    window.dispatchEvent(new CustomEvent('gc-ready', { detail: { version: this.build } }));
  }

  applyStageSize() {
    const W = this.cfg.view.width, H = this.cfg.view.height;
    this.W = W; this.H = H;
    for (const el of [this.stage, this.canvas, this.overlayEl, this.a11yEl]) {
      if (!el) continue;
      el.style.width = W + 'px'; el.style.height = H + 'px';
    }
    // Force the next layout to allocate the backing store for the new logical size.
    this.backW = 0; this.backH = 0;
    this.layoutStage();
  }

  layoutStage() {
    if (!this.viewport) return;
    const vv = window.visualViewport;
    const vw = Math.max(1, vv ? vv.width : window.innerWidth);
    const vh = Math.max(1, vv ? vv.height : window.innerHeight);
    const ox = vv ? vv.offsetLeft : 0, oy = vv ? vv.offsetTop : 0;
    const W = this.W || 800, H = this.H || 600;
    const s = Math.min(vw / W, vh / H);
    const tx = (vw - s * W) / 2 + ox, ty = (vh - s * H) / 2 + oy;
    this.stage.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    this.scale = s;
    for (const el of this._inputEls.values()) this.sizeInputFont(el);
    // CSS and all input coordinates remain logical. Rasterize at the displayed
    // size in device pixels so text and vector controls stay sharp on Retina.
    const k = clamp(s * (window.devicePixelRatio || 1), 1, 4);
    const currentK = this.backW / W;
    if (!this.backW || this.backH === 0 || Math.abs(k - currentK) / currentK > 0.02) {
      this.backW = Math.round(W * k); this.backH = Math.round(H * k);
      this.canvas.width = this.backW; this.canvas.height = this.backH;
      this.invalidate();
    }
  }

  scheduleStageLayout() {
    if (this._layoutScheduled) return;
    this._layoutScheduled = true;
    requestAnimationFrame(() => { this._layoutScheduled = false; this.layoutStage(); });
  }

  keyboardLayout() {
    this.scheduleStageLayout();
    // Safari animates the keyboard and its visual viewport over several frames.
    setTimeout(() => this.scheduleStageLayout(), 50);
    setTimeout(() => this.scheduleStageLayout(), 300);
  }

  setLoading(on, frac) {
    if (!this.loadingEl) return;
    this.loadingEl.hidden = !on;
    if (!on) return;
    const track = this.loadingEl.querySelector('.loading-track'), fill = this.loadingEl.querySelector('.loading-fill'), pct = this.loadingEl.querySelector('.loading-pct');
    if (frac === null || frac === undefined) { track.classList.add('indeterminate'); pct.textContent = ''; track.removeAttribute('aria-valuenow'); }
    else {
      track.classList.remove('indeterminate');
      const p = Math.round(clamp(frac, 0, 1) * 100);
      fill.style.width = p + '%'; pct.textContent = p + '%'; track.setAttribute('aria-valuenow', String(p));
    }
  }

  showFatal(msg) {
    this.mode = 'fatal';
    this.fatalMsg = msg;
    window.dispatchEvent(new CustomEvent('gc-startup-error', { detail: msg }));
    this._readyResolve(false);
  }

  makeWelcome() {
    return { type: 'welcome', fullscreen: false, paper: this.doc.paper || 'letter', dontShow: !!this.dontShowAtBoot, hoverRow: null };
  }

  // ------------------------------------------------------------------ doc / change management
  makePhotoBmp(page) {
    if (!page || !page.photo) return null;
    const ent = this.photoStore.get(page.photo.assetId);
    return ent ? ent.bitmap : null;
  }

  orientation() {
    const d = this.doc.pages.front.designId ? this.assets.designs.get(this.doc.pages.front.designId) : null;
    return d && d.orientation === 'landscape' ? 'landscape' : 'portrait';
  }
  docAspect() { return this.orientation() === 'landscape' ? LANDSCAPE_ASPECT : cardAspect(this.doc.paper); }

  cardRect() {
    if (this.mobile) return computeMobileCardRect(this);
    if (this.orientation() === 'landscape') return LANDSCAPE_RECT;
    return cardRectForPaper(this, this.doc.paper);
  }

  afterDocReplaced() {
    this.savedSnapshot = snapshotOf(this.doc);
    this.dirty = false;
    this.undoStack = []; this.redoStack = [];
    this.page = 'front';
    this.renderEpoch++;
    this.previewCache.clear();
    this.updateCardViews();
  }

  // Capture current doc for undo before a mutation.
  beginChange() { this._pendingUndo = snapshotOf(this.doc); }

  commit({ undo = true, autosave = true, compose = true } = {}) {
    if (undo && this._pendingUndo !== undefined && this._pendingUndo !== null) {
      if (this._pendingUndo !== snapshotOf(this.doc)) {
        this.undoStack.push(this._pendingUndo);
        if (this.undoStack.length > 40) this.undoStack.shift();
        this.redoStack = [];
      }
    }
    this._pendingUndo = null;
    this.doc.updatedAt = nowIso();
    this.dirty = snapshotOf(this.doc) !== this.savedSnapshot;
    this.renderEpoch++;
    if (compose) this.updateCardViews();
    if (autosave) this.scheduleAutosave();
    this.scheduleRender();
  }

  undo() {
    if (!this.undoStack.length) return false;
    const cur = snapshotOf(this.doc);
    const prev = this.undoStack.pop();
    this.redoStack.push(cur);
    const restored = JSON.parse(prev);
    // keep runtime-only pagination consistent
    this.doc = restored;
    this.page = this.page === 'inside' ? 'inside' : 'front';
    // drop stale selection ids
    const pg = this.doc.pages[this.page];
    if (pg.selectedId && !(pg.selectedId === 'photo' && pg.photo) && !pg.objects.some((o) => o.id === pg.selectedId)) pg.selectedId = null;
    this.dirty = snapshotOf(this.doc) !== this.savedSnapshot;
    this.renderEpoch++;
    this.updateCardViews();
    this.scheduleAutosave();
    this.scheduleRender();
    return true;
  }
  redo() {
    if (!this.redoStack.length) return false;
    const cur = snapshotOf(this.doc);
    const next = this.redoStack.pop();
    this.undoStack.push(cur);
    this.doc = JSON.parse(next);
    this.page = this.page === 'inside' ? 'inside' : 'front';
    this.dirty = snapshotOf(this.doc) !== this.savedSnapshot;
    this.renderEpoch++;
    this.updateCardViews();
    this.scheduleAutosave();
    this.scheduleRender();
    return true;
  }

  scheduleAutosave() {
    if (!this.autoSaveEnabled) return;
    if (this._autosaveTimer) clearTimeout(this._autosaveTimer);
    this._autosaveTimer = setTimeout(() => { this._autosaveTimer = null; this.autosaveNow().catch(() => {}); }, 800);
  }
  async autosaveNow() {
    if (!this.autoSaveEnabled) return;
    // Skip pristine blank docs
    if (!this.doc.pages.front.designId && !this.doc.pages.front.photo && !this.doc.pages.inside.objects.length && this.doc.name === 'Untitled') return;
    try {
      const proj = await serializeProject(this.doc, this.photoStore);
      for (const [k, a] of Object.entries(proj.assets)) { /* ensure base64 cached */ }
      await storage.saveDraft(proj);
      await storage.setSetting('lastDocId', this.doc.id);
    } catch (e) { /* autosave is best-effort */ }
  }
  async saveDraftProject() {
    const proj = await serializeProject(this.doc, this.photoStore);
    const res = await storage.saveDraft(proj);
    await storage.setSetting('lastDocId', this.doc.id);
    return res;
  }

  // ------------------------------------------------------------------ composition / previews
  thumb(item) { // generic cached thumbnail for design items
    if (this.thumbCache.has(item.id)) return this.thumbCache.get(item.id);
    this.thumbCache.set(item.id, null);
    Promise.resolve(this.assets.bitmap(item.thumb)).then((b) => { this.thumbCache.set(item.id, b); this.invalidate(); }).catch(() => {});
    return null;
  }
  loadThumb(d) { return this.thumb(d); }
  clipThumb(clip) {
    if (this.clipThumbCache.has(clip.id)) return this.clipThumbCache.get(clip.id);
    this.clipThumbCache.set(clip.id, null);
    Promise.resolve(this.assets.bitmap(clip.thumb)).then((b) => { this.clipThumbCache.set(clip.id, b); this.invalidate(); }).catch(() => {});
    return null;
  }
  clipFull(clip) {
    if (this.clipFullCache.has(clip.id)) return this.clipFullCache.get(clip.id);
    this.clipFullCache.set(clip.id, null);
    Promise.resolve(this.assets.bitmap(clip.src)).then((b) => { this.clipFullCache.set(clip.id, b); this.invalidate(); }).catch(() => {});
    return null;
  }
  greetingThumb(g) {
    if (this.greetingThumbCache.has(g.id)) return this.greetingThumbCache.get(g.id);
    this.greetingThumbCache.set(g.id, null);
    Promise.resolve(this.assets.bitmap(g.thumb)).then((b) => { this.greetingThumbCache.set(g.id, b); this.invalidate(); }).catch(() => {});
    return null;
  }

  // ------------------------------------------------------------------ bundled fonts
  // The original program drew its text with the Windows system fonts (Comic Sans MS, Georgia, Impact, ...).
  // They are bundled as TTF subsets (app/assets/fonts, list in js/fonts.js) and registered explicitly through the
  // FontFace API from fetched ArrayBuffers (falling back to URL sources) — the most reliable path on iOS Safari,
  // independent of CSS @font-face parsing/ordering. Failed faces are retried once with a cache-busting URL.
  // This resolves once every face has been attempted; boot waits for it (with a cap) and a late finish refreshes
  // the composed card views. GC.fontStatus() reports the result for diagnostics.
  ensureFonts() {
    if (this._fontsPromise) return this._fontsPromise;
    this._fontsPromise = (async () => {
      const status = { supported: typeof FontFace !== 'undefined' && !!(document.fonts && document.fonts.add), total: BUNDLED_FONTS.length, loaded: 0, failed: [] };
      this.fontStatus = status;
      if (!status.supported) { this._fontsLoaded = true; return status; }
      const relUrl = (f, bust) => this.assets.url('fonts/' + f.file) + (bust ? `?r=${encodeURIComponent(this.build)}` : '');
      const loadOne = async (f, bust) => {
        let face = null;
        try {
          const url = new URL(relUrl(f, bust), document.baseURI).href;
          const desc = { weight: f.weight, style: f.style, display: 'swap' };
          let src;
          try {
            const res = await fetch(url, { cache: bust ? 'reload' : 'default' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            src = await res.arrayBuffer();
          } catch (e) { src = `url("${url}")`; }
          try { face = new FontFace(f.family, src, desc); }
          catch (e) { face = new FontFace(f.family, `url("${url}")`, desc); }
          document.fonts.add(face);
          await face.load();
          return true;
        } catch (e) {
          if (face) { try { document.fonts.delete(face); } catch (e2) {} }
          return false;
        }
      };
      try {
        const results = await Promise.all(BUNDLED_FONTS.map((f) => loadOne(f, false)));
        const failedIdx = [];
        results.forEach((ok, i) => { if (ok) status.loaded++; else failedIdx.push(i); });
        if (failedIdx.length) {
          await new Promise((r) => setTimeout(r, 900));
          const retry = await Promise.all(failedIdx.map((i) => loadOne(BUNDLED_FONTS[i], true)));
          retry.forEach((ok, j) => { if (ok) status.loaded++; else { const f = BUNDLED_FONTS[failedIdx[j]]; status.failed.push(`${f.family} ${f.weight} ${f.style}`); } });
        }
        try { if (document.fonts.ready) await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 800))]); } catch (e) {}
      } catch (e) {}
      this._fontsLoaded = true;
      if (this._fontsDirty) { this._fontsDirty = false; this.refreshForFonts(); }
      return status;
    })();
    return this._fontsPromise;
  }
  // Recompose the card views / previews after fonts arrive (e.g. if the boot timeout expired first).
  refreshForFonts() {
    this.renderEpoch++;
    this.previewCache.clear();
    this.photoPreviewCanvas = null;
    this.cardViews = { front: null, inside: null };
    this.updateCardViews();
    this.invalidate();
  }

  async updateCardViews() {
    await this.ensureFonts();
    const epoch = this.renderEpoch;
    this._composeInFlight = (this._composeInFlight || 0) + 1;
    try {
      for (const pageName of ['front', 'inside']) {
        const page = this.doc.pages[pageName];
        const params = { assets: this.assets, doc: this.doc, pageName, paper: this.doc.paper, aspect: this.docAspect(), width: 604, photoBmp: this.makePhotoBmp(page) };
        params.height = Math.round(604 / this.docAspect());
        try {
          const res = await composeCard(params);
          if (epoch === this.renderEpoch || !this.cardViews[pageName]) {
            this.cardViews[pageName] = { paper: this.doc.paper, epoch, canvas: res.canvas, aspect: params.aspect };
          }
        } catch (e) { console.warn('compose failed', pageName, e); }
      }
    } finally {
      this._composeInFlight = Math.max(0, (this._composeInFlight || 0) - 1);
    }
    this.invalidate();
  }

  previewCanvas(key, factory) {
    if (this.previewCache.has(key)) return this.previewCache.get(key);
    this.previewCache.set(key, null);
    Promise.resolve().then(factory).then((r) => { this.previewCache.set(key, r && r.canvas ? r.canvas : r); this.invalidate(); }).catch(() => {});
    return null;
  }

  async renderDesignPreview(designId, paper, bestFit, landscape) {
    await this.ensureFonts();
    const tmp = clone(this.doc);
    tmp.paper = paper; tmp.pages.front.designId = designId; tmp.pages.front.bestFit = bestFit; tmp.pages.front.photo = null; tmp.pages.front.objects = []; tmp.pages.inside.objects = []; tmp.pages.inside.greeting = null;
    const aspect = landscape ? LANDSCAPE_ASPECT : cardAspect(paper);
    const width = 604, height = Math.round(width / aspect);
    const res = await composeCard({ assets: this.assets, doc: tmp, pageName: 'front', paper, aspect, width, height });
    return res.canvas;
  }

  async renderPhotoPreview(entry) {
    await this.ensureFonts();
    // Preview the current page with the pending photo config applied (for the Get Photo dialog).
    const tmp = clone(this.doc);
    const pg = tmp.pages[this.page];
    const f = entry.frame;
    if (entry.pending && f) {
      pg.photo = { assetId: entry.pending.assetId, name: entry.pending.name, mime: entry.pending.mime, width: entry.pending.width, height: entry.pending.height, x: f.x, y: f.y, w: f.w, h: f.h, rotation: f.rotation || 0, flipH: !!f.flipH, brightness: entry.brightness || 0, contrast: entry.contrast || 0, zoom: entry.zoom || 1, offsetX: entry.offsetX || 0, offsetY: entry.offsetY || 0, fit: f.fit || 'mask' };
    } else if (entry.photo && pg.photo) {
      pg.photo = clone(pg.photo);
    }
    const aspect = this.docAspect();
    const photoBmp = entry.pending ? (this.photoStore.get(entry.pending.assetId)?.bitmap || null) : this.makePhotoBmp(pg);
    const res = await composeCard({ assets: this.assets, doc: tmp, pageName: this.page, paper: tmp.paper, aspect, width: 604, height: Math.round(604 / aspect), photoBmp });
    this.photoPreviewCanvas = res.canvas;
    this.invalidate();
    return res.canvas;
  }

  // ------------------------------------------------------------------ render loop
  invalidate() {
    if (this._scheduled) return;
    this._scheduled = true;
    requestAnimationFrame(() => { this._scheduled = false; try { this.renderAll(); } catch (e) { console.error('render error', e); } });
  }
  scheduleRender() { this.invalidate(); }

  drawBase(ctx) {
    if (this.mobile) { drawMobileEditor(this, ctx); return; }
    if (this.cfg.features.experimental && this.W !== 800) {
      // experimental layout: fill the enlarged window with the original editor background texture colour
      ctx.fillStyle = '#ecebe6'; ctx.fillRect(0, 0, this.W, this.H);
    }
    drawEditor(this, ctx);
    // window title bar buttons (help + close); minimize is intentionally omitted (browser cannot minimize itself)
    const tb = this.cfg.layout.titlebar;
    addRegion(this, { id: 'win:help', label: 'Help', rect: [tb.help.x, tb.help.y, tb.help.w, tb.help.h], action: 'openHelp' });
    addRegion(this, { id: 'win:close', label: 'Close', rect: [tb.close.x, tb.close.y, tb.close.w, tb.close.h], action: 'requestClose' });
  }

  drawStackEntry(entry, ctx) {
    if (this.mobile) { drawMobileStackEntry(this, ctx, entry); return; }
    switch (entry.type) {
      case 'welcome': drawWelcome(this, ctx, entry); break;
      case 'welcomePaperList': drawWelcomePaperList(this, ctx, this.findStack('welcome') || { paper: 'letter' }); break;
      case 'design': drawDesign(this, ctx, entry); break;
      case 'designCategoryList': drawDesignCategoryList(this, ctx, entry); break;
      case 'designPaperList': drawDesignPaperList(this, ctx, entry); break;
      case 'photo': drawPhoto(this, ctx, entry); break;
      case 'message': drawMessage(this, ctx, entry); break;
      case 'msgPopup': drawMessagePopup(this, ctx, entry); break;
      case 'clipart': drawClipart(this, ctx, entry); break;
      case 'clipartAlbumList': drawClipartAlbumList(this, ctx, entry); break;
      case 'greetings': drawGreetings(this, ctx, entry); break;
      case 'greetingsAlbumList': drawGreetingsAlbumList(this, ctx, entry); break;
      case 'print': drawPrint(this, ctx, entry); break;
      case 'printPaperList': drawPrintPaperList(this, ctx, entry); break;
      case 'options': drawOptions(this, ctx, entry); break;
      case 'saveas': drawSaveAs(this, ctx, entry); break;
      case 'open': drawOpen(this, ctx, entry); break;
      case 'send': drawSend(this, ctx, entry); break;
      case 'help': drawHelp(this, ctx, entry); break;
      case 'confirm': drawConfirm(this, ctx, entry); break;
      case 'msgbox': drawMsgBox(this, ctx, entry); break;
      case 'tbColor': this.drawTbColor(ctx, entry); break;
      default: break;
    }
  }

  drawTbColor(ctx, entry) {
    const cols = 8, sw = 18, sh = 18; const r = [entry.x, entry.y, cols * sw + 8, 2 * sh + 8];
    ctx.fillStyle = '#5c5a57'; ctx.fillRect(r[0] - 1, r[1] - 1, r[2] + 2, r[3] + 2);
    ctx.fillStyle = '#ece9e2'; ctx.fillRect(r[0], r[1], r[2], r[3]);
    const PAL = ['#000000', '#404040', '#808080', '#c0c0c0', '#ffffff', '#7f0000', '#ff0000', '#ff8000', '#ffff00', '#80ff00', '#008000', '#00ff80', '#00ffff', '#0080ff', '#0000ff', '#8000ff'];
    PAL.forEach((c, i) => {
      const cx = r[0] + 4 + (i % cols) * sw, cy = r[1] + 4 + Math.floor(i / cols) * sh;
      ctx.fillStyle = c; ctx.fillRect(cx, cy, sw - 2, sh - 2); ctx.strokeStyle = '#555'; ctx.strokeRect(cx + 0.5, cy + 0.5, sw - 3, sh - 3);
      addRegion(this, { id: `tbcol:${i}`, label: c, rect: [cx, cy, sw - 2, sh - 2], action: 'tbPickColor', payload: c });
    });
  }

  renderAll() {
    const ctx = this.ctx;
    if (this.mode !== 'running') return;
    ctx.setTransform(this.backW / this.W, 0, 0, this.backH / this.H, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    this.regions = []; this.textInputs = [];
    let start = 0; let fullscreen = false;
    for (let i = 0; i < this.stack.length; i++) if (this.stack[i].fullscreen) { start = i; fullscreen = true; }
    if (!fullscreen) { this.currentLayer = 0; this.drawBase(ctx); }
    for (let i = start; i < this.stack.length; i++) {
      this.currentLayer = i + 1;
      this.drawStackEntry(this.stack[i], ctx);
    }
    this.drawToasts(ctx);
    this.drawFocusRings(ctx);
    this.syncPhotoPicker();
    this.syncA11y();
    this.syncInputs();
    this._renderCount++;
    window.dispatchEvent(new CustomEvent('gc-frame', { detail: { layer: this.stack.length } }));
  }

  drawFocusRings(ctx) {
    if (!this.ui.focusId) return;
    const r = this.regions.find((x) => x.id === this.ui.focusId && x.layer === this.stack.length);
    if (!r || r.disabled) return;
    const [x, y, w, h] = r.rect;
    ctx.save(); ctx.strokeStyle = 'rgba(30,30,30,0.8)'; ctx.setLineDash([1, 1]); ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(x) + 3.5, Math.round(y) + 3.5, Math.round(w) - 7, Math.round(h) - 7); ctx.restore();
  }

  drawToasts(ctx) {
    const now = performance.now();
    this.toasts = this.toasts.filter((t) => t.until > now);
    // Mobile sheets use nearly the entire screen. Defer the toast until the
    // editor is visible so it cannot cover a dialog control.
    if (!this.toasts.length || (this.mobile && this.stack.length)) return;
    const t = this.toasts[this.toasts.length - 1];
    ctx.save(); ctx.font = FONT; const w = Math.min(this.W - 40, ctx.measureText(t.text).width + 34); const h = 26; const x = Math.round((this.W - w) / 2), y = this.H - (this.mobile ? 30 : 44);
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
    ctx.fillStyle = '#fffbe6'; ctx.fillRect(x, y, w, h); ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#b9a44a'; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    drawText(ctx, t.text, x + w / 2, y + h / 2 + 1, { font: FONT, fill: '#3a3210', align: 'center', baseline: 'middle', maxWidth: w - 12 }); ctx.restore();
  }

  toast(text) {
    this.toasts.push({ text, until: performance.now() + 2600 });
    this.invalidate();
    // A quiet editor still needs a frame to remove the expired toast.
    setTimeout(() => this.invalidate(), 2650);
  }

  // ------------------------------------------------------------------ DOM sync: a11y buttons + text inputs
  sizeInputFont(el) {
    const base = el._gcFontSize || '12px';
    const n = parseFloat(base);
    // Safari zooms focused fields below 16 CSS pixels. Compensate for the
    // stage scale when the keyboard reduces the available viewport.
    el.style.fontSize = this.mobile && Number.isFinite(n) && (this.scale || 1) * n < 16
      ? (16 / (this.scale || 1)) + 'px' : base;
  }

  syncPhotoPicker() {
    // A canvas pointerup followed by a synthetic click can lose user activation
    // on iOS. Let the browser handle the actual tap on its file control.
    const picker = this.filePhoto;
    const r = this.regions.find(r => r.layer === this.stack.length && r.id === 'photo:add' && !r.disabled);
    picker.hidden = !r;
    if (!r) return;
    const [x, y, w, h] = r.rect;
    picker.style.left = x + 'px'; picker.style.top = y + 'px';
    picker.style.width = w + 'px'; picker.style.height = h + 'px';
    picker.setAttribute('aria-label', r.label);
  }

  syncA11y() {
    const host = this.a11yEl; if (!host) return;
    const active = this.regions.filter((r) => r.layer === this.stack.length && r.id && r.id !== 'photo:add' && !r.passThrough && r.regionKind !== 'card' && r.regionKind !== 'slider' && r.regionKind !== 'scrollTrack');
    const sig = active.map((r) => `${r.id}|${r.label}|${r.disabled ? 1 : 0}|${r.rect.join(',')}`).join(';');
    if (sig === this._a11ySig) return;
    this._a11ySig = sig;
    host.textContent = '';
    const W = this.W, H = this.H;
    for (const r of active) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = r.label || r.id; b.dataset.regionId = r.id;
      if (r.disabled) b.setAttribute('aria-disabled', 'true');
      b.style.left = (r.rect[0] / W * 100) + '%'; b.style.top = (r.rect[1] / H * 100) + '%';
      b.style.width = (r.rect[2] / W * 100) + '%'; b.style.height = (r.rect[3] / H * 100) + '%';
      b.addEventListener('click', (ev) => { ev.preventDefault(); if (!r.disabled) this.dispatch(r.action, r.payload, r); });
      host.appendChild(b);
    }
  }

  syncInputs() {
    const specs = new Map(this.textInputs.map((s) => [s.key, s]));
    for (const s of this.textInputs) {
      let el = this._inputEls.get(s.key);
      if (!el) {
        el = document.createElement(s.multiline ? 'textarea' : 'input');
        if (!s.multiline) el.type = 'text';
        el.className = 'gc-input' + (s.className ? ' ' + s.className : '');
        el.setAttribute('aria-label', s.label || s.key);
        el.autocapitalize = 'off'; el.autocomplete = 'off'; el.spellcheck = false;
        el.addEventListener('input', () => { this.onTextInput(s.key, el.value); });
        el.addEventListener('keydown', (ev) => { this.onInputKey(ev, s.key); });
        el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
        el.addEventListener('focus', () => this.keyboardLayout());
        el.addEventListener('blur', () => this.keyboardLayout());
        this.overlayEl.appendChild(el);
        this._inputEls.set(s.key, el);
      }
      const [x, y, w, h] = s.rect;
      el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.width = w + 'px'; el.style.height = h + 'px';
      el.style.fontFamily = s.fontFamily || 'Tahoma, "Microsoft Sans Serif", Arial, sans-serif';
      el._gcFontSize = s.fontSize || '12px'; this.sizeInputFont(el);
      el.style.fontWeight = s.fontWeight || 'normal'; el.style.fontStyle = s.fontStyle || 'normal';
      el.style.color = s.color || '#000'; el.style.lineHeight = s.lineHeight || (s.multiline ? '1.25' : 'normal');
      const focused = document.activeElement === el;
      if (!focused || s.forceValue) { if (el.value !== s.value) el.value = s.value; }
      if (s.selectAll && !el._didSelect) { el._didSelect = true; requestAnimationFrame(() => { try { el.focus(); el.select(); } catch (e) {} }); }
      else if (s.focus && !focused && !el.dataset.noFocus) { el.dataset.noFocus = '1'; requestAnimationFrame(() => { try { el.focus(); el.select(); } catch (e) {} }); }
    }
    for (const [key, el] of [...this._inputEls]) {
      if (!specs.has(key)) { try { el.remove(); } catch (e) {} this._inputEls.delete(key); }
    }
  }
  blurInputs() { for (const el of this._inputEls.values()) { try { el.blur(); } catch (e) {} } if (document.activeElement && document.activeElement.blur) { try { document.activeElement.blur(); } catch (e) {} } }
  clearInputs() { for (const [, el] of this._inputEls) { try { el.remove(); } catch (e) {} } this._inputEls.clear(); }

  onTextInput(key, value) {
    const top = this.top();
    if (key === 'message:text') { if (top && top.type === 'message') top.text = value; }
    else if (key === 'saveas:name') { if (top && top.type === 'saveas') { top.name = value; top.error = null; top.focusName = false; this.invalidate(); } }
  }
  onInputKey(ev, key) {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      if (key === 'saveas:name') { ev.preventDefault(); this.dispatch('saveasOk'); }
      else if (key === 'message:text' && (!this.mobile || ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); this.dispatch('messageOk'); }
    } else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); this.handleEscape(); }
    else if (ev.key === 'Tab' && key === 'message:text') { ev.preventDefault(); this.blurInputs(); }
    ev.stopPropagation();
  }

  // ------------------------------------------------------------------ stack helpers
  top() { return this.stack[this.stack.length - 1] || null; }
  findStack(type) { for (let i = this.stack.length - 1; i >= 0; i--) if (this.stack[i].type === type) return this.stack[i]; return null; }
  push(entry) { this.stack.push(entry); if (entry.onOpen) entry.onOpen(); this.ui.hoverId = null; this.ui.pressedId = null; this.invalidate(); return entry; }
  pop() { const e = this.stack.pop(); this.ui.hoverId = null; this.ui.pressedId = null; if (e && e.fullscreen) { /* base composes already */ } this.invalidate(); return e; }
  removeTypes(types) { this.stack = this.stack.filter((e) => !types.includes(e.type)); this.invalidate(); }

  // ------------------------------------------------------------------ hit testing
  regionAt(x, y) {
    let best = null;
    for (let i = this.regions.length - 1; i >= 0; i--) {
      const r = this.regions[i];
      if (r.layer !== this.stack.length) continue;
      if (!r.id && r.regionKind !== 'scrollTrack' && r.regionKind !== 'slider') continue;
      if (hitArr(r.rect, x, y)) { best = r; break; }
    }
    return best;
  }
  topAt(x, y, layer) { // topmost enabled region at point (for hover)
    for (let i = this.regions.length - 1; i >= 0; i--) {
      const r = this.regions[i];
      if (r.layer !== (layer ?? this.stack.length)) continue;
      if (hitArr(r.rect, x, y)) return r;
    }
    return null;
  }

  // ------------------------------------------------------------------ pointer input
  canvasPoint(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * this.W, y: (e.clientY - r.top) / r.height * this.H };
  }

  bindGlobalEvents() {
    if (this._bound) return; this._bound = true;
    const cv = this.canvas;
    cv.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    cv.addEventListener('pointermove', (e) => this.onPointerMove(e));
    cv.addEventListener('pointerup', (e) => this.onPointerUp(e));
    cv.addEventListener('pointercancel', (e) => this.onPointerCancel(e));
    cv.addEventListener('pointerleave', () => { if (!this.drag && this.ui.hoverId) { this.ui.hoverId = null; this.invalidate(); } });
    cv.addEventListener('dblclick', (e) => this.onDblClick(e));
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    window.addEventListener('resize', () => this.scheduleStageLayout());
    window.addEventListener('orientationchange', () => { this.scheduleStageLayout(); setTimeout(() => this.scheduleStageLayout(), 200); });
    // Keep the fixed application shell at the document origin. Visual
    // viewport panning is handled independently by its scroll event.
    window.addEventListener('scroll', () => {
      if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
      this.scheduleStageLayout();
    }, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => this.scheduleStageLayout());
      window.visualViewport.addEventListener('scroll', () => this.scheduleStageLayout());
    }
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    $('btn-reopen').addEventListener('click', () => this.relaunch());
    this.filePhoto.addEventListener('change', () => this.onPhotoFileChosen());
    this.filePhoto.addEventListener('click', () => { this.filePhoto.value = ''; });
    this.filePhoto.addEventListener('cancel', () => this.filePhoto.blur());
    for (const name of ['pointerdown', 'pointerup', 'pointercancel', 'pointerleave']) {
      this.filePhoto.addEventListener(name, () => {
        this.ui.pressedId = name === 'pointerdown' ? 'photo:add' : null;
        this.invalidate();
      });
    }
    this.fileProject.addEventListener('change', () => this.onProjectFileChosen());
    window.addEventListener('pagehide', () => { if (this.autoSaveEnabled && this.dirty) { try { this.saveDraftProject(); } catch (e) {} } });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && this.autoSaveEnabled && this.dirty) this.autosaveNow().catch(() => {}); });
  }

  onPointerDown(e) {
    if (this.mode !== 'running') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const { x, y } = this.canvasPoint(e);
    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (isTouch) {
      this._touches.set(e.pointerId, { x, y });
      if (this._touches.size === 2 && !this.stack.length) {
        // second finger on the editor: start a pinch / two-finger rotate gesture on the object
        e.preventDefault();
        try { this.canvas.setPointerCapture(e.pointerId); } catch (err) {}
        this.beginPinchGesture();
        return;
      }
      if (this._touches.size > 2) return;
    }
    const r = this.regionAt(x, y);
    if (!r) { this.blurInputs(); return; }
    e.preventDefault();
    // Closing the keyboard on pointer-down can move the whole sheet before
    // pointer-up. Keep it open until the control has received its tap.
    if (!this.mobile) this.blurInputs();
    try { this.canvas.setPointerCapture(e.pointerId); } catch (err) {}
    this.ui.focusId = r.id || null;
    if (r.disabled) { this.invalidate(); return; }
    if (r.regionKind === 'card') { this.cardPointerDown(x, y, r); return; }
    if (r.regionKind === 'slider') { this.sliderPointerDown(x, y, r); return; }
    if (r.regionKind === 'scrollTrack') { this.dispatch(r.action, r.payload, r); return; }
    this.ui.pressedId = r.id; this._pointerRegion = r; this._pointerId = e.pointerId;
    this.invalidate();
  }

  // Two-finger gesture: pinch to scale and twist to rotate the photo / clip art / text under the fingers (or the selection).
  beginPinchGesture() {
    const pts = [...this._touches.values()]; if (pts.length < 2) return;
    const [a, b] = pts;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this.ui.pressedId = null; this._pointerRegion = null;
    const pg = this.doc.pages[this.page];
    const [cx, cy, cw, ch] = this.cardRect();
    const n2 = (p) => ({ x: (p.x - cx) / cw, y: (p.y - cy) / ch });
    const midN = n2(mid), aN = n2(a), bN = n2(b);
    const mg = 20 / Math.min(cw, ch);
    const insideCard = midN.x > -mg && midN.x < 1 + mg && midN.y > -mg && midN.y < 1 + mg;
    const hitAt = (px, py) => {
      for (let i = pg.objects.length - 1; i >= 0; i--) { const o = pg.objects[i]; if (pointInRotatedRect(px, py, o, 0.035)) return { obj: o, ref: o.id, kind: o.type }; }
      if (pg.photo && pointInRotatedRect(px, py, pg.photo, 0.035)) return { obj: pg.photo, ref: 'photo', kind: 'photo' };
      return null;
    };
    let target = null, ref = null, kind = null;
    if (this.drag && ['move', 'resize', 'rotate'].includes(this.drag.mode)) { target = this.drag.target; ref = this.drag.ref; kind = this.drag.kind; }
    else {
      const ent = hitAt(midN.x, midN.y) || hitAt(aN.x, aN.y) || hitAt(bN.x, bN.y);
      if (ent) { target = ent.obj; ref = ent.ref; kind = ent.kind; }
      else {
        const sel = this.selectedEntity();
        if (sel && insideCard) { target = sel.obj; ref = sel.ref; kind = sel.kind; }
      }
    }
    if (!target || !insideCard) { this.drag = null; this._touches.clear(); return; }
    const hadUndo = !!this._pendingUndo && this.drag && ['move', 'resize', 'rotate'].includes(this.drag.mode);
    if (!hadUndo) this.beginChange();
    pg.selectedId = ref; this.ui.focusId = null;
    const dx = b.x - a.x, dy = b.y - a.y;
    this.drag = {
      mode: 'pinch', target, ref, kind, orig: clone(target),
      startDist: Math.max(10, Math.hypot(dx, dy)), startAngle: Math.atan2(dy, dx) * 180 / Math.PI,
      startMid: mid, moved: false,
    };
    this.invalidate();
  }

  pinchUpdate() {
    const d = this.drag; if (!d || d.mode !== 'pinch') return;
    const pts = [...this._touches.values()]; if (pts.length < 2) return;
    const [a, b] = pts;
    const dx = b.x - a.x, dy = b.y - a.y;
    const dist = Math.max(10, Math.hypot(dx, dy));
    const ang = Math.atan2(dy, dx) * 180 / Math.PI;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const scale = Math.max(0.05, Math.min(20, dist / d.startDist));
    const o = d.target; const [cx, cy, cw, ch] = this.cardRect();
    let nw = d.orig.w * scale, nh = d.orig.h * scale;
    const minW = 0.04, maxW = 2.4, maxH = 2.4;
    if (nw < minW) { const k = minW / nw; nw *= k; nh *= k; }
    if (nw > maxW) { const k = maxW / nw; nw *= k; nh *= k; }
    if (nh > maxH) { const k = maxH / nh; nw *= k; nh *= k; }
    let dAng = ang - d.startAngle;
    while (dAng > 180) dAng -= 360; while (dAng < -180) dAng += 360;
    const mdx = (mid.x - d.startMid.x) / cw, mdy = (mid.y - d.startMid.y) / ch;
    o.w = nw; o.h = nh;
    o.rotation = Math.round(((d.orig.rotation || 0) + dAng) * 10) / 10;
    o.x = d.orig.x + mdx + (d.orig.w - nw) / 2;
    o.y = d.orig.y + mdy + (d.orig.h - nh) / 2;
    d.moved = true;
    this.renderLiveDrag();
  }

  onPointerMove(e) {
    if (this.mode !== 'running') return;
    const { x, y } = this.canvasPoint(e);
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      if (this._touches.has(e.pointerId)) {
        this._touches.set(e.pointerId, { x, y });
        if (this.drag && this.drag.mode === 'pinch') { this.pinchUpdate(); return; }
      }
    }
    if (this.drag) { this.dragMove(x, y); return; }
    const r = this.topAt(x, y);
    const hid = (r && !r.disabled) ? r.id : null;
    if (hid !== this.ui.hoverId) { this.ui.hoverId = hid; this.invalidate(); }
    // pressed button: cancel if pointer leaves
    this.canvas.style.cursor = r && !r.disabled ? (r.regionKind === 'card' ? 'default' : 'pointer') : 'default';
  }

  onPointerUp(e) {
    if (this.mode !== 'running') return;
    const { x, y } = this.canvasPoint(e);
    if (e.pointerType === 'touch' || e.pointerType === 'pen') this._touches.delete(e.pointerId);
    if (this.drag && this.drag.mode === 'pinch') {
      if (this._touches.size < 2) this.dragEnd();
      return;
    }
    if (this.drag) {
      const d = this.drag;
      this.dragEnd();
      if (this.mobile && e.pointerType === 'touch' && d.mode === 'move' && !d.moved) {
        if (this.isDoubleTap('card:' + d.ref, x, y)) this.cardDoubleClick(x, y);
      }
      return;
    }
    const pressed = this._pointerRegion; this._pointerRegion = null;
    if (!pressed) return;
    const wasPressed = this.ui.pressedId; this.ui.pressedId = null;
    const inside = hitArr(pressed.rect, x, y);
    if (wasPressed && inside) {
      // ensure the pressed region is still the top-most at the release point
      const topR = this.regionAt(x, y);
      if (topR && topR.id === pressed.id) {
        this.dispatch(pressed.action, pressed.payload, pressed);
        if (this.mobile) {
          this.blurInputs();
          if (e.pointerType === 'touch' && pressed.dblclick && this.isDoubleTap(pressed.id, x, y)) {
            this.dispatch(pressed.dblclick, pressed.payload, pressed);
          }
        }
      }
    }
    this.invalidate();
  }

  onPointerCancel(e) {
    if (e && (e.pointerType === 'touch' || e.pointerType === 'pen')) this._touches.delete(e.pointerId);
    this._pointerRegion = null; this.ui.pressedId = null;
    if (this.drag) this.dragCancel();
    this.invalidate();
  }

  onDblClick(e) {
    if (this.mode !== 'running') return;
    if (this.mobile && performance.now() - (this._lastTouchTapTime || 0) < 600) return;
    const { x, y } = this.canvasPoint(e);
    const r = this.regionAt(x, y);
    if (r && r.dblclick) { this.dispatch(r.dblclick, r.payload, r); return; }
    if (r && r.regionKind === 'card') this.cardDoubleClick(x, y);
  }

  isDoubleTap(id, x, y) {
    const now = performance.now(), last = this._lastTouchTap;
    const double = !!last && last.id === id && now - last.time < 320 && Math.hypot(x - last.x, y - last.y) < 25 / (this.scale || 1);
    this._lastTouchTap = double ? null : { id, x, y, time: now };
    this._lastTouchTapTime = now;
    return double;
  }

  openVisibleRows() {
    return this.mobile ? Math.max(1, Math.floor((706 - 58) / 58))
      : Math.max(1, Math.floor((this.cfg.layout.open.list.h - 8) / 22));
  }

  openScroll(dir, amount = 1) {
    const e = this.findStack('open'); if (!e) return;
    const max = Math.max(0, (e.drafts || []).length - this.openVisibleRows());
    e.scroll = clamp((e.scroll || 0) + (Number(dir) || 0) * amount, 0, max); this.invalidate();
  }

  onWheel(e) {
    if (this.mode !== 'running') return;
    const top = this.top();
    if (top && top.type === 'design') {
      e.preventDefault();
      this.dispatch(this.mobile ? 'mDesignPage' : 'designScroll', e.deltaY > 0 ? 1 : -1);
    } else if (top && top.type === 'clipart') {
      e.preventDefault(); this.dispatch('clipartScroll', e.deltaY > 0 ? 1 : -1);
    } else if (top && top.type === 'greetings') {
      e.preventDefault(); this.dispatch('greetingsScroll', e.deltaY > 0 ? 1 : -1);
    } else if (top && top.type === 'designCategoryList') {
      e.preventDefault(); this.dispatch('categoryScroll', e.deltaY > 0 ? 1 : -1);
    } else if (top && top.type === 'open') {
      e.preventDefault(); this.openScroll(e.deltaY > 0 ? 1 : -1);
    }
  }

  // --------------------------- slider drags (photo brightness/contrast, message sliders)
  // sliderPointerDown: photo sliders dispatch 'slider', message sliders dispatch 'msgSlider'
  sliderPointerDown(x, y, r) {
    const setVal = (px) => {
      let t;
      if (r.track && r.track[1] > 0) t = clamp((px - r.track[0]) / r.track[1], 0, 1);
      else { const [rx, , rw] = r.rect; t = clamp((px - rx) / rw, 0, 1); }
      const v = r.float ? t : (r.min !== undefined ? Math.round(r.min + t * (r.max - r.min)) : t);
      if (r.action === 'msgSlider') this.dispatch('msgSlider', { which: r.payload, value: v });
      else this.dispatch('slider', { which: r.payload, value: v });
    };
    this.drag = { mode: 'slider', region: r, setVal };
    setVal(x);
  }

  // --------------------------- in-card interactions (select / move / resize / rotate)
  cardPointToNorm(x, y) { const [cx, cy, cw, ch] = this.cardRect(); return { x: (x - cx) / cw, y: (y - cy) / ch }; }

  selectedEntity() {
    const pg = this.doc.pages[this.page];
    if (!pg.selectedId) return null;
    if (pg.selectedId === 'photo') return pg.photo ? { kind: 'photo', obj: pg.photo, ref: 'photo' } : null;
    const o = pg.objects.find((v) => v.id === pg.selectedId);
    return o ? { kind: o.type, obj: o, ref: o.id } : null;
  }

  cardPointerDown(x, y, r) {
    const pg = this.doc.pages[this.page];
    const { x: nx, y: ny } = this.cardPointToNorm(x, y);
    const sel = this.selectedEntity();
    const rect = this.cardRect();
    // 1. handles of the currently selected object
    if (sel) {
      const h = this.hitSelectionHandle(nx, ny, sel.obj, rect);
      if (h) {
        this.beginChange();
        this.drag = { mode: h.mode, handle: h.corner, target: sel.obj, kind: sel.kind, ref: sel.ref, start: { nx, ny }, orig: clone(sel.obj), moved: false };
        return;
      }
    }
    // 2. topmost object under pointer (objects above photo, later-added first)
    let hitEnt = null;
    for (let i = pg.objects.length - 1; i >= 0; i--) {
      const o = pg.objects[i];
      if (pointInRotatedRect(nx, ny, o, 0.004)) { hitEnt = { kind: o.type, obj: o, ref: o.id }; break; }
    }
    if (!hitEnt && pg.photo && pointInRotatedRect(nx, ny, pg.photo, 0.0)) hitEnt = { kind: 'photo', obj: pg.photo, ref: 'photo' };
    if (hitEnt) {
      if (pg.selectedId !== hitEnt.ref) { pg.selectedId = hitEnt.ref; this.invalidate(); }
      this.beginChange();
      this.drag = { mode: 'move', target: hitEnt.obj, kind: hitEnt.kind, ref: hitEnt.ref, start: { nx, ny }, orig: clone(hitEnt.obj), moved: false };
      return;
    }
    // 3. inside-page text placeholders: top title box and the large lower message box both open Write Message.
    //    Text created from the lower box is tagged slot 'inside-lower' and centred inside that box.
    if (this.page === 'inside') {
      const hasTop = pg.objects.some((o) => o.type === 'text' && o.slot !== 'inside-lower');
      const phText = hasTop ? null : { x: 0.105, y: 0.065, w: 0.78, h: 0.125 };
      if (phText && nx >= phText.x && nx <= phText.x + phText.w && ny >= phText.y && ny <= phText.y + phText.h) { pg.selectedId = 'placeholder-text'; this.dispatch('insidePlaceholderText', 'top'); return; }
      const hasLower = pg.objects.some((o) => o.type === 'text' && o.slot === 'inside-lower');
      const phLower = hasLower ? null : { x: 0.24, y: 0.47, w: 0.52, h: 0.33 };
      if (phLower && nx >= phLower.x && nx <= phLower.x + phLower.w && ny >= phLower.y && ny <= phLower.y + phLower.h) { pg.selectedId = 'placeholder-text-lower'; this.dispatch('insidePlaceholderText', 'lower'); return; }
    }
    if (pg.selectedId) { pg.selectedId = null; this.ui.focusId = null; this.invalidate(); }
  }

  // Returns handle info: corners + rotation knob. Hit radii scale with zoom so they stay finger-sized on phones.
  hitSelectionHandle(nx, ny, obj, rect) {
    const m = selectionMetrics(this);
    const [cx, cy, cw, ch] = rect;
    const ox = obj.x + obj.w / 2, oy = obj.y + obj.h / 2;
    const pxx = (nx - ox) * cw, pyy = (ny - oy) * ch;
    const a = -(obj.rotation || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const lx = pxx * ca - pyy * sa, ly = pxx * sa + pyy * ca;
    const hw = (obj.w * cw) / 2, hh = (obj.h * ch) / 2;
    const pad = m.touch ? 5 : 2.5;
    const knob = selectionKnob(this, rect, obj);
    const rTol = Math.max(m.tol, m.rotR + 6);
    if (Math.hypot(lx - knob.x, ly - knob.y) <= rTol) return { mode: 'rotate', corner: 'rot' };
    const corners = [['nw', -hw - pad, -hh - pad], ['ne', hw + pad, -hh - pad], ['sw', -hw - pad, hh + pad], ['se', hw + pad, hh + pad]];
    let best = null, bestD = Infinity;
    for (const [name, hx, hy] of corners) {
      const d = Math.hypot(lx - hx, ly - hy);
      if (Math.abs(lx - hx) <= m.tol && Math.abs(ly - hy) <= m.tol && d < bestD) { bestD = d; best = name; }
    }
    if (best) return { mode: 'resize', corner: best };
    return null;
  }

  dragMove(x, y) {
    const d = this.drag;
    if (d.mode === 'slider') { d.setVal(x); return; }
    const { x: nx, y: ny } = this.cardPointToNorm(x, y);
    const [cx, cy, cw, ch] = this.cardRect();
    const o = d.target;
    if (d.mode === 'move') {
      const dx = nx - d.start.nx, dy = ny - d.start.ny;
      o.x = d.orig.x + dx; o.y = d.orig.y + dy;
      d.moved = true;
    } else if (d.mode === 'resize') {
      // resize relative to the opposite corner (in unrotated space)
      const ocx = d.orig.x + d.orig.w / 2, ocy = d.orig.y + d.orig.h / 2;
      const pxx = (nx - ocx) * cw, pyy = (ny - ocy) * ch;
      const ang = -(d.orig.rotation || 0) * Math.PI / 180;
      const lx = pxx * Math.cos(ang) - pyy * Math.sin(ang), ly = pxx * Math.sin(ang) + pyy * Math.cos(ang);
      let left = -d.orig.w * cw / 2, right = d.orig.w * cw / 2, top = -d.orig.h * ch / 2, bottom = d.orig.h * ch / 2;
      if (d.handle.includes('w')) left = Math.min(lx, right - 24); else right = Math.max(lx, left + 24);
      if (d.handle.includes('n')) top = Math.min(ly, bottom - 24); else bottom = Math.max(ly, top + 24);
      const nw = (right - left) / cw, nh = (bottom - top) / ch;
      // center shifts in local px -> rotate back to normalized
      const lcx = (left + right) / 2, lcy = (top + bottom) / 2;
      const ang2 = (d.orig.rotation || 0) * Math.PI / 180;
      const rcx = lcx * Math.cos(ang2) - lcy * Math.sin(ang2), rcy = lcx * Math.sin(ang2) + lcy * Math.cos(ang2);
      o.w = nw; o.h = nh; o.x = ocx + rcx / cw - nw / 2; o.y = ocy + rcy / ch - nh / 2;
      d.moved = true;
    } else if (d.mode === 'rotate') {
      const ocx = o.x + o.w / 2, ocy = o.y + o.h / 2;
      let deg;
      if (this.mobile) {
        // A handle may sit below or beside the object on a small screen.
        // Rotate by the finger's angular change from the initial position.
        const a0 = Math.atan2((d.start.ny - ocy) * ch, (d.start.nx - ocx) * cw);
        const a1 = Math.atan2((ny - ocy) * ch, (nx - ocx) * cw);
        deg = (d.orig.rotation || 0) + (a1 - a0) * 180 / Math.PI;
      } else deg = Math.atan2((nx - ocx) * cw, -(ny - ocy) * ch) * 180 / Math.PI;
      deg = ((deg + 180) % 360 + 360) % 360 - 180;
      if (deg < -180 + 0) deg = deg; o.rotation = Math.round(deg);
      d.moved = true;
    }
    this.renderLiveDrag();
  }
  renderLiveDrag() {
    // recompose the card progressively during drags (cheap at preview resolution)
    this.renderEpoch++;
    this.scheduleRender();
    if (!this._dragComposeTimer) {
      this._dragComposeTimer = setTimeout(() => {
        this._dragComposeTimer = null;
        composeCard({ assets: this.assets, doc: this.doc, pageName: this.page, paper: this.doc.paper, aspect: this.docAspect(), width: 604, height: Math.round(604 / this.docAspect()), photoBmp: this.makePhotoBmp(this.doc.pages[this.page]) })
          .then((res) => { this.cardViews[this.page] = { paper: this.doc.paper, epoch: this.renderEpoch, canvas: res.canvas, aspect: this.docAspect() }; this.invalidate(); })
          .catch(() => {});
      }, 24);
    }
  }
  dragEnd() {
    const d = this.drag; this.drag = null;
    if (!d) return;
    if (d.mode === 'slider') { this.invalidate(); return; }
    if (d.moved) this.commit({ undo: true });
    else { this._pendingUndo = null; this.invalidate(); }
  }
  dragCancel() {
    const d = this.drag; this.drag = null;
    if (!d) return;
    if (d.mode === 'slider') { this.invalidate(); return; }
    Object.assign(d.target, d.orig);
    this._pendingUndo = null;
    this.renderEpoch++; this.updateCardViews(); this.invalidate();
  }

  cardDoubleClick(x, y) {
    const pg = this.doc.pages[this.page];
    const sel = this.selectedEntity();
    if (!sel) return;
    if (sel.kind === 'text') this.openMessageDialog(sel.obj);
    else if (sel.kind === 'clipart') this.openClipartDialog();
    else if (sel.kind === 'photo') this.openPhotoDialog();
  }

  // ------------------------------------------------------------------ keyboard
  onKeyDown(e) {
    if (this.mode !== 'running') return;
    const inInput = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
    if (inInput && e.target !== this.filePhoto) return; // handled by text input listeners
    if (e.target === this.filePhoto && (e.key === 'Enter' || e.key === ' ')) return;
    if (e.key === 'Escape') { e.preventDefault(); this.handleEscape(); return; }
    if (e.key === 'Enter') { if (this.stack.length) { e.preventDefault(); this.handleDefaultAction(); } return; }
    if (e.key === 'Tab') { e.preventDefault(); this.cycleFocus(e.shiftKey ? -1 : 1); return; }
    if (e.key === ' ' && this.ui.focusId && this.stack.length) {
      const r = this.regions.find((x) => x.id === this.ui.focusId && x.layer === this.stack.length);
      if (r && !r.disabled) { e.preventDefault(); this.dispatch(r.action, r.payload, r); return; }
    }
    if (e.ctrlKey && !e.shiftKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); if (!this.stack.length) this.dispatch('saveAs'); else this.handleDefaultAction(); return; }
      if (k === 'o') { e.preventDefault(); if (!this.stack.length) this.dispatch('open'); return; }
      if (k === 'z') { e.preventDefault(); this.blurInputs(); this.undo(); return; }
      if (k === 'y') { e.preventDefault(); this.blurInputs(); this.redo(); return; }
      if (k === 'n') { e.preventDefault(); if (!this.stack.length) this.dispatch('new'); return; }
      return;
    }
    if (e.altKey) return;
    if (!this.stack.length) {
      // Editor-level keys: arrows nudge the selected object; Delete removes it; F2 edits
      const sel = this.selectedEntity();
      if (sel) {
        const step = e.shiftKey ? 0.02 : 0.005;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault(); this.beginChange();
          if (e.key === 'ArrowLeft') sel.obj.x -= step; if (e.key === 'ArrowRight') sel.obj.x += step;
          if (e.key === 'ArrowUp') sel.obj.y -= step; if (e.key === 'ArrowDown') sel.obj.y += step;
          this.commit(); return;
        }
        if (e.key === 'Delete') { e.preventDefault(); this.dispatch('delete'); return; }
        if (e.key === 'F2') { e.preventDefault(); this.cardDoubleClick(0, 0); return; }
      }
    }
  }

  handleEscape() {
    const top = this.top();
    if (!top) {
      const pg = this.doc.pages[this.page];
      if (pg.selectedId) { pg.selectedId = null; this.invalidate(); } else this.blurInputs();
      return;
    }
    switch (top.type) {
      case 'welcomePaperList': this.pop(); break;
      case 'designCategoryList': this.pop(); break;
      case 'designPaperList': this.pop(); break;
      case 'msgPopup': this.pop(); break;
      case 'clipartAlbumList': this.pop(); break;
      case 'greetingsAlbumList': this.pop(); break;
      case 'printPaperList': this.pop(); break;
      case 'design': this.dispatch('designCancel'); break;
      case 'photo': this.dispatch('photoCancel'); break;
      case 'message': this.dispatch('messageCancel'); break;
      case 'clipart': this.dispatch('clipartCancel'); break;
      case 'greetings': this.dispatch('greetingsCancel'); break;
      case 'options': this.dispatch('optionsCancel'); break;
      case 'saveas': this.dispatch('saveasCancel'); break;
      case 'open': this.dispatch('openCancel'); break;
      case 'send': this.dispatch('closeTop'); break;
      case 'help': this.dispatch('closeTop'); break;
      case 'print': this.dispatch('printDone'); break;
      case 'msgbox': this.dispatch('msgboxOk'); break;
      case 'confirm': this.dispatch('confirmChoice', 'Cancel'); break;
      case 'welcome': break; // welcome dialog cannot be dismissed with Escape
      case 'tbColor': case 'tbPopup': this.pop(); break;
      default: break;
    }
  }

  handleDefaultAction() {
    const top = this.top(); if (!top) return;
    switch (top.type) {
      case 'welcome': if (!top.dropdown) this.dispatch('welcomeOk'); break;
      case 'welcomePaperList': this.dispatch('pickWelcomePaper', top.paper === 'a4' ? 'a4' : 'letter'); break;
      case 'design': this.dispatch('designOk'); break;
      case 'designCategoryList': break;
      case 'message': this.dispatch('messageOk'); break;
      case 'msgPopup': break;
      case 'clipart': if (top.staged && top.staged.length) this.dispatch('clipartOk'); break;
      case 'greetings': if (top.selected) this.dispatch('greetingsOk'); break;
      case 'options': this.dispatch('optionsOk'); break;
      case 'saveas': this.dispatch('saveasOk'); break;
      case 'open': if (top.selected) this.dispatch('openDraft'); break;
      case 'confirm': this.dispatch('confirmChoice', top.defaultButton || 'Yes'); break;
      case 'msgbox': this.dispatch('msgboxOk'); break;
      case 'help': case 'send': case 'print': this.dispatch('closeTop'); break;
      default: break;
    }
  }

  cycleFocus(dir) {
    const regions = this.regions.filter((r) => r.layer === this.stack.length && r.id && !r.disabled && r.regionKind !== 'card' && r.regionKind !== 'scrollTrack' && r.regionKind !== 'slider');
    if (!regions.length) return;
    let idx = regions.findIndex((r) => r.id === this.ui.focusId);
    idx = (idx + dir + regions.length) % regions.length;
    if (dir > 0 && regions.length && idx === 0 && this.ui.focusId === regions[regions.length - 1].id) idx = 0;
    this.ui.focusId = regions[idx].id;
    this.invalidate();
  }

  // ------------------------------------------------------------------ dispatch: central action switch
  dispatch(action, payload, region) {
    if (!action) return;
    try {
      const fn = this.actions[action];
      if (fn) { const r = fn.call(this, payload, region); if (r && r.catch) r.catch((e) => this.onActionError(e)); }
      else { console.warn('unhandled action', action, payload); }
    } catch (e) { this.onActionError(e); }
  }
  onActionError(e) {
    console.error(e);
    this.showMsgBox({ title: APP_TITLE, message: String(e && e.message || e), icon: 'error' });
  }

  showMsgBox(opts) {
    return this.push({ type: 'msgbox', title: opts.title || APP_TITLE, message: opts.message || '', icon: opts.icon || 'info', okLabel: opts.okLabel || 'OK', rect: opts.rect || null, onOk: opts.onOk || null });
  }
  closeOverlaysOf(baseType) { const idx = this.stack.findIndex((e) => e.type === baseType); if (idx >= 0) this.stack.length = idx; this.invalidate(); }

  // ------------------------------------------------------------------ editor actions
  openDesignPicker() {
    const cur = this.doc.pages.front.designId ? this.assets.designs.get(this.doc.pages.front.designId) : null;
    const orientation = cur ? cur.orientation : (this.state.designOrientation || 'portrait');
    const category = cur ? cur.category : (this.state.designCategory || 'animals');
    this.push({ type: 'design', fullscreen: true, category, orientation, paper: this.doc.paper, selected: cur ? cur.id : null, bestFit: this.doc.pages.front.bestFit !== false, categoryScroll: null, popupHover: null });
  }
  openPhotoDialog() {
    const pg = this.doc.pages[this.page];
    const existing = pg.photo ? clone(pg.photo) : null;
    const entry = {
      type: 'photo', fullscreen: true, paper: this.doc.paper, albumName: 'New Album1',
      originalPhoto: existing, photo: null, pending: null, thumbCanvas: null, brightness: existing ? existing.brightness : 0, contrast: existing ? existing.contrast : 0,
      zoom: existing ? existing.zoom : 1, offsetX: existing ? existing.offsetX : 0, offsetY: existing ? existing.offsetY : 0, frame: existing ? { x: existing.x, y: existing.y, w: existing.w, h: existing.h, rotation: existing.rotation, flipH: existing.flipH, fit: existing.fit } : null,
      error: null, busy: false, selectedTile: !!existing, zoomLevels: [1, 1.5, 2, 3],
    };
    if (existing) {
      const ent = this.photoStore.get(existing.assetId);
      entry.photo = existing;
      entry.pending = { assetId: existing.assetId, name: existing.name, mime: existing.mime, width: existing.width, height: existing.height, existing: true };
      if (ent) entry.thumbCanvas = this.makeThumb(ent.bitmap, 160);
    } else {
      // default frame using the current design's mask (if any)
      const design = pg.designId ? this.assets.designs.get(pg.designId) : null;
      this.pendingDefaultFrame = defaultPhotoFrame(this.assets, design, this.docAspect(), pg.bestFit !== false);
    }
    this.photoPreviewCanvas = null;
    this.push(entry);
    this.updatePhotoPreview(entry);
  }
  makeThumb(bmp, maxSide = 170) {
    const w = bmpW(bmp), h = bmpH(bmp); const s = Math.min(maxSide / w, maxSide / h, 1);
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  }
  async updatePhotoPreview(entry) {
    this.photoPreviewCanvas = null;
    try { await this.renderPhotoPreview(entry); } catch (e) { console.warn('photo preview failed', e); }
  }
  openPhotoFilePicker() {
    this.filePhoto.value = '';
    this.filePhoto.click();
  }
  async onPhotoFileChosen() {
    const entry = this.findStack('photo');
    const f = this.filePhoto.files && this.filePhoto.files[0];
    if (!f || !entry) return;
    this.filePhoto.blur();
    entry.busy = true; entry.error = null; this.invalidate();
    try {
      const decoded = await decodePhoto(f, f.name);
      const assetId = uid('ph');
      this.photoStore.set(assetId, { blob: f.slice(0, f.size, f.type), bitmap: decoded.bitmap, width: decoded.width, height: decoded.height, name: f.name || 'Photo', mime: f.type || 'image/jpeg' });
      const pg = this.doc.pages[this.page];
      const design = pg.designId ? this.assets.designs.get(pg.designId) : null;
      const frame = await defaultPhotoFrame(this.assets, design, this.docAspect(), pg.bestFit !== false);
      entry.pending = { assetId, name: f.name || 'Photo', mime: f.type || 'image/jpeg', width: decoded.width, height: decoded.height };
      entry.frame = frame; entry.photo = { assetId, name: f.name, mime: f.type, width: decoded.width, height: decoded.height };
      entry.brightness = 0; entry.contrast = 0; entry.zoom = 1; entry.offsetX = 0; entry.offsetY = 0;
      entry.thumbCanvas = this.makeThumb(decoded.bitmap, 170); entry.selectedTile = true; entry.busy = false; entry.error = null;
      this.invalidate();
      await this.updatePhotoPreview(entry);
    } catch (e) {
      entry.busy = false;
      if (e instanceof PhotoError) {
        this.showMsgBox({ title: 'Get Photo', message: this.pendingPhotoErrorMsg || e.message, icon: 'warn' });
        entry.error = e.message;
      } else entry.error = String(e && e.message || e);
      this.invalidate();
    }
    this.filePhoto.value = '';
  }

  openMessageDialog(targetObj = null, insideSlot = null) {
    const pg = this.doc.pages[this.page];
    const src = targetObj || (pg.selectedId && pg.objects.find((o) => o.id === pg.selectedId && o.type === 'text')) || null;
    const base = src || this.textDefaults;
    const sizePt = src ? Math.round(src.size * 5.5 * 72) : Math.round(this.textDefaults.size * 5.5 * 72);
    // slot: 'lower' (inside lower message box) or 'top' (inside title box / front); existing objects keep their slot.
    const slot = src ? (src.slot === 'inside-lower' ? 'lower' : 'top') : (this.page === 'inside' ? (insideSlot === 'lower' ? 'lower' : 'top') : null);
    this.push({
      type: 'message', targetId: src ? src.id : null, page: this.page, insideSlot: slot,
      text: src ? src.text : '', font: base.font || 'Arial', sizePt: sizePt || 24, bold: !!base.bold, italic: !!base.italic, align: base.align || 'center', color: base.color || '#000000',
      shadow: { enabled: !!(base.shadow && base.shadow.enabled), blur: base.shadow ? base.shadow.blur : 0.35, opacity: base.shadow ? base.shadow.opacity : 0.6 },
      popupHover: null,
    });
  }

  openClipartDialog() {
    const cats = this.assets.clipCategories || [];
    const cat = cats.find((c) => c.id === this.state.clipCategory) || cats[0];
    this.push({ type: 'clipart', category: cat ? cat.id : 'clip-mania', selected: null, selectedSlot: null, staged: [], scroll: 0, albumHover: null });
  }

  openGreetingsDialog() {
    const pg = this.doc.pages.inside;
    let album = 'default-greetings1';
    if (pg.greeting) { const m = this.assets.greetings.get(pg.greeting.greetingId); if (m) album = m.album; }
    const first = (this.assets.greetingsByAlbum.get(album) || [])[0];
    this.push({ type: 'greetings', album, selected: pg.greeting ? pg.greeting.greetingId : (first ? first.id : null), scroll: 0, albumHover: null });
  }

  resolveDefaultGreeting(design) {
    if (!design || !design.defaultGreeting) return null;
    const parts = String(design.defaultGreeting).split('|');
    if (parts.length < 2) return null;
    const text = parts[0].replace(/\s+/g, ' ').trim().toLowerCase();
    const albumName = parts[1].trim().toLowerCase();
    const all = this.assets.catalog.greetings || [];
    for (const g of all) {
      if (g.albumName.toLowerCase() !== albumName) continue;
      const n = g.name.replace(/\s+/g, ' ').trim().toLowerCase();
      if (n === text || n.replace(/[.!]+$/g, '') === text.replace(/[.!]+$/g, '')) return g.id;
    }
    // relaxed: ignore album mismatch
    for (const g of all) {
      const n = g.name.replace(/\s+/g, ' ').trim().toLowerCase();
      if (n === text || n.replace(/[.!]+$/g, '') === text.replace(/[.!]+$/g, '')) return g.id;
    }
    return null;
  }

  // ------------------------------------------------------------------ Save / Open flows
  // Save the project as .gcf file (download) + optionally browser draft. Returns {ok, error}
  async performSave({ download = true, draft = true } = {}) {
    if (!this.doc.name || this.doc.name === 'Untitled') this.doc.name = 'Greeting Card';
    const proj = await serializeProject(this.doc, this.photoStore);
    const json = JSON.stringify(proj);
    let draftResult = null;
    if (draft) draftResult = await storage.saveDraft(proj);
    if (draft) await storage.setSetting('lastDocId', this.doc.id).catch(() => {});
    const fname = sanitizeFileName(this.doc.name) + '.gcf';
    if (download) {
      const blob = new Blob([json], { type: 'application/json' });
      downloadBlob(blob, fname);
    }
    this.savedSnapshot = snapshotOf(this.doc);
    this.dirty = false;
    if (draftResult && draftResult.ok === false && draft) {
      return { ok: true, draftFailed: true, error: draftResult.error || 'Browser storage is unavailable' };
    }
    return { ok: true, draftFailed: false };
  }

  async adoptProject(proj, { fromDraft = false } = {}) {
    const doc = normalizeDoc(proj);
    // Load embedded photo assets (if not already in the store)
    const loaded = [];
    for (const [id, a] of Object.entries(doc.assets || {})) {
      if (this.photoStore.has(id)) continue;
      let bytes;
      if (a.data.startsWith('data:')) { bytes = await dataUrlToBlob(a.data); } else bytes = new Blob([base64ToBytes(a.data)], { type: a.mime || 'image/jpeg' });
      if (!bytes.size) throw new ProjectError('The project file contains a damaged photo.');
      let decoded = null;
      try { decoded = await this.assets.decodeBlob(bytes); } catch (e) { throw new ProjectError('A photo stored in this project could not be decoded.'); }
      const w = decoded.width || decoded.naturalWidth, h = decoded.height || decoded.naturalHeight;
      this.photoStore.set(id, { blob: bytes, bitmap: decoded, width: a.width || w, height: a.height || h, name: a.name || 'Photo', mime: a.mime || 'image/jpeg' });
      loaded.push(id);
    }
    for (const pg of Object.values(doc.pages)) {
      if (pg.photo && !this.photoStore.has(pg.photo.assetId)) throw new ProjectError('The project refers to a photo that is missing from the file.');
    }
    delete doc.assets;
    this.doc = doc;
    this.stack = [];
    this.page = 'front';
    this.state.selectedText = null;
    this.afterDocReplaced();
    this.ui.focusId = null;
    this.invalidate();
    try { await storage.setSetting('lastDocId', this.doc.id); } catch (e) {}
  }

  async openDraftById(id) {
    const ent = this.findStack('open');
    try {
      const proj = await storage.loadDraft(id);
      if (!proj) throw new ProjectError('The draft could not be loaded (it may have been deleted).');
      await this.adoptProject(proj, { fromDraft: true });
      this.toast(`Opened draft "${sanitizeFileName(this.doc.name) || 'Untitled'}"`);
    } catch (e) {
      const msg = e instanceof ProjectError ? e.message : ('Could not open the project: ' + (e && e.message || e));
      if (ent) { ent.error = msg; this.invalidate(); }
      this.showMsgBox({ title: 'Open', message: msg, icon: 'error' });
    }
  }

  async onProjectFileChosen() {
    const f = this.fileProject.files && this.fileProject.files[0];
    this.fileProject.value = '';
    if (!f) return;
    try {
      if (f.size > 120 * 1024 * 1024) throw new ProjectError('This project file is too large to open.');
      const text = await f.text();
      let data;
      try { data = JSON.parse(text); } catch (e) { throw new ProjectError('The file is not a Greeting Card Creator project file (invalid data).'); }
      const prevDoc = this.doc, prevStack = this.stack;
      try {
        // adoptProject mutates doc only after validation & asset load; keep reference for safety
        await this.adoptProject(data);
        this.toast(`Opened "${sanitizeFileName(this.doc.name) || 'project'}"`);
      } catch (e) {
        this.doc = prevDoc; this.stack = prevStack;
        throw e;
      }
    } catch (e) {
      const msg = e instanceof ProjectError ? e.message : ('Could not open the project: ' + (e && e.message || e));
      const ent = this.findStack('open'); if (ent) { ent.error = msg; this.invalidate(); }
      // Keep current work untouched; surface error above the open dialog
      const keepOpen = this.findStack('open');
      if (keepOpen) { const idx = this.stack.indexOf(keepOpen); this.stack.length = idx + 1; }
      this.showMsgBox({ title: 'Open', message: msg, icon: 'error' });
    }
  }

  openOpenDialog() {
    const ent = this.push({ type: 'open', drafts: [], selected: null, scroll: 0, loading: true, error: null });
    storage.listDrafts().then((rows) => {
      ent.drafts = rows; ent.loading = false;
      if (!rows.some((r) => r.id === ent.selected)) ent.selected = rows[0] ? rows[0].id : null;
      this.invalidate();
    }).catch((e) => { ent.loading = false; ent.error = 'Could not read browser drafts.'; this.invalidate(); });
  }

  // ------------------------------------------------------------------ export helpers
  async exportPageCanvas(pageName, scale = 'print') {
    await this.ensureFonts();
    const page = this.doc.pages[pageName];
    const aspect = this.docAspect();
    let width;
    if (scale === 'print') {
      if (this.orientation() === 'landscape') width = this.doc.paper === 'a4' ? 3508 : 3300;
      else width = cardExportSize(this.doc.paper).w;
    } else if (typeof scale === 'number') width = scale;
    else width = 604;
    const height = Math.round(width / aspect);
    const res = await composeCard({ assets: this.assets, doc: this.doc, pageName, paper: this.doc.paper, aspect, width, height, photoBmp: this.makePhotoBmp(page) });
    return res.canvas;
  }

  // Compose a page at an arbitrary aspect ratio (used by the 1/4-fold quadrants).
  async exportPageCanvasAspect(pageName, width, aspect) {
    await this.ensureFonts();
    const page = this.doc.pages[pageName];
    const height = Math.round(width / aspect);
    const res = await composeCard({ assets: this.assets, doc: this.doc, pageName, paper: this.doc.paper, aspect, width, height, photoBmp: this.makePhotoBmp(page) });
    return res.canvas;
  }
  canvasPngBlob(canvas) {
    return new Promise((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error('PNG encoding failed')), 'image/png'));
  }
  // 1/4 Fold (bi-fold) sheet: portrait paper, 2x2 quadrants. Bottom-left = front cover, bottom-right = inside.
  async exportQuarterSheetCanvas() {
    const paper = this.doc.paper;
    const sw = paper === 'a4' ? 2480 : 2550, sh = paper === 'a4' ? 3508 : 3300;
    const aspectQ = paper === 'a4' ? 210 / 297 : 8.5 / 11;
    const qw = sw / 2, qh = sh / 2;
    const [frontQ, insideQ] = await Promise.all([this.exportPageCanvasAspect('front', Math.round(qw), aspectQ), this.exportPageCanvasAspect('inside', Math.round(qw), aspectQ)]);
    const c = document.createElement('canvas'); c.width = sw; c.height = sh;
    const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, sw, sh);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(frontQ, 0, qh, qw, qh); x.drawImage(insideQ, qw, qh, qw, qh);
    // faint fold guides (horizontal + vertical centre lines)
    x.save(); x.strokeStyle = 'rgba(0,0,0,0.16)'; x.lineWidth = 2; x.setLineDash([20, 14]);
    x.beginPath(); x.moveTo(0, qh); x.lineTo(sw, qh); x.moveTo(qw, 0); x.lineTo(qw, sh); x.stroke(); x.restore();
    return c;
  }
  async exportPagePng(pageName, { download = true, suffix = '' } = {}) {
    const canvas = await this.exportPageCanvas(pageName, 'print');
    const blob = await this.canvasPngBlob(canvas);
    if (download) {
      const base = sanitizeFileName(this.doc.name === 'Untitled' ? 'Greeting Card' : this.doc.name);
      downloadBlob(blob, `${base}-${pageName}${suffix}.png`);
    }
    return { blob, canvas };
  }

  async doPrint() {
    const entry = this.findStack('print'); if (!entry) return;
    entry.busy = true; entry.busyMsg = 'Building print pages…'; this.invalidate();
    try {
      const [front, inside] = await Promise.all([this.exportPageCanvas('front', 'print'), this.exportPageCanvas('inside', 'print')]);
      const frontUrl = front.toDataURL('image/png'), insideUrl = inside.toDataURL('image/png');
      let host = document.getElementById('print-area');
      if (!host) { host = document.createElement('div'); host.id = 'print-area'; document.body.appendChild(host); }
      const paper = this.doc.paper;
      const pageCss = paper === 'a4' ? '@page { size: A4 portrait; margin: 0; }' : '@page { size: Letter portrait; margin: 0; }';
      const sheetCss = paper === 'a4' ? '@page sheet { size: A4 landscape; margin: 0; }' : '@page sheet { size: Letter landscape; margin: 0; }';
      const label = sanitizeFileName(this.doc.name === 'Untitled' ? 'Greeting Card' : this.doc.name).replace(/[<>&"]/g, '');
      let html = `<style>${pageCss}${sheetCss}
        #print-area { display: none; }
        @media print {
          html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; height: auto !important; overflow: visible !important; }
          #viewport, #loading, #relaunch, #live { display: none !important; }
          #print-area { display: block !important; }
          .p-page { width: 100vw; height: 100vh; page-break-after: always; break-after: page; overflow: hidden; display: flex; align-items: center; justify-content: center; }
          .p-page:last-child { page-break-after: auto; break-after: auto; }
          .p-page img { display: block; width: 100%; height: 100%; object-fit: contain; }
          .p-sheet { page: sheet; width: 100vw; height: 100vh; display: flex; overflow: hidden; }
          .p-sheet .half { width: 50%; height: 100%; display: flex; align-items: center; justify-content: center; overflow: hidden; }
          .p-sheet .half img { width: 100%; height: 100%; object-fit: contain; }
          .p-sheet .half.rotate { transform: rotate(180deg); }
        }</style>`;
      if (entry.pageSelection === 'both') html += `<div class="p-sheet"><div class="half"><img alt="Front of card" src="${frontUrl}"></div><div class="half rotate"><img alt="Inside of card" src="${insideUrl}"></div></div>`;
      else if (entry.pageSelection === 'inside') html += `<div class="p-page"><img alt="Inside of card" src="${insideUrl}"></div>`;
      else if (entry.pageSelection === 'quarter') {
        // 1/4 Fold (bi-fold): full portrait page with the two portrait panels in the bottom row (top row stays blank paper).
        const qSheet = await this.exportQuarterSheetCanvas();
        html += `<div class="p-page"><img alt="Quarter-fold card sheet" src="${qSheet.toDataURL('image/png')}"></div>`;
      }
      else html += `<div class="p-page"><img alt="Front of card" src="${frontUrl}"></div>`;
      host.innerHTML = html;
      entry.busy = false; entry.busyMsg = ''; this.invalidate();
      await new Promise((r) => setTimeout(r, 60));
      window.print();
      entry.note = 'In the print dialog choose "Save as PDF" to create a PDF file.';
      this.invalidate();
    } catch (e) {
      entry.busy = false; this.invalidate();
      this.showMsgBox({ title: 'Print', message: 'Could not prepare the print output: ' + (e && e.message || e), icon: 'error' });
    }
  }

  // ------------------------------------------------------------------ close / relaunch
  requestClose() {
    if (this.dirty) {
      this.push({ type: 'confirm', kind: 'close', title: APP_TITLE, message: 'The current project has been modified. Do you want to save it?', buttons: ['Yes', 'No', 'Cancel'], defaultButton: 'Yes', icon: 'warn' });
    } else this.closeApp();
  }
  async closeApp() {
    if (this.autoSaveEnabled && this.dirty) { try { await this.saveDraftProject(); } catch (e) {} }
    this.clearInputs();
    this.stack = [];
    this.mode = 'closed';
    this.stage.style.display = 'none';
    this.relaunchEl.hidden = false;
    try { $('btn-reopen').focus(); } catch (e) {}
  }
  async relaunch() {
    if (this.mode !== 'closed') return;
    this.relaunchEl.hidden = true;
    this.stage.style.display = '';
    this.mode = 'running';
    // Reload the latest saved draft if the in-memory doc is clean; otherwise keep current in-memory work.
    if (!this.dirty && this.autoSaveEnabled) {
      try {
        const lastId = await storage.getSetting('lastDocId', null);
        if (lastId) {
          const proj = await storage.loadDraft(lastId);
          if (proj) {
            const pending = [];
            await this.adoptProjectFromRelaunch(proj);
          }
        }
      } catch (e) { /* keep in-memory doc */ }
    }
    this.stack = [];
    this.invalidate();
  }
  async adoptProjectFromRelaunch(proj) {
    try { await this.adoptProject(proj); } catch (e) { /* keep current */ }
  }

  // ------------------------------------------------------------------ expose test API
  exposeTestApi() {
    const app = this;
    window.GC = {
      get version() { return app.build || 'native-lab-2026-12-26.7'; },
      ready: app.readyPromise,
      fontStatus() { return app.fontStatus ? { ...app.fontStatus, failed: [...app.fontStatus.failed] } : null; },
      get configId() { return app.cfg.id; },
      getState() {
        const pg = app.doc.pages[app.page];
        const top = app.top();
        const dEntry = app.findStack('design');
        const wEntry = app.findStack('welcome');
        let screen = app.mode === 'closed' ? 'closed' : app.mode === 'boot' ? 'boot' : 'editor';
        if (top) {
          const map = { welcome: 'welcome', welcomePaperList: 'dropdown', design: dEntry && dEntry.selected ? 'design-selected' : 'select-design', designCategoryList: 'design-categories', designPaperList: 'design-paper-dropdown', photo: 'photo', message: 'write-message', clipart: 'clipart', greetings: 'greetings', print: 'print', options: 'options', saveas: 'save-as', open: 'open', send: 'send', help: 'help', msgbox: 'message-box', tbColor: 'toolbar-color' };
          screen = map[top.type] || (top.type === 'confirm' ? (top.kind === 'new' ? 'new-confirmation' : top.kind === 'close' ? 'close-confirmation' : 'new-confirmation') : top.type);
        }
        const paper = wEntry && top && (top.type === 'welcome' || top.type === 'welcomePaperList') ? wEntry.paper : (dEntry ? dEntry.paper : app.doc.paper);
        return {
          version: app.build, mode: app.mode, screen, stack: app.stack.map((s) => s.type), layer: app.stack.length,
          page: app.page, dirty: app.dirty, paper: paper || 'letter', paperName: PAPERS[paper || 'letter'] ? PAPERS[paper || 'letter'].name : 'Letter Size', orientation: app.orientation(),
          designId: app.doc.pages.front.designId, selected: !!app.doc.pages.front.designId, hasDesign: !!app.doc.pages.front.designId,
          pickerSelected: !!(dEntry && dEntry.selected), pendingDesign: dEntry ? dEntry.selected : null, pickerOrientation: dEntry ? dEntry.orientation : null,
          categoriesOpen: !!top && top.type === 'designCategoryList', designPaperOpen: !!top && top.type === 'designPaperList',
          dontShow: wEntry ? !!wEntry.dontShow : undefined,
          hasPhoto: !!pg.photo, photoName: pg.photo ? pg.photo.name : null, objects: pg.objects.length, objectTypes: pg.objects.map((o) => o.type),
          selectedId: pg.selectedId, greeting: pg.greeting ? { ...pg.greeting } : null, insideGreeting: app.doc.pages.inside.greeting ? { ...app.doc.pages.inside.greeting } : null,
          docName: app.doc.name, docId: app.doc.id, undo: app.undoStack.length, redo: app.redoStack.length, storage: storage.storageBackend(),
          viewport: { w: app.W, h: app.H, scale: app.scale || 1 },
        };
      },
      async whenIdle() {
        for (let i = 0; i < 200; i++) {
          await new Promise((r) => setTimeout(r, 25));
          if (!app._composeInFlight && !app._scheduled && !app._dragComposeTimer) {
            await raf2(); await new Promise((r) => setTimeout(r, 20));
            if (!app._composeInFlight && !app._scheduled) return true;
          }
        }
        return true;
      },
      get renderCount() { return app._renderCount; },
      getDoc() { return JSON.parse(JSON.stringify(app.doc)); },
      getLayout() {
        return app.regions.filter((r) => r.layer === app.stack.length).map((r) => ({ id: r.id, label: r.label, rect: r.rect, disabled: !!r.disabled, layer: r.layer, action: r.action || null, payload: r.payload === undefined ? null : r.payload, kind: r.regionKind || 'region' }));
      },
      dispatch(action, payload) { app.dispatch(action, payload); },
      async renderPage(page = 'front', opts = {}) {
        const c = await app.exportPageCanvas(page, opts.width || 601);
        return c.toDataURL('image/png');
      },
      async exportPngBlob(page = 'front') { const r = await app.exportPagePng(page, { download: false }); return r.blob; },
      async photoPixelTest() { return null; },
      getCardRect() { return app.cardRect(); },
      getPhotoStoreSize() { return app.photoStore.size; },
      getAssetStats() { return { bytesFetched: app.assets.bytesFetched, bytesFromCache: app.assets.bytesFromCache, requests: app.assets.requests, failures: app.assets.failures }; },
      undo() { return app.undo(); }, redo() { return app.redo(); },
      async flushAutosave() { await app.autosaveNow(); return storage.listDrafts(); },
      async listDrafts() { return storage.listDrafts(); },
      async _openDraft(id) { return app.openDraftById(id); },
      _app: app,
    };
  }
}

const LANDSCAPE_RECT = { x: 200, y: 150, w: 462, h: 312 };
export { LANDSCAPE_RECT, LANDSCAPE_ASPECT };

// =====================================================================================
//  ACTION TABLE
// =====================================================================================
App.prototype.actions = {
  // ---------------- generic
  noop() {}, disabledControl() {},
  closeTop() { this.pop(); },
  escape() { this.handleEscape(); },
  closeWelcomePaperList() { if (this.top() && this.top().type === 'welcomePaperList') this.pop(); },
  closeCategoryList() { if (this.top() && this.top().type === 'designCategoryList') this.pop(); },
  closeDesignPaperList() { if (this.top() && this.top().type === 'designPaperList') this.pop(); },
  closeMsgPopup() { if (this.top() && this.top().type === 'msgPopup') this.pop(); },

  // ---------------- test / reset
  resetWelcome() {
    this.doc = createDoc('letter');
    this.stack = [];
    this.page = 'front';
    this.state.selectedText = null;
    this.afterDocReplaced();
    this.savedSnapshot = snapshotOf(this.doc); this.dirty = false;
    this.stack.push({ type: 'welcome', fullscreen: false, paper: 'letter', dontShow: false, hoverRow: null });
    this.invalidate();
  },

  // ---------------- welcome
  toggleWelcomePaper() {
    const e = this.findStack('welcome'); if (!e) return;
    if (this.top().type === 'welcomePaperList') this.pop();
    else this.push({ type: 'welcomePaperList', fullscreen: false, hoverRow: null });
  },
  pickWelcomePaper(paper) {
    const e = this.findStack('welcome'); if (!e) return;
    e.paper = paper === 'a4' ? 'a4' : 'letter';
    while (this.top().type === 'welcomePaperList') this.pop();
    this.invalidate();
  },
  toggleDontShow() { const e = this.findStack('welcome'); if (!e) return; e.dontShow = !e.dontShow; this.invalidate(); },
  async welcomeOk() {
    const e = this.findStack('welcome'); if (!e) return;
    const paper = e.paper === 'a4' ? 'a4' : 'letter';
    try { await storage.setSetting('dontShowWelcome', !!e.dontShow); } catch (err) {}
    this.dontShowAtBoot = !!e.dontShow;
    if (this.doc.paper !== paper) {
      const blank = !this.doc.pages.front.designId && !this.doc.pages.inside.greeting && !this.doc.pages.inside.objects.length;
      this.doc.paper = paper;
      if (blank) { this.afterDocReplaced(); } else { this.beginChange(); this.commit(); }
    }
    while (this.top() && ['welcome', 'welcomePaperList'].includes(this.top().type)) this.pop();
    this.invalidate();
  },

  // ---------------- editor tools
  tool(name) {
    if (this.stack.length) return;
    const enabled = name === 'selectDesign' || !!this.doc.pages.front.designId;
    if (!enabled) return;
    const map = {
      selectDesign: () => this.openDesignPicker(),
      getPhoto: () => this.openPhotoDialog(),
      addTitle: () => this.openMessageDialog(),
      importClipArt: () => this.openClipartDialog(),
      showInside: () => { this.page = 'inside'; const pg = this.doc.pages.inside; if (!pg.greeting && !pg.objects.length) pg.selectedId = 'placeholder-text'; this.ui.focusId = null; this.renderEpoch++; this.invalidate(); },
      showFront: () => { this.page = 'front'; this.ui.focusId = null; this.invalidate(); },
      printPreview: () => this.openPrintDialog(),
    };
    if (map[name]) map[name]();
  },
  setPage(p) { this.page = p === 'inside' ? 'inside' : 'front'; this.ui.focusId = null; this.invalidate(); },
  insidePlaceholderText(slot) { this.openMessageDialog(null, slot === 'lower' ? 'lower' : 'top'); },
  importClipArt() { if (this.stack.length || !this.doc.pages.front.designId) return; this.openClipartDialog(); },

  flip() {
    const sel = this.selectedEntity(); if (!sel) return;
    this.beginChange(); sel.obj.flipH = !sel.obj.flipH; this.commit();
  },
  delete() {
    const sel = this.selectedEntity(); if (!sel) return;
    const pg = this.doc.pages[this.page];
    this.beginChange();
    if (sel.ref === 'photo') pg.photo = null; else removeObject(pg, sel.ref);
    pg.selectedId = null; this.ui.focusId = null;
    this.commit();
  },
  cardClick() {},

  // ---------------- right column
  new() {
    if (this.stack.length) return;
    if (this.dirty) this.push({ type: 'confirm', kind: 'new', title: APP_TITLE, message: 'The current project has been modified. Do you want to save it?', buttons: ['Yes', 'No', 'Cancel'], defaultButton: 'Yes', icon: 'warn' });
    else this.doNewProject();
  },
  open() {
    if (this.stack.length) return;
    if (this.dirty) this.push({ type: 'confirm', kind: 'open', title: APP_TITLE, message: 'The current project has been modified. Do you want to save it?', buttons: ['Yes', 'No', 'Cancel'], defaultButton: 'Yes', icon: 'warn' });
    else this.openOpenDialog();
  },
  saveAs() {
    if (this.stack.length) return;
    this.push({ type: 'saveas', name: sanitizeFileName(this.doc.name === 'Untitled' ? 'Greeting Card' : this.doc.name), drafts: true, error: null, focusName: true });
  },
  async saveasOk() {
    const e = this.findStack('saveas'); if (!e) return;
    const name = sanitizeFileName(e.name, '');
    if (!name) { e.error = 'Please type a file name.'; e.focusName = true; this.invalidate(); return; }
    e.error = null; this.invalidate();
    this.beginChange();
    this.doc.name = name;
    this._pendingUndo = null;
    try {
      const res = await this.performSave({ download: true, draft: e.drafts !== false });
      const idx = this.stack.indexOf(e); if (idx >= 0) this.stack.length = idx;
      this.dirty = false;
      this.invalidate();
      this.toast(res.draftFailed ? 'Saved project file (browser storage unavailable for a draft)' : `Saved "${name}.gcf" and kept a browser draft`);
    } catch (err) {
      e.error = 'Save failed: ' + (err && err.message || err);
      this.invalidate();
    }
  },
  saveasToggleDrafts() { const e = this.findStack('saveas'); if (!e) return; e.drafts = e.drafts === false; this.invalidate(); },
  saveasCancel() { this.pop(); },

  send() {
    if (this.stack.length) return;
    this.push({ type: 'send' });
  },
  async sendSavePng() {
    try {
      this.toast('Exporting the front of the card as PNG…');
      await this.exportPagePng('front');
      this.closeOverlaysOf('send');
      this.toast('PNG saved to your Downloads folder');
    } catch (e) { this.onActionError(e); }
  },
  options() {
    if (this.stack.length) return;
    Promise.all([storage.getSetting('mail', 'mapi'), storage.getSetting('layoutConfig', null)]).then(([mail, layout]) => {
      const cur = (layout && ['original', 'mobile', 'experimental'].includes(layout)) ? layout : (this.cfg.id === 'experimental' ? 'experimental' : (this.mobile ? 'mobile' : 'original'));
      this.push({ type: 'options', mail: mail === 'aol' ? 'aol' : 'mapi', layout: cur });
    });
  },
  optionsMail(m) { const e = this.findStack('options'); if (!e) return; e.mail = m === 'aol' ? 'aol' : 'mapi'; this.invalidate(); },
  optionsSetLayout(l) { const e = this.findStack('options'); if (!e) return; e.layout = ['original', 'mobile', 'experimental'].includes(l) ? l : 'original'; this.invalidate(); },
  optionsCycleLayout() {
    const e = this.findStack('options'); if (!e) return;
    const order = ['original', 'mobile', 'experimental']; const i = order.indexOf(e.layout || this.cfg.id);
    e.layout = order[(i + 1) % order.length]; this.invalidate();
  },
  async optionsOk() {
    const e = this.findStack('options'); if (!e) return;
    try { await storage.setSetting('mail', e.mail); } catch (err) {}
    const wanted = e.layout || this.cfg.id;
    const changed = wanted !== this.cfg.id;
    if (changed) { try { await storage.setSetting('layoutConfig', wanted); } catch (err) {} }
    this.pop();
    if (!changed) { this.toast('Options saved'); return; }
    const names = { original: 'Original 800×600 layout', mobile: 'Mobile friendly layout (480×900, large preview + horizontal tool rows)', experimental: 'Custom demo layout (960×640)' };
    this.showMsgBox({ title: 'Layout', message: `${names[wanted] || wanted} selected. Reload the page to apply it.`, icon: 'info', okLabel: 'Reload now', onOk: () => location.reload() });
  },
  optionsCancel() { this.pop(); },
  async optionsToggleCustom() {
    const e = this.findStack('options'); if (e) { e.layout = e.layout === 'experimental' ? 'original' : 'experimental'; this.invalidate(); }
  },
  openHelp() { if (this.stack.length) return; this.push({ type: 'help' }); },
  requestClose() { if (this.stack.length) return; this.requestClose(); },

  // ---------------- confirm / msgbox
  confirmChoice(choice) {
    const e = this.top(); if (!e || e.type !== 'confirm') return;
    const kind = e.kind; const idx = this.stack.indexOf(e); if (idx >= 0) this.stack.length = idx;
    if (choice === 'Cancel' || !choice) { this.invalidate(); return; }
    if (choice === 'Yes') {
      this.doConfirmSaveThen(kind);
      return;
    }
    if (choice === 'No') {
      if (kind === 'new') this.doNewProject();
      else if (kind === 'open') this.openOpenDialog();
      else if (kind === 'close') this.closeApp();
    }
  },
  confirmCancel() { this.dispatch('confirmChoice', 'Cancel'); },
  msgboxOk() {
    const e = this.top(); if (!e || e.type !== 'msgbox') return;
    const cb = e.onOk; this.pop(); if (cb) { try { cb(); } catch (err) { console.error(err); } }
  },

  // ---------------- design picker
  toggleCategoryList() {
    const d = this.findStack('design'); if (!d) return;
    if (this.top().type === 'designCategoryList') this.pop();
    else this.push({ type: 'designCategoryList', fullscreen: false });
  },
  categoryScroll(dir) {
    const d = this.findStack('design'); if (!d) return;
    const all = 1 + (this.assets.categories || []).length;
    const max = Math.max(0, all - 6);
    const cats = this.assets.categories || [];
    const sel = Math.max(0, cats.findIndex((c) => c.id === d.category) + 1);
    if (d.categoryScroll === null || d.categoryScroll === undefined) d.categoryScroll = Math.max(0, Math.min(max, sel - 1));
    d.categoryScroll = clamp(d.categoryScroll + dir, 0, max);
    this.invalidate();
  },
  pickCategory(name) {
    const d = this.findStack('design'); if (!d) return;
    if (name === '[New Album]') {
      const idx = this.stack.findIndex((s) => s.type === 'design'); if (idx >= 0) this.stack.length = idx + 1;
      this.showMsgBox({ title: 'Albums', message: 'Personal albums (Add, Acquire, Delete, Sort and [New Album]) are not available in the browser build. The built-in albums are read-only, as in the original program.', icon: 'info' });
      return;
    }
    const cat = (this.assets.categories || []).find((c) => c.name === name);
    if (cat) { d.category = cat.id; d.selected = null; d.categoryScroll = null; d.scroll = 0; this.state.designCategory = cat.id; }
    while (this.top() && ['designCategoryList'].includes(this.top().type)) this.pop();
    this.invalidate();
  },
  selectThumb(idx) {
    const d = this.findStack('design'); if (!d) return;
    const items = this.designItems();
    const it = items[idx];
    if (!it) return;
    d.selected = it.id; this.state.designCategory = d.category; this.state.designOrientation = d.orientation;
    this.invalidate();
  },
  designScroll(dir) {
    const d = this.findStack('design'); if (!d) return;
    const n = this.designItems().length; const max = Math.max(0, n - 4);
    d.scroll = clamp((d.scroll || 0) + dir, 0, max);
    this.invalidate();
  },
  designScrollTrack() { /* click on track handled by wheel/arrows */ },
  setOrientation(kind) {
    const d = this.findStack('design'); if (!d) return;
    d.orientation = kind === 'landscape' ? 'landscape' : 'portrait'; d.selected = null; d.scroll = 0;
    this.state.designOrientation = d.orientation;
    this.invalidate();
  },
  toggleDesignPaper() {
    const d = this.findStack('design'); if (!d) return;
    if (this.top().type === 'designPaperList') this.pop();
    else this.push({ type: 'designPaperList', fullscreen: false });
  },
  pickDesignPaper(paper) {
    const d = this.findStack('design'); if (!d) return;
    d.paper = paper === 'a4' ? 'a4' : 'letter';
    while (this.top().type === 'designPaperList') this.pop();
    this.invalidate();
  },
  toggleBestFit() { const d = this.findStack('design'); if (!d) return; d.bestFit = d.bestFit === false; this.invalidate(); },
  editSelected() {
    this.showMsgBox({ title: 'Edit', message: 'The design Edit screen (enlarge / reduce / flip / rotate / brightness / contrast of a template) is not implemented in this browser port. Use the card preview to move, resize or rotate objects instead.', icon: 'info' });
  },
  async designOk() {
    const d = this.findStack('design'); if (!d) return;
    const pg = this.doc.pages.front;
    let changed = false;
    this.beginChange();
    let photoRefit = null;
    if (d.selected) {
      pg.designId = d.selected; pg.bestFit = d.bestFit !== false; changed = true;
      // default greeting association on the inside page
      const design = this.assets.designs.get(d.selected);
      const inside = this.doc.pages.inside;
      const gid = this.resolveDefaultGreeting(design);
      if (inside.greeting && inside.greeting.auto !== false) {
        if (gid) inside.greeting = { greetingId: gid, visible: inside.greeting.visible !== false, auto: true };
        else inside.greeting = null;
      } else if (!inside.greeting && gid) {
        inside.greeting = { greetingId: gid, visible: true, auto: true };
      }
      // existing photo keeps the user's image but is re-fitted to the new design's photo window / card aspect
      if (pg.photo) photoRefit = { design, bestFit: pg.bestFit };
    }
    if (this.doc.paper !== d.paper) { this.doc.paper = d.paper; changed = true; if (pg.photo) photoRefit = { design: d.selected ? this.assets.designs.get(d.selected) : null, bestFit: pg.bestFit }; }
    if (photoRefit) {
      try {
        const frame = await defaultPhotoFrame(this.assets, photoRefit.design, this.docAspect(), photoRefit.bestFit);
        pg.photo.x = frame.x; pg.photo.y = frame.y; pg.photo.w = frame.w; pg.photo.h = frame.h; pg.photo.fit = frame.fit;
      } catch (e) { /* keep existing frame */ }
    }
    const idx = this.stack.findIndex((s) => s.type === 'design');
    this.stack.length = idx >= 0 ? idx : 0;
    if (changed) this.commit(); else { this._pendingUndo = null; this.invalidate(); }
  },
  designCancel() {
    const idx = this.stack.findIndex((s) => s.type === 'design');
    this.stack.length = idx >= 0 ? idx : 0;
    this.invalidate();
  },

  // ---------------- photo dialog
  photoPickFile() { this.openPhotoFilePicker(); },
  photoAlbums() {
    this.showMsgBox({ title: 'Get Photo', message: 'Only local photos are used in this browser edition: choose Add to pick a photo from this device. Sample albums and Acquire (scanner / camera) are not included. Photos stay on this device.', icon: 'info' });
  },
  photoSelectTile() { const e = this.findStack('photo'); if (!e) return; e.selectedTile = true; this.invalidate(); },
  async photoOk() {
    const e = this.findStack('photo'); if (!e || !e.pending) return;
    const pg = this.doc.pages[this.page];
    const p = e.pending, f = e.frame || { x: 0.08, y: 0.08, w: 0.84, h: 0.84, fit: 'free' };
    this.beginChange();
    pg.photo = {
      assetId: p.assetId, name: p.name || 'Photo', mime: p.mime || 'image/jpeg', width: p.width || 0, height: p.height || 0,
      x: f.x, y: f.y, w: f.w, h: f.h, rotation: f.rotation || 0, flipH: !!f.flipH,
      brightness: e.brightness || 0, contrast: e.contrast || 0, zoom: e.zoom || 1, offsetX: e.offsetX || 0, offsetY: e.offsetY || 0, fit: f.fit || 'mask',
    };
    pg.selectedId = 'photo';
    const idx = this.stack.findIndex((s) => s.type === 'photo'); if (idx >= 0) this.stack.length = idx;
    // drop unused pending asset
    if (!p.existing && pg.photo.assetId !== p.assetId) { /* keep */ }
    this.commit();
    this.ui.focusId = null;
  },
  photoCancel() {
    const e = this.findStack('photo');
    if (e && e.pending && !e.pending.existing) { const ent = this.photoStore.get(e.pending.assetId); if (ent) { try { if (ent.bitmap && ent.bitmap.close) ent.bitmap.close(); } catch (err) {} this.photoStore.delete(e.pending.assetId); } }
    const idx = this.stack.findIndex((s) => s.type === 'photo'); if (idx >= 0) this.stack.length = idx;
    this.photoPreviewCanvas = null;
    this.invalidate();
  },
  photoZoom() {
    const e = this.findStack('photo'); if (!e) return;
    const levels = [1, 1.5, 2, 3]; const i = levels.indexOf(e.zoom || 1); e.zoom = levels[(i + 1) % levels.length];
    this.updatePhotoPreview(e).then(() => this.invalidate());
    this.invalidate();
  },
  photoSetZoom(v) { const e = this.findStack('photo'); if (!e) return; e.zoom = v; this.updatePhotoPreview(e); },
  slider(payload) {
    const { which, value } = payload || {};
    const top = this.top();
    if (!top) return;
    if (top.type === 'photo') {
      if (which === 'photo:bright') top.brightness = clamp(value, -100, 100);
      else if (which === 'photo:contrast') top.contrast = clamp(value, -100, 100);
      this.invalidate();
      if (!this._sliderPreviewTimer) {
        this._sliderPreviewTimer = setTimeout(() => { this._sliderPreviewTimer = null; const e = this.findStack('photo'); if (e) this.updatePhotoPreview(e); }, 40);
      }
    }
  },
  msgSlider(payload) {
    const e = this.findStack('message'); if (!e || !payload) return;
    if (payload.which === 'blur') e.shadow.blur = clamp(payload.value, 0, 1);
    else if (payload.which === 'opacity') e.shadow.opacity = clamp(payload.value, 0, 1);
    this.invalidate();
  },

  // ---------------- write message
  msgFontList() { if (this.top().type === 'msgPopup') this.pop(); else this.push({ type: 'msgPopup', fullscreen: false, kind: 'font' }); },
  msgSizeList() { if (this.top().type === 'msgPopup') this.pop(); else this.push({ type: 'msgPopup', fullscreen: false, kind: 'size' }); },
  msgColorPalette() { if (this.top().type === 'msgPopup') this.pop(); else this.push({ type: 'msgPopup', fullscreen: false, kind: 'color' }); },
  msgPickFont(f) { const e = this.findStack('message'); if (e) e.font = f; while (this.top().type === 'msgPopup') this.pop(); this.invalidate(); },
  msgPickSize(s) { const e = this.findStack('message'); if (e) e.sizePt = Number(s) || 24; while (this.top().type === 'msgPopup') this.pop(); this.invalidate(); },
  msgPickColor(c) { const e = this.findStack('message'); if (e) e.color = c; while (this.top().type === 'msgPopup') this.pop(); this.invalidate(); },
  msgBold() { const e = this.findStack('message'); if (e) { e.bold = !e.bold; this.invalidate(); } },
  msgItalic() { const e = this.findStack('message'); if (e) { e.italic = !e.italic; this.invalidate(); } },
  msgAlign(a) { const e = this.findStack('message'); if (e) { e.align = a; this.invalidate(); } },
  msgToggleShadow() { const e = this.findStack('message'); if (e) { e.shadow.enabled = !e.shadow.enabled; this.invalidate(); } },
  messageOk() {
    const e = this.findStack('message'); if (!e) return;
    const text = String(e.text || '').replace(/\r\n?/g, '\n');
    if (!text.trim()) { while (this.top().type === 'msgPopup') this.pop(); this.showMsgBox({ title: 'Write Message', message: 'Please type some text first.', icon: 'info' }); return; }
    const pg = this.doc.pages[e.page || this.page];
    this.beginChange();
    const size = clamp(e.sizePt / 72 / 5.5, 0.006, 0.4);
    const props = { font: e.font || 'Arial', size, bold: !!e.bold, italic: !!e.italic, align: e.align || 'center', color: e.color || '#000000', shadow: { enabled: !!e.shadow.enabled, blur: clamp(e.shadow.blur, 0, 1), opacity: clamp(e.shadow.opacity, 0, 1) } };
    let obj = e.targetId ? pg.objects.find((o) => o.id === e.targetId) : null;
    const mctx = document.createElement('canvas').getContext('2d');
    const cw = 1275, chRatio = 1 / this.docAspect();
    if (obj) {
      Object.assign(obj, props); obj.text = text;
      obj.h = Math.max(0.02, textObjectHeightNorm(mctx, obj, cw, cw * chRatio));
    } else {
      const pgIsInside = pg === this.doc.pages.inside;
      const lower = pgIsInside && e.insideSlot === 'lower';
      obj = { id: uid('txt'), type: 'text', name: nextLabel(pg, 'Text'), text, x: 0.30, y: 0.055, w: 0.40, h: 0.08, rotation: 0, flipH: false, ...props };
      if (lower) obj.slot = 'inside-lower';
      obj.h = Math.max(0.02, textObjectHeightNorm(mctx, obj, cw, cw * chRatio));
      if (lower) { obj.x = 0.24 + (0.52 - obj.w) / 2; obj.y = 0.47 + (0.33 - Math.min(0.33, obj.h)) / 2; }
      pg.objects.push(obj);
    }
    pg.selectedId = obj.id; this.state.selectedText = obj.id;
    while (this.top() && ['message', 'msgPopup'].includes(this.top().type)) this.pop();
    this.blurInputs(); this.commit();
  },
  messageCancel() {
    this.blurInputs();
    this.removeTypes(['message', 'msgPopup']);
  },

  // ---------------- clip art
  clipartSelect(id) {
    const e = this.findStack('clipart'); if (!e) return;
    e.selected = id; e.selectedSlot = null; this.state.clipCategory = e.category;
    // warm full image
    const meta = this.assets.clips.get(id); if (meta) this.clipFull(meta);
    this.invalidate();
  },
  clipartStage() {
    const e = this.findStack('clipart'); if (!e || !e.selected) return;
    e.staged = e.staged || [];
    if (e.staged.length >= 5) { this.toast('Up to five clip art pieces can be added at once'); return; }
    e.staged.push(e.selected); e.selectedSlot = null; e.selected = null;
    this.invalidate();
  },
  clipartUnstage() {
    const e = this.findStack('clipart'); if (!e || !e.staged || !e.staged.length) return;
    const i = e.selectedSlot != null ? e.selectedSlot : e.staged.length - 1;
    e.staged.splice(i, 1); e.selectedSlot = null; this.invalidate();
  },
  clipartSlotClick(i) { const e = this.findStack('clipart'); if (!e || !e.staged || !e.staged[i]) return; e.selectedSlot = i; this.invalidate(); },
  clipartAlbumList() { if (this.top().type === 'clipartAlbumList') this.pop(); else this.push({ type: 'clipartAlbumList', fullscreen: false }); },
  clipartPickAlbum(id) {
    const e = this.findStack('clipart'); if (!e) return;
    e.category = id; e.selected = null; e.selectedSlot = null; e.scroll = 0; this.state.clipCategory = id;
    while (this.top().type === 'clipartAlbumList') this.pop();
    this.invalidate();
  },
  clipartScroll(dir) {
    const e = this.findStack('clipart'); if (!e) return;
    const all = this.assets.clipsByCategory.get(e.category) || [];
    const max = Math.max(0, Math.ceil(all.length / 4) - 4);
    e.scroll = clamp((e.scroll || 0) + dir, 0, max); this.invalidate();
  },
  clipartOk() {
    const e = this.findStack('clipart'); if (!e || !e.staged || !e.staged.length) return;
    const pg = this.doc.pages[this.page]; const aspect = this.docAspect();
    this.beginChange();
    let added = null;
    e.staged.forEach((cid, i) => {
      const meta = this.assets.clips.get(cid); if (!meta) return;
      const targetH = 0.34; let h = targetH, w = h * (meta.width / meta.height) / aspect;
      if (w > 0.62) { w = 0.62; h = w * aspect * (meta.height / meta.width); }
      let x = 0.09 + i * 0.06, y = 0.08 + i * 0.06;
      if (this.page === 'inside') {
        // Clip art added on the inside page belongs in the lower placeholders box (centre 0.5 / 0.635),
        // sized to fit it, with a small stagger when several clips are staged together.
        const box = { x: 0.24, y: 0.47, w: 0.52, h: 0.33 };
        if (h > box.h) { h = box.h; w = h * (meta.width / meta.height) / aspect; }
        if (w > box.w) { w = box.w; h = w * aspect * (meta.height / meta.width); }
        const off = (i - (e.staged.length - 1) / 2);
        x = box.x + (box.w - w) / 2 + off * 0.035;
        y = box.y + (box.h - h) / 2 + off * 0.02;
      }
      const obj = { id: uid('clip'), type: 'clipart', name: nextLabel(pg, 'Clip Art'), clipId: cid, x, y, w, h, rotation: 0, flipH: false };
      pg.objects.push(obj); added = obj;
    });
    if (added) { pg.selectedId = added.id; this.state.selectedText = null; }
    while (this.top() && ['clipart', 'clipartAlbumList'].includes(this.top().type)) this.pop();
    this.commit();
  },
  clipartCancel() { this.removeTypes(['clipart', 'clipartAlbumList']); },

  // ---------------- greetings / inside page
  toggleGreeting() {
    if (this.page !== 'inside') return;
    const pg = this.doc.pages.inside;
    if (!pg.greeting) { this.openGreetingsDialog(); return; }
    this.beginChange(); pg.greeting.visible = !(pg.greeting.visible !== false); this.commit();
  },
  openGreetings() { if (this.page !== 'inside') return; this.openGreetingsDialog(); },
  greetingsAlbumList() { if (this.top().type === 'greetingsAlbumList') this.pop(); else this.push({ type: 'greetingsAlbumList', fullscreen: false }); },
  greetingsPickAlbum(id) {
    const e = this.findStack('greetings'); if (!e) return;
    e.album = id; e.scroll = 0;
    const list = this.assets.greetingsByAlbum.get(id) || [];
    e.selected = list[0] ? list[0].id : null;
    while (this.top().type === 'greetingsAlbumList') this.pop();
    this.invalidate();
  },
  greetingsScroll(dir) {
    const e = this.findStack('greetings'); if (!e) return;
    const all = this.assets.greetingsByAlbum.get(e.album) || [];
    const max = Math.max(0, Math.ceil(all.length / (this.mobile ? 2 : 3)) - (this.mobile ? 3 : 4));
    e.scroll = clamp((e.scroll || 0) + dir, 0, max); this.invalidate();
  },
  greetingSelect(id) { const e = this.findStack('greetings'); if (!e) return; e.selected = id; this.invalidate(); },
  greetingsOk() {
    const e = this.findStack('greetings'); if (!e || !e.selected) return;
    const pg = this.doc.pages.inside;
    this.beginChange();
    pg.greeting = { greetingId: e.selected, visible: true, auto: false };
    pg.selectedId = null;
    while (this.top() && ['greetings', 'greetingsAlbumList'].includes(this.top().type)) this.pop();
    this.commit();
  },
  greetingsCancel() { this.removeTypes(['greetings', 'greetingsAlbumList']); },

  // inside toolbar (applies to selected text object or to defaults for the next text)
  tbBold() { this.tbApply((o) => { o.bold = !o.bold; }); },
  tbItalic() { this.tbApply((o) => { o.italic = !o.italic; }); },
  tbAlign(a) { this.tbApply((o) => { o.align = a; }); },
  tbAlignLeft() { this.tbAlign('left'); }, tbAlignCenter() { this.tbAlign('center'); }, tbAlignRight() { this.tbAlign('right'); },
  tbFont() {
    if (this.mobile) { this.push({ type: 'tbPopup', fullscreen: true, kind: 'font' }); return; }
    const { obj } = this.tbTarget(); const cur = (obj || this.textDefaults).font || 'Arial';
    const list = this.fontList; const next = list[(list.indexOf(cur) + 1) % list.length];
    this.textDefaults.font = next;
    if (obj) { this.beginChange(); obj.font = next; this.commit(); this.toast('Font: ' + next); }
    else { this.invalidate(); this.toast('New text font: ' + next); }
  },
  tbSize() {
    if (this.mobile) { this.push({ type: 'tbPopup', fullscreen: true, kind: 'size' }); return; }
    const { obj } = this.tbTarget(); const cur = obj ? Math.round(obj.size * 5.5 * 72) : Math.round(this.textDefaults.size * 5.5 * 72);
    const sizes = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60];
    const next = sizes[Math.min(sizes.length - 1, Math.max(0, sizes.findIndex((s) => s >= cur) + 1))] ?? 24;
    const norm = next / 72 / 5.5;
    this.textDefaults.size = norm;
    if (obj) { this.beginChange(); obj.size = norm; const mctx = document.createElement('canvas').getContext('2d'); obj.h = Math.max(0.02, textObjectHeightNorm(mctx, obj, 1275, 1275 / this.docAspect())); this.commit(); this.toast('Text size: ' + next + ' pt'); }
    else { this.invalidate(); this.toast('New text size: ' + next + ' pt'); }
  },
  tbColor() {
    if (this.mobile) { this.push({ type: 'tbPopup', fullscreen: true, kind: 'color' }); return; }
    const { obj } = this.tbTarget(); const cur = (obj || this.textDefaults).color || '#000000';
    const PAL = ['#000000', '#404040', '#808080', '#c0c0c0', '#ffffff', '#7f0000', '#ff0000', '#ff8000', '#ffff00', '#80ff00', '#008000', '#00ff80', '#00ffff', '#0080ff', '#0000ff', '#8000ff'];
    const cur2 = cur.toLowerCase(); const next = PAL[(PAL.indexOf(cur2) + 1) % PAL.length];
    this.textDefaults.color = next;
    if (obj) { this.beginChange(); obj.color = next; this.commit(); this.toast('Text color: ' + next); }
    else { this.invalidate(); this.toast('New text color: ' + next); }
  },
  tbPickFont(font) {
    this.removeTypes(['tbPopup']); this.textDefaults.font = font;
    this.tbApply((o) => { o.font = font; });
  },
  tbPickSize(size) {
    this.removeTypes(['tbPopup']); const norm = Number(size) / 72 / 5.5;
    this.textDefaults.size = norm; this.tbApply((o) => { o.size = norm; });
  },
  tbPickColor(c) {
    this.removeTypes(['tbColor', 'tbPopup']); this.textDefaults.color = c;
    this.tbApply((o) => { o.color = c; });
  },

  // ---------------- print
  printSetPage(p) { const e = this.findStack('print'); if (!e) return; e.pageSelection = ['front', 'inside', 'both', 'quarter'].includes(p) ? p : 'both'; this.invalidate(); },
  printTogglePaper() { if (this.top().type === 'printPaperList') this.pop(); else this.push({ type: 'printPaperList', fullscreen: false }); },
  printPickPaper(paper) {
    const e = this.findStack('print'); if (!e) return;
    while (this.top().type === 'printPaperList') this.pop();
    if (this.doc.paper !== paper) { this.beginChange(); this.doc.paper = paper; this.commit(); }
    this.invalidate();
  },
  async printSavePng() {
    const e = this.findStack('print'); if (!e) return;
    try {
      e.busy = true; e.busyMsg = 'Exporting PNG…'; this.invalidate();
      const base = sanitizeFileName(this.doc.name === 'Untitled' ? 'Greeting Card' : this.doc.name);
      if (e.pageSelection === 'quarter') {
        const sheet = await this.exportQuarterSheetCanvas();
        const blob = await this.canvasPngBlob(sheet);
        downloadBlob(blob, `${base}-quarter-fold.png`);
        e.busy = false; e.busyMsg = '';
        this.toast(`1/4 Fold sheet exported as PNG (${sheet.width}×${sheet.height})`);
        return;
      }
      const page = e.pageSelection === 'inside' ? 'inside' : 'front';
      await this.exportPagePng(page);
      e.busy = false; e.busyMsg = '';
      this.toast(`${page === 'front' ? 'Front' : 'Inside'} exported as a full-resolution PNG`);
    } catch (err) { if (e) { e.busy = false; } this.onActionError(err); }
  },
  printPrint() { this.doPrint(); },
  printInfo(msg) { this.toast(String(msg || 'Handled by your browser’s print dialog.')); },
  printDone() {
    this.removeTypes(['print', 'printPaperList']);
    const host = document.getElementById('print-area'); if (host) host.innerHTML = '';
    this.invalidate();
  },
  quickPng() {
    this.exportPagePng(this.page).then(() => this.toast(`${this.page === 'inside' ? 'Inside' : 'Front'} exported as PNG (300 DPI)`)).catch((e) => this.onActionError(e));
  },

  // ---------------- open dialog
  openSelectDraft(id) { const e = this.findStack('open'); if (!e) return; e.selected = id; e.error = null; this.invalidate(); },
  openDraft() { const e = this.findStack('open'); if (!e || !e.selected) return; this.openDraftById(e.selected); },
  openChooseFile() { this.fileProject.value = ''; this.fileProject.click(); },
  openCancel() { this.removeTypes(['open']); },
  openClose() { this.openCancel(); },

  // ---------------- mobile list dialogs & pagers
  mListPage(dir) { const t = this.top(); if (!t) return; t._page = Math.max(0, (t._page || 0) + (Number(dir) || 0)); this.invalidate(); },
  mDesignPage(dir) {
    const d = this.findStack('design'); if (!d) return;
    const items = this.designItems(); const per = 4; const pages = Math.max(1, Math.ceil(items.length / per));
    const cur = Math.max(0, Math.min(pages - 1, Math.floor((d.scroll || 0) / per) + (Number(dir) || 0)));
    d.scroll = cur * per; this.invalidate();
  },
  mOpenPage(dir) {
    this.openScroll(dir, this.openVisibleRows());
  },
  closeClipAlbumList() { if (this.top() && this.top().type === 'clipartAlbumList') this.pop(); },
  closeGreetAlbumList() { if (this.top() && this.top().type === 'greetingsAlbumList') this.pop(); },
  closePrintPaperList() { if (this.top() && this.top().type === 'printPaperList') this.pop(); },

  // ---------------- saveas / misc
  saveasClose() { this.dispatch('saveasCancel'); },
};

// ------------------------------------------------------------------ shared helpers used by actions
App.prototype.doNewProject = function () {

    const paper = this.doc.paper;
    this.doc = createDoc(paper);
    this.stack = [];
    this.page = 'front';
    this.state.selectedText = null;
    this.afterDocReplaced();
    this.savedSnapshot = snapshotOf(this.doc);
    this.dirty = false;
    this.draftId = this.doc.id;
    this.invalidate();
    this.toast('New project');
  }
App.prototype.openPrintDialog = function () {

    this.exportPreviews = { front: null, inside: null, frontQ: null, insideQ: null };
    const entry = this.push({ type: 'print', fullscreen: true, pageSelection: 'both', busy: true, busyMsg: 'Rendering previews…', note: '' });
    (async () => {
      try {
        const P = PAPERS[this.doc.paper] || PAPERS.letter;
        const aspectQ = P.w / P.h; // portrait sheet aspect = quadrant aspect
        const [f, i, fq, iq] = await Promise.all([
          this.exportPageCanvas('front', 700), this.exportPageCanvas('inside', 700),
          this.exportPageCanvasAspect('front', 560, aspectQ), this.exportPageCanvasAspect('inside', 560, aspectQ),
        ]);
        this.exportPreviews = { front: f, inside: i, frontQ: fq, insideQ: iq };
      } catch (e) { console.warn(e); }
      entry.busy = false; entry.busyMsg = ''; entry.note = 'The original program asked for a printer; the browser can print or save a PDF here.';
      this.invalidate();
    })();
  }

App.prototype.designItems = function () {
  const d = this.findStack('design'); if (!d) return [];
  return this.assets.designsByCategory.get(d.category + '|' + (d.orientation === 'landscape' ? 'landscape' : 'portrait')) || [];
};
App.prototype.tbTarget = function () {
  const pg = this.doc.pages[this.page];
  const obj = pg.selectedId ? pg.objects.find((o) => o.id === pg.selectedId && o.type === 'text') : null;
  return { pg, obj };
};
App.prototype.tbApply = function (fn) {
  const { obj } = this.tbTarget();
  if (obj) {
    this.beginChange(); fn(obj);
    const mctx = document.createElement('canvas').getContext('2d');
    obj.h = Math.max(0.02, textObjectHeightNorm(mctx, obj, 1275, 1275 / this.docAspect()));
    this.commit();
  } else {
    fn(this.textDefaults); this.invalidate();
    this.toast('Text style updated for new text');
  }
};
App.prototype.tbAlign = function (a) { this.tbApply((o) => { o.align = a; }); };
App.prototype.doConfirmSaveThen = async function (kind) {
  const before = { name: this.doc.name === 'Untitled' ? 'Greeting Card' : this.doc.name };
  try {
    const res = await this.performSave({ download: true, draft: true });
    this.toast(res.draftFailed ? 'Saved project file' : `Saved "${before.name}.gcf"`);
  } catch (err) {
    this.showMsgBox({ title: APP_TITLE, message: 'The project could not be saved: ' + (err && err.message || err), icon: 'error' });
    return;
  }
  if (kind === 'new') this.doNewProject();
  else if (kind === 'open') this.openOpenDialog();
  else if (kind === 'close') this.closeApp();
};

// ------------------------------------------------------------------ entry point
const app = new App();
window.__gcApp = app;
app.exposeTestApi();
app.boot().catch((e) => {
  console.error('boot failed', e);
  app.build = app.build || 'unknown';
  app.exposeTestApi();
  if (app._readyResolve) app._readyResolve(false);
  app.showFatal('The application could not start: ' + (e && e.message || e));
});
