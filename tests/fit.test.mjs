// Story Quest fit test. Run: node story-quest/tests/fit.test.mjs
// Every screen at every iPad-Safari-ish visible size (landscape, portrait, one emergency size), with and without
// ?widefont=1: everything must fit, be reachable, and the story text must be on screen next to the question.
// Then the same states at phone sizes (portrait and landscape, also with ?safearea=34) and small tablets, with the phone
// assertions: no sideways scroll, every control reachable and not under the pinned bar, the primary action on screen,
// the text pane showing 3+ lines beside an answer control, the phone font and tap minimums, nothing overlapping or
// clipped, nothing inside the simulated notch / home-indicator inset.
// Then real touch drags finish Story Train and Picture It! at 1024x650 and 768x900, and screenshots are taken.
// Starts its own static server and headless Chrome (CDP), kills only those.
// Ports: SQ_FIT_PORT (8347) / SQ_FIT_CDP (9447). Screenshots: SQ_FIT_SHOTS (default ../.shots).
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(here, '..');
const shotDir = process.env.SQ_FIT_SHOTS ? path.resolve(process.env.SQ_FIT_SHOTS) : path.resolve(here, '../.shots');
import { startHarness } from './lib/harness.mjs';
const harness = await startHarness({ name: 'fit', httpEnv: 'SQ_FIT_PORT', httpDefault: '8347', cdpEnv: 'SQ_FIT_CDP', cdpDefault: '9447', userData: '/tmp/chrome-sq-fit' });
const { HTTP_PORT, CDP_PORT } = harness;
const BASE = `http://127.0.0.1:${HTTP_PORT}/`;
mkdirSync(shotDir, { recursive: true });

const LANDSCAPE = [[1024, 650], [1133, 640], [1080, 700], [1180, 710], [1024, 768], [1366, 900]];
const PORTRAIT = [[744, 1010], [768, 900], [810, 960], [820, 1060], [1024, 1250]];
const EMERGENCY = [700, 500];
const PHONE_PORTRAIT = [[360, 560], [375, 553], [390, 664], [393, 659], [412, 780], [430, 740]];
const PHONE_LANDSCAPE = [[667, 325], [800, 360], [844, 340], [932, 380]];
const SMALL_TABLETS = [[600, 850], [800, 1130], [960, 540], [1280, 720]];
const MAX_ROWS = parseInt(process.env.SQ_FIT_ROWS || '60', 10);
const QUICK = !!process.env.SQ_FIT_QUICK;                      // dev: only the plain variant of each size
const STATE_RE = process.env.SQ_FIT_STATE ? new RegExp(process.env.SQ_FIT_STATE) : null;   // dev: only states whose id matches
const ONLY = process.env.SQ_FIT_ONLY ? process.env.SQ_FIT_ONLY.split(',') : null; // e.g. "1024x650"

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); globalThis.__sqLast = msg.slice(0, 100); if (!cond) failures++; };

// Eight fake English voices so Settings has a realistic list (the real iPad shows up to 6 plus the help text).
const STUB = `(() => { try { sessionStorage.setItem('sq-rotate-hint', '1'); } catch (e) {} // no rotate hint in the matrix (phone.test.mjs checks it)
  const mk = (name, lang) => ({ name, lang, voiceURI: name, localService: true, default: false });
  const v = [mk('Karen', 'en-AU'), mk('Samantha (Enhanced)', 'en-US'), mk('Daniel (Premium)', 'en-GB'), mk('Moira', 'en-IE'), mk('Tessa', 'en-ZA'), mk('Fiona', 'en-GB'), mk('Alex', 'en-US'), mk('Rishi', 'en-IN')];
  const ss = { getVoices: () => v, speaking: false, pending: false, speak() {}, cancel() {}, addEventListener() {} };
  Object.defineProperty(window, 'speechSynthesis', { value: ss, configurable: true });
})();`;
// Waits for a real settled condition instead of a fixed sleep: the geometry of every pane, button and drop spot (and every scroll
// position) is identical on 3 consecutive animation frames. The tab is kept visible by the harness (Chrome flags), and a timer stands in for a frame that never comes.
const SETTLE = `return new Promise((resolve) => {
  const SEL = 'button, [role="button"], .sq-scroll, .ph-scroll, .pic-scene, .pic-slot, .pic-stage, .tr-card, .tr-car, .tr-tray, .oc-textpane, .oc-qpane';
  const sig = () => [...document.querySelectorAll(SEL)].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, e.scrollTop, e.scrollLeft].map((v) => Math.round(v * 2)).join(','); }).join(';');
  let last = sig(), same = 0; const t0 = Date.now();
  // a frame, or 80ms if the browser is not producing frames (a hidden window): never wait on rAF alone
  const next = (f) => { let done = false; const g = () => { if (!done) { done = true; f(); } }; requestAnimationFrame(g); setTimeout(g, 80); };
  const tick = () => { const s = sig(); same = s === last ? same + 1 : 0; last = s; if (same >= 3) resolve('settled'); else if (Date.now() - t0 > 8000) resolve('did not settle in 8s'); else next(tick); };
  next(tick);
})`;
const NOANIM = `(() => { const s = document.createElement('style'); s.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}'; document.head.appendChild(s); return 1; })()`;

/* ------------------------------------------------------------------------------------------------
   The checker. Runs inside the page (stringified), returns a list of [element, problem].
   spec: { primary: [selectors], text: [{sel, line}], ctrl: [selectors], fonts: bool, map: bool, contrast: bool }
   ------------------------------------------------------------------------------------------------ */
