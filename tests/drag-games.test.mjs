// Story Quest drag games test (Story Train + Picture It!). Run: node story-quest/tests/drag-games.test.mjs
// Starts its own static server and headless Chrome (CDP, touch emulation), and kills only those.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(here, '..');
const shotDir = path.resolve(here, '../.shots');
import { startHarness } from './lib/harness.mjs';
const harness = await startHarness({ name: 'drag', httpEnv: 'SQ_DRAG_PORT', httpDefault: '8342', cdpEnv: 'SQ_DRAG_CDP', cdpDefault: '9442', userData: '/tmp/chrome-sq-drag' });
const { HTTP_PORT, CDP_PORT } = harness;
const BASE = `http://127.0.0.1:${HTTP_PORT}/`;
mkdirSync(shotDir, { recursive: true });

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
    if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) problems.push('console.' + d.params.type + ': ' + d.params.args.map((a) => a.value || a.description).join(' '));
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
    throw new Error('timeout waiting for ' + label);
  };
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path.join(shotDir, name), Buffer.from(r.data, 'base64'));
  };
  const nav = async (url) => { await send('Page.navigate', { url }); await sleep(300); await wait(`document.readyState==='complete' && !!document.querySelector('.screen')`, 'load ' + url); await sleep(500); };
  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  const centre = (sel) => evalJs(`const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}`);
  const need = async (sel) => { const p = await centre(sel); if (!p) throw new Error('not found: ' + sel); return p; };
  const click = async (sel) => {
    const p = await need(sel);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
    await sleep(380);
  };
  // Real drag with several intermediate moves: finger (touch) or mouse.
  const drag = async (a, b, kind = 'touch') => {
    const steps = 9, at = (t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    if (kind === 'touch') {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
      for (let s = 1; s <= steps; s++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(s / steps)] }); await sleep(16); }
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', buttons: 1, clickCount: 1 });
      for (let s = 1; s <= steps; s++) { const p = at(s / steps); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'left', buttons: 1 }); await sleep(16); }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', buttons: 0, clickCount: 1 });
    }
    await sleep(420);
  };
  const dragSel = async (from, to, kind) => drag(await need(from), await need(to), kind);
  const result = async () => { await wait(`!!document.querySelector('[data-overlay="result"]')`, 'result overlay', 14000); await sleep(1700); return evalJs(`document.querySelectorAll('.big-stars .anim-pop').length`); };
  // A viewport point that is at least 100px from every drop target (an "empty space" drop).
  const emptyPoint = (sel) => evalJs(`const els=[...document.querySelectorAll(${JSON.stringify(sel)})]; for (let y=100;y<innerHeight-20;y+=24) for (let x=20;x<innerWidth-20;x+=24) { if(!SQ.drag.nearest(x,y,els,100)) return {x,y}; } return null`);
  const fits = async (sel) => {
    const bad = await evalJs(`const out=[]; if(document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight) out.push('page scrolls '+document.documentElement.scrollWidth+'x'+document.documentElement.scrollHeight); [...document.querySelectorAll(${JSON.stringify(sel)})].forEach(e=>{const r=e.getBoundingClientRect(); if(!(r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1)) out.push(e.className+' '+[r.left,r.top,r.right,r.bottom].map(Math.round)); }); return out`);
    if (bad.length) console.log('  (not fitting: ' + bad.slice(0, 4).join(' | ') + ')');
    return bad.length === 0;
  };

  await send('Runtime.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }); await send('Page.enable'); await send('Log.enable');
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await size(1024, 768);

  /* ---------------- data ---------------- */
  await nav(BASE + '?unlock=1');
  const data = await evalJs(`return JSON.parse(JSON.stringify({train: SQ.rounds.train, picture: SQ.rounds.picture}))`);
  const words = (s) => s.trim().split(/\s+/).length;
  ok(data.train.length === 3 && data.picture.length === 3, 'three rounds of each game');
  ok(JSON.stringify(data.train.map((r) => r.cards.length)) === '[4,5,6]', 'train card counts are 4/5/6');
  ok(data.train.every((r) => r.id && r.title && r.story && r.cards.every((c) => c.emoji && c.text && words(c.text) <= 9)), 'train cards have emoji and text of 9 words or fewer');
  ok(data.picture.every((r) => {
    const sc = r.scene, slotIds = sc.slots.map((s) => s.id), stIds = sc.stickers.map((s) => s.id);
    return ['day', 'night', 'sea', 'space'].includes(sc.bg)
      && sc.slots.length >= 7 && sc.slots.length <= 9 && new Set(slotIds).size === slotIds.length && new Set(stIds).size === stIds.length
      && sc.solution.length >= 3 && sc.solution.length <= 4
      && sc.solution.every((s) => stIds.includes(s.sticker) && slotIds.includes(s.slot) && Number.isInteger(s.sentence) && s.sentence >= 0 && s.sentence < r.sentences.length)
      && new Set(sc.solution.map((s) => s.slot)).size === sc.solution.length && new Set(sc.solution.map((s) => s.sentence)).size === sc.solution.length
      && sc.stickers.length - sc.solution.length >= 2
      && r.sentences.length >= 3 && r.sentences.length <= 5 && r.sentences.every((s) => words(s) >= 7 && words(s) <= 14)
      && sc.anchors.length >= 1 && sc.slots.every((s) => s.x >= 0 && s.x <= 100 && s.y >= 0 && s.y <= 100);
  }), 'picture data: ids exist, sentence indexes in range, >= 2 decoys, 7-9 slots, sentence lengths');
  const ids = [...data.train, ...data.picture].map((r) => r.id);
  ok(new Set(ids).size === 6, 'six distinct round ids');

  /* ---------------- Story Train ---------------- */
  for (let i = 0; i < 3; i++) {
    const n = data.train[i].cards.length;
    const url = BASE + `?play=train:${i}&unlock=1`;
    await nav(url);
    ok(await evalJs(`!!document.querySelector('.tr-story') && document.querySelector('.tr-story').textContent.length>40`), `train ${i}: phase 1 shows the story`);
    await shot(`train-${i}-read.png`);
    await click('[data-act="jumble"]');
    await wait(`document.querySelectorAll('.tr-card').length===${n}`, 'cards');
    const trayOrder = await evalJs(`[...document.querySelectorAll('.tr-tray .tr-card')].map(c=>+c.dataset.card)`);
    ok(trayOrder.length === n && trayOrder.some((v, k) => v !== k), `train ${i}: jumbled order is not the right order`);
    ok(await evalJs(`document.querySelector('[data-act="go"]').disabled===true`), `train ${i}: Go disabled while carriages are empty`);
    ok(await evalJs(`document.querySelectorAll('.tr-slot').length===${n}`), `train ${i}: ${n} carriages`);
    ok(await fits('.tr-intro, .tr-train, .tr-tray, .tr-bar, .tr-card'), `train ${i}: fits 1024x768 without scrolling`);
    ok(await evalJs(`return [...document.querySelectorAll('.tr-card, .tr-slot')].every(e=>{const r=e.getBoundingClientRect();return r.width>=56&&r.height>=56})`), `train ${i}: tap targets are at least 56px`);
    const minFs = 16;
    ok(await evalJs(`return [...document.querySelectorAll('.tr-card-text')].every(e=>parseFloat(getComputedStyle(e).fontSize)>=${minFs}) && [...document.querySelectorAll('.tr-card')].every(c=>c.scrollHeight<=c.clientHeight+1)`), `train ${i}: card text is at least ${minFs}px and fits its card`);
    ok(await evalJs(`const w=document.querySelector('.tr-wrap'); return w.scrollHeight<=w.clientHeight && w.scrollWidth<=w.clientWidth`), `train ${i}: wrapper does not overflow its box`);

    if (i === 0) {
      // drop on empty space: card returns to the tray
      const from = await need('.tr-card[data-card="0"]');
      const empty = await emptyPoint('.tr-slot, .tr-tray');
      await drag(from, empty);
      ok(await evalJs(`document.querySelector('.tr-card[data-card="0"]').parentElement.classList.contains('tr-tray') && document.querySelector('.tr-card[data-card="0"]').style.transform===''`), 'train: a drop on empty space returns the card to the tray');
      // a plain tap is not a drag
      await click('.tr-card[data-card="0"]');
      ok(await evalJs(`document.querySelector('.tr-card[data-card="0"]').classList.contains('is-selected')`), 'train: a tap selects the card (.is-selected)');
      await click('.tr-card[data-card="0"]');
      // drag to carriage, swap with tray card, swap between carriages (mouse for variety)
      await dragSel('.tr-card[data-card="0"]', '.tr-slot[data-car="0"]', 'mouse');
      ok(await evalJs(`document.querySelector('.tr-slot[data-car="0"] .tr-card')?.dataset.card==='0'`), 'train: dragging a card onto a carriage places it');
      await dragSel('.tr-card[data-card="1"]', '.tr-slot[data-car="0"]');
      ok(await evalJs(`document.querySelector('.tr-slot[data-car="0"] .tr-card')?.dataset.card==='1' && document.querySelector('.tr-card[data-card="0"]').parentElement.classList.contains('tr-tray')`), 'train: dropping on an occupied carriage swaps (old card back to tray)');
      await dragSel('.tr-card[data-card="2"]', '.tr-slot[data-car="2"]');
      await dragSel('.tr-slot[data-car="0"] .tr-card', '.tr-slot[data-car="2"]');
      ok(await evalJs(`document.querySelector('.tr-slot[data-car="0"] .tr-card')?.dataset.card==='2' && document.querySelector('.tr-slot[data-car="2"] .tr-card')?.dataset.card==='1'`), 'train: swapping two carriages works');
      await dragSel('.tr-slot[data-car="0"] .tr-card', '.tr-tray');
      ok(await evalJs(`!document.querySelector('.tr-slot[data-car="0"] .tr-card') && document.querySelector('.tr-card[data-card="2"]').parentElement.classList.contains('tr-tray')`), 'train: a card can go back to the tray');
    }

    // perfect run with real drags (one pass is enough: swaps only ever move the occupant to the tray or a later carriage)
    for (let k = 0; k < n; k++) {
      await dragSel(`.tr-card[data-card="${k}"]`, `.tr-slot[data-car="${k}"]`);
      if (k === 2) await shot(`train-${i}-mid.png`);
    }
    ok(await evalJs(`document.querySelectorAll('.tr-slot .tr-card').length===${n} && [...document.querySelectorAll('.tr-slot')].every((s,k)=>s.querySelector('.tr-card').dataset.card==String(k))`), `train ${i}: all cards on the right carriages`);
    ok(await evalJs(`document.querySelector('[data-act="go"]').disabled===false`), `train ${i}: Go enabled once every carriage is full`);
    await shot(`train-${i}-full.png`);
    await click('[data-act="go"]');
    await sleep(500);
    ok(await evalJs(`document.querySelectorAll('.tr-card.is-right').length===${n}`), `train ${i}: carriages go .is-right on a correct check`);
    await sleep(600);
    await shot(`train-${i}-chuff.png`);
    ok((await result()) === 3, `train ${i}: perfect drag run earns 3 stars`);

    // tap-to-place with a deliberately bad first check
    await nav(url);
    await click('[data-act="jumble"]');
    await wait(`document.querySelectorAll('.tr-card').length===${n}`, 'cards');
    if (i === 0) {
      // the "Story" toggle: a panel that shares the screen (no overlay), free, closed by default, open until closed
      ok(await evalJs(`const b=document.querySelector('.round-top [data-act="story-toggle"]'); return !!b && b.getBoundingClientRect().height>=55.5 && document.querySelector('.tr-story-panel').hidden===true && !document.querySelector('.overlay')`), 'train: "Story" toggle is in the top bar, closed by default, no overlay');
      for (let n = 0; n < 3; n++) {
        await click('[data-act="story-toggle"]');
        ok(await evalJs(`const p=document.querySelector('.tr-story-panel'); return !p.hidden && p.querySelector('.sp-text').textContent===${JSON.stringify(data.train[i].story)} && !!p.querySelector('.read-btn') `), `train: story panel opens (open ${n + 1})`);
        ok(await evalJs(`const p=document.querySelector('.tr-story-panel').getBoundingClientRect(); return [...document.querySelectorAll('.tr-card, .tr-car, [data-act="go"]')].every(e=>{const r=e.getBoundingClientRect(); return r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1 && (r.right<=p.left+1||r.left>=p.right-1||r.bottom<=p.top+1||r.top>=p.bottom-1)})`), 'train: with the panel open every card and carriage is on screen and clear of the panel');
        await click('[data-act="story-toggle"]');
        ok(await evalJs(`document.querySelector('.tr-story-panel').hidden===true`), 'train: the toggle closes the story panel');
      }
    }
    const perm = [...Array(n).keys()]; [perm[0], perm[1]] = [perm[1], perm[0]]; // swap the first two: n-2 right, 2 wrong
    for (let k = 0; k < n; k++) {
      await click(`.tr-card[data-card="${perm[k]}"]`);
      await click(`.tr-slot[data-car="${k}"]`);
    }
    ok(await evalJs(`document.querySelector('[data-act="go"]').disabled===false`), `train ${i}: tap-to-place fills the carriages`);
    await click('[data-act="go"]');
    await sleep(300);
    ok(await evalJs(`/Some carriages are right/.test(document.querySelector('.nudge')?.textContent||'')`), `train ${i}: a bad check shows the nudge`);
    await sleep(900);
    ok(await evalJs(`document.querySelectorAll('.tr-slot .tr-card.is-right').length===${n - 2} && document.querySelectorAll('.tr-tray .tr-card').length===2`), `train ${i}: right cards lock, the others hop back to the tray`);
    ok(await evalJs(`document.querySelector('.round-progress').textContent.includes('${n - 2} of ${n} in place')`), `train ${i}: progress shows locked count`);
    await click('.tr-card[data-card="0"]'); await click('.tr-slot[data-car="0"]');
    await click('.tr-card[data-card="1"]'); await click('.tr-slot[data-car="1"]');
    await click('[data-act="go"]');
    const stars = await result();
    ok(stars === 2, `train ${i}: tap run with one bad check earns fewer stars and completes (got ${stars})`);
  }

  /* ---------------- Picture It! ---------------- */
  for (let i = 0; i < 3; i++) {
    const r = data.picture[i], sol = r.scene.solution, decoys = r.scene.stickers.filter((s) => !sol.some((x) => x.sticker === s.id));
    const url = BASE + `?play=picture:${i}&unlock=1`;
    await nav(url);
    await wait(`document.querySelectorAll('.pic-sticker').length===${r.scene.stickers.length}`, 'stickers');
    ok(await evalJs(`document.querySelectorAll('.pic-slot').length===${r.scene.slots.length} && document.querySelectorAll('.pic-anchor').length===${r.scene.anchors.length}`), `picture ${i}: slots and anchors drawn`);
    ok(await evalJs(`document.querySelector('[data-act="tada"]').disabled===true`), `picture ${i}: Ta-da disabled until a sticker is placed`);
    ok(await fits('.pic-left, .pic-scene, .pic-bar, .pic-tray, .pic-tada'), `picture ${i}: fits 1024x768 without scrolling`);
    ok(await evalJs(`return [...document.querySelectorAll('.pic-sticker')].every(e=>{const r=e.getBoundingClientRect();return r.width>=64&&r.height>=64}) && [...document.querySelectorAll('.pic-slot')].every(e=>{const r=e.getBoundingClientRect();return r.width>=64&&r.height>=64})`), `picture ${i}: stickers and spots are at least 64px`);
    ok(await evalJs(`const l=document.querySelector('.pic-layout'); const t=document.querySelector('.pic-tray').getBoundingClientRect(); return l.scrollHeight<=l.clientHeight && parseFloat(getComputedStyle(document.querySelector('.pic-sent')).fontSize)>=20 && document.querySelector('.pic-left .read-btn').getBoundingClientRect().height>=55.5 && [...document.querySelectorAll('.pic-tray .pic-sticker')].every(e=>{const r=e.getBoundingClientRect(); return r.left>=t.left&&r.right<=t.right})`), `picture ${i}: sentences 20px+, Read button 56px+, stickers inside the tray, no overflow`);
    ok(await evalJs(`return (()=>{const s=[...document.querySelectorAll('.pic-slot')].map(e=>e.getBoundingClientRect()); for(let a=0;a<s.length;a++)for(let b=a+1;b<s.length;b++){const w=Math.min(s[a].right,s[b].right)-Math.max(s[a].left,s[b].left),h=Math.min(s[a].bottom,s[b].bottom)-Math.max(s[a].top,s[b].top); if(w>8&&h>8) return false;} return true;})()`), `picture ${i}: spots do not overlap each other`);

    if (i === 0) {
      const first = sol[2];
      const empty = await emptyPoint('.pic-slot, .pic-tray');
      await drag(await need(`[data-sticker="${first.sticker}"]`), empty);
      ok(await evalJs(`document.querySelector('[data-sticker="${first.sticker}"]').parentElement.classList.contains('pic-tray') && document.querySelector('[data-sticker="${first.sticker}"]').style.transform===''`), 'picture: a drop on empty space returns the sticker to the tray');
      await click(`[data-sticker="${first.sticker}"]`);
      ok(await evalJs(`document.querySelector('[data-sticker="${first.sticker}"]').classList.contains('is-selected')`), 'picture: a tap selects the sticker (.is-selected)');
      await click(`[data-sticker="${first.sticker}"]`);
      await dragSel(`[data-sticker="${first.sticker}"]`, `[data-slot="${first.slot}"]`, 'mouse');
      ok(await evalJs(`document.querySelector('[data-slot="${first.slot}"] [data-sticker="${first.sticker}"]')!==null && document.querySelector('[data-act="tada"]').disabled===false`), 'picture: dragging a sticker onto a spot places it and enables Ta-da');
      const other = sol[0].sticker;
      await dragSel(`[data-sticker="${other}"]`, `[data-slot="${first.slot}"]`);
      ok(await evalJs(`document.querySelector('[data-slot="${first.slot}"] [data-sticker="${other}"]')!==null && document.querySelector('[data-sticker="${first.sticker}"]').parentElement.classList.contains('pic-tray')`), 'picture: dropping on an occupied spot swaps (old sticker back to tray)');
      await dragSel(`[data-sticker="${other}"]`, `[data-slot="${sol[0].slot}"]`);
      ok(await evalJs(`document.querySelector('[data-slot="${sol[0].slot}"] [data-sticker="${other}"]')!==null && !document.querySelector('[data-slot="${first.slot}"] .pic-sticker')`), 'picture: a sticker can move between spots');
      await dragSel(`[data-sticker="${other}"]`, '.pic-tray');
      ok(await evalJs(`document.querySelector('[data-sticker="${other}"]').parentElement.classList.contains('pic-tray')`), 'picture: a sticker can go back to the tray');
    }

    // perfect run with real touch drags
    for (let k = 0; k < sol.length; k++) {
      await dragSel(`[data-sticker="${sol[k].sticker}"]`, `[data-slot="${sol[k].slot}"]`);
      if (k === 1) await shot(`picture-${i}-mid.png`);
    }
    ok(await evalJs(`${JSON.stringify(sol)}.every(s=>document.querySelector('[data-slot="'+s.slot+'"] [data-sticker="'+s.sticker+'"]'))`), `picture ${i}: every needed sticker sits in its spot`);
    await shot(`picture-${i}-solved.png`);
    await click('[data-act="tada"]');
    await sleep(900);
    ok(await evalJs(`!!document.querySelector('.pic-scene.is-done') && document.querySelectorAll('.pic-sticker.is-right').length===${sol.length}`), `picture ${i}: correct scene celebrates and locks`);
    await shot(`picture-${i}-done.png`);
    ok((await result()) === 3, `picture ${i}: perfect drag run earns 3 stars`);

    // tap-to-place with a deliberately bad first check
    await nav(url);
    const tapPlace = async (st, sl) => { await click(`[data-sticker="${st}"]`); await click(`[data-slot="${sl}"]`); };
    if (i % 2 === 0) {
      // all needed right plus one decoy in the scene
      for (const s of sol) await tapPlace(s.sticker, s.slot);
      const spare = r.scene.slots.find((s) => !sol.some((x) => x.slot === s.id)).id;
      await tapPlace(decoys[0].id, spare);
      await click('[data-act="tada"]');
      await sleep(250);
      ok(await evalJs(`document.querySelector('.nudge')?.textContent.includes(${JSON.stringify('Hmm, is there a ' + decoys[0].label + ' in the story?')})`), `picture ${i}: a decoy gets the "is there a ${decoys[0].label}" nudge`);
      await sleep(900);
      ok(await evalJs(`document.querySelectorAll('.pic-sticker.is-right').length===${sol.length} && document.querySelector('[data-sticker="${decoys[0].id}"]').parentElement.classList.contains('pic-tray')`), `picture ${i}: right stickers lock, the decoy flies back`);
    } else {
      // two needed stickers swapped, the rest right: the first misplaced sentence is highlighted
      const sw = [sol[0].slot, sol[1].slot];
      await tapPlace(sol[0].sticker, sw[1]); await tapPlace(sol[1].sticker, sw[0]);
      for (const s of sol.slice(2)) await tapPlace(s.sticker, s.slot);
      await click('[data-act="tada"]');
      await sleep(250);
      ok(await evalJs(`document.querySelector('.nudge')?.textContent.includes('Read this bit again!') && document.querySelectorAll('.pic-sent.is-selected').length===1 && document.querySelector('.pic-sent.is-selected').dataset.sentence==='${sol[0].sentence}'`), `picture ${i}: a misplaced sticker highlights its sentence`);
      await sleep(900);
      ok(await evalJs(`document.querySelectorAll('.pic-sticker.is-right').length===${sol.length - 2}`), `picture ${i}: right stickers lock, the wrong ones fly back`);
      await tapPlace(sol[0].sticker, sol[0].slot); await tapPlace(sol[1].sticker, sol[1].slot);
    }
    ok(await evalJs(`document.querySelector('.round-progress').textContent.includes(' of ${sol.length} in place')`), `picture ${i}: progress chip is shown`);
    await click('[data-act="tada"]');
    const stars = await result();
    ok(stars === 2, `picture ${i}: tap run with one bad check earns fewer stars and completes (got ${stars})`);
  }

  /* ---------------- portrait ---------------- */
  await size(768, 1024);
  await nav(BASE + '?play=train:2&unlock=1');
  await click('[data-act="jumble"]');
  await wait(`document.querySelectorAll('.tr-card').length===6`, 'cards');
  ok(await fits('.tr-intro, .tr-train, .tr-tray, .tr-bar, .tr-card'), 'train: portrait 768x1024 fits without scrolling');
  ok(await evalJs(`const w=document.querySelector('.tr-wrap'); return w.scrollHeight<=w.clientHeight && w.scrollWidth<=w.clientWidth`), 'train: portrait wrapper does not overflow its box');
  for (let k = 0; k < 3; k++) await dragSel(`.tr-card[data-card="${k}"]`, `.tr-slot[data-car="${k}"]`);
  await shot('train-portrait.png');
  await nav(BASE + '?play=picture:2&unlock=1');
  ok(await fits('.pic-left, .pic-scene, .pic-bar, .pic-tray, .pic-tada'), 'picture: portrait 768x1024 fits without scrolling');
  ok(await evalJs(`const l=document.querySelector('.pic-layout'); return l.scrollHeight<=l.clientHeight && l.scrollWidth<=l.clientWidth`), 'picture: portrait layout does not overflow its box');
  for (const s of data.picture[2].scene.solution) await dragSel(`[data-sticker="${s.sticker}"]`, `[data-slot="${s.slot}"]`);
  await shot('picture-portrait.png');
  await nav(BASE + '?play=picture:1&unlock=1');
  for (const s of data.picture[1].scene.solution) await dragSel(`[data-sticker="${s.sticker}"]`, `[data-slot="${s.slot}"]`);
  await shot('picture-portrait-1.png');

  // a drag that starts while the card is still gliding home from the previous drop must not be reset by the old glide's timer, and a press
  // that never got its pointerup (a stalled page) must not leave the card dead (synthetic pointer events: no timing games with CDP input)
  await size(1024, 768);
  await nav(BASE + '?play=train:2&unlock=1');
  await click('[data-act="jumble"]');
  const glide = await evalJs(`return new Promise((resolve) => {
    const card = document.querySelector('.tr-card[data-card="0"]'), slot = document.querySelector('.tr-slot[data-car="0"]');
    const pt = (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    const fire = (type, p, id) => card.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id || 7, pointerType: 'touch', isPrimary: true, clientX: p.x, clientY: p.y, buttons: type === 'pointerup' ? 0 : 1 }));
    const a = pt(card), b = pt(slot);
    const d = { x: b.x + 50, y: b.y + 30 };   // dropped off-centre, so the card has somewhere to glide to
    fire('pointerdown', a); fire('pointermove', { x: a.x + 20, y: a.y + 20 }); fire('pointermove', d); fire('pointerup', d);       // dropped on carriage 1: the card glides in
    setTimeout(() => {                                                                                                          // 60ms later (the glide lasts about 300ms): grab it again
      const c = pt(card); fire('pointerdown', c); fire('pointermove', { x: c.x + 25, y: c.y + 25 });
      setTimeout(() => {
        const mid = { drag: card.classList.contains('is-dragging'), z: card.style.zIndex, t: card.style.transform };
        fire('pointermove', { x: c.x + 40, y: c.y + 40 });
        const moved = card.style.transform;
        // a press that is never released (no pointerup, no pointercancel), then a new press with another pointer id: the card must still respond
        fire('pointerdown', { x: c.x, y: c.y }, 8);
        fire('pointermove', { x: c.x + 30, y: c.y + 30 }, 8);
        setTimeout(() => resolve({ mid, moved, again: card.classList.contains('is-dragging'), t8: card.style.transform }), 100);
      }, 420);
    }, 60);
  })`);
  ok(glide.mid.drag && glide.mid.z === '1000' && /translate/.test(glide.mid.t), `drag started during the glide home is not reset by the old glide's timer (dragging ${glide.mid.drag}, z-index ${glide.mid.z}, transform ${glide.mid.t})`);
  ok(/translate\(/.test(glide.moved), 'the card keeps following the pointer after the old glide timer would have fired');
  ok(glide.again && /translate\(30px, 30px\)/.test(glide.t8), `a press that never got its pointerup does not leave the card dead: the next press starts a new drag from where it was pressed (${glide.t8})`);

  // leaving a round mid-game is clean
  await size(1024, 768);
  await nav(BASE + '?play=train:1&unlock=1');
  await click('[data-act="jumble"]');
  await click('[data-act="close"]');
  ok(await evalJs(`!!document.querySelector('.map-screen')`), 'closing a train round mid-game returns to the map');

  ok(problems.length === 0, 'zero console errors and failed requests' + (problems.length ? ': ' + problems.join(' | ') : ''));
  ws.close();
}

harness.run(main, () => failures);
