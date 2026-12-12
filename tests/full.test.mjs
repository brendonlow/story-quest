// Story Quest full playthrough test. Run: node story-quest/tests/full.test.mjs
// Starts from cleared storage with NO debug flags and plays all 15 stones on all 3 islands through the real UI only
// (touch drags, mouse taps), exactly as a child would. Starts its own static server and headless Chrome, kills only those.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(here, '..');
const shotDir = path.resolve(here, '../.shots');
import { startHarness } from './lib/harness.mjs';
const harness = await startHarness({ name: 'full', httpEnv: 'SQ_FULL_PORT', httpDefault: '8344', cdpEnv: 'SQ_FULL_CDP', cdpDefault: '9444', userData: '/tmp/chrome-sq-full' });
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
  const mouse = async (p) => {
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
    await sleep(300);
  };
  // Real tap on the first element matching selector whose trimmed text equals `exact` (any if omitted).
  const click = async (sel, exact) => {
    const ex = JSON.stringify(exact ?? null);
    const p = await evalJs(`const els=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>${ex}===null||e.textContent.trim()===${ex}); const e=els[0]; if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}`);
    if (!p) throw new Error('click target not found: ' + sel + ' ' + (exact ?? ''));
    await mouse(p);
  };
  const need = async (sel) => { const p = await evalJs(`const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}`); if (!p) throw new Error('not found: ' + sel); return p; };
  // Real finger drag with several intermediate moves.
  const drag = async (a, b) => {
    const steps = 9, at = (t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
    for (let s = 1; s <= steps; s++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(s / steps)] }); await sleep(16); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(420);
  };
  const dragSel = async (from, to) => drag(await need(from), await need(to));
  const clickTok = async (text) => {
    const p = await evalJs(`const e=[...document.querySelectorAll('.wh-tok')].find(e=>{const t=e.textContent.trim().replace(/[.,!?]+$/,''); return t===${JSON.stringify(text)} && !e.classList.contains('is-right')}); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}`);
    if (!p) throw new Error('token not found: ' + text);
    await mouse(p);
  };

  await send('Runtime.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }); await send('Page.enable'); await send('Log.enable');
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await size(1024, 768);

  /* ---------- clean start, no flags ---------- */
  await nav(BASE);
  await evalJs(`localStorage.clear()`);
  await nav(BASE);
  const R = await evalJs(`JSON.parse(JSON.stringify(SQ.rounds))`);
  ok(await evalJs(`location.search===''`), 'no debug flags in the URL');
  ok(await evalJs(`document.querySelectorAll('.island-card').length===3 && document.querySelectorAll('.island-card.is-locked').length===2`), 'fresh start: three islands, two locked');

  const GAME_SEL = { detective: '.dt', pages: '.pg', whoops: '.wh', train: '.tr-wrap', picture: '.pic-layout' };
  const ALL_GAME_SEL = Object.values(GAME_SEL).join(', ') + ', .read-btn, .story-panel, .story-toggle, .pic-slot, .tr-card, .pg-opt, .dt-row';
  // After leaving a round, nothing from that game is left behind (elements, overlays, nudges, speech).
  const assertClean = async (label, type) => {
    const left = await evalJs(`const out=[]; if(document.querySelector('.round-screen')) out.push('round screen'); if(document.querySelector('.nudge')) out.push('nudge'); if(document.querySelector('[data-overlay]')) out.push('overlay'); const g=document.querySelector(${JSON.stringify(ALL_GAME_SEL)}); if(g) out.push('element '+g.className); if(SQ.speech.speaking||SQ.speech.cur) out.push('SQ.speech'); if(window.speechSynthesis&&(speechSynthesis.speaking||speechSynthesis.pending)) out.push('speechSynthesis'); if(document.querySelector('.is-dragging')) out.push('dragging'); return out.join(', ')`);
    ok(left === '', `${label}: nothing left from ${type} after leaving (${left || 'clean'})`);
  };
  // Stone type order per island, read from the real map.
  const stoneTypes = () => evalJs(`[...document.querySelectorAll('.stone')].map(s=>s.dataset.type)`);
  const starsOverlay = () => evalJs(`document.querySelectorAll('[data-overlay="result"] .big-stars span:not(.is-empty)').length`);

  /* ---------- solvers (the same moves as the tap-games and drag-games tests) ---------- */
  const solvers = {
    async detective(i) {
      const r = R.detective[i];
      for (let qi = 0; qi < 3; qi++) {
        await click(`.dt-row[data-i="${r.questions[qi].answer[0]}"]`);
        await click('[data-act="dt-go"]');
        if (qi < 2) await click('[data-act="dt-go"]');
      }
    },
    async pages(i) {
      const r = R.pages[i];
      for (let pi = 0; pi < 4; pi++) {
        await click('.pg-opt', r.pages[pi].answer);
        await sleep(700);
        if (pi < 3) await click('[data-act="pg-next"]');
      }
    },
    async whoops(i) {
      const r = R.whoops[i];
      await click('[data-act="wh-got-it"]');
      for (const m of r.retell.filter((p) => typeof p !== 'string')) {
        await clickTok(m.wrong);
        await click('.wh-opt', m.right);
      }
    },
    async train(i) {
      const n = R.train[i].cards.length;
      await click('[data-act="jumble"]');
      await wait(`document.querySelectorAll('.tr-card').length===${n}`, 'train cards');
      for (let k = 0; k < n; k++) await dragSel(`.tr-card[data-card="${k}"]`, `.tr-slot[data-car="${k}"]`);
      await click('[data-act="go"]');
    },
    async picture(i) {
      const sol = R.picture[i].scene.solution;
      await wait(`document.querySelectorAll('.pic-sticker').length===${R.picture[i].scene.stickers.length}`, 'stickers');
      for (const s of sol) await dragSel(`[data-sticker="${s.sticker}"]`, `[data-slot="${s.slot}"]`);
      await click('[data-act="tada"]');
    }
  };

  // Start an abandoned round: read aloud, cause a nudge or overlay, then tap the cross. Nothing may be left behind.
  const abandon = {
    async detective(i) {
      await click('.read-btn');
      const r = R.detective[i], q = r.questions[0];
      const w = r.sentences.map((_, n) => n).find((n) => !q.answer.includes(n));
      await click(`.dt-row[data-i="${w}"]`); await click('[data-act="dt-go"]');
    },
    async pages(i) {
      await click('.read-btn');
      await click('.pg-opt', R.pages[i].pages[0].wrong[0]);
    },
    async whoops(i) {
      await click('.read-btn');
      await click('[data-act="wh-got-it"]');
      await click('[data-act="story-toggle"]');
      await click('.wh-story .read-btn');
    },
    async train(i) {
      await click('.read-btn');
      await click('[data-act="jumble"]');
      await click('[data-act="story-toggle"]');
      await click('.tr-story-panel .read-btn');
    },
    async picture(i) {
      await click('.read-btn');
      await wait(`document.querySelectorAll('.pic-sticker').length>0`, 'stickers');
      const sc = R.picture[i].scene, decoy = sc.stickers.find((s) => !sc.solution.some((x) => x.sticker === s.id));
      await dragSel(`[data-sticker="${decoy.id}"]`, `[data-slot="${sc.slots.find((s) => !sc.solution.some((x) => x.slot === s.id)).id}"]`);
      await click('[data-act="tada"]');
    }
  };

  const closeToMap = async () => { await click('[data-act="close"]'); await wait(`!!document.querySelector('.map-screen')`, 'map after leaving'); await sleep(300); };
  const goHome = async () => { await click('.map-head .round-btn'); await wait(`!!document.querySelector('.home')`, 'home'); await sleep(300); };
  const totalStars = () => evalJs(`Object.values(JSON.parse(localStorage.getItem('storyquest.v1')||'{"stars":{}}').stars).reduce((a,b)=>a+b,0)`);
  const abandoned = new Set();
  const TITLES = { detective: 'Story Detective', pages: 'Treasure Trail', whoops: 'Whoops! Robot', train: 'Story Train', picture: 'Picture It!' };

  /* ---------- play everything ---------- */
  const NAMES = ['Backyard Bay', 'Pirate Cove', 'Rocket Rock'];
  for (let isl = 0; isl < 3; isl++) {
    // Islands: only the unlocked one opens. Locked ones stay on home.
    await wait(`!!document.querySelector('.home')`, 'home before island ' + isl);
    ok(await evalJs(`document.querySelectorAll('.island-card.is-locked').length===${2 - isl}`), `island ${isl}: ${2 - isl} island(s) still locked on home`);
    if (isl < 2) {
      await click(`.island-card[data-island="${isl + 1}"]`);
      ok(await evalJs(`!document.querySelector('.map-screen') && !!document.querySelector('.nudge')`), `island ${isl + 1} will not open before the chest on ${NAMES[isl]} is opened`);
    }
    await click(`.island-card[data-island="${isl}"]`);
    await wait(`!!document.querySelector('.map-screen')`, 'map ' + isl); await sleep(500);
    const types = await stoneTypes();
    ok(types.length === 5 && new Set(types).size === 5, `island ${isl}: five different mini-games (${types.join(', ')})`);

    for (let k = 0; k < 5; k++) {
      const type = types[k];
      if (k === 0) ok(await evalJs(`document.querySelectorAll('.stone.is-next').length===1 && document.querySelector('.stone.is-next').dataset.stone==='0' && document.querySelectorAll('.stone.is-locked').length===4`), `island ${isl}: a fresh map has stone 1 next and the other four locked`);
      if (k === 0 && isl === 0) await shot('int-map-fresh.png');
      if (k === 0) await click('.stone.is-next'); // later stones were opened by "Next stone" on the result overlay
      await wait(`!!document.querySelector('.round-screen[data-type="${type}"]')`, `${type} round`);
      await sleep(400);
      ok(await evalJs(`document.querySelector('.round-title').textContent.startsWith(${JSON.stringify(TITLES[type] + ': ')}) && document.querySelector('.round-screen').dataset.stone==='${k}'`), `island ${isl} stone ${k + 1}: ${type} round is open`);

      if (isl === 0 && !abandoned.has(type)) {
        abandoned.add(type);
        await abandon[type](isl);
        ok(await evalJs(`!!document.querySelector('.nudge') || !!document.querySelector('[data-overlay]') || SQ.speech.speaking`), `${type}: something (nudge, overlay or speech) is showing before leaving`);
        await closeToMap();
        await assertClean(`island ${isl} ${type} abandoned`, type);
        ok(await evalJs(`document.querySelectorAll('.stone.is-next').length===1 && document.querySelector('.stone.is-next').dataset.stone==='${k}' && document.querySelectorAll('.stone.is-locked').length===${4 - k} && document.querySelectorAll('.stone.is-done').length===${k}`), `${type}: leaving early saved nothing, stone ${k + 1} is still next and the later ones locked`);
        ok((await totalStars()) === 3 * k, `${type}: stars unchanged by leaving early`);
        await click('.stone.is-next');
        await wait(`!!document.querySelector('.round-screen[data-type="${type}"]')`, `${type} round again`);
        await sleep(400);
      }

      await solvers[type](isl);
      await wait(`!!document.querySelector('[data-overlay="result"]')`, `result for ${type} on island ${isl}`, 15000);
      await sleep(300);
      const s = await starsOverlay();
      ok((await totalStars()) === 15 * isl + 3 * (k + 1), `island ${isl} stone ${k + 1}: stars saved (${15 * isl + 3 * (k + 1)})`);
      ok(s === 3, `island ${isl} stone ${k + 1} (${type}): result overlay shows 3 stars (got ${s})`);
      const lbl = await evalJs(`document.querySelector('[data-act="next-stone"]').textContent.trim()`);
      ok(k < 4 ? lbl.startsWith('Next stone') : lbl === 'To the treasure! 🎁', `island ${isl} stone ${k + 1}: result button reads "${lbl}"`);
      if (k === 4 && isl === 0) { await sleep(1300); await shot('int-result-last-stone.png'); }

      await click('[data-act="next-stone"]');
      if (k < 4) {
        const nt = types[k + 1];
        await wait(`!!document.querySelector('.round-screen[data-type="${nt}"]')`, `next round ${nt}`);
        ok(await evalJs(`document.querySelectorAll('.round-screen').length===1 && !document.querySelector('[data-overlay]') && !document.querySelector('.nudge') && document.querySelector('.round-screen').dataset.stone==='${k + 1}'`), `island ${isl}: "Next stone" opens stone ${k + 2} with a clean screen`);
        ok(await evalJs(`${JSON.stringify(Object.entries(GAME_SEL).filter(([t]) => t !== nt).map(([, sel]) => sel))}.every(sel=>!document.querySelector(sel))`), `island ${isl}: no ${type} elements remain in the ${nt} round`);
        ok(await evalJs(`!SQ.speech.speaking`), `island ${isl}: no speech carried over from ${type}`);
      } else {
        await wait(`!!document.querySelector('.map-screen')`, 'map after the last stone');
        await assertClean(`island ${isl} last stone ${type}`, type);
      }
    }

    // All five done: chest. The next island must still be locked until it is opened.
    ok(await evalJs(`!!document.querySelector('.chest.is-ready') && document.querySelectorAll('.stone.is-done').length===5`), `island ${isl}: five stones done, the chest is ready`);
    ok(await evalJs(`document.querySelector('.map-head .chip').textContent.includes('15 / 15')`), `island ${isl}: map shows 15 / 15`);
    ok((await totalStars()) === 15 * (isl + 1), `island ${isl}: ${15 * (isl + 1)} stars saved so far`);
    if (isl < 2) {
      await goHome();
      ok(await evalJs(`document.querySelector('.island-card[data-island="${isl + 1}"]').dataset.locked==='1'`), `island ${isl + 1} is still locked before the ${NAMES[isl]} chest is opened`);
      await click(`.island-card[data-island="${isl}"]`);
      await wait(`!!document.querySelector('.map-screen')`, 'map again'); await sleep(500);
    }
    await click('.chest');
    await wait(`!!document.querySelector('[data-overlay="chest"]')`, 'chest overlay');
    await sleep(800);
    ok(await evalJs(`JSON.parse(localStorage.getItem('storyquest.v1')).chests[${isl}]===true`), `island ${isl}: chest opened and saved`);
    if (isl === 2) {
      await shot('int-chest-last.png');
      await click('[data-act="home"]');
    } else {
      ok(await evalJs(`JSON.parse(localStorage.getItem('storyquest.v1')).chests[${isl + 1}]!==true`), `island ${isl + 1}: its own chest is not opened`);
      // reload keeps everything; the next island is now unlocked
      await nav(BASE);
      ok(await evalJs(`document.querySelectorAll('.island-card.is-locked').length===${2 - isl - 1} && document.querySelector('.home-total').textContent.includes('${15 * (isl + 1)} / 45')`), `after a reload: ${15 * (isl + 1)} stars, island ${isl + 1} is unlocked`);
    }
  }

  /* ---------- the end ---------- */
  await wait(`!!document.querySelector('.home')`, 'home at the end');
  await sleep(500);
  ok(await evalJs(`document.querySelector('.home-total').textContent.includes('45 / 45')`), 'home shows 45 / 45 stars');
  ok((await totalStars()) === 45, 'final total is 45 stars in storage');
  ok(await evalJs(`document.querySelectorAll('.island-card.is-locked').length===0 && document.querySelectorAll('.ic-sticker').length===3`), 'all islands open, three stickers won');
  await shot('int-home-complete.png');

  await nav(BASE);
  ok(await evalJs(`document.querySelector('.home-total').textContent.includes('45 / 45') && [...document.querySelectorAll('.island-card')].every(c=>c.textContent.includes('15 / 15')) && document.querySelectorAll('.ic-sticker').length===3`), 'a reload keeps 45 stars, 15 / 15 on every island and all three stickers');
  const st = await evalJs(`JSON.parse(localStorage.getItem('storyquest.v1'))`);
  ok(Object.keys(st.stars).length === 15 && Object.values(st.stars).every((v) => v === 3) && [0, 1, 2].every((n) => st.chests[n] === true), 'storage: 15 rounds at 3 stars, 3 chests open');
  await click('.island-card[data-island="2"]');
  await wait(`!!document.querySelector('.map-screen')`, 'final map'); await sleep(500);
  ok(await evalJs(`document.querySelectorAll('.stone.is-done').length===5 && document.querySelectorAll('.stone-stars').length===5 && !!document.querySelector('.chest.is-open')`), 'a reload keeps the completed island map (stones done, chest open)');
  ok(await evalJs(`document.documentElement.scrollHeight<=innerHeight && document.documentElement.scrollWidth<=innerWidth`), 'no page scrolling on the final map');

  ok(problems.length === 0, 'zero console errors and failed requests' + (problems.length ? ': ' + problems.join(' | ') : ''));
  ws.close();
}

harness.run(main, () => failures);
