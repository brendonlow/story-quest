// Story Quest phone test: real touch events on phone-sized screens. Run: node story-quest/tests/phone.test.mjs
// Starts its own static server and headless Chrome (CDP, mobile emulation, touch), and kills only those.
//
//  - 390x664 and 360x560 (portrait): one round of each of the 5 games, finished with real touch taps (the target is
//    scrolled into view first when it is not on screen, like a thumb would). Every tap first checks that the control is
//    not covered by something else. Story Train and Picture It! are also finished with real touch DRAGS at 390x664.
//  - 390x664: one full OC Practice set and one full OC Mini test, finished with taps.
//  - 844x340 (landscape): one Detective round and one OC story part, plus the "turn your phone upright" hint.
//  - Phone behaviour: no page scroll or text selection during drags, the hint is shown once per session, and it never
//    appears on a tablet.
// Screenshots (phone-<state>-<WxH>.png) are written when SQ_PHONE_SHOTS=<folder> is set.
// Env: SQ_PHONE_PORT (8346), SQ_PHONE_CDP (9446), SQ_USER_DATA, SQ_PHONE_SHOTS.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(here, '..');
const shotDir = process.env.SQ_PHONE_SHOTS || '';
import { startHarness } from './lib/harness.mjs';
const harness = await startHarness({ name: 'phone', httpEnv: 'SQ_PHONE_PORT', httpDefault: '8346', cdpEnv: 'SQ_PHONE_CDP', cdpDefault: '9446', userData: '/tmp/chrome-sq-phone-test' });
const { HTTP_PORT, CDP_PORT } = harness;
const BASE = `http://127.0.0.1:${HTTP_PORT}/`;
if (shotDir) mkdirSync(shotDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); globalThis.__sqLast = msg.slice(0, 100); if (!cond) failures++; };

