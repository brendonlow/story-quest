// Story Quest fit test. Run: node story-quest/tests/fit.test.mjs
// Every screen at every iPad-Safari-ish visible size (landscape, portrait, one emergency size), with and without
// ?widefont=1: everything must fit, be reachable, and the story text must be on screen next to the question.
// Then real touch drags finish Story Train and Picture It! at 1024x650 and 768x900, and screenshots are taken.
// Starts its own static server and headless Chrome (CDP), kills only those.
// Ports: SQ_FIT_PORT (8241) / SQ_FIT_CDP (9351). Screenshots: SQ_FIT_SHOTS (default ../.shots).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(here, '..');
const shotDir = process.env.SQ_FIT_SHOTS ? path.resolve(process.env.SQ_FIT_SHOTS) : path.resolve(here, '../.shots');
const HTTP_PORT = process.env.SQ_FIT_PORT || '8241';
const CDP_PORT = process.env.SQ_FIT_CDP || '9351';
const BASE = `http://127.0.0.1:${HTTP_PORT}/`;
mkdirSync(shotDir, { recursive: true });

const LANDSCAPE = [[1024, 650], [1133, 640], [1080, 700], [1180, 710], [1024, 768], [1366, 900]];
const PORTRAIT = [[744, 1010], [768, 900], [810, 960], [820, 1060], [1024, 1250]];
const EMERGENCY = [700, 500];
const ONLY = process.env.SQ_FIT_ONLY ? process.env.SQ_FIT_ONLY.split(',') : null; // e.g. "1024x650"

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('python3', ['-m', 'http.server', HTTP_PORT, '--bind', '127.0.0.1'], { cwd: siteDir, stdio: 'ignore' });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--no-first-run', '--mute-audio',
  `--user-data-dir=${process.env.SQ_USER_DATA || '/tmp/chrome-sq-fit'}`, '--window-size=1024,768'], { stdio: 'ignore' });

let failures = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };
const cleanup = () => { try { chrome.kill(); } catch {} try { server.kill(); } catch {} };

// Eight fake English voices so Settings has a realistic list (the real iPad shows up to 6 plus the help text).
const STUB = `(() => {
  const mk = (name, lang) => ({ name, lang, voiceURI: name, localService: true, default: false });
  const v = [mk('Karen', 'en-AU'), mk('Samantha (Enhanced)', 'en-US'), mk('Daniel (Premium)', 'en-GB'), mk('Moira', 'en-IE'), mk('Tessa', 'en-ZA'), mk('Fiona', 'en-GB'), mk('Alex', 'en-US'), mk('Rishi', 'en-IN')];
  const ss = { getVoices: () => v, speaking: false, pending: false, speak() {}, cancel() {}, addEventListener() {} };
  Object.defineProperty(window, 'speechSynthesis', { value: ss, configurable: true });
})();`;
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

/* ------------------------------------------------------------------------------------------------ states */
const DET = { primary: ['[data-act="dt-go"]'], text: [{ sel: '.dt-list', line: '.dt-row-text' }], ctrl: ['.dt-q', '[data-act="dt-go"]', '.read-btn'] };
const PG = { primary: ['.pg-opt'], text: [{ sel: '.pg-textbox', line: '.pg-text' }], ctrl: ['.pg-q', '.pg-opt'] };
const WH_READ = { primary: ['[data-act="wh-got-it"]'], text: [{ sel: '.wh-readscroll', line: '.wh-readtext' }], ctrl: ['.read-btn'] };
const WH_RETELL = { primary: [], text: [{ sel: '.wh-retellscroll', line: '.wh-tok' }], ctrl: ['[data-act="story-toggle"]'] };
const TR_READ = { primary: ['[data-act="jumble"]'], text: [{ sel: '.tr-read-scroll', line: '.tr-story' }], ctrl: ['.read-btn'] };
const TR_PLAY = { primary: ['[data-act="go"]'], text: [], ctrl: ['.tr-card', '.tr-car', '[data-act="go"]', '[data-act="story-toggle"]'] };
const PIC = { primary: ['.pic-tada'], text: [{ sel: '.pic-sents', line: '.pic-sent' }], ctrl: ['.pic-slot', '.pic-sticker', '.pic-tada'] };
const withSpec = (b, x) => ({ ...b, ...x, text: [...(b.text || []), ...(x.text || [])], ctrl: [...(b.ctrl || []), ...(x.ctrl || [])] });

