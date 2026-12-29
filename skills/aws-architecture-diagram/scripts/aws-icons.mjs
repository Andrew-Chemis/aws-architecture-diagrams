#!/usr/bin/env node
// aws-icons.mjs: fetch and search the official AWS Architecture Icons; check, embed and convert a diagram source.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, shoot } from './browser.mjs';
import { box, GROUP_REACH, layout, near, NODE_REACH, segment, wide } from './layout.mjs';

const PAGE = 'https://aws.amazon.com/architecture/icons/';
const CACHE = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'aws-architecture-icons');
const CURRENT = path.join(CACHE, 'current');
const USAGE = `usage: aws-icons.mjs <command>
  fetch [--update]                       download the icon package once and print its folder
  find <term>...                         icon names that match every term, or else each term on its own
  check <in.src.svg>...                  lint sources; needs no icons, and checks icon names when there is a local copy;
                                         several files are also checked against each other
  embed [--dark] <in.src.svg> <out.svg>  lint, then write the SVG with the icons in it
  png <in.svg|page.html> <out.png>       render at 2x (with the Chrome, Chromium or Edge on this machine)
  drawio [--dark] <in.src.svg> <out.drawio>
--allow-ids lets account IDs and ARNs through check, embed and drawio, when the person asked for them`;
const die = (msg) => { console.error(msg); process.exit(1); };

// The local copy: AWS_ICONS_DIR (an unzipped package anywhere on this machine) or the one `fetch` cached.
function iconsDir() {
  if (process.env.AWS_ICONS_DIR) return process.env.AWS_ICONS_DIR;
  if (!fs.existsSync(CURRENT)) return null;
  return path.join(CACHE, fs.readFileSync(CURRENT, 'utf8').trim());
}

const get = (url) => fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } }).catch((e) => {
  throw new Error(`cannot reach ${new URL(url).host} (${e.cause?.code || e.message}). Allow aws.amazon.com and d1.awsstatic.com, or download the package by hand and set AWS_ICONS_ZIP.`);
});

// Downloads once. Later runs use the local copy and touch no network; `fetch --update` looks for a newer release.
export async function fetchIcons(update) {
  let zip = process.env.AWS_ICONS_ZIP; // a package the person downloaded by hand
  const have = iconsDir();
  if (process.env.AWS_ICONS_DIR && !fs.existsSync(have)) die(`AWS_ICONS_DIR is ${have}, which does not exist.`);
  if (process.env.AWS_ICONS_DIR || (have && fs.existsSync(have) && !update && !zip)) return have;
  let release = zip?.match(/_(\d{8})/)?.[1] || 'local';
  fs.mkdirSync(CACHE, { recursive: true });
  const work = fs.mkdtempSync(path.join(CACHE, 'tmp-'));
  try {
    if (!zip) {
      const res = await get(PAGE);
      if (!res.ok) throw new Error(`GET ${PAGE} returned ${res.status}. Allow aws.amazon.com and d1.awsstatic.com, or set AWS_ICONS_ZIP.`);
      const url = (await res.text()).match(/https:\/\/(?:[\w-]+\.)*(?:awsstatic|amazon)\.com\/[^"'\s\\]*Icon-package_(\d{8})[^"'\s\\]*\.zip/); // from AWS's own hosts only
      if (!url) throw new Error('No Icon-package zip link on the icons page; download it by hand and set AWS_ICONS_ZIP.');
      release = url[1];
      if (!hasIcons(path.join(CACHE, release))) {
        const z = await get(url[0]);
        if (!z.ok) throw new Error(`GET ${url[0]} returned ${z.status}`);
        zip = path.join(work, 'icons.zip');
        fs.writeFileSync(zip, Buffer.from(await z.arrayBuffer()));
      }
    }
    const dir = path.join(CACHE, release);
    if (zip) {
      // Unpack beside the cache and move into place, so a failed unzip never looks like a finished one.
      const fresh = path.join(work, 'icons');
      execFileSync('unzip', ['-q', '-o', zip, '*.svg', '-x', '__MACOSX/*', '-d', fresh]);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(fresh, dir);
    }
    fs.writeFileSync(CURRENT, release);
    return dir;
  } catch (e) {
    throw e.code === 'ENOENT' && e.path === 'unzip' ? new Error('`unzip` is not installed. Install it (apt-get install unzip, brew install unzip), or unpack the package by hand and set AWS_ICONS_DIR to the folder.') : e;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

const hasIcons = (dir) => fs.existsSync(dir) && fs.readdirSync(dir).length > 0;

export function load() {
  const dir = iconsDir();
  if (!dir || !hasIcons(dir)) die('No local icons. Run `node aws-icons.mjs fetch`, or set AWS_ICONS_DIR to an unzipped package.');
  const index = {};
  for (const f of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!f.isFile() || !f.name.endsWith('.svg') || f.parentPath.includes('__MACOSX')) continue; // isFile: a zip may hold links
    const key = path.basename(f.name, '.svg');
    // Service and category icons ship at 16/32/48/64: keep 48. Everything else has one size.
    if (/^Arch[_-]/.test(key) && !/_48$/.test(key)) continue;
    index[key] = path.join(f.parentPath, f.name);
  }
  return index;
}

// The points of an orthogonal path, M/L/H/V/Q absolute or relative: each Q's control point is the corner it rounds.
function pathPoints(d) {
  const pts = [];
  let x = 0, y = 0;
  for (const [, op, args] of (d || '').matchAll(/([a-z])([^a-z]*)/gi)) {
    const v = (args.match(/-?(?:\d*\.\d+|\d+)/g) || []).map(Number), rel = op === op.toLowerCase();
    const o = op.toUpperCase(), size = { M: 2, L: 2, H: 1, V: 1, Q: 4 }[o];
    if (!size) continue;
    for (let i = 0; i + size <= v.length; i += size) {
      const [dx, dy] = rel ? [x, y] : [0, 0];
      if (o === 'H') x = dx + v[i];
      else if (o === 'V') y = dy + v[i];
      else if (o === 'Q') { pts.push([dx + v[i], dy + v[i + 1]]); x = dx + v[i + 2]; y = dy + v[i + 3]; continue; }
      else { x = dx + v[i]; y = dy + v[i + 1]; }
      pts.push([x, y]);
    }
  }
  return pts;
}

const plain = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1], m[1] === 'from' ? plain(m[2] ?? m[3]) : m[2] ?? m[3]]));
const edgePoints = (tag, a) => (tag === 'line' ? [[+a.x1, +a.y1], [+a.x2, +a.y2]] : pathPoints(a.d));