async function main() {
  let ver;
  for (let i = 0; i < 60; i++) {
    try { ver = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`, { signal: AbortSignal.timeout(5000) })).json(); break; } catch { await sleep(500); }
  }
  if (!ver) throw new Error('Chrome did not start');
  const tab = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: 'PUT', signal: AbortSignal.timeout(15000) })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; setTimeout(() => j(new Error('TIMEOUT: DevTools websocket did not open in 15s')), 15000); });
  let id = 0; const pending = new Map(); const problems = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result); return; }
    if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + JSON.stringify(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) problems.push('console.' + d.params.type + ': ' + d.params.args.map((a) => a.value || a.description || '').join(' '));
    if (d.method === 'Network.loadingFailed') problems.push('request failed: ' + d.params.errorText + ' ' + d.params.requestId);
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
    if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const wait = async (expr, label, ms = 9000) => {
    globalThis.__sqState = 'waiting for ' + label;
    const t = Date.now();
    while (Date.now() - t < ms) { if (await evalJs(expr)) return true; await sleep(100); }
    let where = ''; try { where = await evalJs(`document.body.innerText.replace(/\\s+/g, ' ').slice(0, 240)`); } catch {}
    throw new Error('timeout waiting for ' + label + (where ? ' (screen: ' + where + ')' : ''));
  };
  const shot2 = async (state, w, h) => {
    if (!shotDir) return;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path.join(shotDir, `phone2-${state}-${w}x${h}.png`), Buffer.from(r.data, 'base64'));
  };
  const shot3 = async (state, w, h, suffix = '') => {
    if (!shotDir) return;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path.join(shotDir, `phone3-${state}-${w}x${h}${suffix}.png`), Buffer.from(r.data, 'base64'));
  };
  const shot = async (state, w, h) => {
    if (!shotDir) return;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path.join(shotDir, `phone-${state}-${w}x${h}.png`), Buffer.from(r.data, 'base64'));
  };
  const size = async (w, h) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true }); };
  const nav = async (url) => {
    await send('Page.navigate', { url }); await sleep(300);
    await wait(`document.readyState==='complete' && !!document.querySelector('.screen, .oc-screen, .round-screen, .oc-hub')`, 'load ' + url);
    await sleep(500);
    await evalJs(`const s = document.createElement('style'); s.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}'; document.head.appendChild(s); return 1`);
  };

  /* ---------------- real touch ---------------- */
  // Find the first element matching sel (whose trimmed text equals `exact`, if given), scroll it into view the way a thumb
  // would (nearest scrolling ancestor), and return its centre. Fails when something else sits on that point.
  const target = async (sel, exact) => {
    const ex = JSON.stringify(exact ?? null);
    const info = await evalJs(`
      const els = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => ${ex} === null || e.textContent.trim() === ${ex}); const e = els[0];
      if (!e) return null;
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, w: r.width, h: r.height, hit: !!top && (e === top || e.contains(top) || top.contains(e)), on: x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight, cover: top ? (top.className || top.tagName) + '' : 'nothing' }`);
    if (!info) throw new Error('tap target not found: ' + sel + ' ' + (exact ?? ''));
    await sleep(60);
    const again = await evalJs(`
      const e = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => ${ex} === null || e.textContent.trim() === ${ex})[0]; const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, hit: !!top && (e === top || e.contains(top) || top.contains(e)), on: x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight, cover: top ? (top.className || top.tagName) + '' : 'nothing' }`);
    if (!again.on || !again.hit) { ok(false, `tap target ${sel} ${exact ?? ''} is reachable (covered by ${again.cover})`); }
    return again;
  };
  const touch = async (p, hold = 40) => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
    await sleep(hold);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const tap = async (sel, exact, settle = 220) => { const p = await target(sel, exact); await touch(p); await sleep(settle); };
  // A finger drag. Like a real thumb pulling a card up out of the shelf it starts upward (a mostly sideways start would scroll the shelf).
  const drag = async (a, b) => {
    const pts = [];
    const up = b.y < a.y - 60;
    if (up) for (let s = 1; s <= 3; s++) pts.push({ x: a.x, y: a.y - 10 * s });
    const from = up ? { x: a.x, y: a.y - 30 } : a;
    for (let s = 1; s <= 8; s++) pts.push({ x: from.x + (b.x - from.x) * s / 8, y: from.y + (b.y - from.y) * s / 8 });
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
    for (const p of pts) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] }); await sleep(16); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(420);
  };
  const state = () => evalJs(`return { sy: window.scrollY, sx: window.scrollX, sel: String(getSelection()), vv: visualViewport ? visualViewport.pageTop : 0 }`);
  // A drag from one element to another; checks that the page itself did not scroll and nothing got selected.
  const centre = (sel) => evalJs(`const e = document.querySelector(${JSON.stringify(sel)}); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
  const dragSel = async (from, to, label) => {
    const before = await state();
    await target(to); await target(from);            // scroll both into view (the card shelf is pinned, the train scrolls)
    await target(to);                                // ... and the carriage again, in case the card scroll moved it
    await sleep(200);
    const a = await centre(from), b = await centre(to);
    if (process.env.SQ_PHONE_DEBUG) console.log('  drag', from, JSON.stringify(a), '->', to, JSON.stringify(b), await evalJs(`const t = document.elementFromPoint(${a.x}, ${a.y}), u = document.elementFromPoint(${b.x}, ${b.y}); return (t && t.className) + ' / ' + (u && u.className) + ' ps=' + document.querySelector('.tr-play') ?.scrollTop`));
    await drag(a, b);
    if (process.env.SQ_PHONE_DEBUG) console.log('   placed', await evalJs(`[...document.querySelectorAll('.tr-slot')].map((s) => (s.querySelector('.tr-card') || {dataset: {}}).dataset.card || '-').join('') + ' tray=' + [...document.querySelectorAll('.tr-tray .tr-card')].map((c) => c.dataset.card + '@' + Math.round(c.getBoundingClientRect().x)).join(',') + ' sel=' + (document.querySelector('.is-selected') ? 1 : 0)`));
    const after = await state();
    if (label) ok(after.sy === before.sy && after.sx === before.sx && after.sel === '', `${label}: the page did not scroll and nothing was selected during the drag`);
  };
  const tapState = () => evalJs(`return { sy: window.scrollY, sx: window.scrollX, w: document.documentElement.scrollWidth, iw: innerWidth }`);
  const noSideScroll = async (label) => { const s = await tapState(); ok(s.sx === 0 && s.w <= s.iw, `${label}: no horizontal page scroll`); };
  const result = async (label) => {
    await wait(`!!document.querySelector('[data-overlay="result"]')`, 'result overlay ' + label, 14000);
    await sleep(1700);
    return evalJs(`document.querySelectorAll('.big-stars .anim-pop').length`);
  };
  const onScreen = (sel) => evalJs(`const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1`);

  await send('Runtime.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }); await send('Page.enable'); await send('Log.enable');
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  // the landscape hint is shown once per session: every page except the ?hint=1 ones starts with it already used (the first ?hint=1 page starts fresh)
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { if (location.search.indexOf('hint=1') < 0) sessionStorage.setItem('sq-rotate-hint', '1'); else if (!sessionStorage.getItem('sq-test-reset')) { sessionStorage.removeItem('sq-rotate-hint'); sessionStorage.setItem('sq-test-reset', '1'); } } catch (e) {}` });

  if (process.env.SQ_PHONE_DEBUG) await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.name += '[init ' + location.search.slice(0, 30) + ' @' + Math.round(performance.now()) + ' flag=' + sessionStorage.getItem('sq-rotate-hint') + ']'; new MutationObserver((ms) => { ms.forEach((m) => { m.removedNodes.forEach((n) => { if (n.className === 'rotate-hint') window.name += '[removed @' + Math.round(performance.now()) + ' ' + innerWidth + 'x' + innerHeight + ']'; }); m.addedNodes.forEach((n) => { if (n.className === 'rotate-hint') window.name += '[added @' + Math.round(performance.now()) + ' ' + innerWidth + 'x' + innerHeight + ']'; }); }); }).observe(document, { childList: true, subtree: true }); window.addEventListener('pagehide', () => { window.name += '[pagehide]'; });` });
  await size(390, 664);
  await nav(BASE + '?unlock=1');
  const R = await evalJs(`JSON.parse(JSON.stringify(SQ.rounds))`);
  const url = (t, i, extra = '') => `${BASE}?play=${t}:${i}&unlock=1${extra}`;

  /* ================================================================ the phone shell */
  ok(await evalJs(`document.documentElement.classList.contains('ph') && document.documentElement.classList.contains('ph-port') && !document.documentElement.classList.contains('ph-land')`), '390x664 is a phone in portrait');
  ok(await evalJs(`!!document.querySelector('meta[name="theme-color"]') && /viewport-fit=cover/.test(document.querySelector('meta[name="viewport"]').content)`), 'theme-color and viewport-fit=cover are set');
  ok(await evalJs(`!document.querySelector('.rotate-hint')`), 'the rotate hint is not shown in portrait');
  await noSideScroll('home');
  // a fresh profile and no ?unlock=1: Pirate Cove and Rocket Rock show a clear lock and why
  await evalJs(`localStorage.clear(); return 1`);
  await nav(BASE);
  const locked = await evalJs(`const cs = [...document.querySelectorAll('.island-card')]; return { n: cs.length, locked: cs.map((c) => c.classList.contains('is-locked')), lines: cs.map((c) => (c.querySelector('.ic-stars') || {}).textContent), lock: cs.map((c) => { const b = c.querySelector('.ic-badge, .ic-lock, [class*="lock"]'); return !!b && getComputedStyle(b).display !== 'none'; }), dim: cs.map((c) => getComputedStyle(c).opacity) }`);
  ok(locked.n === 3 && JSON.stringify(locked.locked) === '[false,true,true]', `fresh profile: only Backyard Bay is open (${JSON.stringify(locked.locked)})`);
  ok(/Open the chest on Backyard Bay first/.test(locked.lines[1]) && /Open the chest on Pirate Cove first/.test(locked.lines[2]), `fresh profile: locked islands say "Open the chest on ... first" (${locked.lines[1]} | ${locked.lines[2]})`);
  ok(locked.lock[1] && locked.lock[2], 'fresh profile: locked islands show a lock badge');
  await shot2('home-locked', 390, 664);
  await shot('home', 390, 664);
  await tap('.home-top .round-btn');
  await wait(`!!document.querySelector('.settings-card')`, 'settings');
  ok(await onScreen('.settings-done') || await evalJs(`const d = document.querySelector('.settings-done'); const r = d.getBoundingClientRect(); return r.bottom <= innerHeight + 1`), 'settings: Done is on screen');
  await shot('settings', 390, 664);
  await tap('.settings-done');
  await evalJs(`SQ.shell.map(0); return 1`); await sleep(400);
  await noSideScroll('map');
  ok(await evalJs(`const n = document.querySelector('.stone.is-next'); if (!n) return false; const r = n.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight`), 'map: the next stone is scrolled into view');
  await shot('map', 390, 664);

  /* ================================================================ the 5 games by tap, at two sizes */
  const tapGames = async (w, h) => {
    const T = `${w}x${h}`;
    await size(w, h);

    // ---- Clue Detective
    const dt = R.detective[0];
    await nav(url('detective', 0));
    ok(await evalJs(`document.documentElement.classList.contains('ph-port')`), `${T}: phone portrait layout`);
    await noSideScroll(`${T} detective`);
    ok(await evalJs(`document.querySelectorAll('.dt-row').length === ${dt.sentences.length}`), `${T} detective: one row per sentence`);
    for (let qi = 0; qi < 3; qi++) {
      const q = dt.questions[qi];
      if (qi === 0) { const wrong = dt.sentences.map((_, n) => n).find((n) => !q.answer.includes(n)); await tap(`.dt-row[data-i="${wrong}"]`); await tap('[data-act="dt-go"]'); await sleep(300); }
      await tap(`.dt-row[data-i="${q.answer[0]}"]`);
      if (qi === 1 && w === 390) await shot('detective-mid', w, h);
      await tap('[data-act="dt-go"]');
      ok(await evalJs(`document.querySelector('.dt-row[data-i="${q.answer[0]}"]').classList.contains('is-right')`), `${T} detective q${qi}: the right clue goes green`);
      if (qi < 2) await tap('[data-act="dt-go"]');
    }
    await wait(`!!document.querySelector('[data-overlay="result"]')`, 'detective result', 14000); await sleep(1500);
    ok((await evalJs(`document.querySelectorAll('.big-stars .anim-pop').length`)) >= 1, `${T} detective: the round finishes with stars`);
    if (w === 390) await shot('result', w, h);

    // ---- Treasure Trail
    const pg = R.pages[0];
    await nav(url('pages', 0));
    for (let pi = 0; pi < 4; pi++) {
      const p = pg.pages[pi];
      if (pi === 0) await tap('.pg-opt', p.wrong[0]);
      if (pi === 1 && w === 390) await shot('pages-mid', w, h);
      await tap('.pg-opt', p.answer);
      ok(await evalJs(`[...document.querySelectorAll('.pg-opt')].some((b) => b.classList.contains('is-right') && b.textContent.trim() === ${JSON.stringify(p.answer)})`), `${T} pages p${pi}: the right option goes green`);
      if (pi === 0 && w === 390) {
        if (await evalJs(`const b = document.querySelector('[data-act="text-expand"]'); return !!b && getComputedStyle(b).display !== 'none'`)) {
          await tap('[data-act="text-expand"]'); await shot('pages-expanded', w, h); await tap('[data-act="text-expand"]');
        }
      }
      await tap('[data-act="pg-next"]');
    }
    await wait(`!!document.querySelector('[data-overlay="result"]')`, 'pages result', 14000); await sleep(1500);
    ok((await evalJs(`document.querySelectorAll('.big-stars .anim-pop').length`)) >= 1, `${T} pages: the round finishes with stars`);

    // ---- Whoops
    const wh = R.whoops[0], mix = wh.retell.filter((p) => typeof p !== 'string');
    await nav(url('whoops', 0));
    if (w === 390) await shot('whoops-read', w, h);
    await tap('[data-act="wh-got-it"]');
    await tap('[data-act="story-toggle"]');
    ok(await evalJs(`!document.querySelector('.wh-story').hidden`), `${T} whoops: the Real story panel opens`);
    for (let k = 0; k < mix.length; k++) {
      const m = mix[k];
      const tok = await evalJs(`const e = [...document.querySelectorAll('.wh-tok')].find((e) => e.textContent.trim().replace(/[.,!?]+$/, '') === ${JSON.stringify(m.wrong)} && !e.classList.contains('is-right')); return e ? e.textContent.trim() : null`);
      await tap('.wh-tok', tok);
      if (k === 1 && w === 390) await shot('whoops-story', w, h);
      await tap('.wh-opt', m.right);
    }
    await tap('[data-act="story-toggle"]');
    await wait(`!!document.querySelector('[data-overlay="result"]')`, 'whoops result', 14000); await sleep(1500);
    ok((await evalJs(`document.querySelectorAll('.big-stars .anim-pop').length`)) === 3, `${T} whoops: three mix-ups fixed gives 3 stars`);

    // ---- Story Train: tap a card, tap a carriage (the carriage may need a scroll first)
    const tr = R.train[0], n = tr.cards.length;
    await nav(url('train', 0));
    await tap('[data-act="jumble"]');
    await wait(`document.querySelectorAll('.tr-card').length === ${n}`, 'cards');
    if (w === 390) await shot('train-mid', w, h);
    await tap('[data-act="story-toggle"]');
    await shot('train-story', w, h);
    await tap('[data-act="story-toggle"]');
    for (let k = 0; k < n; k++) { await tap(`.tr-card[data-card="${k}"]`); await tap(`.tr-slot[data-car="${k}"]`); }
    ok(await evalJs(`document.querySelector('[data-act="go"]').disabled === false`), `${T} train: tap-to-place fills every carriage and enables Go`);
    ok(await onScreen('[data-act="go"]'), `${T} train: Go is on screen`);
    await tap('[data-act="go"]');
    ok((await result(`${T} train`)) === 3, `${T} train: tap-to-pick and tap-to-place earns 3 stars`);

    // ---- Picture It!
    const pic = R.picture[0], sol = pic.scene.solution;
    await nav(url('picture', 0));
    await wait(`document.querySelectorAll('.pic-sticker').length === ${pic.scene.stickers.length}`, 'stickers');
    await noSideScroll(`${T} picture`);
    for (const s of sol) { await tap(`[data-sticker="${s.sticker}"]`); await tap(`[data-slot="${s.slot}"]`); }
    await shot('picture-mid', w, h);
    ok(await onScreen('[data-act="tada"]'), `${T} picture: Ta-da is on screen`);
    await tap('[data-act="tada"]');
    ok((await result(`${T} picture`)) === 3, `${T} picture: tapping stickers into their spots earns 3 stars`);
  };
  await tapGames(390, 664);
  await tapGames(360, 560);

  /* ================================================================ the tightest size: 360x560 shots (train story, OC poem and gaps with the text open) */
  if (shotDir) {
    await size(360, 560);
    await nav(BASE + '?oc=0:test');
    await tap('.oc-dot[data-dot="0"]');
    await evalJs(`SQ.debug.oc.run().goPart(1); return 1`); await sleep(250);
    await tap('.oc-texthead [data-act="text-expand"]');
    await shot('oc-poem-expanded', 360, 560);
    await evalJs(`SQ.debug.oc.run().goPart(2); return 1`); await sleep(250);
    await tap(`[data-gapchip="2"]`);
    await shot('oc-gaps', 360, 560);
  }

  /* ================================================================ text pane: More text / Less text */
  await size(390, 664);
  await nav(url('detective', 0));
  const paneH = (sel) => evalJs(`document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect().height`);
  const taskBottom = await evalJs(`document.querySelector('.dt-task').getBoundingClientRect().bottom`);
  const barTop = await evalJs(`document.querySelector('.dt-actions').getBoundingClientRect().top`);
  ok(barTop - taskBottom < 80 || (await evalJs(`document.querySelector('.dt-list').scrollHeight <= document.querySelector('.dt-list').clientHeight + 1`)), 'detective: the story pane takes the spare height (no dead gap above the buttons)');
  ok((await paneH('.dt-story')) / 664 >= 0.45, `detective: the story pane fills the screen the question does not need (${Math.round(await paneH('.dt-story'))}px of 664)`);
  ok(await evalJs(`const b = document.querySelector('.dt-story [data-act="text-expand"]'); return !!b && (b.classList.contains('is-fit') ? getComputedStyle(b).display === 'none' : b.getBoundingClientRect().height >= 43.5)`), 'detective: "More text" is hidden when the whole story fits, else it is a 44px button');

  // a long text (OC story): the pane takes the spare height, More text grows it and Less text puts it back
  await nav(BASE + '?oc=0:practice');
  const ocPane = () => paneH('.oc-textpane');
  const closed = await ocPane();
  ok(await evalJs(`const b = document.querySelector('.oc-texthead [data-act="text-expand"]'); return !!b && !b.classList.contains('is-fit') && b.getBoundingClientRect().height >= 43.5 && /More text/.test(b.textContent)`), 'oc: a long text shows a 44px "More text" button');
  ok(closed / 664 >= 0.22 && closed / 664 <= 0.6, `oc: the text pane takes the height the question does not need, never under 3 lines (${Math.round(closed)}px of 664)`);
  await tap('.oc-texthead [data-act="text-expand"]');
  const open = await ocPane();
  ok(open > closed + 20 && /Less text/.test(await evalJs(`document.querySelector('.oc-texthead [data-act="text-expand"]').textContent`)), `oc: More text grows the pane (${Math.round(closed)} to ${Math.round(open)}px) and the button says Less text`);
  ok(await evalJs(`const q = document.querySelector('.oc-qpane').getBoundingClientRect(); return [...document.querySelectorAll('.oc-qpane .oc-opt')].some((e) => { const o = e.getBoundingClientRect(); return o.top >= q.top - 1 && o.bottom <= q.bottom + 1 && o.bottom <= innerHeight; })`), 'oc: with the text open an answer is still on screen');
  await tap('.oc-texthead [data-act="text-expand"]');
  ok(Math.abs((await ocPane()) - closed) < 2, 'oc: Less text puts the pane back');

  /* ================================================================ real touch drags: Train and Picture at 390x664 */
  const drags = async () => {
    const tr = R.train[1], n = tr.cards.length;
    await nav(url('train', 1));
    await tap('[data-act="jumble"]');
    await wait(`document.querySelectorAll('.tr-card').length === ${n}`, 'cards');
    // a card dropped on empty space returns to the shelf
    const a = await target('.tr-card[data-card="0"]');
    const before = await state();
    await drag({ x: a.x, y: a.y }, { x: 195, y: 90 });
    ok(await evalJs(`document.querySelector('.tr-card[data-card="0"]').parentElement.classList.contains('tr-tray') && document.querySelector('.tr-card[data-card="0"]').style.transform === ''`), 'train: a card dropped on empty space goes back to the card shelf');
    const after = await state();
    ok(after.sy === before.sy && after.sel === '', 'train: dragging does not scroll the page or select text');
    // a sideways swipe on the shelf scrolls the shelf, it does not pick a card up
    const shelf = await evalJs(`const t = document.querySelector('.tr-tray'); return { sl: t.scrollLeft, over: t.scrollWidth > t.clientWidth }`);
    if (shelf.over) {
      const c = await target('.tr-card[data-card="0"]');
      const t0 = await evalJs(`document.querySelector('.tr-tray').scrollLeft`);
      await send('Input.synthesizeScrollGesture', { x: c.x, y: c.y, xDistance: -150, yDistance: 0, gestureSourceType: 'touch', speed: 800 });
      await sleep(600);
      const t1 = await evalJs(`document.querySelector('.tr-tray').scrollLeft`);
      ok(t1 > t0 && (await evalJs(`document.querySelectorAll('.tr-slot .tr-card').length`)) === 0, 'train: a sideways swipe on a card scrolls the shelf (and drops nothing in a carriage)');
      await sleep(700);                                  // let the fling settle, then put the shelf back
      await evalJs(`document.querySelector('.tr-tray').scrollLeft = 0; return 1`);
      await sleep(300);
    }
    // the card shelf: after every placement the first card left on it is whole (a shelf scrolled right to reach a card must not stay scrolled)
    const shelfFirst = () => evalJs(`const t = document.querySelector('.tr-tray'), c = t.querySelector('.tr-card'); if (!c) return { none: true }; const a = t.getBoundingClientRect(), r = c.getBoundingClientRect(); return { ok: r.left >= a.left - 1 && r.right <= a.right + 1, sl: t.scrollLeft, l: Math.round(r.left - a.left), r: Math.round(a.right - r.right) }`);
    for (let k = 0; k < n; k++) {
      await evalJs(`const t = document.querySelector('.tr-tray'); t.scrollLeft = t.scrollWidth; return 1`);   // start with the shelf scrolled all the way right
      await sleep(100);
      await dragSel(`.tr-card[data-card="${k}"]`, `.tr-slot[data-car="${k}"]`, k === 0 ? 'train' : '');
      const sf = await shelfFirst();
      ok(sf.none || sf.ok, `train: after placing card ${k + 1} the first card left on the shelf is fully visible ${sf.none ? '(the shelf is empty)' : `(scrollLeft ${sf.sl}, ${sf.l}px from the left edge)`}`);
    }
    const placed = await evalJs(`[...document.querySelectorAll('.tr-slot')].map((s) => (s.querySelector('.tr-card') || {dataset: {}}).dataset.card || '-').join('')`);
    ok(placed === [...Array(n).keys()].join(''), `train: every card dragged onto the right carriage by touch (carriages hold ${placed})`);
    await tap('[data-act="go"]');
    ok((await result('train drag')) === 3, 'train: a perfect touch-drag run earns 3 stars');

    const pic = R.picture[1], sol = pic.scene.solution;
    await nav(url('picture', 1));
    await wait(`document.querySelectorAll('.pic-sticker').length === ${pic.scene.stickers.length}`, 'stickers');
    const first = sol[0];
    const sa = await target(`[data-sticker="${first.sticker}"]`);
    await drag({ x: sa.x, y: sa.y }, { x: 195, y: 20 });
    ok(await evalJs(`document.querySelector('[data-sticker="${first.sticker}"]').parentElement.classList.contains('pic-tray')`), 'picture: a sticker dropped away from every spot goes back to the tray');
    for (let k = 0; k < sol.length; k++) await dragSel(`[data-sticker="${sol[k].sticker}"]`, `[data-slot="${sol[k].slot}"]`, k === 0 ? 'picture' : '');
    ok(await evalJs(`${JSON.stringify(sol)}.every((s) => document.querySelector('[data-slot="' + s.slot + '"] [data-sticker="' + s.sticker + '"]'))`), 'picture: every sticker dragged into its spot by touch');
    await tap('[data-act="tada"]');
    ok((await result('picture drag')) === 3, 'picture: a perfect touch-drag run earns 3 stars');
  };
  await drags();

  /* ================================================================ OC Trainer: a full Practice set and a full Mini test */
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const items = await evalJs(`SQ.debug.oc.items(0)`);
  const answerTap = async (it, idv) => {
    if (it.type === 'gaps') { await tap(`[data-gapchip="${it.gap}"]`); await tap(`[data-sent="${idv}"]`); }
    else await tap(`[data-opt="${idv}"]`);
  };
  const wrongFor = (it) => {
    if (it.type === 'gaps') { const used = items.filter((x) => x.type === 'gaps').map((x) => x.correct); return letters.find((l) => !used.includes(l)); }
    return 'ABCD'.split('').find((l) => l !== it.correct);
  };
  const startOc = async (mode) => {
    await nav(BASE + '?oc=hub');
    await noSideScroll('oc hub');
    if (mode === 'practice') await shot('oc-hub', 390, 664);
    await tap(`[data-act="oc-${mode}"][data-set="0"]`);
    await wait(`!!document.querySelector('.oc-screen')`, 'oc runner');
    await sleep(200);
  };
  const kindShots = { 0: 'oc-story', 5: 'oc-poem', 10: 'oc-gaps', 17: 'oc-match' };

  await startOc('practice');
  ok(await evalJs(`document.documentElement.classList.contains('ph-port') && !!document.querySelector('.oc-textpane') && !!document.querySelector('.oc-qpane')`), 'oc practice: phone portrait runner has a text pane and a question pane');
  for (let i = 0; i < 20; i++) {
    const it = items[i];
    if (i === 0) {
      ok(await evalJs(`const b = document.querySelector('.oc-texthead [data-act="text-expand"]'); return !!b && b.getBoundingClientRect().height >= 43.5`), 'oc: the text pane has a 44px More text button');
      await shot(kindShots[0], 390, 664);
      await tap('.oc-texthead [data-act="text-expand"]');
      ok(await evalJs(`const q = document.querySelector('.oc-qpane').getBoundingClientRect(); return [...document.querySelectorAll('.oc-qpane .oc-opt')].some((e) => { const o = e.getBoundingClientRect(); return o.top >= q.top - 1 && o.bottom <= q.bottom + 1 && o.bottom <= innerHeight; })`), 'oc: with the text expanded an answer is still on screen');
      await shot('oc-story-expanded', 390, 664);
      await tap('.oc-texthead [data-act="text-expand"]');
    }
    await answerTap(it, it.correct);
    if (kindShots[i] && i > 0) await shot(kindShots[i], 390, 664);
    ok(await evalJs(`!!document.querySelector('.oc-feedback')`), `oc practice item ${i + 1}: feedback shows`);
    if (i < 19) await tap('[data-act="oc-next"]');
  }
  ok((await evalJs(`document.querySelector('[data-act="oc-finish"]').textContent.trim()`)) === 'Finish', 'oc practice: the last question says Finish');
  await tap('[data-act="oc-finish"]');
  await wait(`!!document.querySelector('.oc-results')`, 'practice results');
  await sleep(300);
  ok(await evalJs(`document.querySelector('.oc-res-score').dataset.score === '20'`), 'oc practice: a touch run of right answers scores 20 out of 20');
  await noSideScroll('oc results');
  ok(await onScreen('[data-act="oc-back-results"], [data-act="oc-again"]') || await evalJs(`const b = document.querySelector('[data-act="oc-again"]'); if (!b) return false; const r = b.getBoundingClientRect(); return r.bottom <= innerHeight + 1`), 'oc results: the buttons are pinned on screen');
  await shot('oc-results', 390, 664);

  await startOc('test');
  let miss = 0;
  for (let i = 0; i < 20; i++) {
    const it = items[i];
    const wrong = i % 5 === 3;   // 4 of 20 on purpose wrong
    if (wrong) miss++;
    await answerTap(it, wrong ? wrongFor(it) : it.correct);
    ok(await evalJs(`document.querySelectorAll('.oc-feedback, .nudge').length === 0`), `oc test item ${i + 1}: no feedback while answering`);
    if (i < 19) await tap('[data-act="oc-next"]');
  }
  await tap('[data-act="oc-finish"]');
  await wait(`!!document.querySelector('.oc-results')`, 'test results');
  await sleep(300);
  const score = await evalJs(`+document.querySelector('.oc-res-score').dataset.score`);
  ok(score === 20 - miss, `oc mini test: the touch run scores ${20 - miss} of 20 (got ${score})`);
  ok(await evalJs(`document.querySelectorAll('.oc-ritem').length === 20`), 'oc mini test: the review lists all 20 items');

  /* ================================================================ phone landscape: 844x340 */
  await size(844, 340);
  await nav(url('detective', 1, '&hint=1'));
  ok(await evalJs(`document.documentElement.classList.contains('ph-land')`), '844x340 is a phone in landscape');
  ok(await evalJs(`const h = document.querySelector('.rotate-hint'); return !!h && /Turn your phone upright/.test(h.textContent)`), `landscape: the "Turn your phone upright" hint is shown (${await evalJs(`document.documentElement.className + ' flag=' + sessionStorage.getItem('sq-rotate-hint') + ' reset=' + sessionStorage.getItem('sq-test-reset') + ' ' + innerWidth + 'x' + innerHeight + ' ' + location.search + ' log=' + window.name + ' now=' + Math.round(performance.now())`)})`);
  ok(await evalJs(`const h = document.querySelector('.rotate-hint').getBoundingClientRect(); const a = document.querySelector('#app').getBoundingClientRect(); return h.top >= a.bottom - 1 || h.bottom <= a.top + 1`), 'landscape: the hint does not cover the game');
  await shot('detective-hint', 844, 340);
  await tap('.rotate-hint .rh-x');
  ok(await evalJs(`!document.querySelector('.rotate-hint')`), 'landscape: the hint can be dismissed');
  ok(await evalJs(`sessionStorage.getItem('sq-rotate-hint') === '1'`), 'landscape: dismissing remembers it for the session');
  const dt = R.detective[1];
  for (let qi = 0; qi < 3; qi++) {
    const q = dt.questions[qi];
    await tap(`.dt-row[data-i="${q.answer[0]}"]`);
    if (process.env.SQ_PHONE_DEBUG) console.log('  land q', qi, await evalJs(`[...document.querySelectorAll('.dt-row.is-selected')].map((r) => r.dataset.i).join() + ' go.disabled=' + document.querySelector('[data-act="dt-go"]').disabled + ' ' + document.querySelector('[data-act="dt-go"]').textContent`));
    if (qi === 1) await shot('detective-mid', 844, 340);
    await tap('[data-act="dt-go"]');
    if (process.env.SQ_PHONE_DEBUG) console.log('  after go', await evalJs(`document.querySelector('.round-progress').textContent + ' | ' + document.querySelector('[data-act="dt-go"]').textContent + ' | right=' + document.querySelectorAll('.dt-row.is-right').length`));
    if (qi < 2) await tap('[data-act="dt-go"]');
  }
  await wait(`!!document.querySelector('[data-overlay="result"]')`, 'landscape detective result', 14000); await sleep(1500);
  ok((await evalJs(`document.querySelectorAll('.big-stars .anim-pop').length`)) === 3, '844x340: a Detective round is finished by touch (3 stars)');
  await noSideScroll('844x340 detective');
  // an OC story part
  await nav(BASE + '?oc=0:practice&hint=1');
  ok(await evalJs(`!document.querySelector('.rotate-hint')`), 'landscape: the hint is shown once per session (not again after it was shown)');
  if (shotDir) {   // a fresh session for the picture: forget the hint was shown, and let a resize bring it back
    await evalJs(`sessionStorage.removeItem('sq-rotate-hint'); return 1`);
    await size(845, 340); await sleep(500);
    await shot('oc-story-hint', 844, 340);
    await evalJs(`const x = document.querySelector('.rotate-hint .rh-x'); if (x) x.click(); return 1`);
    await size(844, 340); await sleep(300);
  }
  for (let i = 0; i < 5; i++) {
    const it = items[i];
    if (i === 0) await shot('oc-story', 844, 340);
    await answerTap(it, it.correct);
    ok(await evalJs(`!!document.querySelector('.oc-feedback')`), `844x340 oc story question ${i + 1}: answered by touch, feedback shows`);
    if (i < 4) await tap('[data-act="oc-next"]');
  }
  await noSideScroll('844x340 oc');

  /* ================================================================ nudges and the filled text pane (screenshots) */
  if (shotDir) {
    await size(390, 664);
    await nav(url('detective', 0));
    await shot2('detective-fill', 390, 664);
    const dq = R.detective[0].questions[0], bad = R.detective[0].sentences.map((_, n) => n).find((n) => !dq.answer.includes(n));
    await tap(`.dt-row[data-i="${bad}"]`); await tap('[data-act="dt-go"]'); await sleep(450);
    await shot2('detective-nudge', 390, 664);
    await nav(url('pages', 0));
    await shot2('pages-fill', 390, 664);
    await nav(BASE + '?oc=0:practice');
    await shot2('oc-story-fill', 390, 664);
    await size(844, 340);
    await nav(url('detective', 0));
    await evalJs(`SQ.debug.nudge('Some carriages are right! What happened first, next, and last?'); return 1`); await sleep(450);
    await shot2('nudge', 844, 340);
  }

  /* ================================================================ round 3 screenshots */
  if (shotDir) {
    const OC = 'SQ.store.setOcTimer(false); ';
    for (const [w, h] of [[360, 560], [390, 664]]) {
      await size(w, h); await nav(url('train', 0));
      await tap('[data-act="jumble"]'); await tap('[data-act="story-toggle"]'); await sleep(350);
      await shot3('train-story', w, h);
    }
    await size(844, 340); await nav(BASE + '?unlock=1');
    await evalJs(`SQ.shell.home(); document.querySelector('[aria-label="Settings"]').click(); return 1`); await sleep(350);
    await shot3('settings', 844, 340);
    await size(360, 560); await nav(BASE + '?unlock=1');
    await evalJs(OC + `const r = SQ.debug.oc.start(0, 'test'); r.goPart(2); r.tapGap(r.run.model.parts[2].first + 1); return 1`); await sleep(350);
    await shot3('oc-gaps', 360, 560);
    await size(390, 664); await nav(url('whoops', 2));
    await tap('[data-act="wh-got-it"]'); await sleep(350);
    await shot3('whoops', 390, 664);
    await size(844, 340); await nav(BASE + '?unlock=1');
    await evalJs(OC + `SQ.debug.oc.results(0, 'test', 'mixed'); return 1`); await sleep(350);
    await evalJs(`const e = document.querySelector('.oc-results'); if (e) e.scrollTop = 120; return 1`); await sleep(200);
    await shot3('oc-results', 844, 340);
    await size(360, 560); await nav(BASE + '?unlock=1&widefont=1');
    await evalJs(`SQ.shell.home(); return 1`); await sleep(350);
    await shot3('home', 360, 560, '-wf');
  }

  /* ================================================================ the hint never appears on a tablet */
  await size(1024, 650);
  await nav(url('detective', 0, '&hint=1'));
  ok(await evalJs(`!document.documentElement.classList.contains('ph') && !document.querySelector('.rotate-hint')`), 'tablet 1024x650: no phone layout and no rotate hint');
  await sleep(200);
  await size(960, 540);
  await nav(url('detective', 0, '&hint=1'));
  ok(await evalJs(`!document.documentElement.classList.contains('ph') && !document.querySelector('.rotate-hint')`), 'small tablet 960x540: no phone layout and no rotate hint');

  ok(problems.length === 0, 'zero console errors and failed requests' + (problems.length ? ': ' + problems.join(' | ') : ''));
  ws.close();
}

harness.run(main, () => failures);
