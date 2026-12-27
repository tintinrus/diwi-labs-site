// Central configuration: layout, themes, control definitions, feature flags, input mappings.
// ORIGINAL_CONFIG reproduces the 800x600 original interface. EXPERIMENTAL_CONFIG (opt-in via
// ?config=experimental or the Options dialog) demonstrates resizing/repositioning controls, a different
// application aspect ratio, a larger editing workspace and an extra browser-native feature —
// all without touching rendering/behaviour code.

const R = (x, y, w, h) => ({ x, y, w, h });
const deepMerge = (a, b) => {
  if (Array.isArray(a) || Array.isArray(b)) return b === undefined ? a : b;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const o = { ...a };
    for (const k of Object.keys(b)) o[k] = deepMerge(a[k], b[k]);
    return o;
  }
  return b === undefined ? a : b;
};

export const SPRITES = {
  // Full-screen bases
  editorBase: 429, editorFull: 364, pickerBase: 88, insideBase: 434,
  // Sidebar cells [alternate, disabled, hover, normal]
  cells: {
    selectDesign: [413, 414, 415, 416], getPhoto: [373, 374, 375, 376], addTitle: [421, 422, 423, 424],
    importClipArt: [381, 382, 383, 384], showInside: [393, 394, 395, 396], printPreview: [405, 406, 407, 408],
    showFront: [459, 460, 461, 462],
  },
  // Right column buttons [hover, normal, pressed, disabled]
  rightButtons: {
    new: [389, 390, 391, 392], open: [397, 398, 399, 400], saveAs: [409, 410, 411, 412],
    send: [417, 418, 419, 420], options: [401, 402, 403, 404],
  },
  flip: { hover: 425, disabled: 426, normal: 427, pressed: 428 },
  trash: { hover: 430, disabled: 431, pressed: 432, normal: 433 },
  welcomeDialog: 741, chkOn: 742, chkOff: 743,
  printCard: 38, printCardEmpty: 71,
  getPhotoBase: 168, editPhotoBase: 645,
  writeMessage: 271, writeMessageDisabled: 327,
  clipArtBase: 587, greetingsBase: 537,
  // Original resource order is pressed, disabled, hover, normal.
  dialogButtons: {
    add: [592, 593, 594, 595], del: [612, 613, 614, 615], sort: [596, 597, 598, 599],
    down: [588, 589, 590, 591], up: [628, 629, 630, 631],
    ok: [624, 625, 626, 627], cancel: [600, 601, 602, 603],
    print: [72, 73, 74, 79], done: [51, 52, 53, 54],
  },
  optionsBase: 780, oneMoment: 725, deleteOptions: 249, editDesign: 645,
};

