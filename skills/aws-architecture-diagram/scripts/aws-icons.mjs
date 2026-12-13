#!/usr/bin/env node
// aws-icons.mjs: fetch, search and embed the official AWS Architecture Icons.
// Usage: fetch [--update] | find <term>... | embed <in.svg> <out.svg> | png <in.svg> <out.png>
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PAGE = 'https://aws.amazon.com/architecture/icons/';
const CACHE = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'aws-architecture-icons');
const CURRENT = path.join(CACHE, 'current');
const die = (msg) => { console.error(msg); process.exit(1); };

// The local copy: AWS_ICONS_DIR (an unzipped package anywhere on this machine) or the one `fetch` cached.
function iconsDir() {
  if (process.env.AWS_ICONS_DIR) return process.env.AWS_ICONS_DIR;
  if (!fs.existsSync(CURRENT)) return null;
  return path.join(CACHE, fs.readFileSync(CURRENT, 'utf8').trim());
}

// Downloads once. Later runs use the local copy and touch no network; `fetch --update` looks for a newer release.
async function fetchIcons(update) {
  const have = iconsDir();
  if (have && !update) return have;
  let zip = process.env.AWS_ICONS_ZIP; // a package the person downloaded by hand
  let release = zip?.match(/_(\d{8})/)?.[1] || 'local';
  if (!zip) {
    const res = await fetch(PAGE, { headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!res.ok) die(`GET ${PAGE} returned ${res.status}. Allow aws.amazon.com and d1.awsstatic.com, or set AWS_ICONS_ZIP.`);
    const url = (await res.text()).match(/https:\/\/[^"'\s\\]*Icon-package_(\d{8})[^"'\s\\]*\.zip/);
    if (!url) die('No Icon-package zip link on the icons page; download it by hand and set AWS_ICONS_ZIP.');
    release = url[1];
    if (!fs.existsSync(path.join(CACHE, release))) {
      const z = await fetch(url[0]);
      if (!z.ok) die(`GET ${url[0]} returned ${z.status}`);
      fs.mkdirSync(CACHE, { recursive: true });
      zip = path.join(CACHE, `${release}.zip`);
      fs.writeFileSync(zip, Buffer.from(await z.arrayBuffer()));
    }
  }
  const dir = path.join(CACHE, release);
  if (zip) {
    fs.mkdirSync(dir, { recursive: true });
    execFileSync('unzip', ['-q', '-o', zip, '*.svg', '-x', '__MACOSX/*', '-d', dir]);
  }
  fs.writeFileSync(CURRENT, release);
  return dir;
}

function load() {
  const dir = iconsDir();
  if (!dir || !fs.existsSync(dir)) die('No local icons. Run `node aws-icons.mjs fetch`, or set AWS_ICONS_DIR to an unzipped package.');
  const index = {};
  for (const f of fs.readdirSync(dir, { recursive: true })) {
    if (!f.endsWith('.svg') || f.includes('__MACOSX')) continue;
    const key = path.basename(f, '.svg');
    // Service and category icons ship at 16/32/48/64: keep 48. Everything else has one size.
    if (/^Arch[_-]/.test(key) && !/_48$/.test(key)) continue;
    index[key] = f;
  }
  return { dir, index };
}

const search = (index, terms) =>
  Object.keys(index).filter((k) => terms.every((t) => k.toLowerCase().includes(t.toLowerCase()))).sort();

function embed(input, output) {
  const { dir, index } = load();
  const problems = [];
  let count = 0;
  const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
  const svg = fs.readFileSync(input, 'utf8').replace(/<aws-icon\b[^>]*\/>/g, (tag) => {
    const name = attr(tag, 'name');
    const [x, y, size] = ['x', 'y', 'size'].map((a) => Number(attr(tag, a)));
    if (!index[name]) {
      const hint = search(index, (name || '').replace(/^(Arch|Res)_|_48.*$/g, '').split(/[-_]/).slice(-1));
      problems.push(`unknown icon "${name}". Close: ${hint.slice(0, 6).join(', ') || 'none; use find'}`);
      return tag;
    }
    if (![x, y, size].every(Number.isFinite)) problems.push(`${name}: x, y and size are required`);
    if (x % 4 || y % 4) problems.push(`${name}: x=${x} y=${y} is off the 4px grid`);
    if (name.startsWith('Arch_') && size < 40) problems.push(`${name}: service icons render at 48 or 64`);
    count++;
    const data = fs.readFileSync(path.join(dir, index[name])).toString('base64');
    return `<image x="${x}" y="${y}" width="${size}" height="${size}" href="data:image/svg+xml;base64,${data}"/>`;
  });
  if (!/<svg[^>]*role="img"/.test(svg) || !/<title>/.test(svg) || !/<desc>/.test(svg))
    problems.push('root <svg> needs role="img", a <title> and a <desc>');
  if (/<image[^>]*transform=/.test(svg)) problems.push('icons must not carry a transform (no rotate, flip or skew)');
  if (/filter=|<filter|drop-shadow/.test(svg)) problems.push('no shadows or filters');
  if (problems.length) die(`embed failed:\n- ${problems.join('\n- ')}`);
  fs.writeFileSync(output, svg);
  console.log(`${output}: ${count} icons embedded, ${(svg.length / 1024).toFixed(1)} KB`);
}

async function png(input, output) {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
  catch { die('playwright is not installed; open the SVG in a browser instead'); }
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  await page.setContent(`<body style="margin:0">${fs.readFileSync(input, 'utf8')}</body>`);
  await page.locator('svg').first().screenshot({ path: output });
  await browser.close();
  console.log(output);
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'fetch') console.log(await fetchIcons(args.includes('--update')));
else if (cmd === 'find') console.log(search(load().index, args).join('\n') || 'no match');
else if (cmd === 'embed' && args.length === 2) embed(...args);
else if (cmd === 'png' && args.length === 2) await png(...args);
else die('usage: aws-icons.mjs fetch [--update] | find <term>... | embed <in.svg> <out.svg> | png <in.svg> <out.png>');
