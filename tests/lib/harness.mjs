// Shared test harness: starts a static server and headless Chrome for one suite, refuses to start when either port
// is taken, and stops exactly those two processes on every exit path. Plain Node, no dependencies.
//   const h = await startHarness({ name, httpEnv, httpDefault, cdpEnv, cdpDefault, userData, windowSize });
//   ... h.HTTP_PORT, h.CDP_PORT, h.wrapSend(rawSend) ...
//   h.run(main, () => failures)      // runs main, prints "ALL PASSED" or "<n> FAILED" as the LAST line, exits 0 / 1
// Test-only option: SQ_CPU_THROTTLE=<rate> (for example 4 or 6) slows the page down to reproduce load-dependent bugs.
import { spawn } from 'node:child_process';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const siteDir = path.resolve(here, '..', '..');

const inUse = (port) => new Promise((resolve) => {
  const s = net.connect({ port: Number(port), host: '127.0.0.1' });
  s.once('connect', () => { s.destroy(); resolve(true); });
  s.once('error', () => resolve(false));
});

export async function startHarness({ name, httpEnv, httpDefault, cdpEnv, cdpDefault, userData, windowSize = '1024,768' }) {
  const HTTP_PORT = String(process.env[httpEnv] || httpDefault);
  const CDP_PORT = String(process.env[cdpEnv] || cdpDefault);
  for (const [label, port, env] of [['http', HTTP_PORT, httpEnv], ['CDP', CDP_PORT, cdpEnv]]) {
    if (await inUse(port)) {
      console.log(`ERROR ${name}: ${label} port ${port} is already in use (set ${env} to use another). Not starting.`);
      console.log('\n1 FAILED');
      process.exit(2);
    }
  }
  const server = spawn('python3', ['-m', 'http.server', HTTP_PORT, '--bind', '127.0.0.1'], { cwd: siteDir, stdio: 'ignore' });
  const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
    '--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--no-first-run', '--mute-audio',
    // a window the OS thinks is occluded (display asleep, another app on top) reports document.visibilityState 'hidden' and stops requestAnimationFrame; keep it live
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-features=CalculateNativeWinOcclusion',
    `--user-data-dir=${process.env.SQ_USER_DATA || userData || '/tmp/chrome-sq-' + name}`, `--window-size=${windowSize}`], { stdio: 'ignore' });
  let cleaned = false;
  // stop exactly the two processes this suite started: ask nicely, then (after a short synchronous pause) insist, so a wedged Chrome cannot outlive the run
  const cleanup = () => {
    if (cleaned) return; cleaned = true;
    try { chrome.kill('SIGTERM'); } catch {} try { server.kill('SIGTERM'); } catch {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1200); } catch {}
    try { chrome.kill('SIGKILL'); } catch {} try { server.kill('SIGKILL'); } catch {}
  };
  process.on('exit', cleanup);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { cleanup(); console.log(`\nERROR ${name}: stopped by ${sig}\n\n1 FAILED`); process.exit(1); });
  let crashed = false;
  const crash = (e) => { if (crashed) return; crashed = true; cleanup(); console.log('ERROR uncaught: ' + (e && e.stack || e) + '\n\n1 FAILED'); process.exit(1); };
  process.on('uncaughtException', crash);
  process.on('unhandledRejection', crash);
  server.on('error', crash); chrome.on('error', crash);

  // a suite that stops making progress for good (a wedged browser) ends with a clear error instead of hanging; SQ_SUITE_TIMEOUT_MIN (default 120)
  const limit = Number(process.env.SQ_SUITE_TIMEOUT_MIN || 120) * 60000;
  setTimeout(() => { cleanup(); console.log(`\nERROR ${name}: still running after ${limit / 60000} minutes, stopped\n\n1 FAILED`); process.exit(1); }, limit).unref();
  const throttle = Number(process.env.SQ_CPU_THROTTLE || 0);
  // Wraps a suite's raw CDP sender: brings the tab to the front before input (a background tab is throttled and may never
  // acknowledge input events), gives every input event its own 15s timeout that names the event, and applies SQ_CPU_THROTTLE.
  const wrapSend = (rawSend) => {
    let lastFront = 0;
    return async (method, params = {}, ms) => {
      if (method.startsWith('Input.dispatch')) {
        if (Date.now() - lastFront > 1500) { lastFront = Date.now(); await rawSend('Page.bringToFront', {}, 15000); }
        return rawSend(method, params, ms || 15000);
      }
      const r = await rawSend(method, params, ms);
      if (method === 'Page.enable') {
        await rawSend('Page.bringToFront', {}, 15000); lastFront = Date.now();
        if (throttle > 1) await rawSend('Emulation.setCPUThrottlingRate', { rate: throttle }, 15000);
      }
      return r;
    };
  };

  const run = (main, getFailures) => {
    let errored = false;
    main().catch((e) => { errored = true; console.log('ERROR ' + (e && e.message || e)); })
      .finally(() => {
        cleanup();
        const f = Math.max(getFailures(), errored ? 1 : 0);
        console.log(f ? `\n${f} FAILED` : '\nALL PASSED');
        process.exit(f ? 1 : 0);
      });
  };
  return { HTTP_PORT, CDP_PORT, server, chrome, cleanup, wrapSend, run, throttle };
}