// A tag's attributes as written: a quoted value may hold a ">".
const IN_TAG = `(?:[^>"']|"[^"]*"|'[^']*')*?`;
const SHAPE = new RegExp(`<(aws-icon|rect|circle|text|path|line)\\b(${IN_TAG})(/>|>([\\s\\S]*?)</\\1>)`, 'g');
const ICON_OR_COMMENT = new RegExp(`<!--[\\s\\S]*?-->|<aws-icon\\b${IN_TAG}(?:/>|>[\\s\\S]*?</aws-icon>)`, 'g');

// The source as a flat list of elements in drawing order, with the look each one gets from the <style> block and its own attributes.
export function parse(src) {
  const shown = (s) => plain(s.replace(/<[^>]+>/g, '')).trim();
  const bare = src.replace(/<!--[\s\S]*?-->/g, '');
  const classes = {};
  for (const [, css] of bare.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g))
    for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const decl = Object.fromEntries(body.split(';').map((d) => d.split(':').map((x) => x.trim())).filter((d) => d[1]));
      for (const c of sel.split(',')) Object.assign((classes[c.trim().replace(/^\./, '')] ??= {}), decl);
    }
  // Inline attributes win over classes. SVG has it the other way round, but a source that sets both means the inline one.
  const look = (a) => {
    const css = Object.assign({}, ...(a.class || '').split(/\s+/).map((c) => classes[c] || {}));
    for (const k of ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'font-size', 'font-weight', 'text-anchor', 'marker-end', 'marker-start'])
      if (a[k] !== undefined) css[k] = a[k];
    return css;
  };
  const items = [];
  const body = bare.replace(/<(defs|metadata)\b[\s\S]*?<\/\1>/g, '');
  for (const m of body.matchAll(SHAPE))
    items.push({ tag: m[1], a: attrs(m[2]), text: shown(m[4] || ''), lines: /<tspan/.test(m[4] || '') });
  const root = attrs(bare.match(/<svg\b[^>]*>/)?.[0] || '');
  const [, , W, H] = (root.viewBox || '0 0 960 640').split(/[\s,]+/).map(Number);
  const paper = items.find((i) => isPaper(i, W, H))?.a.fill;
  const inside = (tag) => shown(bare.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] || '');
  return {
    items, look, root, W, H, paper, bare, body, title: inside('title'), desc: inside('desc'),
    raw: src.replace(/<metadata\b[\s\S]*?<\/metadata>/g, ''), comments: [...src.matchAll(/<!--([\s\S]*?)-->/g)].map((m) => m[1].trim()),
  };
}

/** The names in a comma-separated attribute or comment. */
export const list = (s) => (s || '').split(',').map((x) => x.trim()).filter(Boolean);
const segments = (pts) => pts.slice(1).map((q, k) => segment(pts[k], q));
const isPaper = (i, W, H) => i.tag === 'rect' && !(Number(i.a.x) > 0) && !(Number(i.a.y) > 0) && parseFloat(i.a.width) >= W && parseFloat(i.a.height) >= H;

