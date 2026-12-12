// Story Quest OC Trainer test. Run: node story-quest/tests/oc.test.mjs
// Validates the practice-set data, then plays both sets with real mouse clicks: Practice (perfect, and with deliberate first misses),
// Mini test (a known mix of right, wrong, changed and unanswered items), missing-sentence gaps (place, change, clear, swap), dots, leave and
// finish dialogs, results (skill report adds up), review, saved best scores (kept after reload, cleared by Start again) and the Mini test timer.
// Starts its own static server and headless Chrome (CDP), kills only those.
// Ports: SQ_OC_PORT (8345) / SQ_OC_CDP (9445). Screenshots: SQ_OC_SHOTS (default ../.shots), named oc-<state>-<W>x<H>.png.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(here, '..');
const shotDir = process.env.SQ_OC_SHOTS ? path.resolve(process.env.SQ_OC_SHOTS) : path.resolve(here, '../.shots');
import { startHarness } from './lib/harness.mjs';
const harness = await startHarness({ name: 'oc', httpEnv: 'SQ_OC_PORT', httpDefault: '8345', cdpEnv: 'SQ_OC_CDP', cdpDefault: '9445', userData: '/tmp/chrome-sq-oc' });
const { HTTP_PORT, CDP_PORT } = harness;
const BASE = `http://127.0.0.1:${HTTP_PORT}/`;
mkdirSync(shotDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); globalThis.__sqLast = msg.slice(0, 100); if (!cond) failures++; };
const NOANIM = `(() => { const s = document.createElement('style'); s.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}'; document.head.appendChild(s); return 1; })()`;
// records every sound the app asks for, so the test can check what is (and is not) played
const SOUNDS = `(() => { window.__snd = []; const o = SQ.audio.play; SQ.audio.play = (n) => { window.__snd.push(n); return o.call(SQ.audio, n); }; return 1; })()`;