export const ORIGINAL_CONFIG = {
  id: 'original',
  label: 'Original (800 × 600)',
  view: { width: 800, height: 600, fit: 'contain', wallpaper: 'assets/bliss.bmp' },
  theme: {
    uiFont: '11px "Microsoft Sans Serif", Tahoma, Arial, sans-serif',
    uiFontBold: 'bold 11px "Microsoft Sans Serif", Tahoma, Arial, sans-serif',
    uiFont12: '12px "Microsoft Sans Serif", Tahoma, Arial, sans-serif',
    dialogFont: '11px "Microsoft Sans Serif", Tahoma, Arial, sans-serif',
    titleFont: '11px "Microsoft Sans Serif", Tahoma, Arial, sans-serif',
    colors: {
      face: '#d4d0c8', faceLight: '#ece9d8', white: '#ffffff', black: '#000000', grayText: '#808080',
      btnFaceTop: '#fbfbf9', btnFaceMid: '#e9e8e4', btnFaceBot: '#d9d8d2',
      winBlue: '#0a246a', disabledText: '#808080', select: '#0000ff', ink: '#101010',
      menuHilite: '#316ac5',
    },
    titleBar: {
      // Windows classic/XP small caption style used by the original app's in-window dialogs.
      height: 21, bgTop: '#3a6fe0', bgBottom: '#1f4fc4', text: '#ffffff', font: '11px Tahoma, "Microsoft Sans Serif", Arial, sans-serif',
    },
  },
  features: {
    welcomeDialog: true, photoImport: true, drafts: true, pngExport: true, printing: true,
    titleTool: true, clipArtTool: true, greetingTool: true, optionsTool: true, sendTool: true,
    quickPngButton: false, experimental: false, saveToDevice: true,
  },
  layout: {
    // ---------- shared window chrome (title bar buttons of the 800x600 window bitmap) ----------
    titlebar: { help: R(745, 7, 15, 13), minimize: R(766, 7, 14, 13), close: R(783, 7, 14, 13) },
    // ---------- editor ----------
    editor: {
      workspace: { x: 181, y: 60, w: 501, h: 502 },
      cards: { letter: [281, 77, 302, 468], a4: [267, 77, 330, 468] },
      cardsLandscape: { letter: [200, 150, 462, 312], a4: [200, 150, 462, 312] },
      cells: { x: 40, ys: [60, 144, 228, 312, 396, 480], w: 108, h: 81 },
      cellsFront: ['selectDesign', 'getPhoto', 'addTitle', 'importClipArt', 'showInside', 'printPreview'],
      cellsInside: ['selectDesign', 'getPhoto', 'addTitle', 'importClipArt', 'showFront', 'printPreview'],
      right: { x: 704, ys: [382, 416, 450, 484, 518], w: 86, h: 31 },
      rightNames: ['new', 'open', 'saveAs', 'send', 'options'],
      flip: R(704, 61, 70, 32),
      trash: R(717, 103, 40, 40),
      insideGreeting: { check: R(696, 196, 14, 14), label: R(714, 194, 70, 16), change: R(704, 230, 86, 31) },
      quickPng: R(704, 558, 86, 31), // only used when features.quickPngButton is enabled in a custom config
    },
    // ---------- welcome dialog ----------
    welcome: {
      dialog: R(186, 160, 427, 280),
      combo: R(222, 323, 355, 27),
      label: 'SELECT YOUR PAPER TYPE:',
      check: R(204, 404, 15, 15),
      checkLabel: R(224, 404, 110, 16),
      ok: R(512, 372, 93, 38),
      list: { x: 224, y: 327, w: 349, rowH: 21, rows: 6 },
    },
    // ---------- Select Design ----------
    design: {
      category: R(22, 43, 143, 27),
      categoryList: { x: 21, y: 67, w: 143, itemW: 122, rowH: 21, rows: 6, arrowW: 19 },
      paper: R(425, 32, 256, 22),
      paperList: { x: 427, y: 54, w: 254, rowH: 21, rows: 4 },
      add: R(21, 84, 70, 27), del: R(97, 84, 71, 27), acquire: R(21, 122, 70, 27), sort: R(97, 122, 71, 27),
      thumbs: { x: 30, y: 161, w: 91, h: 91, pitch: 96.5, visible: 4 },
      scrollbar: { x: 142, y: 161, w: 21, h: 385 },
      preview: { x: 181, y: 60, w: 501, h: 502 },
      orientPortrait: R(692, 59, 46, 42), orientLandscape: R(738, 59, 46, 42),
      bestFit: R(692, 108, 16, 16), bestFitLabel: R(712, 107, 68, 18),
      edit: R(706, 154, 61, 28),
      ok: R(703, 482, 89, 35), cancel: R(703, 516, 89, 36),
      tooltip: { offsetY: 8, h: 17 },
    },
    // ---------- Get Photo ----------
    photo: {
      combo: R(22, 43, 143, 27),
      add: R(21, 84, 70, 27), del: R(97, 84, 71, 27), acquire: R(21, 122, 70, 27), sort: R(97, 122, 71, 27),
      tiles: { x: 30, y: 161, w: 91, h: 91, pitch: 96.5, cols: 1, visible: 4 },
      scrollbar: { x: 142, y: 161, w: 21, h: 385 },
      preview: { x: 281, y: 77, w: 302, h: 468 },
      brightness: R(384, 572, 81, 12), contrast: R(561, 572, 81, 12),
      ok: R(704, 486, 86, 32), cancel: R(704, 520, 86, 32),
      brightnessLabel: R(323, 570, 58, 14), contrastLabel: R(504, 570, 54, 14),
    },
    // ---------- Write Message dialog (562x321, measured from sprite 271) ----------
    message: {
      dialog: R(119, 140, 562, 321),
      font: R(31, 41, 242, 28), size: R(284, 41, 60, 28), bold: R(356, 42, 24, 26), italic: R(380, 42, 25, 26),
      alignLeft: R(419, 42, 24, 26), alignCenter: R(443, 42, 24, 26), alignRight: R(467, 42, 25, 26), color: R(504, 41, 29, 28),
      text: R(31, 79, 473, 104),
      shadowCheck: R(42, 193, 17, 17), shadowLabel: R(63, 193, 70, 17),
      preview: R(44, 218, 71, 69),
      blur: R(171, 222, 156, 20), opacity: R(171, 262, 156, 20),
      ok: R(466, 231, 86, 31), cancel: R(466, 265, 86, 31),
      colorPalette: { cols: 8, rows: 2, sw: 18, sh: 18 },
    },
    // Coordinates within the original dialog resources (including the frame).
    clipart: {
      dialog: R(100, 31, 600, 537),
      category: R(22, 39, 153, 29),
      add: R(22, 77, 70, 31), del: R(107, 77, 70, 31), sort: R(22, 113, 70, 31),
      grid: { x: 188, y: 39, cols: 4, rows: 4, cw: 83, ch: 83, gx: 7, gy: 6 },
      scrollbar: R(550, 40, 28, 349),
      preview: R(23, 237, 152, 152),
      arrows: { down: R(322, 398, 38, 35), up: R(368, 398, 38, 35) },
      slots: { x: 32, y: 439, w: 83, h: 83, pitch: 90, count: 5 },
      ok: R(504, 447, 86, 31), cancel: R(504, 481, 86, 31),
    },
    greetings: {
      dialog: R(94, 44, 612, 511),
      album: R(21, 39, 203, 28), add: R(234, 37, 70, 31), del: R(310, 37, 70, 31), sort: R(387, 37, 70, 31),
      grid: { x: 21, y: 75, cols: 3, rows: 4, cw: 152, ch: 88, gx: 9, gy: 10 },
      scrollbar: R(22, 466, 476, 28),
      ok: R(516, 421, 86, 31), cancel: R(516, 455, 86, 31),
    },
    // ---------- Print preview / print card (full screen 800x600) ----------
    print: {
      copies: R(101, 86, 42, 24), copiesPlus: R(150, 86, 20, 12), copiesMinus: R(150, 100, 20, 12),
      paper: R(495, 33, 187, 22), preview: R(182, 62, 499, 420),
      radioFront: R(56, 149, 14, 14), radioInside: R(56, 181, 14, 14),
      print: R(704, 484, 86, 31), done: R(704, 518, 86, 31),
      png: R(704, 448, 86, 31), page: 'auto',
    },
    // ---------- Options dialog (376x198) ----------
    options: {
      // dialog = base Options window (376x198 sprite) + a 54 px extension band at the bottom for our Layout row
      dialog: R(212, 201, 376, 252), baseH: 198,
      // rects below are relative to the dialog origin
      mailAol: R(30, 63, 220, 21), mailMapi: R(30, 87, 225, 21),
      imageSource: R(29, 148, 231, 29),
      ok: R(280, 108, 86, 31), cancel: R(280, 142, 86, 31),
      layout: R(76, 201, 190, 28),
      layoutNote: R(272, 201, 96, 28),
    },
    // ---------- generic message box (Save/Open/Confirm/etc.) ----------
    // Button rects are relative to the dialog origin (234,240) -> screen: Yes (272,318), No (366,318), Cancel (460,318).
    confirm: { dialog: R(234, 240, 332, 114), yes: R(38, 78, 68, 26), no: R(132, 78, 68, 26), cancel: R(230, 78, 72, 26) },
    msgbox: { dialog: R(234, 240, 332, 114), ok: R(366, 318, 79, 26) },
    // rects below (except dialog) are relative to the dialog origin
    saveas: { dialog: R(206, 190, 388, 190), name: R(26, 76, 336, 24), ok: R(226, 150, 72, 28), cancel: R(306, 150, 72, 28), drafts: R(26, 126, 14, 14) },
    open: { dialog: R(182, 170, 436, 250), list: R(24, 46, 388, 120), file: R(24, 178, 124, 28), open: R(240, 178, 72, 28), cancel: R(318, 178, 72, 28) },
    send: { dialog: R(206, 190, 388, 190), ok: R(232, 148, 84, 28), cancel: R(324, 148, 46, 28) },
    help: { dialog: R(150, 100, 500, 400), ok: R(408, 358, 72, 28) },
    toast: { x: 400, y: 574 },
    selection: { handle: 7, stem: 22, margin: 3 },
  },
  input: {
    cancelKeys: ['Escape'], confirmKeys: ['Enter'],
    panKeys: { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' },
  },
};

// Opt-in demonstration profile: same controls/behaviour, re-arranged through configuration.
export const EXPERIMENTAL_CONFIG = deepMerge(ORIGINAL_CONFIG, {
  id: 'experimental',
  label: 'Custom workspace demo (960 × 640)',
  view: { width: 960, height: 640 },
  features: { quickPngButton: true, experimental: true },
  layout: {
    editor: {
      workspace: { x: 181, y: 56, w: 660, h: 566 },
      cards: { letter: [300, 70, 428, 552], a4: [286, 70, 456, 552] },
      // larger editing workspace: bigger card preview, slightly larger sidebar cells
      cells: { x: 30, ys: [54, 142, 230, 318, 406, 494], w: 118, h: 86 },
      // individual button resize + reposition
      right: { x: 856, ys: [366, 404, 442, 480, 518], w: 96, h: 33 },
      flip: R(856, 52, 78, 34),
      trash: R(874, 96, 42, 42),
      insideGreeting: { check: R(850, 230, 14, 14), label: R(868, 228, 70, 16), change: R(856, 268, 96, 33) },
      quickPng: R(856, 566, 96, 33),
    },
    welcome: { dialog: R(266, 179, 427, 280), combo: R(302, 342, 355, 27), check: R(286, 424, 13, 13), checkLabel: R(305, 423, 110, 16), ok: R(592, 391, 93, 38), list: { x: 304, y: 346, w: 349, rowH: 21, rows: 6 } },
    design: { preview: { x: 181, y: 56, w: 660, h: 566 } },
    print: { print: R(858, 486, 86, 32), done: R(858, 520, 86, 32), png: R(858, 452, 86, 31) },
  },
});

// Mobile-friendly reflow (portrait 480 × 900 logical): large preview on top, the six step tools as one tight
// horizontal row below it with the five project actions in a second row underneath. Dialogs get large reflowed layouts.
export const MOBILE_CONFIG = deepMerge(ORIGINAL_CONFIG, {
  id: 'mobile',
  label: 'Mobile friendly (480 × 900)',
  mobile: true,
  view: { width: 480, height: 900, fit: 'contain' },
  features: { quickPngButton: false, experimental: false, mobileLayout: true },
  layout: {
    mobile: {
      headerH: 28, headingY: 28, headingH: 28,
      // help "?" and close "X" are the original caption buttons at the right end of the title bar
      help: R(384, 0, 48, 32), close: R(432, 0, 48, 32),
      // original Flip (70x32) and Trash (40x40) sprites at their original size, right of the heading
      flip: R(350, 37, 70, 32), del: R(430, 33, 40, 40),
      insideBar: R(12, 72, 456, 54),
      toolbar: R(12, 132, 456, 112),
      cardFront: R(8, 78, 464, 656),
      cardInside: R(8, 252, 464, 482),
      // The two rows below reuse the ORIGINAL bitmap buttons, only re-flowed horizontally:
      //  - tools:   the six sidebar cells (108x81 art) side by side as 80x60 tiles (6 x 80 = 480)
      //  - actions: the five right-column buttons (86x31 art: New/Open/Save As/Send/Options) in one row
      tools: R(0, 742, 480, 62),
      actions: R(0, 810, 480, 56),
    },
  },
});

export const CONFIGS = { original: ORIGINAL_CONFIG, experimental: EXPERIMENTAL_CONFIG, mobile: MOBILE_CONFIG };

// Auto-select the mobile reflow for coarse-pointer portrait devices (phones / tablets in portrait, narrow windows).
export function isMobileViewport(win) {
  try {
    const w = win || window;
    const vw = w.innerWidth || 800, vh = w.innerHeight || 600;
    const coarse = !!(w.matchMedia && w.matchMedia('(pointer: coarse)').matches);
    const touch = ('ontouchstart' in w) || (navigator.maxTouchPoints || 0) > 0;
    if (coarse && vw <= 900 && vw <= vh) return true;
    if (touch && vw <= 640) return true;
    if (vw <= 520) return true;
    return false;
  } catch (e) { return false; }
}

// Resolve effective config: URL ?config=original|mobile|experimental|auto beats a saved preference; otherwise auto.
export function resolveConfig(search, savedLayout) {
  let choice = null;
  try {
    const params = new URLSearchParams(search || (typeof location !== 'undefined' ? location.search : ''));
    choice = params.get('config');
  } catch (e) { choice = null; }
  const pick = (c) => {
    if (c === 'auto') return isMobileViewport() ? MOBILE_CONFIG : ORIGINAL_CONFIG;
    return CONFIGS[c] || null;
  };
  if (choice) { const c = pick(choice); if (c) return c; }
  if (savedLayout && savedLayout !== 'auto') { const c = pick(savedLayout); if (c) return c; }
  return isMobileViewport() ? MOBILE_CONFIG : ORIGINAL_CONFIG;
}

// Convert a rect object to [x,y,w,h].
export function rectArr(r) { return [r.x, r.y, r.w, r.h]; }
export function hit(r, x, y) { return x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h; }
export function hitArr(a, x, y) { return x >= a[0] && y >= a[1] && x < a[0] + a[2] && y < a[1] + a[3]; }