// What a diagram says: its icons as nodes with the text under them, and which node each edge runs from and to.
// A centred text whose baseline is within 56px under an icon, on its axis, is that node's label: a name and up to two lines.
// An edge may also end at a box. The box stands for what its own from="…" says, or the icon in its corner, or the one icon in it (or several of one kind).
export function structure({ items, look }) {
  const nodes = items.filter((i) => i.tag === 'aws-icon')
    .map((it) => ({ it, x: +it.a.x, y: +it.a.y, s: +it.a.size, labels: [], from: list(it.a.from), shown: it.a.name }));
  for (const t of items.filter((i) => i.tag === 'text' && look(i.a)['text-anchor'] === 'middle' && !/\belabel\b/.test(i.a.class))) {
    const tx = +t.a.x, ty = +t.a.y;
    nodes.find((n) => Math.abs(n.x + n.s / 2 - tx) <= 2 && ty > n.y + n.s && ty <= n.y + n.s + 56)?.labels.push(t);
  }
  for (const t of items.filter((i) => i.tag === 'text' && /\b(name|sub) from\b/.test(i.a.class))) nodes.find((n) => +t.a.x > n.x + n.s && +t.a.x < n.x + n.s + 120 && +t.a.y > n.y && +t.a.y < n.y + n.s)?.labels.push(t); // a name beside its icon
  for (const n of nodes) if (n.labels.length) n.shown = n.labels.map((t) => t.text).join(', ');
  // A line may also end under a node's last line of text.
  const under = (n, [x, y]) => n.labels.length && Math.abs(x - n.x - n.s / 2) <= n.s / 2 && y > n.y + n.s && y <= Math.max(...n.labels.map((t) => +t.a.y)) + NODE_REACH + 4;
  const at = (p) => nodes.find((n) => near(p, box(n.x, n.y, n.s, n.s), NODE_REACH)) ?? nodes.find((n) => under(n, p));
  const boxes = [];
  for (const it of items.filter((i) => i.tag === 'rect' && !/\btag\b/.test(i.a.class) && ![undefined, 'none'].includes(look(i.a).stroke))) {
    const area = box(+it.a.x, +it.a.y, +it.a.width, +it.a.height), from = list(it.a.from);
    const held = nodes.filter((n) => near([n.x, n.y], area, 0) && near([n.x + n.s, n.y + n.s], area, 0));
    const corner = held.find((n) => n.x === area.x0 && n.y === area.y0);
    if (corner && !from.length) corner.area = area;
    boxes.push({ area, node: from.length ? { it, area, x: area.x0, y: area.y0, labels: [], from, shown: from.join(', ') } : corner ?? (new Set(held.map((n) => n.it.a.name)).size === 1 ? held[0] : undefined) });
  }
  // The small box round an outline's name is part of the outline.
  for (const { a } of items.filter((i) => i.tag === 'rect' && /\btag\b/.test(i.a.class))) {
    const area = box(+a.x, +a.y, +a.width, +a.height), y = (area.y0 + area.y1) / 2;
    boxes.push({ area, node: boxes.find((b) => b.area.y1 === y && b.area.x0 < area.x0 && b.area.x1 > area.x1)?.node });
  }
  boxes.sort((a, b) => (a.area.x1 - a.area.x0) * (a.area.y1 - a.area.y0) - (b.area.x1 - b.area.x0) * (b.area.y1 - b.area.y0));
  const atBox = ([x, y]) => boxes.find(({ area: b }) => near([x, y], b, GROUP_REACH) && !(x > b.x0 + GROUP_REACH && x < b.x1 - GROUP_REACH && y > b.y0 + GROUP_REACH && y < b.y1 - GROUP_REACH))?.node;
  // A line that ends at the side of a list, level with a row of it, ends at that row.
  const atRow = ([x, y]) => nodes.find((n) => n.s === 32 && n.y + 16 === y && boxes.some(({ area: b }) => near([n.x, n.y], b, -4) && [b.x0, b.x1].some((v) => Math.abs(v - x) <= GROUP_REACH)));
  const lines = items.filter((i) => i.tag === 'path' || i.tag === 'line').map((it) => ({ it, pts: edgePoints(it.tag, it.a) })).filter((e) => e.pts.length > 1);
  for (const e of lines) Object.assign(e, { segs: segments(e.pts), from: at(e.pts[0]) ?? atRow(e.pts[0]) ?? atBox(e.pts[0]), to: at(e.pts.at(-1)) ?? atRow(e.pts.at(-1)) ?? atBox(e.pts.at(-1)) });
  // A branch that ends on another edge goes where that edge goes, and one that starts there comes from where it comes.
  const branch = (e, side, p) => lines.find((o) => o !== e && o[side] && o.segs.some((s) => near(p, s.box, 4)))?.[side];
  const edges = lines.map((e) => ({ ...e, from: e.from ?? branch(e, 'from', e.pts[0]), to: e.to ?? branch(e, 'to', e.pts.at(-1)) }));
  return { nodes, boxes: boxes.map((b) => b.node).filter((n) => n?.it.tag === 'rect'), at, edges };
}

/** What makes two nodes the same one by what they stand for, whatever they are called; null when the source does not say. */
export const fromKey = (n) => (n.from.length ? `from ${n.from.toSorted().join()}` : null);

