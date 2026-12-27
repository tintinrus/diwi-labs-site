// Asset loading: manifest/catalog, immutable fetch cache (Cache Storage, 24h, build-versioned), on-demand images.
const CACHE_PREFIX = 'gc-native-lab-assets-';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_TIMEOUT_MS = 1500;

// Some browsers leave Cache Storage operations pending, particularly when
// storage is restricted. A cache is optional and must never block startup.
function boundedCache(operation) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Cache Storage timed out')), CACHE_TIMEOUT_MS);
  });
  return Promise.race([Promise.resolve().then(operation), timeout]).finally(() => clearTimeout(timer));
}

export const UI_BOOT_SPRITES = [
  'img/0429', 'img/0364', 'img/0088', 'img/0434', 'img/0741', 'img/0742', 'img/0743',
  'img/0645', 'img/0038', 'img/0071', 'img/0168', 'img/0240', 'img/0141',
  'img/0587', 'img/0537', 'img/0271', 'img/0327', 'img/0225', 'img/0266', 'img/0780', 'img/0249',
];

export class AssetError extends Error {
  constructor(message, rel) { super(message); this.name = 'AssetError'; this.rel = rel; }
}

export class Assets {
  constructor(base = './assets/') {
    this.base = base;
    this.build = '0';
    this.manifest = null;
    this.catalog = null;
    try { this.cacheStorage = typeof caches !== 'undefined' ? caches : null; }
    catch (e) { this.cacheStorage = null; }
    this.cacheAvailable = !!this.cacheStorage;
    this.cacheName = CACHE_PREFIX + 'unversioned';
    this.mem = new Map(); // rel -> Promise<ImageBitmap|HTMLImageElement>
    this.failures = [];
    this.bytesFetched = 0; this.bytesFromCache = 0; this.requests = 0;
    this.onAsset = null;
  }

  url(rel) { return this.base + String(rel).replace(/^\/+/, ''); }

  async _fetch(rel, { timeout = 30000 } = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(this.url(rel), { signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) throw new AssetError(`Request failed (${res.status}) for ${rel}`, rel);
      return res;
    } finally { clearTimeout(timer); }
  }

  async _openCache() {
    if (!this.cacheAvailable) return null;
    try { return await boundedCache(() => this.cacheStorage.open(this.cacheName)); }
    catch (e) { this.cacheAvailable = false; return null; }
  }