async function main() {
  let ver;
  for (let i = 0; i < 60; i++) { try { ver = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`, { signal: AbortSignal.timeout(5000) })).json(); break; } catch { await sleep(500); } }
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
    if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' in ' + expr.slice(0, 160));
    return r.result.value;
  };
  const wait = async (expr, label, ms = 8000) => {
    globalThis.__sqState = 'waiting for ' + label;
    const t = Date.now();
    while (Date.now() - t < ms) { if (await evalJs(expr)) return true; await sleep(60); }
    throw new Error('timeout waiting for ' + label);
  };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(shotDir, name), Buffer.from(r.data, 'base64')); };
  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  const nav = async (url) => {
    await send('Page.navigate', { url }); await sleep(250);
    await wait(`document.readyState==='complete' && !!document.querySelector('.screen')`, 'load ' + url);
    await evalJs(NOANIM); await evalJs(SOUNDS); await sleep(150);
  };
  // A real mouse click at the centre of the first element matching selector (scrolled into view inside its own scroller first).
  const click = async (sel, text) => {
    const rect = await evalJs(`const els=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>!${JSON.stringify(text || '')}||e.textContent.includes(${JSON.stringify(text || '')})); const e=els[0]; if(!e) return null; e.scrollIntoView({block:'nearest'}); const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}`);
    if (!rect) throw new Error('click target not found: ' + sel + ' ' + (text || ''));
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    await sleep(70);
  };
  const q = (sel) => evalJs(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
  const txt = (sel) => evalJs(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ''`);
  const store = () => evalJs(`return JSON.parse(localStorage.getItem('storyquest.v1') || 'null')`);

  await send('Runtime.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }); await send('Page.enable');
  await size(1024, 650);
  await nav(BASE);
  await evalJs(`localStorage.clear()`);
  await nav(BASE);

  /* ================================================================ data */
  const setCount = await evalJs(`SQ.oc.sets.length`);
  ok(setCount === 2, `SQ.oc.sets has 2 sets (got ${setCount})`);
  const SKILL5 = ['detail', 'inference', 'vocab', 'language', 'purpose'];
  for (let s = 0; s < setCount; s++) {
    const bad = await evalJs(`
      const set = SQ.oc.sets[${s}], out = [], L = ['A','B','C','D','E','F'];
      const str = (v, w) => { if (typeof v !== 'string' || !v.trim()) out.push(w + ' is not a non-empty string'); };
      str(set.id, 'id'); str(set.title, 'title'); str(set.emoji, 'emoji');
      if (!Array.isArray(set.parts) || set.parts.length !== 4) { out.push('needs 4 parts'); return out; }
      const [f, p, g, m] = set.parts;
      const mc = (part, kind, n) => {
        if (part.type !== 'mc' || part.kind !== kind) out.push(kind + ': wrong type/kind');
        str(part.title, kind + ' title'); str(part.intro, kind + ' intro');
        if (!Array.isArray(part.questions) || part.questions.length !== n) { out.push(kind + ': needs ' + n + ' questions'); return; }
        part.questions.forEach((x, i) => {
          str(x.q, kind + ' q' + i); str(x.explain, kind + ' explain' + i);
          if (!Array.isArray(x.options) || x.options.length !== 4 || x.options.some((o) => typeof o !== 'string' || !o)) out.push(kind + ' q' + i + ': needs 4 options');
          if (!(x.answer >= 0 && x.answer <= 3 && Number.isInteger(x.answer))) out.push(kind + ' q' + i + ': answer not 0-3');
          if (!${JSON.stringify(SKILL5)}.includes(x.skill)) out.push(kind + ' q' + i + ': bad skill ' + x.skill);
        });
      };
      mc(f, 'fiction', 5); mc(p, 'poem', 4);
      if (!Array.isArray(f.text) || !f.text.length) out.push('fiction text missing');
      if (!Array.isArray(p.stanzas) || !p.stanzas.length || p.stanzas.some((st) => !Array.isArray(st) || !st.length)) out.push('poem stanzas missing');
      if (g.type !== 'gaps') out.push('part 3 is not gaps');
      str(g.title, 'gaps title'); str(g.intro, 'gaps intro');
      const all = (g.text || []).join(' ');
      for (let n = 1; n <= 5; n++) if (all.split('[[' + n + ']]').length !== 2) out.push('gap [[' + n + ']] must appear exactly once');
      if (!g.options || g.options.length !== 6 || g.options.some((o, i) => o.id !== L[i] || !o.text)) out.push('gaps need 6 options A-F');
      const ans = Object.values(g.answers || {});
      if (Object.keys(g.answers || {}).sort().join() !== '1,2,3,4,5' || new Set(ans).size !== 5 || ans.some((a) => !L.includes(a))) out.push('gaps answers must be 1-5 with 5 different letters');
      if (Object.keys(g.explain || {}).sort().join() !== '1,2,3,4,5' || Object.values(g.explain).some((e) => !e)) out.push('gaps explain must be 1-5');
      if (m.type !== 'match') out.push('part 4 is not match');
      str(m.title, 'match title'); str(m.intro, 'match intro');
      if (!m.texts || m.texts.map((t) => t.label).join('') !== 'ABCD' || m.texts.some((t) => !t.title || !t.text)) out.push('match needs 4 texts A-D');
      if (!m.questions || m.questions.length !== 6 || m.questions.some((x) => !x.q || !'ABCD'.includes(x.answer) || !x.explain)) out.push('match needs 6 questions with answers A-D');
      return out;`);
    ok(bad.length === 0, `set ${s} data matches the agreed shape${bad.length ? ': ' + bad.join('; ') : ''}`);
    ok((await evalJs(`SQ.oc.items(${s}).total`)) === 20, `set ${s} has 20 answerable items`);
  }
  const ids = await evalJs(`SQ.oc.sets.map((s) => s.id)`);
  ok(new Set(ids).size === ids.length, 'set ids are unique');

  /* ================================================================ home + hub */
  await nav(BASE);
  ok((await q('.island-card')) === 3 && (await q('.island-card.is-locked')) === 2, 'home still has 3 island cards (2 locked)');
  ok((await txt('.oc-banner')).includes('OC Trainer') && (await txt('.oc-banner')).includes('Practice for the Opportunity Class test'), 'home shows the OC Trainer banner');
  ok(await evalJs(`!document.querySelector('.oc-banner').disabled && !document.querySelector('.oc-banner-best')`), 'banner is open (not locked) and shows no best score yet');
  ok((await txt('.home-total')).includes('0 / 45'), 'home star total is 0 / 45');
  await click('.oc-banner');
  await wait(`!!document.querySelector('.oc-hub')`, 'hub');
  ok((await txt('.oc-hub-intro')).includes('Read each text carefully. The answer is always in the words.'), 'hub intro line');
  ok((await txt('.oc-grownups')).includes('For grown-ups') && (await txt('.oc-grownups')).includes('They are not official test questions.'), 'hub grown-ups line');
  ok((await q('.oc-setcard')) === 2 && (await q('[data-act="oc-practice"]')) === 2 && (await q('[data-act="oc-test"]')) === 2, 'hub has a card per set with Practice and Mini test buttons');
  ok(await evalJs(`[...document.querySelectorAll('.oc-best')].every((e) => e.textContent === 'Not played yet')`), 'no best scores before playing');
  ok(await evalJs(`document.querySelector('[data-timer="off"]').getAttribute('aria-pressed')==='true' && document.querySelector('[data-timer="on"]').getAttribute('aria-pressed')==='false'`), 'Mini test timer is Off by default');
  ok(await evalJs(`document.querySelector('[data-act="oc-home"]').getAttribute('aria-label')==='Back to home'`), 'home button has an aria-label');
  await click('[data-act="oc-home"]');
  await wait(`!!document.querySelector('.home')`, 'home again');
  ok(true, 'the hub back button returns to the home screen');

  /* debug flags */
  await nav(BASE + '?oc=hub');
  ok((await q('.oc-hub')) === 1, '?oc=hub opens the hub');
  await nav(BASE + '?oc=1:practice');
  ok(await evalJs(`document.querySelector('.oc-screen').dataset.mode==='practice' && document.querySelector('.oc-ptitle').textContent===SQ.oc.sets[1].parts[0].title`), '?oc=1:practice opens set 1 in Practice');
  await nav(BASE + '?oc=0:test');
  ok(await evalJs(`document.querySelector('.oc-screen').dataset.mode==='test' && document.querySelector('.oc-ptitle').textContent===SQ.oc.sets[0].parts[0].title`), '?oc=0:test opens set 0 as a Mini test');

  /* ================================================================ helpers that play through the real UI */
  const itemsOf = (s) => evalJs(`SQ.debug.oc.items(${s})`);
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const status = () => evalJs(`document.querySelector('.oc-prog').textContent`);
  const gapText = (n) => evalJs(`document.querySelector('.oc-gap[data-gap="${n}"]').textContent`);
  const slotHas = (n, str) => evalJs(`document.querySelector('.oc-gap[data-gap="${n}"]').textContent.includes(${JSON.stringify(str)})`);
  const gapEmpty = (n) => evalJs(`!document.querySelector('.oc-gap[data-gap="${n}"]').classList.contains('is-filled')`);
  const sentText = (L) => evalJs(`SQ.oc.sets[SQ.debug.oc.run().run.setIndex].parts[2].options.find((o) => o.id === '${L}').text`);
  const startFromHub = async (s, mode) => {
    await evalJs(`SQ.oc.showHub(); return 1`); await wait(`!!document.querySelector('.oc-hub')`, 'hub');
    await click(`[data-act="oc-${mode}"][data-set="${s}"]`);
    await wait(`!!document.querySelector('.oc-run, .oc-screen')`, 'runner');
    await sleep(100);
  };
  const answer = async (it, id) => {
    if (it.type === 'gaps') { await click(`[data-gapchip="${it.gap}"]`); await click(`[data-sent="${id}"]`); }
    else await click(`[data-opt="${id}"]`);
  };
  const wrongFor = (it, items) => {
    if (it.type === 'gaps') { const used = items.filter((x) => x.type === 'gaps').map((x) => x.correct); return letters.find((l) => !used.includes(l)); }
    return 'ABCD'.split('').find((l) => l !== it.correct);
  };
  const clickNext = async () => { await click('[data-act="oc-next"], [data-act="oc-finish"]'); };
  const resultsRead = () => evalJs(`
    const skills = {}; document.querySelectorAll('.oc-skill').forEach((r) => { skills[r.dataset.skill] = [+r.dataset.right, +r.dataset.total]; });
    return { score: +document.querySelector('.oc-res-score').dataset.score, text: document.querySelector('.oc-res-score').textContent, warm: document.querySelector('.oc-res-warm').textContent,
      skills, practise: document.querySelector('.oc-practise').textContent, rows: document.querySelectorAll('.oc-ritem').length,
      right: document.querySelectorAll('.oc-ritem.is-right').length, blank: document.querySelectorAll('.oc-ritem[data-result="blank"]').length,
      groups: document.querySelectorAll('.oc-rgroup').length, text2: document.querySelector('.oc-results').textContent }`);
  const noSounds = async () => evalJs(`(window.__snd || []).filter((n) => n === 'right' || n === 'wrong').length === 0`);

  /* ================================================================ per set */
  for (let s = 0; s < setCount; s++) {
    const items = await itemsOf(s);
    const setId = await evalJs(`SQ.oc.sets[${s}].id`);
    const KIND = ['Story', 'Poem', 'Missing sentences', 'Which text?'];

    /* ---------- Practice: perfect, with real clicks ---------- */
    await nav(BASE);
    await startFromHub(s, 'practice');
    ok(await evalJs(`document.querySelector('.oc-screen').dataset.mode==='practice' && !document.querySelector('.oc-clock')`), `set ${s} Practice: runner opens, no clock`);
    ok(await evalJs(`!!document.querySelector('.read-btn') && /Read it to me/.test(document.querySelector('.read-btn').textContent)`), `set ${s} Practice: "Read it to me" is available`);
    ok((await txt('.oc-title')) === 'Part 1 of 4 · Story' && (await status()) === '1 of 20', `set ${s}: top bar reads "Part 1 of 4 · Story" and "1 of 20"`);
    ok(await evalJs(`document.querySelector('[data-act="oc-close"]').getAttribute('aria-label')==='Close' && document.querySelectorAll('.oc-dot[aria-current="step"]').length===1 && [...document.querySelectorAll('.oc-opt')].every(b=>b.hasAttribute('aria-pressed'))`), `set ${s}: close button labelled, one dot is aria-current, options have aria-pressed`);
    let partSeen = new Set(), exOk = true, greenOk = true;
    for (let i = 0; i < 20; i++) {
      const it = items[i];
      partSeen.add(await txt('.oc-title'));
      await answer(it, it.correct);
      const fb = await evalJs(`const f = document.querySelector('.oc-feedback[data-fb="right"]'); return f ? f.textContent : null`);
      const explain = await evalJs(`const r = SQ.debug.oc.run().run.model.items[${i}]; return r.explain`);
      if (!fb || !fb.includes(explain.slice(0, 30))) exOk = false;
      if (it.type === 'gaps') {
        if (!(await evalJs(`document.querySelector('.oc-gap[data-gap="${it.gap}"]').classList.contains('is-right') && document.querySelector('.oc-sent[data-sent="${it.correct}"]').textContent.includes('used')`))) greenOk = false;
      } else if (!(await evalJs(`document.querySelector('[data-opt="${it.correct}"]').classList.contains('is-right')`))) greenOk = false;
      if (i < 19) await clickNext();
    }
    ok(exOk, `set ${s} Practice: every right answer shows its explanation`);
    ok(greenOk, `set ${s} Practice: every right answer turns green (option, or the gap in the text with its sentence marked "used")`);
    ok(partSeen.size === 4 && [...partSeen].every((t, k) => t.startsWith(`Part ${k + 1} of 4 · ${KIND[k]}`)), `set ${s}: part labels run Story, Poem, Missing sentences, Which text? (${[...partSeen].join(' | ')})`);
    ok((await evalJs(`(window.__snd || []).includes('right')`)), `set ${s} Practice: the 'right' sound plays on a right answer`);
    ok((await txt('[data-act="oc-finish"]')) === 'Finish', `set ${s}: the last question's button says Finish`);
    await click('[data-act="oc-finish"]');
    await wait(`!!document.querySelector('.oc-results')`, 'perfect results');
    let res = await resultsRead();
    ok(res.score === 20 && res.text.replace(/\s+/g, ' ').trim() === '20 out of 20', `set ${s} Practice perfect: "20 out of 20" (got "${res.text.trim()}")`);
    ok(Object.values(res.skills).reduce((a, b) => a + b[1], 0) === 20 && Object.values(res.skills).reduce((a, b) => a + b[0], 0) === 20 && !/Practise next:/.test(res.practise), `set ${s}: skill rows add up to 20 of 20 and nothing is flagged`);
    let st = await store();
    ok(st.oc.best[`${setId}:practice`] === 20, `set ${s}: best Practice score 20 saved in the store`);

    /* ---------- Practice with deliberate first misses ---------- */
    const misses = [2, 6, 10, 17]; // a story question, a poem question, a gap, a match question
    await click('[data-act="oc-again"]');
    await wait(`!!document.querySelector('.oc-screen') && document.querySelector('.oc-screen').dataset.mode==='practice'`, 'try again');
    ok((await status()) === '1 of 20', `set ${s}: "Try again" starts a fresh round`);
    let nudgeOk = true, dimOk = true, bounceOk = true;
    for (let i = 0; i < 20; i++) {
      const it = items[i];
      if (misses.includes(i)) {
        const wrong = wrongFor(it, items);
        if (it.type === 'gaps') {
          await click(`[data-gapchip="${it.gap}"]`); await click(`[data-sent="${wrong}"]`);
          if (!(await gapEmpty(it.gap)) || !(await evalJs(`!document.querySelector('.oc-sent[data-sent="${wrong}"]').textContent.includes('used')`))) bounceOk = false;
        } else {
          await click(`[data-opt="${wrong}"]`);
          if (!(await evalJs(`document.querySelector('[data-opt="${wrong}"]').classList.contains('is-wrong') && document.querySelector('[data-opt="${wrong}"]').disabled && !document.querySelector('[data-opt="${wrong}"]').classList.contains('is-right')`))) dimOk = false;
        }
        if (!(await evalJs(`const f = document.querySelector('.oc-feedback[data-fb="nudge"]'); return !!f && f.textContent.includes('Look again at the text')`))) nudgeOk = false;
        if (!(await evalJs(`!document.querySelector('.oc-feedback[data-fb="right"]')`))) nudgeOk = false;
      }
      // after a bounce the gap stays picked, so the child just taps another sentence
      if (misses.includes(i) && it.type === 'gaps') await click(`[data-sent="${it.correct}"]`); else await answer(it, it.correct);
      if (i < 19) await clickNext();
    }
    ok(nudgeOk, `set ${s} Practice: a miss shows "Look again at the text" and no explanation`);
    ok(dimOk, `set ${s} Practice: a missed option dims and is switched off`);
    ok(bounceOk, `set ${s} Practice: a wrong sentence bounces back out of the gap and is not marked used`);
    await click('[data-act="oc-finish"]');
    await wait(`!!document.querySelector('.oc-results')`, 'miss results');
    res = await resultsRead();
    ok(res.score === 16 && res.text.includes('16'), `set ${s} Practice with 4 first-try misses scores "16 out of 20" (got ${res.score})`);
    ok(Object.values(res.skills).reduce((a, b) => a + b[1], 0) === 20 && Object.values(res.skills).reduce((a, b) => a + b[0], 0) === 16, `set ${s}: skill rows add up to 16 of 20`);
    st = await store();
    ok(st.oc.best[`${setId}:practice`] === 20, `set ${s}: a lower score does not replace the best (still 20)`);
    ok(st.oc.last.set === setId && st.oc.last.mode === 'practice' && st.oc.last.score === 16 && st.oc.last.skills.cohesion && Object.values(st.oc.last.skills).reduce((a, b) => a + b[1], 0) === 20, `set ${s}: the last result's per-skill counts are saved`);

    /* ---------- Mini test: leave-confirm ---------- */
    await startFromHub(s, 'test');
    ok(await evalJs(`document.querySelector('.oc-screen').dataset.mode==='test'`), `set ${s} Mini test opens`);
    await click(`[data-opt="A"]`);
    await click('[data-act="oc-close"]');
    await wait(`!!document.querySelector('[data-overlay="oc"]')`, 'leave dialog');
    ok((await txt('[data-overlay="oc"]')).includes('Leave the test?') && (await txt('[data-overlay="oc"]')).includes('Your answers will not be saved.'), `set ${s}: ✕ in a Mini test asks "Leave the test? Your answers will not be saved."`);
    ok((await txt('[data-act="oc-keep"]')) === 'Keep going' && (await txt('[data-act="oc-leave"]')) === 'Leave', `set ${s}: the dialog offers Keep going / Leave`);
    await click('[data-act="oc-keep"]');
    ok((await q('[data-overlay="oc"]')) === 0 && (await evalJs(`document.querySelector('[data-opt="A"]').classList.contains('is-selected')`)), `set ${s}: Keep going closes the dialog and keeps the answer`);
    await click('[data-act="oc-close"]'); await click('[data-act="oc-leave"]');
    await wait(`!!document.querySelector('.oc-hub')`, 'hub after leaving');
    st = await store();
    ok(st.oc.best[`${setId}:test`] === undefined && await evalJs(`document.querySelector('.oc-setcard[data-set="${s}"] [data-best="test"]').textContent==='Not played yet'`), `set ${s}: leaving a Mini test saves nothing`);
    // and a Practice ✕ goes straight back to the hub
    await click(`[data-act="oc-practice"][data-set="${s}"]`); await wait(`!!document.querySelector('.oc-screen')`, 'practice');
    await click('[data-act="oc-close"]');
    await wait(`!!document.querySelector('.oc-hub')`, 'hub after practice close');
    ok((await q('[data-overlay="oc"]')) === 0, `set ${s}: ✕ in Practice goes straight back to the hub`);

    /* ---------- Mini test: a known mix ---------- */
    // plan per item: R right, W wrong, B blank, CR wrong then changed to right, CW right then changed to wrong
    const plan = ['R', 'W', 'CR', 'B', 'R',  'CW', 'W', 'CR', 'R',  'R', 'B', 'W', 'CR', 'R',  'R', 'CW', 'W', 'R', 'B', 'R'];
    const finalRight = (p) => p === 'R' || p === 'CR';
    const expectScore = plan.filter(finalRight).length; // 11
    const expectSkills = {};
    items.forEach((it, i) => { const e = (expectSkills[it.skill] = expectSkills[it.skill] || [0, 0]); e[1]++; if (finalRight(plan[i])) e[0]++; });
    await startFromHub(s, 'test');
    // a dot jumps to a question in this part; Back and Next move between questions
    await click('.oc-dot[data-dot="4"]');
    ok((await status()) === '5 of 20' && await evalJs(`document.querySelector('.oc-dot[data-dot="4"]').getAttribute('aria-current')==='step' && document.querySelectorAll('.oc-dot[aria-current]').length===1`), `set ${s}: tapping dot 5 jumps to "5 of 20" and rings it`);
    await click('[data-act="oc-back"]');
    ok((await status()) === '4 of 20', `set ${s}: Back goes to "4 of 20"`);
    await click('.oc-dot[data-dot="0"]');
    await evalJs(`window.__snd = []; return 1`);
    let cleanTest = true;
    for (let i = 0; i < 20; i++) {
      const it = items[i], p = plan[i], wrong = wrongFor(it, items);
      if (p === 'R') await answer(it, it.correct);
      else if (p === 'W') await answer(it, wrong);
      else if (p === 'CR') {
        // change of mind: a wrong pick first (for a gap, the next gap's sentence, so it has to come back out), then the right one
        await answer(it, it.type === 'gaps' ? items[i + 1].correct : wrong);
        await answer(it, it.correct);
        if (it.type !== 'gaps' && !(await evalJs(`document.querySelectorAll('.oc-opt.is-selected').length===1 && document.querySelector('[data-opt="${it.correct}"]').classList.contains('is-selected')`))) cleanTest = false;
      } else if (p === 'CW') { await answer(it, it.correct); await answer(it, wrong); }
      // no feedback of any kind while answering
      const bad = await evalJs(`document.querySelectorAll('.oc-feedback, .read-btn, .nudge, .is-right, .is-wrong, .oc-fb-explain, .oc-clock').length`);
      if (bad !== 0) cleanTest = false;
      if (p !== 'B' && it.type !== 'gaps' && !(await evalJs(`document.querySelector('[data-opt="${p === 'R' || p === 'CR' ? it.correct : wrong}"]').classList.contains('is-selected') && document.querySelector('[data-opt="${p === 'R' || p === 'CR' ? it.correct : wrong}"]').getAttribute('aria-pressed')==='true'`))) cleanTest = false;
      if (i < 19) await clickNext();
    }
    ok(cleanTest, `set ${s} Mini test: answers show only as selected; no feedback, explanation, read-aloud or nudge while answering; a changed answer moves the selection`);
    ok(await noSounds(), `set ${s} Mini test: no right/wrong sounds`);
    // the gaps in the mix: gap 2 blank, gap 3 wrong
    await evalJs(`SQ.debug.oc.run().go(9); return 1`);
    ok((await gapEmpty(2)) && !(await gapEmpty(1)) && !(await gapEmpty(3)) && (await evalJs(`document.querySelectorAll('.oc-dot.is-answered').length`)) === 4, `set ${s} Mini test: gaps show filled / empty in the text and dots (4 of 5 answered)`);
    await evalJs(`SQ.debug.oc.run().go(19); return 1`);
    ok((await txt('[data-act="oc-finish"]')) === 'Finish', `set ${s}: Finish on the last question`);
    await click('[data-act="oc-finish"]');
    await wait(`!!document.querySelector('[data-overlay="oc"]')`, 'finish dialog');
    ok((await txt('[data-overlay="oc"]')).includes('3 questions have no answer yet.') && (await txt('[data-act="oc-goback"]')) === 'Go back' && (await txt('[data-act="oc-finish-anyway"]')) === 'Finish anyway', `set ${s}: Finish with 3 unanswered says how many and offers Go back / Finish anyway`);
    await click('[data-act="oc-goback"]');
    ok((await q('[data-overlay="oc"]')) === 0 && (await status()) === '4 of 20', `set ${s}: Go back closes the dialog and shows the first unanswered question`);
    await evalJs(`SQ.debug.oc.run().go(19); return 1`);
    await click('[data-act="oc-finish"]'); await click('[data-act="oc-finish-anyway"]');
    await wait(`!!document.querySelector('.oc-results')`, 'mini results');
    res = await resultsRead();
    ok(res.score === expectScore, `set ${s} Mini test: exact score ${expectScore} out of 20 (got ${res.score})`);
    ok(res.text.replace(/\s+/g, ' ').trim() === `${expectScore} out of 20`, `set ${s}: the big score reads "${expectScore} out of 20"`);
    ok(res.blank === 3 && res.text2.includes('Not answered'), `set ${s}: 3 items are marked "Not answered"`);
    ok(res.rows === 20 && res.right === expectScore && res.groups === 4, `set ${s}: review lists 20 items in 4 parts, ${expectScore} with a ✓`);
    ok(!/[✗✘❌✖×]/.test(res.text2) && (await q('.oc-ritem.is-open .oc-mark')) === 9 && await evalJs(`[...document.querySelectorAll('.oc-ritem.is-open .oc-mark')].every((m) => m.textContent === '•')`), `set ${s}: no red crosses; the not-yet items get a neutral dot`);
    const skillsOk = Object.keys(expectSkills).every((k) => res.skills[k] && res.skills[k][0] === expectSkills[k][0] && res.skills[k][1] === expectSkills[k][1]) && Object.keys(res.skills).length === Object.keys(expectSkills).length;
    ok(skillsOk, `set ${s}: skill rows match the answers (${JSON.stringify(res.skills)})`);
    ok(Object.values(res.skills).reduce((a, b) => a + b[1], 0) === 20 && Object.values(res.skills).reduce((a, b) => a + b[0], 0) === expectScore, `set ${s}: skill rows add up to 20 items`);
    // sorted lowest ratio first, and the lowest are called out in one sentence
    const order = await evalJs(`[...document.querySelectorAll('.oc-skill')].map((r) => +r.dataset.right / +r.dataset.total)`);
    ok(order.every((v, k) => k === 0 || order[k - 1] <= v + 1e-9), `set ${s}: skills are sorted lowest first`);
    const lowest = Math.min(...Object.values(expectSkills).map((v) => v[0] / v[1]));
    const lowNames = await evalJs(`[...document.querySelectorAll('.oc-skill')].filter((r) => +r.dataset.right / +r.dataset.total === ${lowest}).slice(0, 2).map((r) => r.querySelector('.oc-skill-name').textContent)`);
    ok(res.practise === 'Practise next: ' + lowNames.join(', plus ') + '.', `set ${s}: "${res.practise}"`);
    ok(/^(Great|Good|Nice|Brilliant|A perfect)/.test(res.warm) && !/wrong|fail|bad|sorry|unfortunately/i.test(res.warm), `set ${s}: warm score line ("${res.warm}")`);
    ok(await evalJs(`document.querySelector('.oc-review').scrollHeight > document.querySelector('.oc-review').clientHeight && document.querySelector('.oc-review').classList.contains('sq-scroll')`), `set ${s}: the review list scrolls inside itself`);
    st = await store();
    ok(st.oc.best[`${setId}:test`] === expectScore && st.oc.last.mode === 'test' && st.oc.last.score === expectScore, `set ${s}: best Mini test score ${expectScore} saved`);
    ok(Object.keys(st.oc.last.skills).every((k) => (res.skills[k] ? st.oc.last.skills[k][0] === res.skills[k][0] && st.oc.last.skills[k][1] === res.skills[k][1] : st.oc.last.skills[k][1] === 0)), `set ${s}: the last result's per-skill counts match the report`);
    ok(st.stars && Object.keys(st.stars).length === 0, `set ${s}: OC scores add no stars`);

    /* ---------- review: reopens the right question, read-only ---------- */
    // a wrong gap (item 11), a wrong story question (item 1), a blank one (item 3)
    await click('.oc-ritem[data-item="11"]');
    await wait(`!!document.querySelector('.oc-screen')`, 'review');
    const decoy = wrongFor(items[11], items);
    ok((await txt('.oc-title')) === 'Part 3 of 4 · Missing sentences' && (await status()) === '12 of 20', `set ${s} review: tapping item 12 reopens it ("${await txt('.oc-title')}", ${await status()})`);
    ok(await evalJs(`document.querySelector('.oc-screen').dataset.mode==='review' && document.querySelector('.oc-sent[data-sent="${items[11].correct}"]').classList.contains('is-right') && document.querySelector('.oc-sent[data-sent="${decoy}"]').classList.contains('is-theirs') && [...document.querySelectorAll('.oc-sent')].every((b) => b.disabled)`), `set ${s} review: the right sentence is green, their choice is marked, nothing can be changed`);
    ok((await txt('.oc-feedback')).includes((await evalJs(`SQ.oc.sets[${s}].parts[2].explain['${items[11].gap}']`)).slice(0, 30)), `set ${s} review: the explanation shows`);
    ok(await evalJs(`document.querySelector('.oc-gap[data-gap="${items[11].gap}"]').classList.contains('is-current') && document.querySelectorAll('.oc-textscroll .oc-gap').length===5`), `set ${s} review: the gap is shown in the text`);
    ok((await q('.oc-dot')) === 0 && (await txt('[data-act="oc-back-results"]')).includes('Back to results'), `set ${s} review: only "Back to results" to leave`);
    await click('[data-act="oc-back-results"]');
    await wait(`!!document.querySelector('.oc-results')`, 'back to results');
    ok((await resultsRead()).score === expectScore, `set ${s} review: Back to results shows the same score`);
    await click('.oc-ritem[data-item="1"]');
    await wait(`document.querySelector('.oc-screen')&&document.querySelector('.oc-screen').dataset.mode==='review'`, 'review 2');
    ok(await evalJs(`return document.querySelector('[data-opt="${items[1].correct}"]').classList.contains('is-right') && document.querySelector('[data-opt="${wrongFor(items[1], items)}"]').classList.contains('is-theirs') && document.querySelector('[data-opt="${wrongFor(items[1], items)}"]').textContent.includes('Your answer')`), `set ${s} review: a story question shows the right option green and "Your answer" on theirs`);
    ok((await txt('.oc-title')) === 'Part 1 of 4 · Story' && (await status()) === '2 of 20', `set ${s} review: item 2 reopens its own question`);
    await click('[data-act="oc-back-results"]');
    await wait(`!!document.querySelector('.oc-results')`, 'results 3');
    await click('.oc-ritem[data-item="3"]');
    await wait(`document.querySelector('.oc-screen')&&document.querySelector('.oc-screen').dataset.mode==='review'`, 'review 3');
    ok((await txt('.oc-feedback')).includes('No answer was given'), `set ${s} review: a blank item says no answer was given`);
    await click('[data-act="oc-back-results"]');
    await wait(`!!document.querySelector('.oc-results')`, 'results 4');
    st = await store();
    ok(st.oc.best[`${setId}:test`] === expectScore, `set ${s}: reviewing does not change the saved score`);
  }

  /* ================================================================ gaps: place, change, clear, swap (Mini test) */
  {
    await nav(BASE);
    await startFromHub(0, 'test');
    await evalJs(`SQ.debug.oc.run().goPart(2); return 1`);
    ok((await q('.oc-gap')) === 5 && (await q('.oc-gapchip')) === 5 && (await q('.oc-sent')) === 6, 'gaps: 5 numbered slots in the text, 5 chips, 6 sentences A-F');
    ok(await evalJs(`[...document.querySelectorAll('.oc-gap')].every((g) => g.textContent.includes('tap to fill')) && !document.querySelector('.oc-sent .oc-opt-tag')`), 'gaps: all empty and no sentence is marked used at the start');
    const A = await sentText('A'), B = await sentText('B'), C = await sentText('C');
    // place: tap a gap (it highlights), then a sentence
    await click('.oc-gap[data-gap="1"]');
    ok(await evalJs(`document.querySelector('.oc-gap[data-gap="1"]').classList.contains('is-selected') && document.querySelector('[data-gapchip="1"]').classList.contains('is-selected') && document.querySelector('.oc-gap[data-gap="1"]').getAttribute('aria-pressed')==='true'`), 'gaps: tapping a gap highlights it');
    await click('[data-sent="A"]');
    ok((await slotHas(1, A)) && !(await evalJs(`document.querySelector('.oc-gap[data-gap="1"]').classList.contains('is-selected')`)), 'gaps: tapping a sentence places it inside the gap in the text');
    ok((await evalJs(`document.querySelector('[data-sent="A"]').textContent.includes('used') && document.querySelector('[data-gapchip="1"]').textContent.includes('A')`)), 'gaps: the placed sentence is marked "used" and the chip shows its letter');
    ok((await evalJs(`document.querySelectorAll('.oc-sent').length - document.querySelectorAll('.oc-sent.is-used').length`)) === 5, 'gaps: five sentences are still free');
    // sentence first, then the gap
    await click('[data-sent="B"]');
    ok(await evalJs(`document.querySelector('[data-sent="B"]').classList.contains('is-selected')`), 'gaps: tapping a sentence first highlights it');
    await click('.oc-gap[data-gap="2"]');
    ok((await slotHas(2, B)) && (await slotHas(1, A)), 'gaps: sentence first, then a gap, places it');
    // change a filled gap
    await click('.oc-gap[data-gap="1"]');
    ok(await evalJs(`document.querySelector('.oc-gap[data-gap="1"]').classList.contains('is-selected') && !!document.querySelector('[data-act="oc-clear"]')`), 'gaps: tapping a filled gap picks it and offers Clear');
    await click('[data-sent="C"]');
    ok((await slotHas(1, C)) && !(await slotHas(1, A)) && await evalJs(`!document.querySelector('[data-sent="A"]').classList.contains('is-used')`), 'gaps: a filled gap can be changed (the old sentence is free again)');
    // swap: B is in gap 2, put it in gap 1 (which holds C)
    await click('.oc-gap[data-gap="1"]'); await click('[data-sent="B"]');
    ok((await slotHas(1, B)) && (await slotHas(2, C)), 'gaps: choosing a sentence that is already in another gap swaps the two');
    // clear
    await click('.oc-gap[data-gap="2"]'); await click('[data-act="oc-clear"]');
    ok((await gapEmpty(2)) && await evalJs(`!document.querySelector('[data-sent="C"]').classList.contains('is-used') && !document.querySelector('[data-act="oc-clear"]')`), 'gaps: Clear empties the gap and frees its sentence');
    ok(await evalJs(`document.querySelectorAll('.oc-feedback, .nudge').length===0`), 'gaps (Mini test): no feedback shown');
    // the sentence list scrolls inside itself; chips and navigation stay visible
    ok(await evalJs(`const l = document.querySelector('.oc-sents'); const r = l.getBoundingClientRect(); const c = document.querySelector('.oc-gapchips').getBoundingClientRect(); const n = document.querySelector('.oc-nav').getBoundingClientRect(); return l.classList.contains('sq-scroll') && c.top >= 0 && n.bottom <= innerHeight + 1 && c.bottom <= r.top + 1`), 'gaps: the sentence list is its own scroller below the chips; chips and navigation stay on screen');
    // chips select too, and dots jump between gaps
    await click('[data-gapchip="4"]');
    ok(await evalJs(`document.querySelector('.oc-gap[data-gap="4"]').classList.contains('is-selected')`), 'gaps: tapping a chip picks that gap');
    await click('.oc-dot[data-dot="12"]');
    ok((await status()) === '13 of 20', 'gaps: a dot jumps to a gap');
  }

  /* ================================================================ practice gaps: a locked gap */
  {
    await nav(BASE);
    await startFromHub(0, 'practice');
    await evalJs(`SQ.debug.oc.run().goPart(2); return 1`);
    const it = (await itemsOf(0))[9], wrong = wrongFor(it, await itemsOf(0));
    await click('[data-sent="' + wrong + '"]'); await click('.oc-gap[data-gap="1"]');
    ok((await gapEmpty(1)) && await evalJs(`!!document.querySelector('.oc-feedback[data-fb="nudge"]')`), 'practice gaps: sentence first, then gap, checks the placement (wrong bounces back)');
    await click('[data-sent="' + it.correct + '"]');
    ok(await evalJs(`document.querySelector('.oc-gap[data-gap="1"]').classList.contains('is-right')`), 'practice gaps: the gap is still picked, so the right sentence locks in green');
    await click('.oc-gap[data-gap="1"]');
    ok(await evalJs(`document.querySelector('.oc-gap[data-gap="1"]').classList.contains('is-right') && !document.querySelector('[data-act="oc-clear"]')`), 'practice gaps: a locked gap cannot be cleared');
  }

  /* ================================================================ persistence + Start again */
  await nav(BASE);
  const st0 = await store();
  const bests = st0.oc.best;
  ok(Object.keys(bests).length === 4, 'four best scores are saved (2 sets x 2 modes)');
  await evalJs(`SQ.oc.showHub(); return 1`);
  const hubBest = await evalJs(`[...document.querySelectorAll('.oc-setcard')].map((c) => [...c.querySelectorAll('.oc-best')].map((b) => b.textContent))`);
  ok(JSON.stringify(hubBest) === JSON.stringify([['Best 20 / 20', 'Best 11 / 20'], ['Best 20 / 20', 'Best 11 / 20']]), `after a reload the hub shows the best scores (${JSON.stringify(hubBest)})`);
  await click('[data-act="oc-home"]'); await wait(`!!document.querySelector('.oc-banner')`, 'home');
  ok((await txt('.oc-banner-best')) === 'Best mini test 11 / 20', `home banner shows the best Mini test (${await txt('.oc-banner-best')})`);
  ok(await evalJs(`document.querySelector('.home-total').textContent.includes('0 / 45')`), 'the 45 stars are untouched');
  // Start again clears OC scores too
  await click('[aria-label="Settings"]');
  await click('[data-act="reset"]');
  const sum = await evalJs(`document.querySelector('[data-gate]').textContent.match(/(\\d+) \\+ (\\d+)/).slice(1).map(Number).reduce((a, b) => a + b, 0)`);
  await click('[data-ok="1"]');
  await wait(`!!document.querySelector('.home') && !document.querySelector('.overlay')`, 'home after reset');
  const st1 = await store();
  ok(!st1 || (Object.keys(st1.oc.best).length === 0 && st1.oc.last === null), `Start again clears the OC best scores and last result (sum ${sum})`);
  ok(!(await q('.oc-banner-best')), 'the banner no longer shows a best score');
  await click('.oc-banner'); await wait(`!!document.querySelector('.oc-hub')`, 'hub');
  ok(await evalJs(`[...document.querySelectorAll('.oc-best')].every((e) => e.textContent === 'Not played yet')`), 'the hub shows "Not played yet" again');

  /* ================================================================ Mini test timer */
  await nav(BASE);
  await evalJs(`SQ.oc.showHub(); return 1`);
  await click('[data-timer="on"]');
  ok(await evalJs(`document.querySelector('[data-timer="on"]').getAttribute('aria-pressed')==='true'`) && (await store()).oc.timer === true, 'hub: Mini test timer On is saved');
  await nav(BASE);
  await evalJs(`SQ.oc.showHub(); return 1`);
  ok(await evalJs(`document.querySelector('[data-timer="on"]').getAttribute('aria-pressed')==='true'`), 'the timer choice survives a reload');
  await click('[data-act="oc-practice"][data-set="0"]'); await wait(`!!document.querySelector('.oc-screen')`, 'practice');
  ok((await q('.oc-clock')) === 0, 'timer on: Practice still has no clock');
  await click('[data-act="oc-close"]');
  await wait(`!!document.querySelector('.oc-hub')`, 'hub');
  await click('[data-act="oc-test"][data-set="0"]'); await wait(`!!document.querySelector('.oc-clock')`, 'clock');
  const secs = async () => { const t = await txt('.oc-clock'); const m = t.match(/(\d+):(\d+)/); return m ? +m[1] * 60 + +m[2] : null; };
  const s0 = await secs();
  ok(s0 !== null && s0 >= 1496 && s0 <= 1500, `timer on: the clock starts at 25:00 (75 s x 20) (shows ${await txt('.oc-clock')})`);
  ok(await evalJs(`document.querySelector('.oc-clock').tagName==='BUTTON' && !!document.querySelector('.oc-clock').getAttribute('aria-label')`), 'the clock is a real button with an aria-label');
  await sleep(2300);
  const sTick = await secs();
  ok(sTick !== null && sTick <= s0 - 2 && sTick >= s0 - 4, `the clock really ticks once a second (${s0}s, then ${sTick}s after 2.3 s)`);
  await evalJs(`SQ.debug.oc.advance(65); return 1`);
  const s1 = await secs();
  ok(s1 !== null && s1 <= 1500 - 65 - 2 && s1 >= 1500 - 65 - 8, `the clock counts down (advanced 65 s: ${s1}s left)`);
  await click('.oc-clock');
  ok(!/\d:\d/.test(await txt('.oc-clock')) && (await txt('.oc-clock')).includes('Show time'), 'tapping the clock hides it');
  await click('.oc-clock');
  ok(/\d\d:\d\d/.test(await txt('.oc-clock')), 'tapping again shows it');
  // answer three correctly, then run out the clock
  const its = await itemsOf(0);
  for (let i = 0; i < 3; i++) { await click(`[data-opt="${its[i].correct}"]`); await clickNext(); }
  await evalJs(`SQ.debug.oc.advance(1400); return 1`);
  ok((await secs()) !== null && (await secs()) <= 40, 'the clock shows the little time left');
  ok((await q('.oc-results')) === 0, 'still playing with time left');
  await evalJs(`SQ.debug.oc.advance(60); return 1`);
  await wait(`!!document.querySelector('.oc-results')`, 'time up results', 3000);
  const tres = await resultsRead();
  ok(tres.score === 3 && tres.blank === 17 && tres.text2.includes('Not answered'), `time up: results show with 3 right and 17 "Not answered" (score ${tres.score}, blank ${tres.blank})`);
  ok((await txt('.oc-res-time')).includes('time was up'), 'time up: a calm note explains the blank answers');
  ok((await q('.oc-clock')) === 0, 'the clock is gone on the results screen');
  await evalJs(`SQ.oc.showHub(); return 1`);
  await click('[data-timer="off"]');
  ok((await store()).oc.timer === false, 'hub: Off is saved again');
  await click('[data-act="oc-test"][data-set="0"]'); await wait(`!!document.querySelector('.oc-screen')`, 'mini no timer');
  ok((await q('.oc-clock')) === 0, 'timer off: a Mini test has no clock');

  /* ================================================================ the text pane follows the current gap / right-answer text (review) */
  for (const [w, h] of [[1024, 650], [768, 900]]) {
    await size(w, h);
    await nav(BASE);
    for (const s of [0, 1]) for (const gap of [3, 5]) {
      await evalJs(`SQ.debug.oc.results(${s}, 'test', 'mixed'); document.querySelector('.oc-ritem[data-item="${8 + gap}"]').click(); return 1`);
      await wait(`document.querySelector('.oc-screen') && document.querySelector('.oc-screen').dataset.mode==='review'`, 'review gap');
      await sleep(100);
      const vis = await evalJs(`const g = document.querySelector('.oc-gap[data-gap="${gap}"]').getBoundingClientRect(), t = document.querySelector('.oc-textscroll').getBoundingClientRect(); return g.top >= t.top - 1 && g.bottom <= t.bottom + 1 && document.querySelector('.oc-gap[data-gap="${gap}"]').classList.contains('is-current') && document.scrollingElement.scrollTop === 0`);
      ok(vis, `${w}x${h} set ${s} review: gap ${gap} is in view in the text pane and highlighted`);
    }
    // in the runner, the chips, dots and Next bring the current gap into view too
    await evalJs(`const r = SQ.debug.oc.start(0, 'test'); r.goPart(2); return 1`);
    await click('[data-gapchip="5"]');
    ok(await evalJs(`const g = document.querySelector('.oc-gap[data-gap="5"]').getBoundingClientRect(), t = document.querySelector('.oc-textscroll').getBoundingClientRect(); return g.top >= t.top - 1 && g.bottom <= t.bottom + 1`), `${w}x${h} runner: tapping chip 5 shows gap 5 in the text`);
    await click('.oc-dot[data-dot="9"]');
    ok(await evalJs(`const g = document.querySelector('.oc-gap[data-gap="1"]').getBoundingClientRect(), t = document.querySelector('.oc-textscroll').getBoundingClientRect(); return g.top >= t.top - 1 && g.bottom <= t.bottom + 1`), `${w}x${h} runner: a dot to gap 1 scrolls back to it`);
    // which-text review: the right-answer text is at the top of the text pane
    await evalJs(`SQ.debug.oc.results(0, 'test', 'mixed'); document.querySelector('.oc-ritem[data-item="16"]').click(); return 1`);
    await wait(`document.querySelector('.oc-screen') && document.querySelector('.oc-screen').dataset.mode==='review'`, 'review match');
    await sleep(100);
    ok(await evalJs(`const c = document.querySelector('.oc-card[data-text="' + SQ.oc.items(0).items[16].correct + '"]').getBoundingClientRect(), t = document.querySelector('.oc-textscroll').getBoundingClientRect(); return Math.abs(c.top - t.top) < 12`), `${w}x${h} review: a which-text item scrolls to the right-answer text`);
  }
  await size(1024, 650);

  /* ================================================================ screenshots */
  await evalJs(`localStorage.clear(); return 1`);
  const shots = async (w, h) => {
    await size(w, h);
    await nav(BASE);
    await evalJs(`SQ.store.ocSave('oc-1', 'test', 14, 20, {}); return 1`);
    await evalJs(`SQ.shell.home(); return 1`); await sleep(200); await shot(`oc-home-${w}x${h}.png`);
    await evalJs(`SQ.oc.showHub(); return 1`); await sleep(200); await shot(`oc-hub-${w}x${h}.png`);
    await evalJs(`SQ.debug.oc.start(0, 'test').goPart(0); return 1`); await sleep(200); await shot(`oc-fiction-${w}x${h}.png`);
    await evalJs(`const r = SQ.debug.oc.start(1, 'test'); r.goPart(1); r.choose(r.run.model.parts[1].first, 'B'); return 1`); await sleep(200); await shot(`oc-poem-${w}x${h}.png`);
    await evalJs(`const r = SQ.debug.oc.start(0, 'test'); r.goPart(2); const P = r.run.model.parts[2], I = r.run.model.items; r.choose(P.first, I[P.first].correct); r.choose(P.first + 1, I[P.first + 1].correct); r.choose(P.first + 3, I[P.first + 3].correct); r.go(P.first + 2); r.tapGap(P.first + 2); return 1`); await sleep(200); await shot(`oc-gaps-${w}x${h}.png`);
    await evalJs(`const r = SQ.debug.oc.start(1, 'test'); r.goPart(3); const P = r.run.model.parts[3]; r.choose(P.first, 'B'); r.go(P.first + 1); return 1`); await sleep(200); await shot(`oc-match-${w}x${h}.png`);
    await evalJs(`const r = SQ.debug.oc.start(0, 'practice'); const I = r.run.model.items; r.choose(1, I[1].choices.find((c) => c.id !== I[1].correct).id); r.choose(1, I[1].correct); return 1`); await sleep(200); await shot(`oc-practice-${w}x${h}.png`);
    await evalJs(`SQ.debug.oc.results(0, 'test', 'mixed'); return 1`); await sleep(250); await shot(`oc-results-${w}x${h}.png`);
    await evalJs(`document.querySelector('.oc-ritem.is-open').click(); return 1`); await sleep(250); await shot(`oc-review-${w}x${h}.png`);
  };
  await shots(1024, 650);
  await shots(768, 900);
  console.log('screenshots in ' + shotDir + ' (oc-<state>-<WxH>.png)');

  const real = problems.filter((p) => !/favicon/.test(p));
  ok(real.length === 0, 'zero console errors or failed requests' + (real.length ? ': ' + real.slice(0, 4).join(' | ') : ''));
}

harness.run(main, () => failures);