// The dark form of a source: the skill's neutrals, flow colours and tints swapped, and the general and AWS Cloud icons in their dark files.
function source(input, dark) {
  const src = fs.readFileSync(input, 'utf8');
  if (!dark) return src;
  const swap = {
    '#232F3E': '#E6E6E6', '#5F6B7A': '#9A9A9A', '#FFFFFF': '#161616',
    '#0972D3': '#75B7F0', '#A21CAF': '#E39BEE', '#2E7D32': '#7CCB82', '#F2F6E8': '#1F2616', '#E6F6F7': '#12282A', '#F6F8FA': '#20242A',
    '#007F80': '#3FBFC0', '#56740D': '#A3C644', '#C45500': '#F2924A', '#B01CB8': '#E086E6', '#C7162B': '#F58A97', '#D5DBE1': '#3A4048',
  };
  // The faint tint of a service's colour that fills its long card: the same colour, faint on the dark paper.
  const faint = (c) => { const v = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)); return Math.min(...v) < 0xE8 ? c : `#${v.map((x) => Math.round(0x16 + Math.max(0, 255 - (255 - x) / 0.07 - 0x16) * 0.14).toString(16).padStart(2, '0')).join('')}`; };
  const out = src.replace(/#[\dA-F]{6}\b/gi, (c) => swap[c.toUpperCase()] ?? faint(c))
    .replace(/(<aws-icon\b[^>]*\bname=["'])([^"']+)/g, (_, lead, name) => lead + name.replace(/_Light$/, '_Dark').replace(/^(AWS-Cloud(?:-logo)?_32)$/, '$1_Dark'));
  if (parse(out).paper?.toUpperCase() !== '#161616') die(`--dark swaps the skill's default paper, ink and muted; ${input} has colours of its own, so write its dark colours into a copy instead.`);
  return out;
}

// Credentials with a recognisable shape: AWS keys, private keys, GitHub, Slack, Stripe, npm and `sk-` tokens, JWTs, and `password=...`.
const SECRET = /(?<![a-z\d])(?:(?:AKIA|ASIA)[A-Z\d]{16}(?![a-z\d])|gh[pousr]_\w{30,}|github_pat_\w{30,}|npm_\w{30,}|sk-[\w-]{20,}|xox[abeprs]-[\w-]{10,}|[rs]k_live_\w{16,})|-----BEGIN [A-Z ]*PRIVATE KEY|\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.|\b(?:password|passwd|secret|token|api_?key)\s*[=:]\s*[^\s<"']{8,}|:\/\/[^\s\/:@]+:[^\s\/@]+@/i;

const ACCOUNT = /(?<!\d)\d{12}(?!\d)|\barn:aws/;
const HAS_SECRET = 'something in it looks like a secret (a key, a token or a password); take it out';
const HAS_ID = 'shows an account ID or an ARN; take it out, or pass --allow-ids if the person asked for it';
/** What must not be in a layout file, comments and all: it is committed too, and a drawing refused later would leave it in a second file. */
export const leaks = (text, allowIds) => [...(SECRET.test(text) ? [HAS_SECRET] : []), ...(allowIds ? [] : text.split('\n').flatMap((l, i) => (ACCOUNT.test(l) ? [`line ${i + 1} ${HAS_ID}`] : [])))];

// A source without what it only says: the words of a label, the title and the description, and what a line or an icon is tied to. A tag is read
// attribute by attribute, so a ">" or a ` from=` inside another value hides nothing.
const SAID = new RegExp(`(<(text|title|desc)\\b${IN_TAG}>)[^<]*(?=</\\2>)`, 'g'), TAG = new RegExp(`<[a-z][\\w-]*${IN_TAG}>`, 'gi');
const quiet = (s) => s.replace(SAID, '$1').replace(TAG, (tag) => tag.replace(/(\s[^\s=>"'/]+\s*=\s*)(?:"[^"]*"|'[^']*')/g, (all, name) => (/^\sfrom\s*=/.test(name) ? '' : all)));

// What an SVG source may hold: a still, self-contained picture made of the shapes this helper reads.
function sourceRules({ root, bare: all, body: drawn, title, desc }) {
  const [bare, body] = [quiet(all), quiet(drawn)];
  const rules = [
    [root.role !== 'img' || !title || !desc, 'root <svg> needs role="img", a <title> and a <desc>'],
    [/<[a-z](?:[^<>"']|"[^"<]*"|'[^'<]*')*(?:"[^"<]*<|'[^'<]*<)/i.test(all), 'a "<" inside an attribute is not valid in SVG; write &lt;'],
    [/\stransform\s*=/.test(bare), 'no transforms: an icon must not be rotated, flipped or skewed, and positions are read as written'],
    [/\sfilter\s*=|<filter|drop-shadow/.test(bare), 'no shadows or filters'],
    [/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/i.test(all), 'a bare "&" is not valid in SVG; write &amp;'],
    [/<(script|foreignObject|iframe|animate|set)\b|\son\w+\s*=/i.test(bare),
      'no scripts, event handlers, animation or foreign content: a diagram is a still picture'],
    [/\b(?:href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!["']?#)|@import/i.test(body + bare.match(/<style[\s\S]*?<\/style>/g)),
      'nothing may be fetched or linked: icons go in as <aws-icon>, and fonts come from the system'],
    [/<(polyline|polygon|ellipse|use|image)\b/.test(body),
      'draw with <rect>, <circle>, <text>, <aws-icon> and <path class="edge">; other shapes are not checked or exported'],
  ];
  return rules.filter(([broken]) => broken).map(([, message]) => message);
}

// Account IDs, ARNs and secrets. The source is committed and published too, so its attributes and comments count as much as its labels.
function privateText({ items, raw, comments, title, desc }, labels) {
  const texts = [
    ...labels.map((l) => [l.what, l.text]), ['the <title>', title], ['the <desc>', desc], ...comments.map((c) => ['a comment', c]),
    ...items.filter((i) => i.a.from).map((i) => ['a from="…"', i.a.from]),
  ];
  return {
    ids: texts.filter(([, text]) => ACCOUNT.test(text)).map(([what]) => `${what} ${HAS_ID}`),
    secrets: SECRET.test(raw) ? [HAS_SECRET] : [],
  };
}

// The source as the shapes layout.mjs checks, with the problems met on the way: what is missing, off the grid or not readable.
// Text is measured as Helvetica or Arial, the first fonts a drawing names.
function shapes({ items, look, W, H, paper = '#FFFFFF' }) {
  const found = { icons: [], groups: [], labels: [], edges: [], masks: [], dots: [], page: box(0, 0, W, H), paper };
  const problems = [];
  const offGrid = (...v) => v.some((x) => x % 4);
  const readers = {
    'aws-icon'(a) {
      const [x, y, s] = [+a.x, +a.y, +a.size], what = a.name || 'an icon with no name';
      if (![x, y, s].every(Number.isFinite)) return problems.push(`${what}: x, y and size are required`);
      if (offGrid(x, y, s)) problems.push(`${what}: x=${x} y=${y} size=${s} is off the 4px grid`);
      const listed = s === 32 && found.groups.some((g) => g.card && near([x, y], g.box, 0)); // a row of a list
      const heads = s === 32 && found.groups.some((g) => g.box.x0 === x && g.box.y0 === y); // a service that names a box, as a group icon does
      if (/^(Arch|Res)_/.test(what) && s !== 48 && s !== 64 && !heads && !listed) problems.push(`${what}: service and resource icons render at 48 or 64, or at 32 in the top-left corner of a box or in a list`);
      const onVpcBorder = /^Res_Amazon-VPC_(Internet-Gateway|VPN-Gateway|Endpoints)_/.test(what);
      found.icons.push({ what, corner: heads || !/^(Arch|Res)[_-]/.test(what), onVpcBorder, listed: listed && !heads, box: box(x, y, s, s) });
    },
    rect(a, c, cls) {
      const [x, y, w, h] = [+a.x, +a.y, +a.width, +a.height];
      if (!c.stroke || c.stroke === 'none') { // no border: a mask when it is drawn after an edge, so it can hide one
        if (found.edges.length) found.masks.push({ box: box(x, y, w, h) });
        return;
      }
      if (![x, y, w, h].every(Number.isFinite)) return problems.push('a group <rect> needs x, y, width and height');
      if (offGrid(x, y, w, h)) problems.push(`group at ${x},${y} (${w}x${h}) is off the 4px grid`);
      const stroke = c.stroke.toUpperCase(), card = cls.includes('card');
      if (card && (!c.fill || c.fill === 'none')) problems.push(`the card at ${x},${y} needs a fill: it hides the borders behind it`);
      // The VPC's purple; and the orange of Auto Scaling and red of security groups, which AWS draws across subnets.
      found.groups.push({ what: `the ${card ? 'card' : 'group'} at ${x},${y}`, card, isVpc: stroke === '#8C4FFF', isZone: stroke === '#00A4A6' && c['stroke-dasharray'] === '6 4', spans: ['over', 'zone', 'tag'].some((k) => cls.includes(k)) || ['#ED7100', '#DD344C'].includes(stroke), box: box(x, y, w, h) });
    },
    circle(a) {
      found.dots.push({ what: `the circle at ${a.cx},${a.cy}`, box: box(a.cx - a.r, a.cy - a.r, 2 * a.r, 2 * a.r) });
    },
    text(a, c, cls, { text, lines }) {
      if (lines) return problems.push(`"${text}" uses <tspan>; write one <text> for each line, so each can be checked and exported`);
      if (!text) return;
      const size = parseFloat(c['font-size']) || 12, w = wide(text, size, parseInt(c['font-weight'], 10) >= 600), x = +a.x, y = +a.y;
      const left = x - ({ middle: w / 2, end: w }[c['text-anchor']] || 0);
      const around = { x0: left, y0: y - size * 0.8 + 2, x1: left + w, y1: y + size * 0.2 - 2 };
      const onEdge = cls.includes('elabel'), ofNode = cls.includes('name') || cls.includes('sub');
      found.labels.push({ what: `"${text}" at ${x},${y}`, text, fill: c.fill || '#000000', onEdge, ofNode, box: around });
    },
    path(a, c, cls, { tag }) {
      const pts = edgePoints(tag, a), what = a.from ? `the line ${a.from}` : `edge "${tag === 'line' ? pts.join(' ') : a.d}"`;
      if (!cls.includes('edge')) return problems.push(`the ${tag} at ${pts[0]} has no class="edge", so nothing checks where it runs`);
      if (/[^MLHVQZ\d\s.,-]/i.test(a.d || '')) problems.push(`${what} uses a curve; use M, L, H, V and Q corners`);
      if (pts.length < 2) return;
      if (offGrid(...pts.flat())) problems.push(`${what} is off the 4px grid`);
      const turns = pts.filter((p, k) => !k || p[0] !== pts[k - 1][0] || p[1] !== pts[k - 1][1]);
      found.edges.push({ what, pts, segs: segments(turns) });
    },
  };
  readers.line = readers.path;
  for (const it of items) readers[it.tag](it.a, look(it.a), (it.a.class || '').split(/\s+/), it);
  return { found, problems };
}

// Problems stop `embed`; notes are printed and let through.
export function lint(doc, allowIds) {
  const { found, problems } = shapes(doc), seen = layout(found), { ids, secrets } = privateText(doc, found.labels);
  return {
    problems: [...new Set([...sourceRules(doc), ...problems, ...seen.problems, ...(allowIds ? [] : ids), ...secrets])],
    notes: [...new Set([...seen.notes, ...(allowIds ? ids : [])])],
  };
}

const GENERIC = /^(aws|amazon|arch|res|light|dark|\d+)$/;
const words = (s) => s.toLowerCase().split(/[^a-z\d]+/).filter(Boolean);
export const search = (index, term) => {
  const all = words(term), wanted = all.some((w) => !GENERIC.test(w)) ? all.filter((w) => !GENERIC.test(w)) : all;
  return Object.keys(index).filter((k) => wanted.length && wanted.every((w) => k.toLowerCase().includes(w)))
    .sort((a, b) => b.startsWith('Arch') - a.startsWith('Arch') || a.length - b.length || a.localeCompare(b)); // the service itself first
};

// The icon names closest in spelling to a term that matched nothing, by the letter pairs their words share.
function closest(index, term) {
  const pairsOf = (w) => new Set([...w].slice(1).map((c, i) => w[i] + c));
  const like = (a, b) => { const [p, q] = [pairsOf(a), pairsOf(b)]; return (2 * p.intersection(q).size) / (p.size + q.size || 1); };
  const own = (s) => words(s).filter((w) => !GENERIC.test(w));
  const score = (k) => Math.max(0, ...own(term).flatMap((w) => own(k).map((v) => like(w, v))));
  return Object.keys(index).map((k) => [score(k), k]).filter(([n]) => n >= 0.5).sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1])).slice(0, 6).map(([, k]) => k);
}
const suggest = (index, term) => closest(index, term).join(', ') || 'none; use find with another word';

// What people call a service when they don't use its name, where the word alone finds another one (`cache` is in Amazon File Cache).
const COMMON = { __proto__: null, auth: 'cognito', bucket: 'simple-storage-service', bus: 'eventbridge', cache: 'elasticache', cdn: 'cloudfront', container: 'fargate', dns: 'route-53', email: 'simple-email-service', event: 'eventbridge', events: 'eventbridge',
  function: 'lambda', logs: 'cloudwatch', mail: 'simple-email-service', monitoring: 'cloudwatch', queue: 'simple-queue-service', scheduler: 'eventbridge', schedule: 'eventbridge', search: 'opensearch-service', secret: 'secrets-manager', secrets: 'secrets-manager',
  serverless: 'lambda', table: 'dynamodb', topic: 'simple-notification-service', workflow: 'step-functions' };

/** The word AWS's file names use for a term: a short name (s3, sqs, alb) by the pack's aliases, a resource type (AWS::Lambda::Function) by its service. */
export function unalias(term, aliases) {
  const short = (term.match(/^AWS::(\w+)/)?.[1] ?? term).toLowerCase().replace(/^(aws|amazon)[ -]/, '');
  return Object.hasOwn(aliases, short) ? aliases[short] : COMMON[short] ?? short;
}

// The aliases come from the Lede pack beside this folder, which already maps them to AWS's file names.
function find(terms) {
  const index = load();
  let aliases = {};
  try { ({ aliases } = JSON.parse(fs.readFileSync(new URL('../aws.pack.json', import.meta.url), 'utf8'))); } catch { /* the helper works alone */ }
  const long = terms.map((t) => unalias(t, aliases));
  const all = search(index, long.join(' '));
  if (all.length) return console.log(all.join('\n'));
  for (const [k, t] of long.entries()) console.log(`${terms[k]}: ${search(index, t).join(', ') || `no match. Close: ${suggest(index, t)}`}`);
}

function report(cmd, { problems, notes }) {
  if (notes.length) console.error(`notes:\n- ${notes.join('\n- ')}`);
  if (problems.length) die(`${cmd} failed:\n- ${problems.join('\n- ')}`);
}

// Lints a source for a command, with its icon names when `index` is given, and returns it parsed.
function linted(cmd, src, index, { allowIds }) {
  const doc = parse(src), result = lint(doc, allowIds);
  const names = new Set(doc.items.filter((i) => i.tag === 'aws-icon').map((i) => i.a.name || ''));
  if (index) for (const name of names) if (!Object.hasOwn(index, name)) result.problems.push(`unknown icon "${name}". Close: ${suggest(index, name)}`);
  report(cmd, result);
  return doc;
}

function check(inputs, flags) {
  const dir = iconsDir(), index = dir && hasIcons(dir) ? load() : null;
  const docs = inputs.map((input) => {
    const doc = linted(`check ${input}`, source(input), index, flags);
    console.log(`${input}: ok, ${doc.items.filter((i) => i.tag === 'aws-icon').length} icons${index ? '' : ' (names not checked: no local icons, run fetch)'}`);
    return [input, structure(doc).nodes];
  });
  report('check across files', across(docs));
}

// An overview and its details show the same things: one thing keeps its name, its icon and its place in the order.
// Nodes are the same thing when they share a `from`, or their name and sublabel in any spelling.
function across(docs) {
  const problems = [], notes = [], seen = new Map();
  const flat = (s) => s.toLowerCase().replace(/[^a-z\d]/g, '');
  const things = docs.map(([file, nodes]) => new Map(nodes.filter((n) => n.labels.length).map((n) => {
    const { shown } = n, thing = { file, n, shown, icon: n.it.a.name };
    const key = fromKey(n) ?? flat(shown);
    const first = seen.get(key) ?? seen.set(key, thing).get(key);
    if (first.shown !== shown) problems.push(`"${first.shown}" in ${first.file} is "${shown}" in ${file}; use one name`);
    if (first.icon !== thing.icon) problems.push(`"${shown}" has ${first.icon} in ${first.file} and ${thing.icon} in ${file}`);
    return [key, thing];
  })));
  things.forEach((a, i) => things.slice(i + 1).forEach((b) => {
    const both = [...a.keys()].filter((k) => b.has(k));
    both.forEach((k, j) => both.slice(j + 1).forEach((l) => {
      const offset = (m) => m.get(k).n.x - m.get(l).n.x;
      if (offset(a) * offset(b) < 0) notes.push(`"${a.get(k).shown}" and "${a.get(l).shown}" change sides between ${a.get(k).file} and ${b.get(k).file}`);
    }));
  }));
  return { problems: [...new Set(problems)], notes };
}

export function embed(input, output, flags) {
  if (path.resolve(input) === path.resolve(output)) die('embed writes a second file: the source keeps its <aws-icon> placeholders');
  const index = load(), src = source(input, flags.dark);
  linted('embed', src, index, flags);
  let count = 0;
  const boxes = new RegExp(`<rect\\b${IN_TAG}>`, 'g');
  const svg = src.replace(boxes, (tag) => tag.replace(/\sfrom\s*=\s*(?:"[^"]*"|'[^']*')/, '')).replace(ICON_OR_COMMENT, (tag) => {
    if (tag.startsWith('<!--')) return /^<!--\s*(left out|not drawn):/i.test(tag) ? '' : tag; // a note for `compare`, not for the reader
    const { name, x, y, size } = attrs(tag);
    count++;
    return `<image x="${x}" y="${y}" width="${size}" height="${size}" href="data:image/svg+xml;base64,${fs.readFileSync(index[name]).toString('base64')}"/>`;
  });
  fs.writeFileSync(output, svg);
  console.log(`${output}: ${count} icons embedded, ${(svg.length / 1024).toFixed(1)} KB`);
}

/** A PNG at twice the size. False when this machine has nothing to draw it with. */
export async function png(input, output) {
  const browser = findBrowser();
  if (browser) await shoot(browser, input, output);
  else if (/\.html?$/i.test(input)) return false;
  else try { execFileSync('rsvg-convert', ['-z', '2', '-o', output, input], { stdio: 'ignore' }); } catch { return false; }
  console.log(output);
  return true;
}
export const NO_BROWSER = 'no PNG: there is no Chrome, Chromium or Edge here (CHROME_PATH can name one). The SVG is complete and has passed every check; nothing needs installing.';

// The source SVG as a draw.io file: icons become image shapes holding the same untouched icon, each node's name and
// sublabel ride on its icon, edges are connectors bound to the icons at both ends, and everything else keeps its place.
export function drawio(input, output, flags) {
  const index = load();
  const { items, look: raw, title, W, H, paper: fill } = linted('drawio', source(input, flags.dark), index, flags);
  // These values go into draw.io's own style strings, so only plain colours, numbers and names pass.
  const look = (a) => Object.fromEntries(Object.entries(raw(a)).filter(([k, v]) => k.startsWith('marker') || /^[\w#.,% -]+$/.test(v)));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const set = (v) => (v && v !== 'none' ? v : null);
  const num = (v, d) => (v === undefined || v === 'none' ? d : parseFloat(v));
  const font = 'fontFamily=Helvetica;';
  const dash = (c) => (set(c['stroke-dasharray']) ? `dashed=1;dashPattern=${c['stroke-dasharray'].replace(/,/g, ' ')};` : '');
  const paper = fill?.toUpperCase() || '#FFFFFF';

  // Icons and groups are both things an edge can be bound to: an id and a rectangle.
  const { nodes: icons, at } = structure({ items, look });
  icons.forEach((n, k) => Object.assign(n, { id: `icon-${k + 1}`, w: n.s, h: n.s }));
  const nodeOf = new Map(icons.map((n) => [n.it, n])), owned = new Set(icons.flatMap((n) => n.labels));
  const groups = items.filter((i) => i.tag === 'rect' && set(look(i.a).stroke))
    .map((it, k) => ({ it, id: `group-${k + 1}`, x: +it.a.x, y: +it.a.y, w: +it.a.width, h: +it.a.height })).sort((a, b) => a.w * a.h - b.w * b.h);
  const groupOf = new Map(groups.map((g) => [g.it, g]));

  // A shape belongs to the smallest group around it, so moving a group moves what is in it; its position is relative to that group.
  const around = (x, y, w, h) => groups.find((g) => g.w * g.h > w * h && x >= g.x && y >= g.y && x + w <= g.x + g.w && y + h <= g.y + g.h);
  const vertex = (id, value, style, [x, y, w, h], group) =>
    `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="${group?.id ?? 1}">` +
    `<mxGeometry x="${x - (group?.x ?? 0)}" y="${y - (group?.y ?? 0)}" width="${w}" height="${h}" as="geometry"/></mxCell>`;
  // An edge may end at a group (a transit gateway to a VPC): just outside its border, as at an icon.
  const border = ([x, y]) => groups.find((g) => near([x, y], box(g.x, g.y, g.w, g.h), GROUP_REACH) && !(x > g.x && x < g.x + g.w && y > g.y && y < g.y + g.h));

  let n = 0; // one count over shapes, texts and edges
  const cellFor = {
    'aws-icon'(it) {
      const node = nodeOf.get(it), data = fs.readFileSync(index[it.a.name]).toString('base64');
      const label = node.labels.map((t) => {
        const l = look(t.a);
        return `<div style="font-size:${num(l['font-size'], 12)}px;font-weight:${l['font-weight'] || 400};color:${l.fill || '#232F3E'}">${esc(t.text)}</div>`;
      }).join('');
      const style = `shape=image;image=data:image/svg+xml,${data};aspect=fixed;imageAspect=1;html=1;${/\bfrom\b/.test(node.labels[0]?.a.class) ? 'verticalLabelPosition=middle;verticalAlign=middle;labelPosition=right;align=left;spacingLeft=8;' : 'verticalLabelPosition=bottom;verticalAlign=top;labelPosition=center;align=center;spacingTop=2;'}` +
        `whiteSpace=nowrap;${font}`;
      const at = [node.x, node.y, node.s, node.s];
      return vertex(node.id, esc(label), style, at, around(...at));
    },
    rect(it, c) {
      const at = ['x', 'y', 'width', 'height'].map((k) => num(it.a[k], 0)), stroke = set(c.stroke);
      if (!stroke && (isPaper(it, W, H) || c.fill?.toUpperCase() === paper)) return null; // the paper and the masks under edge labels
      const style = `rounded=${num(it.a.rx, 0) ? `1;absoluteArcSize=1;arcSize=${2 * num(it.a.rx, 0)}` : 0};${stroke ? 'container=1;collapsible=0;recursiveResize=0;' : ''}fillColor=${set(c.fill) ?? 'none'};` +
        `strokeColor=${stroke ?? 'none'};strokeWidth=${num(c['stroke-width'], 1)};${dash(c)}html=1;`;
      return vertex(groupOf.get(it)?.id ?? `shape-${++n}`, '', style, at, around(...at));
    },
    circle(it, c) {
      const [cx, cy, r] = ['cx', 'cy', 'r'].map((k) => num(it.a[k], 0));
      return vertex(`shape-${++n}`, '', `ellipse;fillColor=${c.fill || '#000000'};strokeColor=${c.stroke || 'none'};html=1;`, [cx - r, cy - r, 2 * r, 2 * r]);
    },
    text(it, c) {
      if (owned.has(it)) return null;
      const size = num(c['font-size'], 12), anchor = c['text-anchor'] || 'start';
      const w = Math.ceil(it.text.length * size * 0.62) + 4, h = Math.ceil(size * 1.4);
      const x = +it.a.x - ({ middle: w / 2, end: w }[anchor] ?? 0), y = +it.a.y - size * 1.05;
      const align = { start: 'left', middle: 'center', end: 'right' }[anchor];
      const style = `text;html=1;align=${align};verticalAlign=middle;spacing=0;whiteSpace=nowrap;fontSize=${size};` +
        `fontStyle=${num(c['font-weight'], 400) >= 600 ? 1 : 0};fontColor=${c.fill || '#232F3E'};${font}`;
      const at = [Math.round(x), Math.round(y), w, h], home = around(...at);
      const rides = [it, home?.it].some((i) => /\b(group|card)\b/.test(i?.a.class)); // a group's name, or any text on a card
      return vertex(`text-${++n}`, esc(esc(it.text)), style, at, rides ? home : undefined);
    },
    path(it, c) {
      const pts = edgePoints(it.tag, it.a);
      if (pts.length < 2) return null;
      const first = pts[0], last = pts.at(-1);
      const from = at(first) ?? border(first), to = at(last) ?? border(last);
      // Keep only the points where the line turns.
      const corners = pts.slice(1, -1).filter(([px, py], k) => {
        const [[ax, ay], [bx, by]] = [pts[k], pts[k + 2]];
        return (px - ax) * (by - py) !== (py - ay) * (bx - px);
      });
      const share = (v, size) => Math.min(1, Math.max(0, v / size)).toFixed(3);
      const pin = (o, [px, py], side) => (o ? `${side}X=${share(px - o.x, o.w)};${side}Y=${share(py - o.y, o.h)};${side}Perimeter=0;` : '');
      const arrow = (m) => (set(m) ? 'open' : 'none');
      const point = ([x, y], as) => `<mxPoint x="${x}" y="${y}"${as ? ` as="${as}"` : ''}/>`;
      const style = `edgeStyle=orthogonalEdgeStyle;rounded=1;arcSize=16;html=1;endArrow=${arrow(c['marker-end'])};startArrow=${arrow(c['marker-start'])};` +
        `endSize=6;startSize=6;strokeColor=${c.stroke || '#232F3E'};strokeWidth=${num(c['stroke-width'], 1)};${dash(c)}${pin(from, first, 'exit')}${pin(to, last, 'entry')}`;
      const ends = `${from ? ` source="${from.id}"` : ''}${to ? ` target="${to.id}"` : ''}`;
      const points = [
        from ? '' : point(first, 'sourcePoint'), to ? '' : point(last, 'targetPoint'),
        corners.length ? `<Array as="points">${corners.map((p) => point(p)).join('')}</Array>` : '',
      ].join('');
      return `<mxCell id="edge-${++n}" value="" style="${style}" edge="1" parent="1"${ends}><mxGeometry relative="1" as="geometry">${points}</mxGeometry></mxCell>`;
    },
  };
  cellFor.line = cellFor.path;
  const cells = items.map((it) => cellFor[it.tag](it, look(it.a))).filter(Boolean);

  const page = `dx="${W}" dy="${H}" grid="0" gridSize="4" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" ` +
    `pageWidth="${W}" pageHeight="${H}" math="0" shadow="0"${paper === '#FFFFFF' ? '' : ` background="${paper}"`}`;
  const xml = `<mxfile host="aws-icons.mjs">
  <diagram name="${esc(title || 'Diagram')}" id="diagram-1">
    <mxGraphModel ${page}>
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>
${cells.map((c) => `        ${c}\n`).join('')}      </root>
    </mxGraphModel>
  </diagram>
</mxfile>
`;
  fs.writeFileSync(output, xml);
  const bound = cells.filter((c) => / source="\S+" target="\S+"/.test(c)).length;
  console.log(`${output}: ${icons.length} icons, ${bound} bound connectors, ${(xml.length / 1024).toFixed(1)} KB`);
}

async function main([cmd, ...rest]) {
  const flags = { dark: rest.includes('--dark'), allowIds: rest.includes('--allow-ids') };
  const args = rest.filter((a) => a !== '--dark' && a !== '--allow-ids');
  if (cmd === 'fetch') console.log(await fetchIcons(args.includes('--update')).catch((e) => die(`fetch failed: ${e.message}`)));
  else if (cmd === 'find' && args.length) find(args);
  else if (cmd === 'check' && args.length) check(args, flags);
  else if (cmd === 'embed' && args.length === 2) embed(...args, flags);
  else if (cmd === 'png' && args.length === 2) await png(...args).then((ok) => ok || die(NO_BROWSER), (e) => die(`png failed: ${e.message}`));
  else if (cmd === 'drawio' && args.length === 2) drawio(...args, flags);
  else die(USAGE);
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