  async init(onProgress) {
    const report = (loaded, total, label) => { if (onProgress) onProgress(loaded, total, label); };
    report(0, 1, 'manifest');
    // 1. manifest (small, always fresh; retry once)
    let manifest;
    for (let attempt = 0; attempt < 2; attempt++) {
      try { const res = await this._fetch('manifest.json', { timeout: 15000 }); manifest = await res.json(); break; }
      catch (e) { if (attempt === 1) throw e; }
    }
    if (!manifest || !manifest.version || !Array.isArray(manifest.files)) throw new AssetError('Asset manifest is invalid', 'manifest.json');
    this.manifest = manifest;
    this.build = String(manifest.version);
    this.cacheName = CACHE_PREFIX + this.build;
    this.fileIndex = new Map(manifest.files.map((f) => [f.path, f]));
    // 2. purge old build caches
    if (this.cacheAvailable) {
      try {
        const keys = await boundedCache(() => this.cacheStorage.keys());
        await Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== this.cacheName)
          .map((k) => boundedCache(() => this.cacheStorage.delete(k))));
      } catch (e) { this.cacheAvailable = false; }
    }
    // 3. catalog
    let catalogText;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const catRes = await this._fetchAsset('catalog.json', { immutable: false });
        catalogText = await catRes.text();
        break;
      } catch (e) { if (attempt === 1) throw e; }
    }
    this.catalog = JSON.parse(catalogText);
    this._indexCatalog();
    // 4. Progress covers the catalog and the assets actually loaded at boot.
    const bootList = [];
    for (const s of UI_BOOT_SPRITES) {
      const rel = `ui/${s}.png`;
      bootList.push(rel);
    }
    bootList.push('bliss.bmp');
    const sizeOf = (rel) => this.fileIndex.get(rel)?.size || 40000;
    const total = (this.fileIndex.get('catalog.json')?.size || 0) + bootList.reduce((sum, rel) => sum + sizeOf(rel), 0);
    let loaded = 0;
    // Count catalog bytes toward progress using manifest size.
    loaded += this.fileIndex.get('catalog.json')?.size || 0;
    report(loaded, total, 'catalog');
    const queue = bootList.slice();
    const worker = async () => {
      while (queue.length) {
        const rel = queue.shift();
        const size = sizeOf(rel);
        try { await this.bitmap(rel, { quiet: true }); } catch (e) { /* surfaced when screens use it */ }
        loaded += size;
        report(Math.min(loaded, total), total, rel);
      }
    };
    // Two concurrent requests avoid a burst of image decodes on phones.
    await Promise.all([worker(), worker()]);
    report(total, total, 'ready');
    return this;
  }

  _indexCatalog() {
    const c = this.catalog;
    this.designs = new Map((c.designs || []).map((d) => [d.id, d]));
    this.clips = new Map((c.clips || []).map((d) => [d.id, d]));
    this.greetings = new Map((c.greetings || []).map((d) => [d.id, d]));
    this.categories = c.categories || [];
    this.clipCategories = c.clipCategories || [];
    this.greetingAlbums = c.greetingAlbums || [];
    this.designsByCategory = new Map();
    for (const d of c.designs || []) {
      const k = d.category + '|' + d.orientation;
      if (!this.designsByCategory.has(k)) this.designsByCategory.set(k, []);
      this.designsByCategory.get(k).push(d);
    }
    this.clipsByCategory = new Map();
    for (const d of c.clips || []) {
      if (!this.clipsByCategory.has(d.category)) this.clipsByCategory.set(d.category, []);
      this.clipsByCategory.get(d.category).push(d);
    }
    this.greetingsByAlbum = new Map();
    for (const d of c.greetings || []) {
      if (!this.greetingsByAlbum.has(d.album)) this.greetingsByAlbum.set(d.album, []);
      this.greetingsByAlbum.get(d.album).push(d);
    }
  }

  paperName(id) { const p = (this.catalog?.papers || []).find((x) => x.id === id); return p ? p.name : (id === 'a4' ? 'A4' : 'Letter Size'); }

  // Fetch an immutable asset through the Cache Storage layer when possible.
  async _fetchAsset(rel, { immutable = true } = {}) {
    const url = this.url(rel);
    this.requests++;
    if (!immutable || !this.cacheAvailable) {
      const res = await this._fetch(rel);
      this.bytesFetched += Number(res.headers.get('content-length') || 0);
      return res;
    }
    const cache = await this._openCache();
    if (!cache) return this._fetch(rel);
    let hit = null;
    try { hit = await boundedCache(() => cache.match(url)); }
    catch (e) { this.cacheAvailable = false; return this._fetch(rel); }
    if (hit) {
      const at = Number(hit.headers.get('x-gc-cached-at') || 0);
      const age = Date.now() - at;
      if (hit.ok && at && age >= 0 && age < CACHE_TTL_MS) {
        this.bytesFromCache += Number(hit.headers.get('content-length') || 0);
        return hit;
      }
      try { await boundedCache(() => cache.delete(url)); } catch (e) { this.cacheAvailable = false; }
    }
    const res = await this._fetch(rel, { timeout: 45000 });
    try {
      const blob = await res.clone().blob();
      this.bytesFetched += blob.size;
      const headers = new Headers();
      headers.set('content-type', blob.type || res.headers.get('content-type') || 'application/octet-stream');
      headers.set('content-length', String(blob.size));
      headers.set('x-gc-cached-at', String(Date.now()));
      if (this.cacheAvailable) await boundedCache(() => cache.put(url, new Response(blob, { status: 200, headers })));
      return new Response(blob, { status: 200, headers: { 'content-type': blob.type || 'application/octet-stream' } });
    } catch (e) {
      // Quota or cache write failure: use the response and avoid further
      // optional cache operations for this session.
      this.cacheAvailable = false;
      return res;
    }
  }

  // Returns an ImageBitmap (or HTMLImageElement fallback) for an asset-relative path. Cached in memory.
  spriteResolved(rel) {
    const cur = this.mem.get(rel);
    return cur && cur.__bm ? cur.__bm : null;
  }
  bitmap(rel, opts = {}) {
    const cur = this.mem.get(rel);
    if (cur && cur.__bm) return cur.__bm;
    if (cur && cur.__promise) return cur.__promise;
    const entry = { __bm: null, __promise: null };
    entry.__promise = this._loadBitmap(rel, opts).then((b) => { entry.__bm = b; return b; }).catch((e) => { this.mem.delete(rel); throw e; });
    this.mem.set(rel, entry);
    return entry.__promise;
  }

  async _loadBitmap(rel, { quiet = false, retry = true, cacheable = true } = {}) {
    let res;
    try { res = await this._fetchAsset(rel, { immutable: cacheable && !rel.startsWith('user/') }); }
    catch (e) {
      if (retry) return this._loadBitmap(rel, { quiet, retry: false, cacheable });
      throw e;
    }
    let blob;
    try { blob = await res.blob(); } catch (e) { throw new AssetError('Could not read asset ' + rel, rel); }
    try {
      const bmp = await this._decode(blob);
      if (this.onAsset) this.onAsset(rel, bmp);
      return bmp;
    } catch (e) {
      // Bad cached entry: remove and refetch once directly.
      if (cacheable && retry) {
        if (this.cacheAvailable) { try { const c = await this._openCache(); if (c) await boundedCache(() => c.delete(this.url(rel))); } catch (_) { this.cacheAvailable = false; } }
        return this._loadBitmap(rel, { quiet, retry: false, cacheable });
      }
      if (!quiet) this.failures.push({ rel, message: String(e && e.message || e) });
      throw new AssetError('Could not decode asset ' + rel, rel);
    }
  }

  async _decode(blob) {
    if (typeof createImageBitmap === 'function') {
      try { return await createImageBitmap(blob); } catch (e) { /* fallback to Image */ }
    }
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.decoding = 'async';
      await new Promise((resolve, reject) => {
        img.onload = resolve; img.onerror = () => reject(new Error('Image decode failed'));
        img.src = url;
      });
      if (img.decode) { try { await img.decode(); } catch (e) {} }
      return img;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 30000); }
  }

  // Decode an arbitrary user-provided Blob (photo). Not cached in Cache Storage, never leaves the device.
  async decodeBlob(blob) { return this._decode(blob); }

  ui(n, group = 'img') {
    const id = String(n).padStart(4, '0');
    return this.bitmap(`ui/${group}/${id}.png`);
  }

  release(rel) { this.mem.delete(rel); }
}

// Bitmap width/height helpers (ImageBitmap has width/height; HTMLImageElement has naturalWidth).
export function bmpW(b) { return b && (b.width || b.naturalWidth || 0); }
export function bmpH(b) { return b && (b.height || b.naturalHeight || 0); }
