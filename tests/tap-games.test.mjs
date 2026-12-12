// Story Quest tap games test (Story Detective, Treasure Trail, Whoops!). Run: node story-quest/tests/tap-games.test.mjs
// Starts its own static server and headless Chrome (CDP) on reserved ports, and kills only those.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(here, '..');
const shotDir = path.resolve(here, '../.shots');
import { startHarness } from './lib/harness.mjs';
const harness = await startHarness({ name: 'tap', httpEnv: 'SQ_TAP_PORT', httpDefault: '8341', cdpEnv: 'SQ_TAP_CDP', cdpDefault: '9441', userData: '/tmp/chrome-sq-tap' });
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
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'log' && d.params.args[0]?.value === 'OUT') console.log('  ' + d.params.args.map((a) => a.value).join(' '));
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
  const wait = async (expr, label, ms = 8000) => {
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
  const mouse = async (rect) => {
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    await sleep(140);
  };
  // Real mouse click at the centre of the first element matching selector whose trimmed text equals `exact` (any if omitted).
  const click = async (sel, exact) => {
    const ex = JSON.stringify(exact ?? null);
    const rect = await evalJs(`const els=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>${ex}===null||e.textContent.trim()===${ex}); const e=els[0]; if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}`);
    if (!rect) throw new Error('click target not found: ' + sel + ' ' + (exact ?? ''));
    await mouse(rect);
  };
  // Everything in the game sits inside the viewport, with no page or body scrolling.
  const fits = (label) => evalJs(`
    const body=document.querySelector('.round-body'); if(!body) return false;
    const bad=[...body.querySelectorAll('*')].filter(e=>{const r=e.getBoundingClientRect(); if(!r.width||!r.height) return false; if(e.closest('.nudge')) return false; return r.left<-1||r.right>innerWidth+1||r.top<-1||r.bottom>innerHeight+1});
    const noScroll = body.scrollHeight<=body.clientHeight+2 && body.scrollWidth<=body.clientWidth+2 && document.documentElement.scrollWidth<=innerWidth;
    if(bad.length) console.log('OUT', bad.slice(0,3).map(e=>e.className+' '+JSON.stringify(e.getBoundingClientRect())).join(' | '), 'scroll', body.scrollHeight, body.clientHeight);
    return noScroll && bad.length===0`).then((v) => ok(v, 'fits viewport: ' + label));
  const tapHeights = (sel, label) => evalJs(`return [...document.querySelectorAll(${JSON.stringify(sel)})].every(e=>e.getBoundingClientRect().height>=55.5)`).then((v) => ok(v, 'tap targets >= 56px: ' + label));
  const stars = () => evalJs(`document.querySelectorAll('[data-overlay="result"] .big-stars span:not(.is-empty)').length`);
  const waitResult = async (label) => { await wait(`!!document.querySelector('[data-overlay="result"]')`, 'result ' + label, 9000); await sleep(200); };

  await send('Runtime.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }); await send('Page.enable'); await send('Log.enable');
  await size(1024, 768);
  await nav(BASE + '?unlock=1');
  const R = await evalJs(`JSON.parse(JSON.stringify(SQ.rounds))`);

  /* ---------- data checks ---------- */
  for (const t of ['detective', 'pages', 'whoops']) ok(R[t].length === 3, `${t} has 3 rounds`);
  const allTitles = [...R.detective, ...R.pages, ...R.whoops].map((r) => r.title);
  ok(new Set(allTitles).size === 9, '9 distinct round titles');
  for (const r of R.detective) {
    ok(r.sentences.length >= 5 && r.sentences.length <= 7, `${r.id}: 5-7 sentences`);
    ok(r.questions.length === 3, `${r.id}: 3 questions`);
    ok(r.questions.every((q) => q.answer.length >= 1 && q.answer.every((a) => Number.isInteger(a) && a >= 0 && a < r.sentences.length) && q.explain && q.hint), `${r.id}: answers in range, explain + hint present`);
    ok(!!r.solved, `${r.id}: has solved line`);
  }
  for (const r of R.whoops) {
    const mix = r.retell.filter((p) => typeof p !== 'string');
    ok(mix.length === 3 && mix.every((m) => m.wrong && m.right && m.others.length === 2 && !m.others.includes(m.right) && !m.others.includes(m.wrong)), `${r.id}: exactly 3 well-formed mix-ups`);
    const rebuilt = r.retell.map((p) => (typeof p === 'string' ? p : p.right)).join('');
    ok(rebuilt === r.story, `${r.id}: retell with fixes equals the real story`);
  }
  for (const r of R.pages) {
    ok(r.pages.length === 4, `${r.id}: 4 pages`);
    ok(r.pages.some((p) => p.qType === 'WHY') && r.pages.some((p) => p.qType === 'WHAT NEXT'), `${r.id}: has WHY and WHAT NEXT`);
    ok(r.pages.every((p) => p.wrong.length === 2 && !p.wrong.includes(p.answer)), `${r.id}: 2 wrong options each`);
  }

  const url = (t, i) => `${BASE}?play=${t}:${i}&unlock=1`;

  /* ---------- detective ---------- */
  async function playDetective(i, mode) {
    const r = R.detective[i];
    await nav(url('detective', i));
    ok(await evalJs(`document.querySelectorAll('.dt-row').length===${r.sentences.length}`), `detective ${i} ${mode}: one row per sentence`);
    if (mode === 'perfect') {
      ok(await evalJs(`document.querySelector('[data-act="dt-go"]').disabled===true`), 'detective: button disabled until a sentence is selected');
      await click('.read-btn'); await click('.read-btn');
    }
    for (let qi = 0; qi < 3; qi++) {
      const q = r.questions[qi];
      if (mode === 'misses' && qi === 0) {
        const wrongs = r.sentences.map((_, n) => n).filter((n) => !q.answer.includes(n)).slice(0, 3);
        for (let k = 0; k < wrongs.length; k++) {
          await click(`.dt-row[data-i="${wrongs[k]}"]`);
          ok(await evalJs(`document.querySelector('.dt-row[data-i="${wrongs[k]}"]').classList.contains('is-selected') && !document.querySelector('[data-act="dt-go"]').disabled`), 'detective: tap selects and enables button');
          await click('[data-act="dt-go"]');
          if (k === 0) ok(await evalJs(`!!document.querySelector('.nudge') && document.querySelector('.dt-hint').hidden`), 'detective: first miss nudges, no hint yet');
          if (k === 1) ok(await evalJs(`!document.querySelector('.dt-hint').hidden`), 'detective: hint from the 2nd miss');
          if (k === 2) {
            ok(await evalJs(`document.querySelectorAll('.dt-row.is-tried').length===3`), 'detective: tried sentences dimmed from the 3rd miss');
            await sleep(300);
            await shot(`detective-${i}-hint.png`); await fits(`detective ${i} with hint (landscape)`);
          }
        }
        ok(await evalJs(`document.querySelector('[data-act="dt-go"]').disabled===true`), 'detective: miss deselects');
      }
      await click(`.dt-row[data-i="${q.answer[0]}"]`);
      await click('[data-act="dt-go"]');
      ok(await evalJs(`document.querySelector('.dt-row[data-i="${q.answer[0]}"]').classList.contains('is-right') && !document.querySelector('.dt-explain').hidden`), `detective ${i} q${qi}: right clue goes green with explanation`);
      ok(await evalJs(`document.querySelector('.round-progress').textContent.includes('${qi + 1} of 3 clues')`), 'detective: progress advances');
      if (mode === 'perfect' && qi === 1) { await sleep(500); await shot(`detective-${i}.png`); await fits(`detective ${i} mid-play (landscape)`); await tapHeights('.dt-row, [data-act="dt-go"], .read-btn', `detective ${i}`); }
      if (qi < 2) await click('[data-act="dt-go"]');
    }
    ok(await evalJs(`document.querySelector('.dt-solved').textContent.includes('Case closed')`), `detective ${i}: Case closed moment`);
    await waitResult(`detective ${i}`);
    const s = await stars();
    if (mode === 'perfect') ok(s === 3, `detective ${i} perfect: 3 stars (got ${s})`);
    else ok(s > 0 && s < 3, `detective ${i} with misses: fewer stars (got ${s})`);
  }

  /* ---------- pages ---------- */
  async function playPages(i, mode) {
    const r = R.pages[i];
    await nav(url('pages', i));
    ok(await evalJs(`document.querySelectorAll('.pg-stone').length===4 && !!document.querySelector('.pg-chest') && !!document.querySelector('.pg-boat')`), `pages ${i}: trail has 4 stones, chest, boat`);
    for (let pi = 0; pi < 4; pi++) {
      const p = r.pages[pi];
      ok(await evalJs(`document.querySelector('.pg-badge').textContent==='${p.qType} question' && document.querySelector('.pg-pagelabel').textContent==='Page ${pi + 1} of 4' && document.querySelectorAll('.pg-opt').length===3`), `pages ${i} p${pi}: badge, label and 3 options`);
      if (mode === 'perfect' && pi === 1) { await sleep(400); await shot(`pages-${i}.png`); await fits(`pages ${i} mid-play (landscape)`); await tapHeights('.pg-opt, .read-btn', `pages ${i}`); }
      if (mode === 'misses' && pi < 2) {
        await click('.pg-opt', p.wrong[0]);
        ok(await evalJs(`!!document.querySelector('.nudge')`), 'pages: wrong option nudges');
        await sleep(600);
        ok(await evalJs(`[...document.querySelectorAll('.pg-opt')].some(b=>b.textContent.trim()===${JSON.stringify(p.wrong[0])} && b.disabled)`), 'pages: wrong option dims and disables');
      }
      await click('.pg-opt', p.answer);
      ok(await evalJs(`[...document.querySelectorAll('.pg-opt')].some(b=>b.classList.contains('is-right') && b.textContent.trim()===${JSON.stringify(p.answer)}) && !document.querySelector('.pg-explain').hidden && !document.querySelector('.pg-next').hidden`), `pages ${i} p${pi}: right answer, explanation, next button`);
      ok(await evalJs(`document.querySelector('.round-progress').textContent.includes('${pi + 1} of 4 pages')`), 'pages: progress advances');
      await sleep(700);
      if (pi === 0 && mode === 'perfect') { await shot(`pages-${i}-right.png`); await fits(`pages ${i} after right answer (landscape)`); }
      if (pi === 3) {
        ok(await evalJs(`!!document.querySelector('.pg-chest .pg-boat')`), `pages ${i}: boat reaches the chest`);
        if (mode === 'perfect') await click('[data-act="pg-next"]');
      } else {
        ok(await evalJs(`!!document.querySelectorAll('.pg-stone')[${pi + 1}].querySelector('.pg-boat')`), 'pages: boat hopped to the next stone');
        await click('[data-act="pg-next"]');
      }
    }
    await waitResult(`pages ${i}`);
    const s = await stars();
    if (mode === 'perfect') ok(s === 3, `pages ${i} perfect: 3 stars (got ${s})`);
    else ok(s > 0 && s < 3, `pages ${i} with misses: fewer stars (got ${s})`);
  }

  /* ---------- whoops ---------- */
  const clickTok = async (text) => {
    // token text may carry glued punctuation after a mix-up
    const rect = await evalJs(`const e=[...document.querySelectorAll('.wh-tok')].find(e=>{const t=e.textContent.trim().replace(/[.,!?]+$/,''); return t===${JSON.stringify(text)} && !e.classList.contains('is-right')}); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}`);
    if (!rect) throw new Error('token not found: ' + text);
    await mouse(rect);
  };
  async function playWhoops(i, mode) {
    const r = R.whoops[i];
    const mix = r.retell.filter((p) => typeof p !== 'string');
    await nav(url('whoops', i));
    ok(await evalJs(`!!document.querySelector('[data-act="wh-got-it"]') && document.querySelector('.wh-readtext').textContent===${JSON.stringify(r.story)}`), `whoops ${i}: phase 1 shows the real story`);
    if (mode === 'perfect') { await shot(`whoops-${i}-read.png`); await fits(`whoops ${i} read phase (landscape)`); }
    await click('[data-act="wh-got-it"]');
    ok(await evalJs(`document.querySelector('.wh-say').textContent.includes('I remember EVERYTHING')`), 'whoops: Bolt opens with his line');
    ok(await evalJs(`!document.querySelector('.wh-tok.is-selected, .wh-tok.is-right') && document.querySelectorAll('.wh-tok').length>=20`), 'whoops: every word is a token, none marked');
    if (mode === 'perfect') {
      // the "Real story" toggle: unlimited, free, closed by default, shares the screen, stays open until closed
      ok(await evalJs(`const b=document.querySelector('.round-top [data-act="story-toggle"]'); return !!b && b.getBoundingClientRect().height>=55.5 && document.querySelector('.wh-story').hidden===true && !document.querySelector('[data-overlay], .wh-peek')`), 'whoops: "Real story" toggle is in the top bar, closed by default, no overlay');
      for (let n = 0; n < 3; n++) {
        await click('[data-act="story-toggle"]');
        ok(await evalJs(`const p=document.querySelector('.wh-story'); return !p.hidden && p.querySelector('.sp-text').textContent===${JSON.stringify(r.story)} && !!document.querySelector('.wh-retell') && document.querySelector('.round-progress').textContent.includes('of 3')`), `whoops: real story panel opens beside the retell (open ${n + 1})`);
        if (n === 0) {
          await click('.wh-story .read-btn'); await click('.wh-story .read-btn'); // read it to me works inside the panel
          await sleep(150);
          ok(await evalJs(`!document.querySelector('.wh-story').hidden`), 'whoops: the panel stays open after Read it to me');
        }
        if (n < 2) { await click('[data-act="story-toggle"]'); ok(await evalJs(`document.querySelector('.wh-story').hidden===true`), 'whoops: the toggle closes the panel'); }
      }
      // leave it open for the rest of the round: the chooser must still show beside it
    }
    for (let k = 0; k < mix.length; k++) {
      const m = mix[k];
      if (mode === 'misses' && k === 0) {
        const first = await evalJs(`document.querySelector('.wh-tok').textContent.trim()`);
        await click('.wh-tok', first);
        ok(await evalJs(`!!document.querySelector('.nudge')`), 'whoops: tapping a matching word nudges');
        await sleep(200);
      }
      await clickTok(m.wrong);
      ok(await evalJs(`!!document.querySelector('.wh-tok.is-selected') && !document.querySelector('.wh-chooser').hidden && document.querySelectorAll('.wh-opt').length===3`), `whoops ${i} m${k}: mix-up selects and chooser shows 3 options`);
      if (mode === 'perfect' && k === 1) { await sleep(400); await shot(`whoops-${i}.png`); await fits(`whoops ${i} chooser open (landscape)`); await tapHeights('.wh-opt, .read-btn', `whoops ${i}`); }
      if (mode === 'misses' && k < 2) { await click('.wh-opt', m.others[0]); await sleep(500); }
      await click('.wh-opt', m.right);
      ok(await evalJs(`document.querySelectorAll('.wh-tok.is-right').length===${k + 1} && document.querySelectorAll('.wh-tok.is-right s').length===${k + 1}`), `whoops ${i} m${k}: struck-through wrong word plus right word`);
      ok(await evalJs(`document.querySelector('.round-progress').textContent.includes('${k + 1} of 3 mix-ups fixed')`), 'whoops: progress advances');
    }
    ok(await evalJs(`document.querySelector('.wh-say').textContent.includes('Now I remember')`), 'whoops: Bolt thanks you');
    await waitResult(`whoops ${i}`);
    const s = await stars();
    if (mode === 'perfect') ok(s === 3, `whoops ${i} perfect: 3 stars (got ${s})`);
    else ok(s > 0 && s < 3, `whoops ${i} with misses: fewer stars (got ${s})`);
  }

  for (let i = 0; i < 3; i++) { await playDetective(i, 'perfect'); await playDetective(i, 'misses'); }
  for (let i = 0; i < 3; i++) { await playPages(i, 'perfect'); await playPages(i, 'misses'); }
  for (let i = 0; i < 3; i++) { await playWhoops(i, 'perfect'); await playWhoops(i, 'misses'); }

  /* ---------- portrait: every round, worst-case state, with screenshots ---------- */
  await size(768, 1024);
  for (let i = 0; i < 3; i++) {
    await nav(url('detective', i));
    const q = R.detective[i].questions[0];
    const wrongs = R.detective[i].sentences.map((_, n) => n).filter((n) => !q.answer.includes(n)).slice(0, 2);
    for (const w of wrongs) { await click(`.dt-row[data-i="${w}"]`); await click('[data-act="dt-go"]'); }
    await sleep(500);
    await shot(`detective-${i}-portrait.png`); await fits(`detective ${i} with hint (portrait)`);
    await click(`.dt-row[data-i="${q.answer[0]}"]`); await click('[data-act="dt-go"]'); await sleep(500);
    await fits(`detective ${i} right answer (portrait)`);
  }
  for (let i = 0; i < 3; i++) {
    await nav(url('pages', i));
    const p = R.pages[i].pages[1];
    await click('.pg-opt', R.pages[i].pages[0].answer); await click('[data-act="pg-next"]'); await sleep(300);
    await click('.pg-opt', p.answer); await sleep(900);
    await shot(`pages-${i}-portrait.png`); await fits(`pages ${i} right answer (portrait)`);
  }
  for (let i = 0; i < 3; i++) {
    await nav(url('whoops', i));
    await fits(`whoops ${i} read phase (portrait)`);
    await click('[data-act="wh-got-it"]');
    await clickTok(R.whoops[i].retell.find((p) => typeof p !== 'string').wrong); await sleep(500);
    await shot(`whoops-${i}-portrait.png`); await fits(`whoops ${i} chooser open (portrait)`);
  }

  /* ---------- detective: up to 7 sentence rows fit with no scrolling or clipping ---------- */
  for (const [w, h] of [[1024, 768], [768, 1024]]) {
    await size(w, h);
    for (const n of [5, 7]) {
      await nav(BASE + '?unlock=1');
      await evalJs(`const r=JSON.parse(JSON.stringify(SQ.rounds.detective[0])); const more=['The sky turned a pale shade of orange as the sun went down.','Everybody was happy and full of lunch at the very end.']; r.sentences=r.sentences.concat(more).slice(0,${n}); SQ.rounds.detective[0]=r; SQ.debug.start('detective',0); return 1`);
      await sleep(500);
      const m = await evalJs(`const s=document.querySelector('.dt-list'), sb=s.getBoundingClientRect(); const rs=[...document.querySelectorAll('.dt-row')]; return rs.length===${n} && s.scrollHeight<=s.clientHeight+1 && rs.every(r=>{const b=r.getBoundingClientRect(); return b.height>=55.5 && b.top>=sb.top && b.bottom<=sb.bottom+1 && r.scrollHeight<=r.clientHeight+1})`);
      ok(m, `detective with ${n} rows: all rows at least 56px, unclipped, no scrolling at ${w}x${h}`);
    }
  }

  ok(problems.length === 0, 'zero console errors and failed requests' + (problems.length ? ': ' + problems.join(' | ') : ''));
  ws.close();
}

harness.run(main, () => failures);
