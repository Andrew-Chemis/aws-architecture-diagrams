// browser.mjs: a picture of a local SVG or HTML file, taken by whatever Chrome, Chromium or Edge this machine already has.
// It speaks the DevTools protocol through Node's own WebSocket, so nothing has to be installed.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const home = os.homedir(), local = process.env.LOCALAPPDATA ?? '';
const NAMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'chrome-headless-shell', 'chrome.exe', 'msedge.exe'];
const APPS = ['Google Chrome', 'Chromium', 'Microsoft Edge'].map((a) => `/Applications/${a}.app/Contents/MacOS/${a}`)
  .concat([process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], local].filter(Boolean).flatMap((d) => [`${d}\\Google\\Chrome\\Application\\chrome.exe`, `${d}\\Microsoft\\Edge\\Application\\msedge.exe`]));
// Browsers that Playwright and Puppeteer downloaded: <store>/<name-version>/.../<binary>
const STORES = [process.env.PLAYWRIGHT_BROWSERS_PATH, path.join(home, '.cache/ms-playwright'), path.join(home, 'Library/Caches/ms-playwright'), local && path.join(local, 'ms-playwright'), '/opt/pw-browsers', path.join(home, '.cache/puppeteer')];
const BINARY = /^(chrome|chromium|headless_shell|chrome-headless-shell|Chromium|Google Chrome for Testing)(\.exe)?$/;

const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
function within(dir, depth) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const e of entries) if (BINARY.test(e.name) && isFile(path.join(dir, e.name))) return path.join(dir, e.name);
  for (const e of entries.toSorted((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true })))
    if (depth && e.isDirectory() && !/^(firefox|webkit|ffmpeg|locales|resources)/.test(e.name)) { const hit = within(path.join(dir, e.name), depth - 1); if (hit) return hit; }
  return null;
}

/** A browser on this machine, or null. `CHROME_PATH` names one. */
export function findBrowser() {
  if (process.env.CHROME_PATH) return isFile(process.env.CHROME_PATH) ? process.env.CHROME_PATH : null;
  const onPath = (process.env.PATH ?? '').split(path.delimiter).flatMap((d) => NAMES.map((n) => path.join(d, n)));
  return [...onPath, ...APPS].find(isFile) ?? STORES.filter(Boolean).reduce((hit, s) => hit ?? within(s, 6), null);
}

/** Renders `input` at twice its size to the PNG `output`. An SVG is shown as an <img>, the way a README does; an HTML page in full. */
export async function shoot(browser, input, output) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aws-icons-')), file = path.resolve(input), page = /\.html?$/i.test(input);
  const child = spawn(browser, ['--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--remote-debugging-port=0', `--user-data-dir=${profile}`, ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let socket, closing = false;
  const gone = new Promise((_, fail) => { child.on('error', fail); child.on('exit', (code) => closing || fail(new Error(`${browser} stopped (${code}) before it drew anything`))); setTimeout(() => fail(new Error(`${browser} took over 30 s`)), 30000).unref(); });
  gone.catch(() => {});
  const run = async () => {
    const url = await new Promise((done) => { let said = ''; child.stderr.on('data', (d) => { said += d; const m = said.match(/ws:\/\/\S+/); if (m) done(m[0]); }); });
    socket = new WebSocket(url);
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error('cannot talk to the browser')); });
    const waiting = new Map(), events = new Map();
    socket.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) waiting.get(m.id)(m); else events.get(m.method)?.(); };
    let id = 0, sessionId;
    const send = async (method, params = {}) => {
      const m = await new Promise((done) => { waiting.set(++id, done); socket.send(JSON.stringify({ id, method, params, sessionId })); });
      if (m.error) throw new Error(`${method}: ${m.error.message}`);
      return m.result;
    };
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }));
    const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
    let size;
    if (page) {
      await send('Page.enable');
      await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 2, mobile: false });
      const loaded = new Promise((done) => { events.set('Page.loadEventFired', done); });
      await send('Page.navigate', { url: pathToFileURL(file).href });
      await loaded;
      size = { width: 1200, height: Math.ceil((await send('Page.getLayoutMetrics')).cssContentSize.height) };
    } else {
      const src = `data:image/svg+xml;base64,${fs.readFileSync(file).toString('base64')}`;
      size = await evaluate(`(async () => { document.body.style.margin = 0; const i = new Image(); i.style.display = 'block'; i.src = ${JSON.stringify(src)}; document.body.append(i); try { await i.decode(); } catch { return null; } return { width: i.width, height: i.height }; })()`);
      if (!size) throw new Error(`${input} does not display: it is not valid SVG`);
    }
    await send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 2, mobile: false });
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(output, Buffer.from(data, 'base64'));
    sessionId = undefined;
    closing = true;
    await Promise.race([send('Browser.close').catch(() => {}), new Promise((done) => { child.on('exit', done); })]);
  };
  try { await Promise.race([run(), gone]); } finally {
    const ended = child.exitCode !== null || new Promise((done) => { child.on('exit', done); });
    const patience = setTimeout(() => child.kill('SIGKILL'), 2000);
    if (!closing) child.kill();
    await ended;
    clearTimeout(patience);
    socket?.close();
    // The browser's own children may still be writing there; a leftover in the temporary folder is no reason to fail.
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } catch { /* left for the system to clear */ }
  }
}