/* OC Trainer states: hub, the runner on every part type (fiction, poem, gaps, match) in Mini test and Practice, the finish dialog, results, review. */
const OC_TEXT = [{ sel: '.oc-textscroll', line: '.story-text' }];
const OC_RUN = { primary: ['[data-act="oc-next"], [data-act="oc-finish"]'], text: OC_TEXT, noScroll: ['.oc-qpane'], ctrl: ['[data-act="oc-back"]', '[data-act="oc-close"]', '.oc-dot', '.oc-prog'] };
const OC_PRE = 'SQ.store.setOcTimer(false); ';
function addOcStates(add) {
  add('oc-hub', OC_PRE + `SQ.debug.oc.hub(); return 1`, { primary: ['[data-act="oc-practice"]'], ctrl: ['[data-act="oc-test"]', '[data-act="oc-home"]', '.oc-tbtn', '.oc-grownups'], contrast: true });
  add('oc-hub-played', OC_PRE + `SQ.store.ocSave('oc-1', 'practice', 17, 20, {}); SQ.store.ocSave('oc-1', 'test', 14, 20, {}); SQ.debug.oc.hub(); return 1`, { primary: ['[data-act="oc-practice"]'], ctrl: ['[data-act="oc-test"]', '.oc-best'], contrast: true });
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

function buildStates() {
  const S = [];
  const add = (id, setup, spec) => S.push({ id, setup, spec });
  add('home', `SQ.shell.home(); return 1`, { primary: ['.island-card'], ctrl: ['[aria-label="Settings"]', '.oc-banner'], contrast: true });
  addOcStates(add);
  for (let i = 0; i < 3; i++) add(`map${i}`, `SQ.shell.map(${i}); return 1`, { primary: ['.stone.is-next'], ctrl: ['.chest', '.round-btn'], map: true, contrast: true });
  add('settings', `SQ.shell.home(); document.querySelector('[aria-label="Settings"]').click(); return 1`, { primary: ['[data-act="close"]'], ctrl: ['[data-act="sound"]'], contrast: true });
  add('result', `SQ.debug.result(0, 0, 3); return 1`, { primary: ['[data-act="next-stone"]'], ctrl: ['[data-act="back-map"]'] });
  add('chest', `SQ.debug.chest(0); return 1`, { primary: ['[data-act="next-island"]'], ctrl: ['[data-act="back"]'] });
  for (let i = 0; i < 3; i++) {
    const st = (t) => `SQ.debug.start('${t}', ${i});`;
    add(`detective${i}`, st('detective') + ' return 1', withSpec(DET, { contrast: i === 0 }));
    add(`detective${i}-hint`, st('detective') + `const q = SQ.rounds.detective[${i}].questions[0]; const rows = [...document.querySelectorAll('.dt-row')]; const bad = rows.map((_, k) => k).filter((k) => !q.answer.includes(k)); for (let k = 0; k < 2; k++) { rows[bad[k]].click(); document.querySelector('[data-act="dt-go"]').click(); } return 1`, withSpec(DET, { ctrl: ['.dt-hint'] }));
    add(`pages${i}`, st('pages') + ' return 1', withSpec(PG, { contrast: i === 0 }));
    add(`pages${i}-right`, st('pages') + `const p = SQ.rounds.pages[${i}].pages[0]; [...document.querySelectorAll('.pg-opt')].find((b) => b.textContent === p.answer).click(); return 1`, withSpec(PG, { primary: ['[data-act="pg-next"]'], ctrl: ['.pg-explain', '[data-act="pg-next"]'] }));
    add(`whoops${i}-read`, st('whoops') + ' return 1', withSpec(WH_READ, { contrast: i === 0 }));
    const gotIt = `document.querySelector('[data-act="wh-got-it"]').click();`;
    const tog = `document.querySelector('[data-act="story-toggle"]').click();`;
    const chooser = `const m = SQ.rounds.whoops[${i}].retell.filter((p) => typeof p !== 'string')[0]; [...document.querySelectorAll('.wh-tok')].find((b) => b.textContent.indexOf(m.wrong) === 0).click();`;
    add(`whoops${i}-retell`, st('whoops') + gotIt + ' return 1', WH_RETELL);
    add(`whoops${i}-retell-story`, st('whoops') + gotIt + tog + ' return 1', withSpec(WH_RETELL, { text: [{ sel: '.wh-story .sp-body', line: '.sp-text' }], ctrl: ['.wh-story .read-btn'] }));
    add(`whoops${i}-chooser`, st('whoops') + gotIt + chooser + ' return 1', withSpec(WH_RETELL, { primary: ['.wh-opt'], ctrl: ['.wh-chooser', '.wh-opt'] }));
    add(`whoops${i}-chooser-story`, st('whoops') + gotIt + tog + chooser + ' return 1', withSpec(WH_RETELL, { primary: ['.wh-opt'], text: [{ sel: '.wh-story .sp-body', line: '.sp-text' }], ctrl: ['.wh-chooser', '.wh-opt', '.wh-story .read-btn'] }));
    const jumble = `document.querySelector('[data-act="jumble"]').click();`;
    add(`train${i}-read`, st('train') + ' return 1', withSpec(TR_READ, { contrast: i === 0 }));
    add(`train${i}-play`, st('train') + jumble + ' return 1', TR_PLAY);
    add(`train${i}-play-story`, st('train') + jumble + tog + ' return 1', withSpec(TR_PLAY, { text: [{ sel: '.tr-story-panel .sp-body', line: '.sp-text' }], ctrl: ['.tr-story-panel .read-btn'] }));
    add(`picture${i}`, st('picture') + ' return 1', withSpec(PIC, { contrast: i === 0 }));
  }
  return S;
}

/* ------------------------------------------------------------------------------------------------ main */
async function main() {
  let ver;
  for (let i = 0; i < 60; i++) { try { ver = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json(); break; } catch { await sleep(500); } }
  if (!ver) throw new Error('Chrome did not start');
  const tab = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map(); let problems = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result); return; }
    if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') problems.push('console.error: ' + d.params.args.map((a) => a.value || a.description).join(' '));
    if (d.method === 'Network.responseReceived' && d.params.response.status >= 400) problems.push('HTTP ' + d.params.response.status + ' ' + d.params.response.url);
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: `(() => { ${/\breturn\b/.test(expr) ? expr : 'return (' + expr + ')'} })()`, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' in ' + expr.slice(0, 160));
    return r.result.value;
  };
  const wait = async (expr, label, ms = 9000) => {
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
  const checkerSrc = `window.__chk = ${checker.toString()}; 1`;

  /* ---------------- the matrix ---------------- */
  const sizes = [...LANDSCAPE.map((s) => [...s, 'landscape']), ...PORTRAIT.map((s) => [...s, 'portrait']), [...EMERGENCY, 'emergency']]
    .filter((s) => !ONLY || ONLY.includes(`${s[0]}x${s[1]}`));
  const states = buildStates();
  const fails = [];
  let checks = 0, notes = new Map();
  const t0 = Date.now();
  for (const [w, h, kind] of sizes) for (const wide of [false, true]) {
    await size(w, h);
    await nav(BASE + '?unlock=1' + (wide ? '&widefont=1' : ''));
    await evalJs(checkerSrc);
    const tag = `${w}x${h}${wide ? '+wide' : ''}`;
    ok(await evalJs(`document.documentElement.classList.contains('widefont')===${wide}`), `${tag}: widefont flag ${wide ? 'on' : 'off'}`);
    ok(await evalJs(`Math.abs(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-h')) - innerHeight) < 1`), `${tag}: --app-h follows the visible height`);
    let bad = 0;
    for (const st of states) {
      let res;
      try {
        await evalJs(st.setup);
        await sleep(130);
        res = await evalJs(`return window.__chk(${JSON.stringify(st.spec)}, ${kind === 'emergency'})`);
      } catch (e) { res = [['(state)', 'could not run: ' + e.message.slice(0, 120)]]; }
      checks++;
      // (informational) Picture It!: do all sentences show without scrolling on landscape sizes?
      if (st.id.startsWith('picture') && kind === 'landscape' && !wide) {
        const sc = await evalJs(`const s=document.querySelector('.pic-sents'); return s ? s.scrollHeight > s.clientHeight + 1 : false`);
        if (sc) notes.set(`${st.id} @${w}x${h}`, 'sentences scroll');
      }
      for (const [el, problem] of res) { fails.push({ state: st.id, size: tag, el, problem }); bad++; }
    }
    ok(bad === 0, `${tag}: ${states.length} states, ${bad} problems`);
  }
  console.log(`\n${checks} state x size checks (${states.length} states x ${sizes.length * 2} size/font runs) in ${Math.round((Date.now() - t0) / 1000)}s`);
  if (fails.length) {
    // compact table: collapse identical (state-kind, element, problem) rows across sizes
    const rows = new Map();
    for (const f of fails) {
      const key = `${f.state} | ${f.el} | ${f.problem.replace(/\d+/g, '#')}`;
      const r = rows.get(key) || { f, sizes: [] }; r.sizes.push(f.size); rows.set(key, r);
    }
    console.log(`\nFAILURES (${fails.length}, ${rows.size} distinct)\nstate | size | element | problem`);
    let n = 0;
    for (const r of rows.values()) { if (n++ >= 60) { console.log(`... ${rows.size - 60} more distinct rows`); break; } console.log(`${r.f.state} | ${r.sizes.length > 3 ? r.sizes.slice(0, 3).join(', ') + ` (+${r.sizes.length - 3})` : r.sizes.join(', ')} | ${r.f.el} | ${r.f.problem}`); }
  }
  if (notes.size) console.log('\nnotes: ' + [...notes].map(([k, v]) => `${k}: ${v}`).join('; '));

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
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const centre = (sel) => evalJs(`const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}`);
  const need = async (sel) => { const p = await centre(sel); if (!p) throw new Error('not found: ' + sel); return p; };
  const click = async (sel) => { const p = await need(sel); for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 }); await sleep(300); };
  const drag = async (a, b) => {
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
      for (let c = 0; c < 6; c++) await drag(await need(`.tr-card[data-card="${c}"]`), await need(`.tr-slot[data-car="${c}"]`));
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
    for (const s of sol) await drag(await need(`.pic-sticker[data-sticker="${s.sticker}"]`), await need(`.pic-slot[data-slot="${s.slot}"]`));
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

main().then(() => { cleanup(); console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`); process.exit(failures === 0 ? 0 : 1); })
  .catch((e) => { console.error('ERROR', e); cleanup(); process.exit(1); });
process.on('SIGINT', () => { cleanup(); process.exit(1); });