function checker(spec, emergency) {
  var out = [];
  var VW = window.innerWidth, VH = window.innerHeight, TOL = 1.5;
  var INTERACTIVE = 'button, [role="button"], a[href], input, select, textarea';
  function label(e) {
    var c = typeof e.className === 'string' ? e.className.split(' ')[0] : '';
    var t = (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 16);
    return e.tagName.toLowerCase() + (c ? '.' + c : '') + (t ? ' "' + t + '"' : '');
  }
  function add(e, p) { out.push([typeof e === 'string' ? e : label(e), p]); }
  function visible(e) {
    var r = e.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    for (var a = e; a && a.nodeType === 1; a = a.parentElement) {
      var c = getComputedStyle(a);
      if (c.display === 'none' || c.visibility === 'hidden' || a.hidden || parseFloat(c.opacity) === 0) return false;
    }
    return true;
  }
  function rect(e) { var r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }
  function inside(r, o, tol) { return r.l >= o.l - tol && r.r <= o.r + tol && r.t >= o.t - tol && r.b <= o.b + tol; }
  var VP = { l: 0, t: 0, r: VW, b: VH };
  function clipRect(a) { var r = a.getBoundingClientRect(); return { l: r.left + a.clientLeft, t: r.top + a.clientTop, r: r.left + a.clientLeft + a.clientWidth, b: r.top + a.clientTop + a.clientHeight }; }
  function scrollerOf(e) { return e.parentElement ? e.parentElement.closest('.sq-scroll') : null; }
  function userScrollable(a) { var c = getComputedStyle(a); return /(auto|scroll)/.test(c.overflowY) && a.scrollHeight > a.clientHeight + 1; }
  function overflowClips(a) { var c = getComputedStyle(a); return c.overflowX !== 'visible' || c.overflowY !== 'visible'; }

  var els = Array.prototype.filter.call(document.querySelectorAll(INTERACTIVE), visible);
  // a modal overlay (result, chest, Settings) covers the screen under it: only what is inside it can be touched
  var ovs = Array.prototype.filter.call(document.querySelectorAll('.overlay'), visible), top = ovs[ovs.length - 1];
  if (top) els = els.filter(function (e) { return top.contains(e); });

  if (emergency) {
    // Tiny window: anything may scroll, but every control must be reachable by scrolling the containers a finger can scroll.
    els.forEach(function (e) {
      for (var a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) {
        if (!userScrollable(a)) continue;
        var er = rect(e), ar = clipRect(a), d = 0;
        if (er.t < ar.t) d = er.t - ar.t; else if (er.b > ar.b) d = Math.min(er.b - ar.b, er.t - ar.t);
        if (d) a.scrollTop += d;
      }
      var r = rect(e);
      if (!inside(r, VP, TOL)) add(e, 'unreachable even after scrolling (' + [r.l, r.t, r.r, r.b].map(Math.round).join(',') + ')');
      for (var p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) {
        if (overflowClips(p) && !userScrollable(p) && !inside(r, clipRect(p), TOL) && !p.classList.contains('sq-scroll')) { add(e, 'clipped by overflow ancestor ' + label(p)); break; }
      }
    });
    return out;
  }

  /* (a) no page-level scroll; the app is as tall as the visible area; the containers do not scroll */
  var de = document.documentElement;
  if (de.scrollHeight > VH + 1 || de.scrollWidth > VW + 1) add('page', 'page scrolls ' + de.scrollWidth + 'x' + de.scrollHeight + ' in ' + VW + 'x' + VH);
  if (Math.abs(document.body.offsetHeight - VH) > 1) add('body', 'body height ' + document.body.offsetHeight + ' is not the visible height ' + VH);
  Array.prototype.forEach.call(document.querySelectorAll('.screen, .overlay, .round-body, #app'), function (c) {
    if (!visible(c) || c.classList.contains('sq-scroll')) return;
    if (c.scrollHeight > c.clientHeight + 1) add(c, 'scrolls (' + c.scrollHeight + ' > ' + c.clientHeight + ')');
  });

  els.forEach(function (e) {
    var r = rect(e), sc = scrollerOf(e);
    /* (b) inside the viewport, or inside an inner scroller that is itself inside the viewport */
    if (sc) {
      var sr = rect(sc);
      if (!inside(sr, VP, TOL)) add(sc, 'scroller outside the viewport (' + [sr.l, sr.t, sr.r, sr.b].map(Math.round).join(',') + ')');
    } else if (!inside(r, VP, TOL)) add(e, 'outside the viewport (' + [r.l, r.t, r.r, r.b].map(Math.round).join(',') + ' in ' + VW + 'x' + VH + ')');
    /* (c) not clipped by an overflow-hidden ancestor (text scrollers are allowed to clip: they scroll) */
    for (var p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      if (p.classList.contains('sq-scroll')) break;
      if (overflowClips(p) && !inside(r, clipRect(p), TOL)) { add(e, 'clipped by overflow ancestor ' + label(p)); break; }
    }
    /* (f) tap size */
    var isTok = e.classList.contains('wh-tok'), isDot = e.classList.contains('oc-dot');
    if (isDot && (r.w < 43.5 || r.h < 43.5)) add(e, 'navigation dot ' + Math.round(r.w) + 'x' + Math.round(r.h) + ' is under 44px');
    if (!isTok && !isDot && (r.w < 55.5 || r.h < 55.5)) add(e, 'tap target ' + Math.round(r.w) + 'x' + Math.round(r.h) + ' is under 56px');
    if (isTok && r.h < 51.5) add(e, 'word token ' + Math.round(r.h) + 'px tall is under 52px');
    /* (h) its own content does not spill out of it (clipped or overflowing text) */
    if (!sc && !e.classList.contains('wh-tok') && (e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2) && getComputedStyle(e).display !== 'inline') add(e, 'content overflows its box (' + e.scrollWidth + 'x' + e.scrollHeight + ' in ' + e.clientWidth + 'x' + e.clientHeight + ')');
  });

  /* (g) no two interactive elements overlap (parent/child is fine); things inside a scroller count only where visible */
  var boxes = els.map(function (e) {
    var r = rect(e), sc = scrollerOf(e);
    if (sc) { var s = rect(sc); r = { l: Math.max(r.l, s.l), t: Math.max(r.t, s.t), r: Math.min(r.r, s.r), b: Math.min(r.b, s.b) }; }
    return { e: e, r: r };
  }).filter(function (b) { return b.r.r - b.r.l > 0 && b.r.b - b.r.t > 0; });
  for (var i = 0; i < boxes.length; i++) for (var j = i + 1; j < boxes.length; j++) {
    var A = boxes[i], B = boxes[j];
    if (A.e.contains(B.e) || B.e.contains(A.e)) continue;
    var w = Math.min(A.r.r, B.r.r) - Math.max(A.r.l, B.r.l), h = Math.min(A.r.b, B.r.b) - Math.max(A.r.t, B.r.t);
    if (w > 2 && h > 2) add(A.e, 'overlaps ' + label(B.e) + ' by ' + Math.round(w) + 'x' + Math.round(h));
  }

  /* (d) the primary action is on screen without scrolling */
  (spec.primary || []).forEach(function (sel) {
    var m = Array.prototype.filter.call(document.querySelectorAll(sel), visible);
    if (!m.length) { add(sel, 'primary action not found / not visible'); return; }
    var r = rect(m[0]);
    if (!inside(r, VP, TOL) || scrollerOf(m[0])) add(m[0], 'primary action is not fully on screen' + (scrollerOf(m[0]) ? ' (inside a scroller)' : ''));
  });

  /* (e) the text block and the question/answer controls are on screen together; the text shows about 3 lines */
  (spec.text || []).forEach(function (t) {
    var tb = Array.prototype.filter.call(document.querySelectorAll(t.sel), visible)[0];
    if (!tb) { add(t.sel, 'text block not found / not visible'); return; }
    var r = rect(tb);
    if (!inside(r, VP, TOL)) add(tb, 'text block is not on screen');
    var ln = tb.querySelector(t.line) || tb, cs = getComputedStyle(ln);
    var lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.25;
    if (tb.clientHeight < lh * 2.8 && tb.scrollHeight > tb.clientHeight + 1) add(tb, 'text block shows only ' + (tb.clientHeight / lh).toFixed(1) + ' lines');
  });
  (spec.ctrl || []).forEach(function (sel) {
    var m = Array.prototype.filter.call(document.querySelectorAll(sel), visible);
    if (!m.length) { add(sel, 'control not found / not visible'); return; }
    m.forEach(function (e) { if (!inside(rect(e), VP, TOL) && !scrollerOf(e)) add(e, 'control is not on screen with the text'); });
  });

  /* OC Trainer: the question pane must show its whole content without scrolling (a scroller inside it is fine) */
  (spec.noScroll || []).forEach(function (sel) {
    var m = Array.prototype.filter.call(document.querySelectorAll(sel), visible)[0];
    if (!m) { add(sel, 'pane not found / not visible'); return; }
    if (m.scrollHeight > m.clientHeight + 1) add(m, 'pane scrolls (' + m.scrollHeight + ' > ' + m.clientHeight + ')');
    Array.prototype.forEach.call(m.querySelectorAll(INTERACTIVE), function (e) { var sc = scrollerOf(e); if (!visible(e) || (sc && sc !== m)) return; if (!inside(rect(e), clipRect(m), TOL)) add(e, 'control is outside its pane'); });
  });

  /* (f) font-size minimums */
  [['.story-text', 20, 'story text'], ['.dt-q, .pg-q, .oc-q', 20, 'question text'], ['.btn, .pg-opt, .wh-opt, .voice-pick, .oc-opt, .oc-sent, .oc-ritem, .oc-jumpchip, .oc-dot', 18, 'button text'], ['.tr-card-text', 16, 'card text']].forEach(function (f) {
    Array.prototype.filter.call(document.querySelectorAll(f[0]), visible).forEach(function (e) {
      var fs = parseFloat(getComputedStyle(e).fontSize);
      if (fs < f[1] - 0.05) add(e, f[2] + ' is ' + fs + 'px, under ' + f[1] + 'px');
    });
  });

  /* map: stones, their labels and the header must not overlap each other */
  if (spec.map) {
    var items = Array.prototype.slice.call(document.querySelectorAll('.stone, .stone-label, .chest, .stone-stars, .map-head > *')).filter(visible);
    items.forEach(function (e) { if (!inside(rect(e), VP, TOL)) add(e, 'map item outside the viewport'); });
    for (var a = 0; a < items.length; a++) for (var b = a + 1; b < items.length; b++) {
      var X = items[a], Y = items[b];
      if (X.contains(Y) || Y.contains(X)) continue;
      if ((X.classList.contains('stone-stars') && Y.closest('.stone') === X.closest('.stone')) || (Y.classList.contains('stone-stars') && X.closest('.stone') === Y.closest('.stone'))) continue;
      var rx = rect(X), ry = rect(Y);
      var ww = Math.min(rx.r, ry.r) - Math.max(rx.l, ry.l), hh = Math.min(rx.b, ry.b) - Math.max(rx.t, ry.t);
      if (ww > 1 && hh > 1) add(X, 'map: overlaps ' + label(Y));
    }
  }

  /* contrast of text on solid backgrounds (best effort; gradients are skipped) */
  if (spec.contrast) {
    var lum = function (c) { var v = c.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    var parse = function (s) { var m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; var p = m[1].split(',').map(parseFloat); return { c: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 }; };
    var mix = function (fg, bg, a) { return [0, 1, 2].map(function (i) { return fg[i] * a + bg[i] * (1 - a); }); };
    Array.prototype.forEach.call(document.querySelectorAll('body *'), function (e) {
      var own = Array.prototype.some.call(e.childNodes, function (n) { return n.nodeType === 3 && n.textContent.trim().length > 1; });
      if (!own || !visible(e) || getComputedStyle(e).webkitTextStroke === '3px') return;
      var cs = getComputedStyle(e), layers = [], op = 1, skip = false;
      for (var a = e; a && a.nodeType === 1; a = a.parentElement) {
        var s = getComputedStyle(a); op *= parseFloat(s.opacity);
        if (s.backgroundImage !== 'none') { skip = true; break; }
        var bg = parse(s.backgroundColor);
        if (bg && bg.a > 0) { layers.push(bg); if (bg.a >= 0.99) break; }
      }
      if (skip || /text-stroke|paint-order/.test(cs.cssText || '') || parseFloat(cs.webkitTextStrokeWidth) > 0) return;
      var base = [255, 255, 255];
      for (var k = layers.length - 1; k >= 0; k--) base = mix(layers[k].c, base, layers[k].a);
      var fg = parse(cs.color); if (!fg) return;
      var text = mix(fg.c, base, fg.a * op);
      var L1 = lum(text), L2 = lum(base), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      var fs = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700, large = fs >= 24 || (bold && fs >= 18.66);
      if (ratio < (large ? 3 : 4.5) - 0.02) add(e, 'contrast ' + ratio.toFixed(2) + ':1 (' + cs.color + ' on rgb(' + base.map(Math.round).join(',') + '))');
    });
  }
  return out;
}

/* ------------------------------------------------------------------------------------------------
   The phone checker (also runs in the page). Phones scroll: the game area, the text pane and the question pane are
   scrollers and the primary action is pinned. So reachability is tested by really scrolling every scroller that
   holds a control until the control is in the middle of it, then asking the browser what is at that point.
   opt: { safe: px of simulated inset (0 = none) }
   ------------------------------------------------------------------------------------------------ */
function phoneChecker(spec, opt) {
  var out = [];
  var VW = window.innerWidth, VH = window.innerHeight, TOL = 1.5;
  var land = VW > VH, SA = opt.safe || 0, SB = land ? Math.round(SA * 0.6) : SA, SL = land ? SA : 0, SR = land ? SA : 0;   // landscape: the home indicator is slimmer (see ?safearea in core.js)
  var INTERACTIVE = 'button, [role="button"], a[href], input, select, textarea';
  function label(e) {
    var c = typeof e.className === 'string' ? e.className.split(' ')[0] : '';
    var t = (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 16);
    return e.tagName.toLowerCase() + (c ? '.' + c : '') + (t ? ' "' + t + '"' : '');
  }
  function add(e, p) { out.push([typeof e === 'string' ? e : label(e), p]); }
  function visible(e) {
    var r = e.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    for (var a = e; a && a.nodeType === 1; a = a.parentElement) {
      var c = getComputedStyle(a);
      if (c.display === 'none' || c.visibility === 'hidden' || a.hidden || parseFloat(c.opacity) === 0) return false;
    }
    return true;
  }
  function rect(e) { var r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }
  function inside(r, o, tol) { return r.l >= o.l - tol && r.r <= o.r + tol && r.t >= o.t - tol && r.b <= o.b + tol; }
  var VP = { l: 0, t: 0, r: VW, b: VH };
  function clipRect(a) { var r = a.getBoundingClientRect(); return { l: r.left + a.clientLeft, t: r.top + a.clientTop, r: r.left + a.clientLeft + a.clientWidth, b: r.top + a.clientTop + a.clientHeight }; }
  function isScroller(a) { var c = getComputedStyle(a); return /(auto|scroll)/.test(c.overflowY) || /(auto|scroll)/.test(c.overflowX); }   // either way: a card shelf scrolls sideways
  function canScroll(a) { return isScroller(a) && (a.scrollHeight > a.clientHeight + 1 || a.scrollWidth > a.clientWidth + 1); }
  function scrollersOf(e) { var l = []; for (var a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) if (isScroller(a) && a.getClientRects().length) l.push(a); return l; } // innermost first (a display:contents pass-through is not a scroller)
  function pinned(e) { for (var a = e; a && a !== document.body; a = a.parentElement) if (/sticky|fixed/.test(getComputedStyle(a).position)) return true; return false; }
  var INSET = { l: SL, t: 0, r: VW - SR, b: VH - SB };
  /* the rendered text lines inside a pane: every text node's line boxes, grouped by their top edge; "shown" are the ones wholly inside the
     pane's visible area and the viewport right now */
  function textLines(pane) {
    var vis = clipRect(pane); vis = { l: Math.max(vis.l, 0), t: Math.max(vis.t, 0), r: Math.min(vis.r, VW), b: Math.min(vis.b, VH) };
    var lines = [], w = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode())) {
      if (!/\S/.test(n.textContent) || !n.parentElement || !visible(n.parentElement)) continue;
      var rg = document.createRange(); rg.selectNodeContents(n);
      Array.prototype.forEach.call(rg.getClientRects(), function (q) {
        if (q.height < 6 || q.width < 1) return;
        var hit = lines.filter(function (l) { return Math.abs(l.t - q.top) < 6; })[0];
        if (hit) { hit.t = Math.min(hit.t, q.top); hit.b = Math.max(hit.b, q.bottom); hit.l = Math.min(hit.l, q.left); hit.r = Math.max(hit.r, q.right); }
        else lines.push({ t: q.top, b: q.bottom, l: q.left, r: q.right });
      });
    }
    var shown = lines.filter(function (l) { return l.t >= vis.t - TOL && l.b <= vis.b + TOL && l.l >= vis.l - TOL && l.r <= vis.r + TOL; }).length;
    return { total: lines.length, shown: shown };
  }

  var els = Array.prototype.filter.call(document.querySelectorAll(INTERACTIVE), visible);
  var ovs = Array.prototype.filter.call(document.querySelectorAll('.overlay'), visible), topOv = ovs[ovs.length - 1];
  if (topOv) els = els.filter(function (e) { return topOv.contains(e); });

  /* (1) no page scroll, sideways or down; the app is as tall as the visible area */
  var de = document.documentElement;
  if (de.scrollWidth > VW + 1 || de.scrollHeight > VH + 1) add('page', 'page scrolls ' + de.scrollWidth + 'x' + de.scrollHeight + ' in ' + VW + 'x' + VH);
  if (Math.abs(document.body.offsetHeight - VH) > 1) add('body', 'body height ' + document.body.offsetHeight + ' is not the visible height ' + VH);
  Array.prototype.forEach.call(document.querySelectorAll('.screen, .overlay, .round-body, #app'), function (c) {
    if (!visible(c)) return;
    if (c.scrollWidth > c.clientWidth + 1 && !/hidden|clip/.test(getComputedStyle(c).overflowX)) add(c, 'scrolls sideways (' + c.scrollWidth + ' > ' + c.clientWidth + ')');
  });

  /* (2) the primary action is on screen without scrolling, outside any scroller, and outside the inset */
  (spec.pprimary || spec.primary || []).forEach(function (sel) {
    var m = Array.prototype.filter.call(document.querySelectorAll(sel), visible);
    if (!m.length) { add(sel, 'primary action not found / not visible'); return; }
    var r = rect(m[0]);
    if (!inside(r, VP, TOL)) add(m[0], 'primary action is not fully on screen');
    else if (SB && (r.b > INSET.b + TOL || r.l < INSET.l - TOL || r.r > INSET.r + TOL)) add(m[0], 'primary action sits inside the simulated safe-area inset');
    else if (!topOv && !spec.scrollOk && !pinned(m[0])) { var sc = scrollersOf(m[0]).filter(function (a) { return canScroll(a); }); if (sc.length) add(m[0], 'primary action sits inside a scroller (' + label(sc[0]) + ')'); }
  });

  /* (3) the text pane shows 3+ lines, and an answer control is on screen at the same time */
  var ansOk = null;
  (spec.ptext || spec.text || []).forEach(function (t) {
    var tb = Array.prototype.filter.call(document.querySelectorAll(t.sel), visible)[0];
    if (!tb) { add(t.sel, 'text pane not found / not visible'); return; }
    var r = rect(tb);
    if (!inside(r, VP, TOL)) add(tb, 'text pane is not on screen');
    var ln = tb.querySelector(t.line) || tb, cs = getComputedStyle(ln);
    var lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
    /* inline chips (the gap markers) make some lines taller than line-height says: use the real pitch between rendered lines */
    var gaps = [];
    Array.prototype.forEach.call(tb.querySelectorAll(t.line), function (p, pi) {   // line pitch inside each paragraph (never the space between paragraphs)
      if (pi > 5) return;
      var rg = document.createRange(); rg.selectNodeContents(p);
      var tops = [];
      Array.prototype.forEach.call(rg.getClientRects(), function (q) { if (q.height > 4 && !tops.some(function (y) { return Math.abs(y - q.top) < 6; })) tops.push(q.top); });
      tops.sort(function (a, b) { return a - b; });
      for (var ti = 1; ti < tops.length; ti++) if (tops[ti] - tops[ti - 1] > 8 && tops[ti] - tops[ti - 1] < 120) gaps.push(tops[ti] - tops[ti - 1]);
    });
    if (gaps.length) { gaps.sort(function (a, b) { return a - b; }); lh = Math.max(lh, gaps[Math.floor(gaps.length / 2)]); }
    if (!land) Array.prototype.forEach.call(tb.querySelectorAll('.oc-gap'), function (g) { var gh = g.getBoundingClientRect().height; if (gh < 60) lh = Math.max(lh, gh + 6); });   // a line with a small gap chip is as tall as the chip (a filled gap is a block of text, not a line); portrait only: the brief's 3-line minimum is a portrait rule
    if (tb.clientHeight < lh * 2.95 && tb.scrollHeight > tb.clientHeight + 1) add(tb, 'text pane shows only ' + (tb.clientHeight / lh).toFixed(1) + ' lines');
    /* portrait: count the real text lines that are wholly visible in the pane (not the pane's height divided by a guessed line height) */
    if (!land) {
      var TL = textLines(tb);
      if (TL.shown < Math.min(3, TL.total)) add(tb, 'only ' + TL.shown + ' of ' + TL.total + ' text lines are visible in the pane (need 3)');
    }
  });
  /* (3b) a visible nudge bubble covers no interactive element */
  Array.prototype.filter.call(document.querySelectorAll('.nudge'), visible).forEach(function (n) {
    var nr = rect(n);
    Array.prototype.filter.call(document.querySelectorAll(INTERACTIVE), visible).forEach(function (e) {
      if (n.contains(e)) return;
      var r = rect(e);
      if (r.l < nr.r - 1 && r.r > nr.l + 1 && r.t < nr.b - 1 && r.b > nr.t + 1) add(e, 'is covered by the nudge bubble');
    });
  });

  /* (3c) portrait: while the text pane still scrolls, there is no dead gap taller than 80px between the task content and the pinned bar */
  if (!land && spec.gap) {
    var tp = (spec.ptext || spec.text || []).map(function (t) { return Array.prototype.filter.call(document.querySelectorAll(t.sel), visible)[0]; }).filter(Boolean)[0];
    var task = Array.prototype.filter.call(document.querySelectorAll(spec.gap[0]), visible)[0], bar = Array.prototype.filter.call(document.querySelectorAll(spec.gap[1]), visible)[0];
    if (tp && task && bar && tp.scrollHeight > tp.clientHeight + 1) {
      var cb = 0;
      Array.prototype.forEach.call(task.children, function (c) { if (visible(c)) cb = Math.max(cb, c.getBoundingClientRect().bottom); });
      var gap = bar.getBoundingClientRect().top - Math.min(cb, task.getBoundingClientRect().bottom);
      if (cb && gap > 80) add(task, 'dead gap of ' + Math.round(gap) + 'px between the task and the pinned bar while the text still scrolls');
    }
  }

  /* whole: fully inside the viewport and every scroller's visible area, and nothing else drawn over its centre */
  var whole = function (e) {
    var r = rect(e); if (!inside(r, VP, TOL)) return false;
    var ok = true; scrollersOf(e).forEach(function (a) { if (!inside(r, clipRect(a), TOL)) ok = false; });
    var h = document.elementFromPoint((r.l + r.r) / 2, (r.t + r.b) / 2); return ok && !!h && (e.contains(h) || h.contains(e));
  };
  /* (3g) short labels stay on one line (a wrapped "0 / 15" star count is a bug) */
  (spec.oneLine || []).forEach(function (sel) {
    Array.prototype.filter.call(document.querySelectorAll(sel), visible).forEach(function (e) {
      var cs = getComputedStyle(e), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
      if (e.getBoundingClientRect().height > lh * 1.5) add(e, 'short label wraps onto more than one line');
    });
  });
  /* (3i) Picture It!: right after More text (before any frame) the scene already fits its stage; with a stage scrollbar it must not overflow sideways */
  if (spec.sync) {
    var sy = window.__sync || {};
    if (!(sy.sw > 0) || sy.sw > sy.tw + 1) add('pic-scene', 'the scene (' + sy.sw + 'px) is wider than its stage (' + sy.tw + 'px) in the same layout pass as More text: sizing depends on a later frame');
  }
  /* (3h) a locked island's "Open the chest on ... first" line wraps inside its card and never runs under the lock badge */
  if (spec.lockedLine) Array.prototype.filter.call(document.querySelectorAll('.island-card.is-locked'), visible).forEach(function (card) {
    var line = card.querySelector('.ic-stars'), badge = card.querySelector('.ic-lock');
    if (!line) { add(card, 'locked card has no text line'); return; }
    var lr = rect(line), cr = rect(card), rg = document.createRange(); rg.selectNodeContents(line);
    var tr = rg.getBoundingClientRect();   // the text itself, not just the element box
    if (!inside(lr, clipRect(card), TOL) || !inside({ l: tr.left, t: tr.top, r: tr.right, b: tr.bottom }, clipRect(card), TOL)) add(line, 'locked line is not inside its card');
    if (line.scrollWidth > line.clientWidth + 1) add(line, 'locked line runs sideways out of its box (' + line.scrollWidth + ' > ' + line.clientWidth + ')');
    if (badge) {
      var br = rect(badge);
      [lr, { l: tr.left, t: tr.top, r: tr.right, b: tr.bottom }].forEach(function (q) { if (q.l < br.r && q.r > br.l && q.t < br.b && q.b > br.t) add(line, 'locked line overlaps the lock badge'); });
    }
  });
  /* (3f) small inline tap targets (word tokens): at least `minW` wide, and no two overlap */
  if (spec.tokens) {
    var toks = Array.prototype.filter.call(document.querySelectorAll(spec.tokens.sel), visible), seenW = 0;
    toks.forEach(function (e, i) {
      var r = rect(e);
      if (r.w < spec.tokens.minW - 0.5 && seenW++ < 3) add(e, 'token is only ' + Math.round(r.w) + 'px wide (min ' + spec.tokens.minW + ')');
      for (var k = i + 1; k < toks.length; k++) {
        var q = rect(toks[k]);
        if (r.l < q.r - 0.5 && r.r > q.l + 0.5 && r.t < q.b - 0.5 && r.b > q.t + 0.5) { add(e, 'token overlaps the next token'); break; }
      }
    });
  }
  /* (3e) a list in a short scroller: at least `min` whole rows are in view, and the pinned bar overlaps none of the controls */
  if (spec.rows) {
    var rowEls = Array.prototype.filter.call(document.querySelectorAll(spec.rows.sel), visible), nWhole = rowEls.filter(whole).length;
    if (nWhole < Math.min(spec.rows.min, rowEls.length)) add(rowEls[0] || document.body, 'only ' + nWhole + ' whole row(s) of ' + spec.rows.sel + ' in view');
    var pinBar = Array.prototype.filter.call(document.querySelectorAll(spec.rows.bar), visible)[0];
    if (pinBar) {
      var pb = rect(pinBar);
      Array.prototype.filter.call(document.querySelectorAll(INTERACTIVE), visible).forEach(function (e) {
        if (pinBar.contains(e) || !pinBar.parentElement.contains(e)) return;
        var r = rect(e), a = scrollersOf(e)[0], vis = a ? clipRect(a) : VP;
        var t = Math.max(r.t, vis.t), b = Math.min(r.b, vis.b);   // the part of the control that can be seen
        if (b > t && r.l < pb.r - 1 && r.r > pb.l + 1 && t < pb.b - 1 && b > pb.t + 1) add(e, 'is overlapped by ' + label(pinBar));
      });
    }
  }

  /* (3d) story open on a train: two whole carriages and a whole card stay in view (landscape: story | carriages | cards columns), and in portrait the carriages are as big as with the story closed */
  if (spec.cars) {   // portrait and landscape: whole carriages and a whole card with the story open, no scrolling at all
    var carEls = Array.prototype.filter.call(document.querySelectorAll(spec.cars.car), visible);
    var wholeCars = carEls.filter(whole).length, wholeCards = Array.prototype.filter.call(document.querySelectorAll(spec.cars.card), visible).filter(whole).length;
    if (wholeCars < 2) add(carEls[0] || document.body, 'only ' + wholeCars + ' whole carriage(s) in view with the story open');
    if (wholeCards < 1) add(document.body, 'no whole card in view with the story open');
    var tg = document.querySelector(spec.cars.toggle), hOpen = carEls[0] ? rect(carEls[0]).h : 0;
    if (tg && hOpen && !land) {   // (portrait only: landscape trades carriage height for a column layout)
      tg.click();
      var c1 = Array.prototype.filter.call(document.querySelectorAll(spec.cars.car), visible)[0], hClosed = c1 ? rect(c1).h : 0;
      tg.click();
      if (hOpen < hClosed - 0.5) add(carEls[0], 'carriage is ' + Math.round(hOpen) + 'px with the story open but ' + Math.round(hClosed) + 'px closed');
    }
  }

  /* (3k) phone map: every stone, number badge, star badge, label and the chest can be scrolled fully into the area below the header (never
     clipped by it or under it), and none is cut off sideways */
  if (spec.map) {
    var msc = document.querySelector('.map-screen'), mh = document.querySelector('.map-head');
    if (msc && mh) {
      var mhb = rect(mh).b, keepTop = msc.scrollTop;
      Array.prototype.filter.call(msc.querySelectorAll('.stone, .stone-num, .stone-stars, .stone-label, .chest'), visible).forEach(function (e) {
        var r0 = rect(e);
        if (r0.t < mhb - TOL && r0.b > mhb + TOL) add(e, 'is cut off by the map header as the map opens (top ' + Math.round(r0.t) + ', header bottom ' + Math.round(mhb) + ')');
        msc.scrollTop += (r0.t + r0.b) / 2 - (mhb + VH) / 2;
        var r = rect(e);
        if (r.t < mhb - TOL || r.b > VH + TOL) add(e, 'cannot be scrolled fully below the map header (top ' + Math.round(r.t) + ', header bottom ' + Math.round(mhb) + ', bottom ' + Math.round(r.b) + ' of ' + VH + ')');
        else if (r.l < -TOL || r.r > VW + TOL) add(e, 'is cut off sideways on the map (' + Math.round(r.l) + ',' + Math.round(r.r) + ' in ' + VW + ')');
      });
      msc.scrollTop = keepTop;
    }
  }
  /* (3j) phone landscape, Story Train (story open or closed): at least two whole carriages and one whole card in view with no scrolling, and the
     pinned bar covers no carriage or card that is in view */
  if (land && spec.landCars) {
    var lc = spec.landCars, lcars = Array.prototype.filter.call(document.querySelectorAll(lc.car), visible), lcards = Array.prototype.filter.call(document.querySelectorAll(lc.card), visible);
    var wc = lcars.filter(whole).length, wk = lcards.filter(whole).length;
    if (wc < 2) add(lcars[0] || document.body, 'only ' + wc + ' whole carriage(s) in view without scrolling (landscape)');
    if (wk < 1) add(lcards[0] || document.body, 'no whole card in view without scrolling (landscape)');
    var lbar = Array.prototype.filter.call(document.querySelectorAll(lc.bar), visible)[0];
    if (lbar) {
      var lb = rect(lbar);
      lcars.concat(lcards).forEach(function (e) {
        var r = rect(e), a = scrollersOf(e)[0], vis = a ? clipRect(a) : VP;
        var t = Math.max(r.t, vis.t), b = Math.min(r.b, vis.b);
        if (b - t > 2 && r.l < lb.r - 1 && r.r > lb.l + 1 && t < lb.b - 1 && b > lb.t + 1 && !lbar.contains(e)) add(e, 'is overlapped by the pinned ' + label(lbar) + ' (landscape)');
      });
    }
  }

  if (spec.ans && spec.ans.length) {
    var any = false;
    spec.ans.forEach(function (sel) {
      Array.prototype.filter.call(document.querySelectorAll(sel), visible).forEach(function (e) {
        var ok = inside(rect(e), VP, TOL);
        scrollersOf(e).forEach(function (a) { if (ok && !inside(rect(e), clipRect(a), TOL)) ok = false; });
        if (ok) any = true;
      });
    });
    if (!any) add(spec.ans.join(', '), 'no answer control is on screen with the text');
  }

  /* (4) font and tap minimums */
  els.forEach(function (e) {
    var r = rect(e), isTok = e.classList.contains('wh-tok');
    if (!isTok && (r.w < 43.5 || r.h < 43.5)) add(e, 'tap target ' + Math.round(r.w) + 'x' + Math.round(r.h) + ' is under 44px');
    if (isTok && r.h < 43.5) add(e, 'word token ' + Math.round(r.h) + 'px tall is under 44px');
  });
  [['.story-text', 17, 'story text'], ['.dt-q, .pg-q, .oc-q', 17, 'question text'], ['.btn, .pg-opt, .wh-opt, .voice-pick, .oc-opt, .oc-sent, .oc-ritem, .oc-jumpchip, .oc-dot, .oc-gapchip, .oc-clock', 16, 'button text'], ['.tr-card-text', 14, 'card text']].forEach(function (f) {
    Array.prototype.filter.call(document.querySelectorAll(f[0]), visible).forEach(function (e) {
      var fs = parseFloat(getComputedStyle(e).fontSize);
      if (fs > 0 && fs < f[1] - 0.05) add(e, f[2] + ' is ' + fs + 'px, under ' + f[1] + 'px');
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('body *'), function (e) {   // small labels: nothing readable under 13px
    if (!Array.prototype.some.call(e.childNodes, function (n) { return n.nodeType === 3 && /[A-Za-z0-9]/.test(n.textContent); })) return;
    var fs = parseFloat(getComputedStyle(e).fontSize);
    if (fs > 0 && fs < 12.95 && visible(e)) add(e, 'label text is ' + fs + 'px, under 13px');
  });

  /* (5) no two controls overlap (a control that is scrolled out of its scroller does not count) */
  var boxes = els.map(function (e) {
    var r = rect(e);
    scrollersOf(e).forEach(function (s) { var c = clipRect(s); r = { l: Math.max(r.l, c.l), t: Math.max(r.t, c.t), r: Math.min(r.r, c.r), b: Math.min(r.b, c.b) }; });
    return { e: e, r: r };
  }).filter(function (b) { return b.r.r - b.r.l > 0 && b.r.b - b.r.t > 0; });
  for (var i = 0; i < boxes.length; i++) for (var j = i + 1; j < boxes.length; j++) {
    var A = boxes[i], B = boxes[j];
    if (A.e.contains(B.e) || B.e.contains(A.e)) continue;
    // a pinned bar over scrolling content: the content scrolls out from under it (step 7 proves every control can)
    if (pinned(A.e) !== pinned(B.e) && scrollersOf(pinned(A.e) ? B.e : A.e).length) continue;
    var w = Math.min(A.r.r, B.r.r) - Math.max(A.r.l, B.r.l), h = Math.min(A.r.b, B.r.b) - Math.max(A.r.t, B.r.t);
    if (w > 2 && h > 2) add(A.e, 'overlaps ' + label(B.e) + ' by ' + Math.round(w) + 'x' + Math.round(h));
  }

  /* (6) nothing is clipped by an overflow-hidden ancestor (a scroller is not a clip: it scrolls) */
  els.forEach(function (e) {
    var r = rect(e);
    for (var p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      if (isScroller(p)) break;
      var c = getComputedStyle(p);
      if ((c.overflowX !== 'visible' || c.overflowY !== 'visible') && !inside(r, clipRect(p), TOL)) { add(e, 'clipped by overflow ancestor ' + label(p)); break; }
    }
  });

  /* (7) reachable: scroll every scroller holding the control (outermost first) until the control is centred in it, then it
     must be fully on screen, inside each scroller, outside the inset, and the browser must say it is what is at its centre
     (so the pinned bar is not on top of it) */
  var saved = [];
  Array.prototype.forEach.call(document.querySelectorAll('*'), function (a) { if (a.scrollTop) saved.push([a, a.scrollTop]); });
  els.forEach(function (e) {
    var chain = scrollersOf(e);   // innermost first: the control into view inside its own scroller, then that scroller into view in the next one out
    chain.concat(chain).forEach(function (a) {
      var er = rect(e), ar = clipRect(a);
      if (a.scrollHeight > a.clientHeight + 1) a.scrollTop += (er.t + er.b) / 2 - (ar.t + ar.b) / 2;
      if (a.scrollWidth > a.clientWidth + 1) a.scrollLeft += (er.l + er.r) / 2 - (ar.l + ar.r) / 2;
    });
    var r = rect(e), why = null;
    if (!inside(r, VP, TOL)) why = 'unreachable after scrolling (' + [r.l, r.t, r.r, r.b].map(Math.round).join(',') + ' in ' + VW + 'x' + VH + ')';
    for (var k = 0; !why && k < chain.length; k++) if (!inside(r, clipRect(chain[k]), TOL) && r.h <= chain[k].clientHeight) why = 'not inside its scroller after scrolling (' + label(chain[k]) + ')';
    if (!why) {
      var hit = document.elementFromPoint(Math.min(VW - 1, Math.max(0, (r.l + r.r) / 2)), Math.min(VH - 1, Math.max(0, (r.t + r.b) / 2)));
      if (hit && !e.contains(hit) && getComputedStyle(e).pointerEvents !== 'none') why = 'covered by ' + label(hit);
    }
    if (!why && SB && (r.b > INSET.b + TOL || r.l < INSET.l - TOL || r.r > INSET.r + TOL)) why = 'sits inside the simulated safe-area inset (' + [r.l, r.t, r.r, r.b].map(Math.round).join(',') + ' with ' + SB + 'px)';
    if (why) add(e, why);
  });
  /* (7b) a pinned bar never overlays its scroller: scroll the control into view the way a thumb / the browser does (nearest edge, from
     either side) and the point at its centre must belong to it. */
  var seenNear = {};
  els.forEach(function (e) {
    var chain = scrollersOf(e);
    if (!chain.length) return;
    [0, 1].forEach(function (fromEnd) {
      chain.forEach(function (a) { a.scrollTop = fromEnd ? a.scrollHeight : 0; });
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      var r = rect(e);
      if (!inside(r, VP, TOL)) return;
      var vr = { l: r.l, t: r.t, r: r.r, b: r.b };   // a control taller than its scroller can only show part of itself: test the middle of the part that can show
      chain.forEach(function (a) { var c = clipRect(a); vr.l = Math.max(vr.l, c.l); vr.t = Math.max(vr.t, c.t); vr.r = Math.min(vr.r, c.r); vr.b = Math.min(vr.b, c.b); });
      var hit = document.elementFromPoint((vr.l + vr.r) / 2, (vr.t + vr.b) / 2);
      if (hit && !e.contains(hit) && !hit.contains(e) && getComputedStyle(e).pointerEvents !== 'none') {
        var key = label(e) + '|' + label(hit);
        if (!seenNear[key]) { seenNear[key] = 1; add(e, 'under ' + label(hit) + ' after scrollIntoView(nearest)'); }
      }
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('*'), function (a) { if (a.scrollTop) a.scrollTop = 0; if (a.scrollLeft) a.scrollLeft = 0; });
  saved.forEach(function (s) { s[0].scrollTop = s[1]; });

  /* map: stones, labels, stars badge, chest and the header must not overlap each other */
  if (spec.map) {
    var sc0 = document.querySelector('.map-screen'), keep0 = sc0 ? sc0.scrollTop : 0;
    if (sc0) sc0.scrollTop = 0;
    var items = Array.prototype.slice.call(document.querySelectorAll('.stone, .stone-label, .chest, .map-head > *')).filter(visible);
    for (var a = 0; a < items.length; a++) for (var b = a + 1; b < items.length; b++) {
      var X = items[a], Y = items[b];
      if (X.contains(Y) || Y.contains(X)) continue;
      var rx = rect(X), ry = rect(Y);
      var ww = Math.min(rx.r, ry.r) - Math.max(rx.l, ry.l), hh = Math.min(rx.b, ry.b) - Math.max(rx.t, ry.t);
      if (ww > 1 && hh > 1) add(X, 'map: overlaps ' + label(Y));
    }
    if (sc0) sc0.scrollTop = keep0;
  }
  return out;
}

/* ------------------------------------------------------------------------------------------------ states */
const DET = { gap: ['.dt-task', '.dt-actions'], primary: ['[data-act="dt-go"]'], text: [{ sel: '.dt-list', line: '.dt-row-text' }], ans: ['.dt-row'], ctrl: ['.dt-q', '[data-act="dt-go"]', '.read-btn'] };
const PG = { gap: ['.pg-task', '.pg-foot'], primary: ['.pg-opt'], pprimary: [], text: [{ sel: '.pg-textbox', line: '.pg-text' }], ans: ['.pg-opt'], ctrl: ['.pg-q', '.pg-opt'] };
const WH_READ = { primary: ['[data-act="wh-got-it"]'], text: [{ sel: '.wh-readscroll', line: '.wh-readtext' }], ctrl: ['.read-btn'] };
const WH_RETELL = { tokens: { sel: '.wh-tok', minW: 40 }, primary: [], text: [{ sel: '.wh-retellscroll', line: '.wh-tok' }], ans: ['.wh-tok'], ctrl: ['[data-act="story-toggle"]'] };
const TR_READ = { primary: ['[data-act="jumble"]'], text: [{ sel: '.tr-read-scroll', line: '.tr-story' }], ctrl: ['.read-btn'] };
const TR_CARS = { car: '.tr-car', card: '.tr-tray .tr-card', toggle: '[data-act="story-toggle"]' };
const TR_LAND = { car: '.tr-car', card: '.tr-tray .tr-card', bar: '.tr-bar' };
const TR_PLAY = { primary: ['[data-act="go"]'], text: [], ans: ['.tr-card', '.tr-slot'], ctrl: ['.tr-card', '.tr-car', '[data-act="go"]', '[data-act="story-toggle"]'] };
const PIC = { primary: ['.pic-tada'], text: [{ sel: '.pic-sents', line: '.pic-sent' }], ans: ['.pic-sticker'], ctrl: ['.pic-slot', '.pic-sticker', '.pic-tada'] };
const withSpec = (b, x) => ({ ...b, ...x, text: [...(b.text || []), ...(x.text || [])], ctrl: [...(b.ctrl || []), ...(x.ctrl || [])], ans: [...(b.ans || []), ...(x.ans || [])] });

/* OC Trainer states: hub, the runner on every part type (fiction, poem, gaps, match) in Mini test and Practice, the finish dialog, results, review. */
const OC_TEXT = [{ sel: '.oc-textscroll', line: '.story-text' }];
const OC_RUN = { gap: ['.oc-qpane', '.oc-nav'], primary: ['[data-act="oc-next"], [data-act="oc-finish"]'], text: OC_TEXT, ans: ['.oc-opt', '.oc-gapchip', '.oc-sent'], noScroll: ['.oc-qpane'], ctrl: ['[data-act="oc-back"]', '[data-act="oc-close"]', '.oc-dot', '.oc-prog'] };
const OC_PRE = 'SQ.store.setOcTimer(false); ';
function addOcStates(add) {
  add('oc-hub', OC_PRE + `SQ.debug.oc.hub(); return 1`, { scrollOk: true, primary: ['[data-act="oc-practice"]'], ctrl: ['[data-act="oc-test"]', '[data-act="oc-home"]', '.oc-tbtn', '.oc-grownups'], contrast: true });
  add('oc-hub-played', OC_PRE + `SQ.store.ocSave('oc-1', 'practice', 17, 20, {}); SQ.store.ocSave('oc-1', 'test', 14, 20, {}); SQ.debug.oc.hub(); return 1`, { scrollOk: true, primary: ['[data-act="oc-practice"]'], ctrl: ['[data-act="oc-test"]', '.oc-best'], contrast: true });
  for (let s = 0; s < 2; s++) {
    const go = (mode, part) => OC_PRE + `const r = SQ.debug.oc.start(${s}, '${mode}'); r.goPart(${part}); return r`;
    const run = (mode, part, extra = '') => OC_PRE + `const r = SQ.debug.oc.start(${s}, '${mode}'); r.goPart(${part}); const P = r.run.model.parts[${part}], I = r.run.model.items; ${extra} return 1`;
    add(`oc${s}-fiction`, run('test', 0), withSpec(OC_RUN, { ctrl: ['.oc-opt'], contrast: s === 0 }));
    add(`oc${s}-poem`, run('test', 1, `r.choose(P.first, 'B');`), withSpec(OC_RUN, { ctrl: ['.oc-opt'] , contrast: s === 0 }));
    add(`oc${s}-gaps-selected`, run('test', 2, `r.tapGap(P.first + 1);`), withSpec(OC_RUN, { ctrl: ['.oc-gapchip', '.oc-gap'] , contrast: s === 0 }));
    add(`oc${s}-gaps-full`, run('test', 2, `for (let k = 0; k < P.count; k++) r.choose(P.first + k, I[P.first + k].correct); r.go(P.first + 4); r.tapGap(P.first + 4);`), withSpec(OC_RUN, { ctrl: ['.oc-gapchip', '.oc-gap', '.oc-clear'] , contrast: s === 0 }));
    add(`oc${s}-match`, run('test', 3, `r.choose(P.first, 'C');`), withSpec(OC_RUN, { ctrl: ['.oc-opt', '.oc-jumpchip'], contrast: s === 0 }));
    add(`oc${s}-practice-fiction`, run('practice', 0, `r.choose(0, I[0].correct);`), withSpec(OC_RUN, { ctrl: ['.oc-opt', '.oc-feedback', '.read-btn'] , contrast: s === 0 }));
    add(`oc${s}-practice-nudge`, run('practice', 1, `r.choose(P.first, I[P.first].choices.filter((c) => c.id !== I[P.first].correct)[0].id);`), withSpec(OC_RUN, { ctrl: ['.oc-opt', '.oc-feedback'] , contrast: s === 0 }));
    add(`oc${s}-practice-gaps`, run('practice', 2, `r.choose(P.first, I[P.first].correct); r.choose(P.first + 1, I[P.first + 1].correct);`), withSpec(OC_RUN, { ctrl: ['.oc-gapchip', '.oc-feedback'] , contrast: s === 0 }));
    add(`oc${s}-practice-gaps-nudge`, run('practice', 2, `r.tapGap(P.first); r.choose(P.first, I[P.first].choices.filter((c) => c.id !== I[P.first].correct)[0].id);`), withSpec(OC_RUN, { ctrl: ['.oc-gapchip', '.oc-feedback'] , contrast: s === 0 }));
    add(`oc${s}-practice-match`, run('practice', 3, `r.choose(P.first, I[P.first].correct);`), withSpec(OC_RUN, { ctrl: ['.oc-opt', '.oc-feedback', '.oc-jumpchip'] , contrast: s === 0 }));
    add(`oc${s}-finish-dialog`, OC_PRE + `const r = SQ.debug.oc.start(${s}, 'test'); r.go(r.run.total - 1); r.finishPressed(); return 1`, { primary: ['[data-act="oc-goback"]'], ctrl: ['[data-act="oc-finish-anyway"]'], contrast: s === 0 });
    add(`oc${s}-leave-dialog`, OC_PRE + `SQ.debug.oc.start(${s}, 'test'); document.querySelector('[data-act="oc-close"]').click(); return 1`, { primary: ['[data-act="oc-keep"]'], ctrl: ['[data-act="oc-leave"]'], contrast: s === 0 });
    add(`oc${s}-results`, OC_PRE + `SQ.debug.oc.results(${s}, 'test', 'mixed'); return 1`, { primary: ['[data-act="oc-again"]'], ctrl: ['[data-act="oc-hub"]', '.oc-ritem'], contrast: true });
    add(`oc${s}-results-perfect`, OC_PRE + `SQ.debug.oc.results(${s}, 'practice', 'perfect'); return 1`, { primary: ['[data-act="oc-again"]'], ctrl: ['[data-act="oc-hub"]'], contrast: s === 0 });
    const rev = (mode, part) => OC_PRE + `SQ.debug.oc.results(${s}, '${mode}', 'mixed'); const idx = SQ.oc.items(${s}).parts[${part}].first; document.querySelector('[data-item="' + idx + '"]').click(); return 1`;
    add(`oc${s}-review-fiction`, rev('test', 0), { primary: ['[data-act="oc-back-results"]'], text: OC_TEXT, noScroll: ['.oc-qpane'], ctrl: ['.oc-opt'], contrast: s === 0 });
    add(`oc${s}-review-poem`, rev('test', 1), { primary: ['[data-act="oc-back-results"]'], text: OC_TEXT, noScroll: ['.oc-qpane'], ctrl: ['.oc-opt'], contrast: s === 0 });
    add(`oc${s}-review-gaps`, rev('test', 2), { primary: ['[data-act="oc-back-results"]'], text: OC_TEXT, noScroll: ['.oc-qpane'], ctrl: ['.oc-sent'], contrast: s === 0 });
    add(`oc${s}-review-match`, rev('test', 3), { primary: ['[data-act="oc-back-results"]'], text: OC_TEXT, noScroll: ['.oc-qpane'], ctrl: ['.oc-opt', '.oc-jumpchip'], contrast: s === 0 });
  }
  add('oc-timer', `SQ.store.setOcTimer(true); const r = SQ.debug.oc.start(0, 'test'); r.goPart(2); return 1`, withSpec(OC_RUN, { ctrl: ['.oc-clock', '.oc-gapchip'], contrast: true }));
}

// phone-only states: the text pane grown with the "More text" control (it is hidden on tablets)
const EXP = `document.querySelector('[data-act="text-expand"]').click();`;

function buildStates() {
  const S = [];
  const add = (id, setup, spec, phone = false) => S.push({ id, setup, spec, phone });
  add('home', `SQ.shell.home(); return 1`, { lockedLine: true, oneLine: ['.island-card:not(.is-locked) .ic-stars'], scrollOk: true, primary: ['.island-card'], ctrl: ['[aria-label="Settings"]', '.oc-banner'], contrast: true });
  addOcStates(add);
  for (let i = 0; i < 3; i++) add(`map${i}`, `SQ.shell.map(${i}); return 1`, { scrollOk: true, primary: ['.stone.is-next'], ctrl: ['.chest', '.round-btn'], map: true, contrast: true });
  add('settings', `SQ.shell.home(); document.querySelector('[aria-label="Settings"]').click(); return 1`, { primary: ['[data-act="close"]'], ctrl: ['[data-act="sound"]'], contrast: true, rows: { sel: '.voice-row', min: 2, bar: '.settings-done' } });
  add('result', `SQ.debug.result(0, 0, 3); return 1`, { primary: ['[data-act="next-stone"]'], ctrl: ['[data-act="back-map"]'] });
  add('chest', `SQ.debug.chest(0); return 1`, { primary: ['[data-act="next-island"]'], ctrl: ['[data-act="back"]'] });
  for (let i = 0; i < 3; i++) {
    const st = (t) => `SQ.debug.start('${t}', ${i});`;
    add(`detective${i}`, st('detective') + ' return 1', withSpec(DET, { contrast: i === 0 }));
    add(`detective${i}-hint`, st('detective') + `const q = SQ.rounds.detective[${i}].questions[0]; const rows = [...document.querySelectorAll('.dt-row')]; const bad = rows.map((_, k) => k).filter((k) => !q.answer.includes(k)); for (let k = 0; k < 2; k++) { rows[bad[k]].click(); document.querySelector('[data-act="dt-go"]').click(); } return 1`, withSpec(DET, { ctrl: ['.dt-hint'] }));
    add(`pages${i}`, st('pages') + ' return 1', withSpec(PG, { contrast: i === 0 }));
    add(`pages${i}-right`, st('pages') + `const p = SQ.rounds.pages[${i}].pages[0]; [...document.querySelectorAll('.pg-opt')].find((b) => b.textContent === p.answer).click(); return 1`, withSpec(PG, { primary: ['[data-act="pg-next"]'], pprimary: ['[data-act="pg-next"]'], ctrl: ['.pg-explain', '[data-act="pg-next"]'] }));
    add(`whoops${i}-read`, st('whoops') + ' return 1', withSpec(WH_READ, { contrast: i === 0 }));
    const gotIt = `document.querySelector('[data-act="wh-got-it"]').click();`;
    const tog = `document.querySelector('[data-act="story-toggle"]').click();`;
    const chooser = `const m = SQ.rounds.whoops[${i}].retell.filter((p) => typeof p !== 'string')[0]; [...document.querySelectorAll('.wh-tok')].find((b) => b.textContent.indexOf(m.wrong) === 0).click();`;
    add(`whoops${i}-retell`, st('whoops') + gotIt + ' return 1', WH_RETELL);
    add(`whoops${i}-retell-story`, st('whoops') + gotIt + tog + ' return 1', withSpec(WH_RETELL, { text: [{ sel: '.wh-story .sp-body', line: '.sp-text' }], ptext: [{ sel: '.wh-story .sp-body', line: '.sp-text' }], ctrl: ['.wh-story .read-btn'] }));
    add(`whoops${i}-chooser`, st('whoops') + gotIt + chooser + ' return 1', withSpec(WH_RETELL, { primary: ['.wh-opt'], ctrl: ['.wh-chooser', '.wh-opt'] }));
    add(`whoops${i}-chooser-story`, st('whoops') + gotIt + tog + chooser + ' return 1', withSpec(WH_RETELL, { primary: ['.wh-opt'], text: [{ sel: '.wh-story .sp-body', line: '.sp-text' }], ptext: [{ sel: '.wh-story .sp-body', line: '.sp-text' }], ctrl: ['.wh-chooser', '.wh-opt', '.wh-story .read-btn'] }));
    const jumble = `document.querySelector('[data-act="jumble"]').click();`;
    add(`train${i}-read`, st('train') + ' return 1', withSpec(TR_READ, { contrast: i === 0 }));
    add(`train${i}-play`, st('train') + jumble + ' return 1', { ...TR_PLAY, landCars: TR_LAND });
    add(`train${i}-play-story`, st('train') + jumble + tog + ' return 1', withSpec(TR_PLAY, { text: [{ sel: '.tr-story-panel .sp-body', line: '.sp-text' }], ctrl: ['.tr-story-panel .read-btn'], cars: TR_CARS, landCars: TR_LAND }));
    add(`picture${i}`, st('picture') + ' return 1', withSpec(PIC, { contrast: i === 0 }));
    // a nudge bubble in the longest wording: it must cover no control (phones check this)
    for (const g of ['detective', 'pages', 'whoops', 'train', 'picture']) {
      const base = { detective: DET, pages: PG, whoops: WH_READ, train: TR_READ, picture: PIC }[g];
      if (i === 0) add(`nudge-${g}`, st(g) + `SQ.debug.nudge('Some carriages are right! What happened first, next, and last?'); return 1`, { ...base, nudge: true }, true);
    }
    // phones: the text pane expanded (More text)
    add(`detective${i}-expanded`, st('detective') + EXP + ' return 1', DET, true);
    add(`pages${i}-expanded`, st('pages') + EXP + ' return 1', PG, true);
    add(`whoops${i}-retell-story-expanded`, st('whoops') + gotIt + tog + EXP + ' return 1', withSpec(WH_RETELL, { text: [{ sel: '.wh-story .sp-body', line: '.sp-text' }], ptext: [{ sel: '.wh-story .sp-body', line: '.sp-text' }] }), true);
    add(`whoops${i}-chooser-story-expanded`, st('whoops') + gotIt + tog + chooser + EXP + ' return 1', withSpec(WH_RETELL, { primary: ['.wh-opt'], text: [{ sel: '.wh-story .sp-body', line: '.sp-text' }], ptext: [{ sel: '.wh-story .sp-body', line: '.sp-text' }], ans: ['.wh-opt'] }), true);
    add(`train${i}-play-story-expanded`, st('train') + jumble + tog + EXP + ' return 1', withSpec(TR_PLAY, { text: [{ sel: '.tr-story-panel .sp-body', line: '.sp-text' }] }), true);
    // measured in the SAME synchronous turn as the More text click (no frame has run): the scene must already fit its stage, so the layout does not depend on a ResizeObserver callback or any timing
    add(`picture${i}-expanded`, st('picture') + EXP + ` window.__sync = { sw: document.querySelector('.pic-scene').offsetWidth, tw: document.querySelector('.pic-stage').clientWidth }; return 1`, { ...PIC, sync: true }, true);
  }
  // OC Trainer, text pane expanded
  for (let s = 0; s < 2; s++) {
    const run = (mode, part, extra = '') => OC_PRE + `const r = SQ.debug.oc.start(${s}, '${mode}'); r.goPart(${part}); const P = r.run.model.parts[${part}], I = r.run.model.items; ${extra} ${EXP} return 1`;
    add(`oc${s}-practice-topnudge`, OC_PRE + `const r = SQ.debug.oc.start(${s}, 'practice'); SQ.debug.nudge('Some carriages are right! What happened first, next, and last?'); return 1`, OC_RUN, true);
    add(`oc${s}-fiction-expanded`, run('practice', 0), OC_RUN, true);
    add(`oc${s}-poem-expanded`, run('test', 1), OC_RUN, true);
    add(`oc${s}-gaps-expanded`, run('test', 2, `r.tapGap(P.first + 1);`), OC_RUN, true);
    add(`oc${s}-match-expanded`, run('test', 3), OC_RUN, true);
  }
  return S;
}

/* ------------------------------------------------------------------------------------------------ main */
async function main() {
  let ver;
  for (let i = 0; i < 60; i++) { try { ver = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`, { signal: AbortSignal.timeout(5000) })).json(); break; } catch { await sleep(500); } }
  if (!ver) throw new Error('Chrome did not start');
  const tab = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: 'PUT', signal: AbortSignal.timeout(15000) })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; setTimeout(() => j(new Error('TIMEOUT: DevTools websocket did not open in 15s')), 15000); });
  let id = 0; const pending = new Map(); let problems = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result); return; }
    if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') problems.push('console.error: ' + d.params.args.map((a) => a.value || a.description).join(' '));
    if (d.method === 'Network.responseReceived' && d.params.response.status >= 400) problems.push('HTTP ' + d.params.response.status + ' ' + d.params.response.url);
  };
  const rawSend = (method, params = {}, ms = 30000) => new Promise((res, rej) => {   // a CDP call that never answers fails loudly, naming where the run was
    const i = ++id;
    const timer = setTimeout(() => { pending.delete(i); rej(new Error(`TIMEOUT: CDP ${method}${params && params.type ? ' ' + params.type : ''} got no reply in ${ms / 1000}s (state: ${globalThis.__sqState || 'n/a'}; last check: ${globalThis.__sqLast || 'none yet'})`)); }, ms);
    pending.set(i, { res: (v) => { clearTimeout(timer); res(v); }, rej: (e) => { clearTimeout(timer); rej(e); } });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const send = harness.wrapSend(rawSend);
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: `(() => { ${/\breturn\b/.test(expr) ? expr : 'return (' + expr + ')'} })()`, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' in ' + expr.slice(0, 160));
    return r.result.value;
  };
  const wait = async (expr, label, ms = 9000) => {
    globalThis.__sqState = 'waiting for ' + label;
    const t = Date.now();
    while (Date.now() - t < ms) { if (await evalJs(expr)) return true; await sleep(100); }
    throw new Error('timeout waiting for ' + label);
  };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(shotDir, name), Buffer.from(r.data, 'base64')); };
  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  const nav = async (url, noanim = true) => {
    await send('Page.navigate', { url }); await sleep(250);
    await wait(`document.readyState==='complete' && !!document.querySelector('.screen')`, 'load ' + url);
    if (noanim) await evalJs(NOANIM);
    await sleep(250);
  };
  await send('Runtime.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }); await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const checkerSrc = `window.__chkTablet = ${checker.toString()}; window.__chkPhone = ${phoneChecker.toString()}; window.__chk = (spec, o) => (typeof o === 'object' ? window.__chkPhone(spec, o) : window.__chkTablet(spec, o)); 1`;

  /* ---------------- the matrix ---------------- */
  const sizes = [...LANDSCAPE.map((s) => [...s, 'landscape']), ...PORTRAIT.map((s) => [...s, 'portrait']), [...EMERGENCY, 'emergency'],
    ...SMALL_TABLETS.map((s) => [...s, s[1] <= 560 ? 'emergency' : 'tablet'])  /* 960x540 is under the app's 560px last-resort height, so (like 700x500) it may scroll but must stay reachable */, ...PHONE_PORTRAIT.map((s) => [...s, 'phone']), ...PHONE_LANDSCAPE.map((s) => [...s, 'phone'])]
    .filter((s) => !ONLY || ONLY.includes(`${s[0]}x${s[1]}`));
  const states = buildStates();
  const fails = [];
  let checks = 0, runs = 0, notes = new Map();
  const t0 = Date.now();
  for (const [w, h, kind] of sizes) {
    let variants = kind === 'phone' ? [[false, 0], [true, 0], [false, 34], [true, 34]] : [[false, 0], [true, 0]];  // [?widefont=1, ?safearea=34]
    if (QUICK) variants = variants.slice(0, 1);
    for (const [wide, safe] of variants) {
    await size(w, h);
    await nav(BASE + '?unlock=1' + (wide ? '&widefont=1' : '') + (safe ? '&safearea=' + safe : ''));
    await evalJs(checkerSrc);
    runs++;
    const tag = `${w}x${h}${wide ? '+wide' : ''}${safe ? '+safe' : ''}`;
    ok(await evalJs(`document.documentElement.classList.contains('widefont')===${wide}`), `${tag}: widefont flag ${wide ? 'on' : 'off'}`);
    ok(await evalJs(`Math.abs(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-h')) - innerHeight) < 1`), `${tag}: --app-h follows the visible height`);
    ok(await evalJs(`document.documentElement.classList.contains('ph')===${kind === 'phone'}`), `${tag}: phone layout ${kind === 'phone' ? 'on' : 'off'}`);
    if (safe) ok(await evalJs(`const b = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sa-b')), l = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sa-l')); const land = innerWidth > innerHeight; return b === (land ? Math.round(${safe} * 0.6) : ${safe}) && l === (land ? ${safe} : 0)`), `${tag}: ?safearea=${safe} sets the simulated insets`);
    let bad = 0;
    for (const st of states) {
      if ((st.phone && kind !== 'phone') || (STATE_RE && !STATE_RE.test(st.id))) continue;
      let res;
      globalThis.__sqState = `${st.id} @ ${w}x${h}`;
      try {
        await evalJs(st.setup);
        await sleep(kind === 'phone' ? 110 : 130);
        const settled = await evalJs(SETTLE);
        res = settled === 'settled' ? [] : [['(state)', 'layout ' + settled]];
        if (!res.length) res = await evalJs(`return window.__chk(${JSON.stringify(st.spec)}, ${kind === 'phone' ? JSON.stringify({ safe }) : (kind === 'emergency' || (w === 600 && /^train\d-play-story$/.test(st.id)))})`);
      } catch (e) { res = [['(state)', 'could not run: ' + e.message.slice(0, 120)]]; }
      checks++;
      // (informational) Picture It!: do all sentences show without scrolling on landscape sizes?
      if (st.id.startsWith('picture') && kind === 'landscape' && !wide) {
        const sc = await evalJs(`const s=document.querySelector('.pic-sents'); return s ? s.scrollHeight > s.clientHeight + 1 : false`);
        if (sc) notes.set(`${st.id} @${w}x${h}`, 'sentences scroll');
      }
      for (const [el, problem] of res) { fails.push({ state: st.id, size: tag, el, problem }); bad++; }
    }
    ok(bad === 0, `${tag}: ${states.filter((st) => kind === 'phone' || !st.phone).length} states, ${bad} problems`);
    }
  }
  console.log(`\n${checks} state x size checks (${states.length} states, ${runs} size/font/inset runs) in ${Math.round((Date.now() - t0) / 1000)}s`);
  if (fails.length) {
    // compact table: collapse identical (state-kind, element, problem) rows across sizes
    const rows = new Map();
    for (const f of fails) {
      const key = `${f.state} | ${f.el} | ${f.problem.replace(/\d+/g, '#')}`;
      const r = rows.get(key) || { f, sizes: [] }; r.sizes.push(f.size); rows.set(key, r);
    }
    console.log(`\nFAILURES (${fails.length}, ${rows.size} distinct)\nstate | size | element | problem`);
    let n = 0;
    for (const r of rows.values()) { if (n++ >= MAX_ROWS) { console.log(`... ${rows.size - MAX_ROWS} more distinct rows`); break; } console.log(`${r.f.state} | ${r.sizes.length > 3 ? r.sizes.slice(0, 3).join(', ') + ` (+${r.sizes.length - 3})` : r.sizes.join(', ')} | ${r.f.el} | ${r.f.problem}`); }
  }
  if (notes.size) console.log('\nnotes: ' + [...notes].map(([k, v]) => `${k}: ${v}`).join('; '));

  if (process.env.SQ_FIT_MATRIX_ONLY) { ok(fails.length === 0, `fit matrix: ${fails.length} problems`); return; }   // dev: skip the drags and screenshots

  /* ---------------- touchmove blocker ---------------- */
  await size(700, 500);
  await nav(BASE + '?unlock=1');
  const tm = await evalJs(`
    const fire = (target, y0, y1) => {
      const mk = (type, y) => new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target, clientX: 100, clientY: y })] });
      target.dispatchEvent(mk('touchstart', y0));
      const e = mk('touchmove', y1); target.dispatchEvent(e); return e.defaultPrevented;
    };
    SQ.shell.home(); document.querySelector('[aria-label="Settings"]').click();
    const sc = document.querySelector('.settings-scroll');
    const out = { scrollable: sc.scrollHeight > sc.clientHeight + 1 };
    out.pageBlocked = fire(document.querySelector('.overlay'), 300, 200);
    sc.scrollTop = 0;
    out.scrollerUp = fire(sc.firstElementChild, 300, 200);       // finger moves up: content scrolls down: allowed
    out.scrollerTopEdge = fire(sc.firstElementChild, 200, 300);  // finger moves down at the very top: blocked (no rubber band)
    sc.scrollTop = sc.scrollHeight;
    out.scrollerBottomEdge = fire(sc.firstElementChild, 300, 200); // finger moves up at the very bottom: blocked
    SQ.debug.start('train', 2); document.querySelector('[data-act="jumble"]').click();
    out.card = fire(document.querySelector('.tr-card'), 300, 200);
    return out;`);
  ok(tm.scrollable, 'touchmove: Settings list scrolls at 700x500');
  ok(tm.pageBlocked && tm.scrollerTopEdge && tm.scrollerBottomEdge && tm.card && tm.scrollerUp === false, `touchmove: blocked on the page, at a scroller's ends and on a dragged card; allowed inside a scroller (${JSON.stringify(tm)})`);

  /* ---------------- real drags ---------------- */
  globalThis.__sqState = 'real drags';
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const centre = (sel) => evalJs(`const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}`);
  const need = async (sel) => { const p = await centre(sel); if (!p) throw new Error('not found: ' + sel); return p; };
  const click = async (sel) => { const p = await need(sel); for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 }); await sleep(300); };
  const drag = async (a, b) => {
    globalThis.__sqState = `real drag from (${Math.round(a.x)},${Math.round(a.y)}) to (${Math.round(b.x)},${Math.round(b.y)}) in ${globalThis.__sqDrag || 'drag section'}`;
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
    for (let s = 1; s <= 9; s++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * s / 9, y: a.y + (b.y - a.y) * s / 9 }] }); await sleep(16); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(420);
  };
  const scrollSum = `return [...document.querySelectorAll('.round-body, .sq-scroll')].reduce((n, e) => n + e.scrollTop, 0)`;
  const finish = async (label) => {
    await wait(`!!document.querySelector('[data-overlay="result"]')`, label + ' result', 14000);
    await sleep(1700);
    return evalJs(`document.querySelectorAll('.big-stars .anim-pop, .big-stars span:not(.is-empty)').length`);
  };
  for (const [w, h] of [[1024, 650], [768, 900]]) {
    for (const withStory of w === 1024 ? [false, true] : [false]) {
      await size(w, h);
      await nav(BASE + '?play=train:2&unlock=1', false);
      await click('[data-act="jumble"]');
      await wait(`document.querySelectorAll('.tr-card').length===6`, 'train cards');
      if (withStory) { await click('[data-act="story-toggle"]'); await sleep(300); ok(await evalJs(`!!document.querySelector('.tr-story-panel') && !document.querySelector('.tr-story-panel').hidden`), `train ${w}x${h}: story panel opens beside the train`); }
      const before = await evalJs(scrollSum);
      for (let c = 0; c < 6; c++) { globalThis.__sqDrag = `train ${w}x${h}${withStory ? ' story open' : ''} card ${c}`; await drag(await need(`.tr-card[data-card="${c}"]`), await need(`.tr-slot[data-car="${c}"]`)); }
      ok(await evalJs(`document.querySelectorAll('.tr-slot .tr-card').length===6`), `train ${w}x${h}${withStory ? ' (story open)' : ''}: six cards dragged onto the carriages`);
      ok((await evalJs(scrollSum)) === before, `train ${w}x${h}: dragging scrolled nothing`);
      if (withStory) ok(await evalJs(`!document.querySelector('.tr-story-panel').hidden`), 'train: the story panel stays open while dragging');
      await click('[data-act="go"]');
      ok((await finish('train')) === 3, `train ${w}x${h}${withStory ? ' (story open)' : ''}: finished by real drags with 3 stars`);
    }
    await size(w, h);
    await nav(BASE + '?play=picture:2&unlock=1', false);
    const sol = await evalJs(`JSON.parse(JSON.stringify(SQ.rounds.picture[2].scene.solution))`);
    const before = await evalJs(scrollSum);
    for (const s of sol) { globalThis.__sqDrag = `picture ${w}x${h} sticker ${s.sticker}`; await drag(await need(`.pic-sticker[data-sticker="${s.sticker}"]`), await need(`.pic-slot[data-slot="${s.slot}"]`)); }
    ok(await evalJs(`document.querySelectorAll('.pic-slot .pic-sticker').length===${sol.length}`), `picture ${w}x${h}: ${sol.length} stickers dragged into the scene`);
    ok((await evalJs(scrollSum)) === before, `picture ${w}x${h}: dragging scrolled nothing`);
    await click('[data-act="tada"]');
    ok((await finish('picture')) === 3, `picture ${w}x${h}: finished by real drags with 3 stars`);
  }

  /* ---------------- screenshots ---------------- */
  const SH = { det: 'detective', pg: 'pages', wh: 'whoops', whs: 'whoops-story', tr: 'train', trs: 'train-story', pic: 'picture' };
  const snap = async (key, w, h) => { await shot(`fit-${SH[key] || key}-${w}x${h}.png`); };
  const clickWait = async (sel) => { await click(sel); await sleep(250); };
  for (const [w, h] of [[1024, 650], [768, 900], [1366, 900]]) {
    await size(w, h);
    await nav(BASE + '?unlock=1');
    if (w === 1024) {
      await evalJs(`SQ.shell.home(); return 1`); await sleep(300); await snap('home', w, h);
      await evalJs(`SQ.shell.map(0); return 1`); await sleep(300); await snap('map', w, h);
      await evalJs(`SQ.shell.map(2); return 1`); await sleep(300); await snap('map-rock', w, h);
    }
    // detective: mid-play with a hint showing
    await evalJs(`SQ.debug.start('detective', 2); const q = SQ.rounds.detective[2].questions[0]; const rows = [...document.querySelectorAll('.dt-row')]; const bad = rows.map((_, k) => k).filter((k) => !q.answer.includes(k)); for (let k = 0; k < 2; k++) { rows[bad[k]].click(); document.querySelector('[data-act="dt-go"]').click(); } return 1`);
    await sleep(400); await snap('det', w, h);
    // treasure trail: after a right answer
    await evalJs(`SQ.debug.start('pages', 2); const p = SQ.rounds.pages[2].pages[0]; [...document.querySelectorAll('.pg-opt')].find((b) => b.textContent === p.answer).click(); return 1`);
    await sleep(400); await snap('pg', w, h);
    // whoops: chooser open, then with the real story open too
    const gotIt = `document.querySelector('[data-act="wh-got-it"]').click();`;
    await evalJs(`SQ.debug.start('whoops', 2);` + gotIt + `const m = SQ.rounds.whoops[2].retell.filter((p) => typeof p !== 'string')[0]; [...document.querySelectorAll('.wh-tok')].find((b) => b.textContent.indexOf(m.wrong) === 0).click(); return 1`);
    await sleep(400); await snap('wh', w, h);
    await evalJs(`document.querySelector('[data-act="story-toggle"]').click(); return 1`); await sleep(400); await snap('whs', w, h);
    // train: two cards placed by tap, then the story panel
    await evalJs(`SQ.debug.start('train', 2); document.querySelector('[data-act="jumble"]').click(); return 1`);
    await sleep(300);
    for (const c of [0, 1]) { await click(`.tr-card[data-card="${c}"]`); await click(`.tr-car[data-carriage="${c}"]`); }
    await sleep(500); await snap('tr', w, h);
    await clickWait('[data-act="story-toggle"]'); await sleep(300); await snap('trs', w, h);
    // picture: two stickers placed by tap
    await evalJs(`SQ.debug.start('picture', 2); return 1`);
    await sleep(300);
    for (const s of (await evalJs(`SQ.rounds.picture[2].scene.solution.slice(0, 2)`))) { await click(`.pic-sticker[data-sticker="${s.sticker}"]`); await click(`.pic-slot[data-slot="${s.slot}"]`); }
    await sleep(500); await snap('pic', w, h);
  }
  const names = ['home', 'map', 'map-rock'].map((n) => `fit-${n}-1024x650.png`);
  console.log('screenshots in ' + shotDir + ' (' + names.join(', ') + ', fit-<game>-<WxH>.png ...)');

  const real = problems.filter((p) => !/favicon/.test(p));
  ok(real.length === 0, 'no console errors or failed requests' + (real.length ? ': ' + real.slice(0, 3).join(' | ') : ''));
  ok(fails.length === 0, `fit matrix: ${fails.length} problems`);
}

harness.run(main, () => failures);
