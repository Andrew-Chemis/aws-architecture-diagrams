#!/usr/bin/env node
// aws-icons.mjs: fetch and search the official AWS Architecture Icons; check, embed and convert a diagram source.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PAGE = 'https://aws.amazon.com/architecture/icons/';
const CACHE = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'aws-architecture-icons');
const CURRENT = path.join(CACHE, 'current');
const USAGE = `usage: aws-icons.mjs <command>
  fetch [--update]                       download the icon package once and print its folder
  find <term>...                         icon names that match every term, or else each term on its own
  check <in.src.svg>...                  lint sources; needs no icons, and checks icon names when there is a local copy;
                                         several files are also checked against each other
  embed [--dark] <in.src.svg> <out.svg>  lint, then write the SVG with the icons in it
  png <in.svg|page.html> <out.png>       render at 2x (needs Playwright)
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
async function fetchIcons(update) {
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
      const url = (await res.text()).match(/https:\/\/[^"'\s\\]*Icon-package_(\d{8})[^"'\s\\]*\.zip/);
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
    throw e.code === 'ENOENT' && e.path === 'unzip' ? new Error('`unzip` is not installed.') : e;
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

const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1], m[2] ?? m[3]]));
const edgePoints = (tag, a) => (tag === 'line' ? [[+a.x1, +a.y1], [+a.x2, +a.y2]] : pathPoints(a.d));

// The source as a flat list of elements in drawing order, with the look each one gets from the <style> block and its own attributes.
export function parse(src) {
  const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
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
  for (const m of body.matchAll(/<(aws-icon|rect|circle|text|path|line)\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/>|>([\s\S]*?)<\/\1>)/g))
    items.push({ tag: m[1], a: attrs(m[2]), text: plain(m[4] || ''), lines: /<tspan/.test(m[4] || '') });
  const root = attrs(bare.match(/<svg\b[^>]*>/)?.[0] || '');
  const [, , W, H] = (root.viewBox || '0 0 960 640').split(/[\s,]+/).map(Number);
  return { items, look, root, W, H, bare, body, raw: src.replace(/<metadata\b[\s\S]*?<\/metadata>/g, ''), comments: [...src.matchAll(/<!--([\s\S]*?)-->/g)].map((m) => m[1].trim()), title: plain(bare.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] || ''), desc: plain(bare.match(/<desc[^>]*>([\s\S]*?)<\/desc>/)?.[1] || '') };
}

const isPaper = (i, W, H) => i.tag === 'rect' && !(Number(i.a.x) > 0) && !(Number(i.a.y) > 0) && parseFloat(i.a.width) >= W && parseFloat(i.a.height) >= H;

// What a diagram says: its icons as nodes with the text under them, and which node each edge runs from and to.
// A centred text whose baseline is within 40px under an icon, on its axis, is that node's label.
export function structure({ items, look }) {
  const nodes = items.filter((i) => i.tag === 'aws-icon').map((it) => ({ it, x: +it.a.x, y: +it.a.y, s: +it.a.size, labels: [] }));
  for (const t of items.filter((i) => i.tag === 'text')) {
    const tx = +t.a.x, ty = +t.a.y;
    if (look(t.a)['text-anchor'] === 'middle') nodes.find((i) => Math.abs(i.x + i.s / 2 - tx) <= 2 && ty > i.y + i.s && ty <= i.y + i.s + 40)?.labels.push(t);
  }
  const at = ([x, y]) => nodes.find((i) => x >= i.x - 12 && x <= i.x + i.s + 12 && y >= i.y - 12 && y <= i.y + i.s + 12);
  const lines = items.filter((i) => i.tag === 'path' || i.tag === 'line').map((it) => ({ it, pts: edgePoints(it.tag, it.a) })).filter((e) => e.pts.length > 1);
  const on = ([x, y], e) => e.pts.slice(1).some((q, k) => { const p = e.pts[k]; return x >= Math.min(p[0], q[0]) - 4 && x <= Math.max(p[0], q[0]) + 4 && y >= Math.min(p[1], q[1]) - 4 && y <= Math.max(p[1], q[1]) + 4; });
  for (const e of lines) [e.from, e.to] = [at(e.pts[0]), at(e.pts.at(-1))];
  // A branch that ends on another edge goes where that edge goes, and one that starts there comes from where it comes.
  const branch = (e, side) => lines.find((o) => o !== e && o[side] && on(side === 'to' ? e.pts.at(-1) : e.pts[0], o))?.[side];
  const edges = lines.map((e) => ({ ...e, from: e.from ?? branch(e, 'from'), to: e.to ?? branch(e, 'to') }));
  return { nodes, at, edges };
}

// The dark form of a source: the skill's three neutrals swapped, and the general and AWS Cloud icons in their dark files.
function source(input, dark) {
  const src = fs.readFileSync(input, 'utf8');
  if (!dark) return src;
  const swap = { '#232F3E': '#E6E6E6', '#5F6B7A': '#9A9A9A', '#FFFFFF': '#161616' };
  const out = src.replace(/#(?:232F3E|5F6B7A|FFFFFF)\b/gi, (c) => swap[c.toUpperCase()])
    .replace(/(<aws-icon\b[^>]*\bname=["'])([^"']+)/g, (_, lead, name) => lead + name.replace(/_Light$/, '_Dark').replace(/^(AWS-Cloud(?:-logo)?_32)$/, '$1_Dark'));
  const { items, W, H } = parse(out);
  if (items.find((i) => isPaper(i, W, H))?.a.fill?.toUpperCase() !== '#161616') die(`--dark swaps the skill's default paper, ink and muted; ${input} has colours of its own, so write its dark colours into a copy instead.`);
  return out;
}

// WCAG contrast of two #RRGGBB colours; anything else is not judged.
function contrast(a, b) {
  if (![a, b].every((c) => /^#[\da-f]{6}$/i.test(c))) return Infinity;
  const [hi, lo] = [a, b].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)))
    .map(([r, g, u]) => 0.2126 * r + 0.7152 * g + 0.0722 * u).toSorted((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Credentials with a recognisable shape: AWS keys, private keys, GitHub, Slack and Stripe tokens, JWTs, and `password=...`.
const SECRET = /\b(?:AKIA|ASIA)[A-Z\d]{16}\b|-----BEGIN [A-Z ]*PRIVATE KEY|\bgh[pousr]_\w{30,}|\bgithub_pat_\w{30,}|\bxox[abeprs]-[\w-]{10,}|\b[rs]k_live_\w{16,}|\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.|\b(?:password|passwd|secret|token|api_?key)\s*[=:]\s*[^\s<"']{8,}|:\/\/[^\s\/:@]+:[^\s\/@]+@/i;

// What a reader would see as a fault. Problems stop `embed`; notes are printed and let through.
// Text width is estimated from the character count, a little narrow, so what it reports is a real collision.
function lint({ items, look, root, W, H, bare, body, raw, comments, title, desc }, allowIds) {
  const problems = [], notes = [];
  const off = (...v) => v.some((x) => x % 4);
  const box = (x, y, w, h) => ({ x0: x, y0: y, x1: x + w, y1: y + h });
  const paper = items.find((i) => isPaper(i, W, H))?.a.fill || '#FFFFFF';
  if (root.role !== 'img' || !title || !desc) problems.push('root <svg> needs role="img", a <title> and a <desc>');
  if (/\stransform\s*=/.test(bare)) problems.push('no transforms: an icon must not be rotated, flipped or skewed, and positions are read as written');
  if (/\sfilter\s*=|<filter|drop-shadow/.test(bare)) problems.push('no shadows or filters');
  if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/i.test(bare)) problems.push('a bare "&" is not valid in SVG; write &amp;');
  if (/<(script|foreignObject|iframe|animate|set)\b|\son\w+\s*=/i.test(bare)) problems.push('no scripts, event handlers, animation or foreign content: a diagram is a still picture');
  if (/\b(?:href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!["']?#)|@import/i.test(body + bare.match(/<style[\s\S]*?<\/style>/g))) problems.push('nothing may be fetched or linked: icons go in as <aws-icon>, and fonts come from the system');
  if (/<(polyline|polygon|ellipse|use|image)\b/.test(body)) problems.push('draw with <rect>, <circle>, <text>, <aws-icon> and <path class="edge">; other shapes are not checked or exported');

  const icons = [], groups = [], labels = [], edges = [], masks = [], dots = [];
  for (const { tag, a, text, lines } of items) {
    const c = look(a), cls = (a.class || '').split(/\s+/);
    if (tag === 'aws-icon') {
      const [x, y, s] = [+a.x, +a.y, +a.size], what = a.name || 'an icon with no name';
      if (![x, y, s].every(Number.isFinite)) { problems.push(`${what}: x, y and size are required`); continue; }
      if (off(x, y, s)) problems.push(`${what}: x=${x} y=${y} size=${s} is off the 4px grid`);
      if (/^(Arch|Res)_/.test(what) && s !== 48 && s !== 64) problems.push(`${what}: service and resource icons render at 48 or 64`);
      icons.push({ what, corner: !/^(Arch|Res)[_-]/.test(what), ...box(x, y, s, s) });
    } else if (tag === 'rect' && c.stroke && c.stroke !== 'none') {
      const [x, y, w, h] = [+a.x, +a.y, +a.width, +a.height];
      if (![x, y, w, h].every(Number.isFinite)) { problems.push('a group <rect> needs x, y, width and height'); continue; }
      if (off(x, y, w, h)) problems.push(`group at ${x},${y} (${w}x${h}) is off the 4px grid`);
      groups.push({ stroke: c.stroke.toUpperCase(), what: `the group at ${x},${y}`, ...box(x, y, w, h) });
    } else if (tag === 'rect' && edges.length) { // drawn after an edge, so it can hide one
      masks.push(box(+a.x, +a.y, +a.width, +a.height));
    } else if (tag === 'circle') {
      dots.push({ what: `the circle at ${a.cx},${a.cy}`, ...box(a.cx - a.r, a.cy - a.r, 2 * a.r, 2 * a.r) });
    } else if (tag === 'text' && lines) {
      problems.push(`"${text}" uses <tspan>; write one <text> for each line, so each can be checked and exported`);
    } else if (tag === 'text' && text) {
      const size = parseFloat(c['font-size']) || 12, w = text.length * size * 0.52, x = +a.x, y = +a.y;
      const x0 = x - ({ middle: w / 2, end: w }[c['text-anchor']] || 0);
      labels.push({ what: `"${text}" at ${x},${y}`, text, cls, fill: c.fill || '#000000', x0, y0: y - size * 0.8 + 2, x1: x0 + w, y1: y + size * 0.2 - 2 });
    } else if (tag === 'line' || tag === 'path') {
      const pts = edgePoints(tag, a);
      if (!cls.includes('edge')) { problems.push(`the ${tag} at ${pts[0]} has no class="edge", so nothing checks where it runs`); continue; }
      const what = `edge "${tag === 'line' ? pts.join(' ') : a.d}"`;
      if (/[^MLHVQZ\d\s.,-]/i.test(a.d || '')) problems.push(`${what} uses a curve; use M, L, H, V and Q corners`);
      if (pts.length < 2) continue;
      if (off(...pts.flat())) problems.push(`${what} is off the 4px grid`);
      edges.push({ what, pts, segs: pts.slice(1).map((p, k) => [pts[k], p]).filter(([p, q]) => p[0] !== q[0] || p[1] !== q[1]) });
    }
  }

  const meets = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const inside = (a, b, pad = 0) => a.x0 >= b.x0 + pad && a.x1 <= b.x1 - pad && a.y0 >= b.y0 + pad && a.y1 <= b.y1 - pad;
  const segBox = ([p, q]) => ({ x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]) + 0.01, y0: Math.min(p[1], q[1]), y1: Math.max(p[1], q[1]) + 0.01 });
  const segHits = (s, b) => meets(segBox(s), b);
  const near = ([x, y], b, d) => x >= b.x0 - d && x <= b.x1 + d && y >= b.y0 - d && y <= b.y1 + d;
  const onBorder = (p, g) => near(p, g, 8) && !(p[0] > g.x0 + 8 && p[0] < g.x1 - 8 && p[1] > g.y0 + 8 && p[1] < g.y1 - 8);
  const pairs = (list, fn) => list.forEach((a, i) => list.slice(i + 1).forEach((b) => fn(a, b)));

  // AWS draws these on the VPC border, so they and their names may cross that one.
  const straddles = (i, g) => /^Res_Amazon-VPC_(Internet-Gateway|VPN-Gateway|Endpoints)_/.test(i.what) && g.stroke === '#8C4FFF';

  // Off the page.
  const page = { x0: 0, y0: 0, x1: W, y1: H };
  for (const b of [...icons, ...groups, ...labels, ...dots]) if (!inside(b, page)) problems.push(`${b.what} runs off the canvas`);

  // Edges: through an icon or a node's text, ending in an icon or in empty space, diagonal, or on top of one another.
  const solid = [...icons, ...labels.filter((l) => !l.cls.includes('elabel') && !dots.some((d) => meets(l, d)))];
  for (const e of edges) {
    if (e.segs.some(([p, q]) => p[0] !== q[0] && p[1] !== q[1])) problems.push(`${e.what} has a diagonal segment`);
    const ends = [e.pts[0], e.pts.at(-1)];
    if (masks.some((m) => ends.some((p) => near(p, m, 0)))) problems.push(`${e.what} has an end hidden under a mask; make the mask smaller`);
    for (const b of solid) {
      if (icons.includes(b) && ends.some(([x, y]) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1)) problems.push(`${e.what} ends inside ${b.what}; stop 4px short of it`);
      else if (e.segs.some((s) => segHits(s, b))) problems.push(`${e.what} passes through ${b.what}`);
    }
    for (const l of labels) // an edge label may sit on a line only when a mask cuts the line behind it
      if (l.cls.includes('elabel') && e.segs.some((s) => segHits(s, l)) && !masks.some((m) => inside(l, m, -8))) problems.push(`${e.what} runs through ${l.what}; move the label or put a mask behind it`);
    const held = ends.map((p) => icons.some((i) => near(p, i, 12)) || groups.some((g) => onBorder(p, g)) ||
      edges.some((o) => o !== e && o.segs.some((s) => near(p, segBox(s), 4))));
    const sample = e.segs.length === 1 && Math.abs(ends[0][0] - ends[1][0]) + Math.abs(ends[0][1] - ends[1][1]) <= 48; // a legend sample
    e.sample = sample && !held.some(Boolean);
    if (!held.every(Boolean) && !e.sample)
      problems.push(`${e.what} ends in empty space at ${ends[held.indexOf(false)]}; end it at an icon, a group border or another edge`);
  }
  // A mask hides the line behind its own label and nothing else.
  for (const m of masks) {
    const own = labels.filter((l) => meets(l, m)), at = `the mask at ${m.x0},${m.y0}`;
    for (const e of edges) if (e.segs.some((s) => segHits(s, m)) && !own.some((l) => e.segs.some((s) => segHits(s, l)))) problems.push(`${at} cuts ${e.what}; make it smaller or move its label`);
    for (const g of groups) if (meets(m, g) && !inside(m, g, 1) && !icons.some((i) => meets(i, m) && straddles(i, g))) problems.push(`${at} cuts the border of ${g.what}; make it smaller or move its label`);
  }
  pairs(edges, (a, b) => {
    let gap = Infinity, cross = false;
    for (const s of a.segs) for (const t of b.segs) {
      const v = (g) => (g[0][0] === g[1][0] ? 0 : g[0][1] === g[1][1] ? 1 : -1); // the axis a segment holds still on
      const [i, j] = [v(s), v(t)];
      if (i < 0 || j < 0) continue;
      const span = (g, k) => [Math.min(g[0][k], g[1][k]), Math.max(g[0][k], g[1][k])];
      if (i === j) {
        const [[a0, a1], [b0, b1]] = [span(s, 1 - i), span(t, 1 - i)];
        if (Math.min(a1, b1) - Math.max(a0, b0) > 16) gap = Math.min(gap, Math.abs(s[0][i] - t[0][i]));
      } else {
        const [[a0, a1], [b0, b1]] = [span(s, 1 - i), span(t, 1 - j)];
        if (t[0][j] > a0 && t[0][j] < a1 && s[0][i] > b0 && s[0][i] < b1) cross = true;
      }
    }
    if (gap < 16) problems.push(`${a.what} and ${b.what} run ${gap ? `${gap}px apart` : 'on top of each other'}; keep 16px between them`);
    else if (cross) notes.push(`${a.what} crosses ${b.what}`);
  });

  const rides = (l, g) => icons.some((i) => straddles(i, g) && meets(i, g) && !inside(i, g) && Math.abs((l.x0 + l.x1 - i.x0 - i.x1) / 2) <= 2 && l.y0 > i.y1 && l.y1 <= i.y1 + 40);

  // Text on text, text on an icon, and a node's text or an edge label across a group border.
  pairs(labels, (a, b) => { if (meets(a, b)) problems.push(`${a.what} overlaps ${b.what}`); });
  pairs(icons, (a, b) => { if (meets(a, b)) problems.push(`${a.what} overlaps ${b.what} at ${b.x0},${b.y0}`); });
  for (const l of labels) {
    for (const i of icons) if (meets(l, i)) problems.push(`${l.what} overlaps ${i.what}`);
    if (l.cls.some((c) => ['name', 'sub', 'elabel'].includes(c)))
      for (const g of groups) if (meets(l, g) && !inside(l, g) && !rides(l, g)) problems.push(`${l.what} crosses the border of ${g.what}`);
    if (!dots.some((d) => meets(l, d)) && contrast(l.fill, paper) < 4.5) notes.push(`${l.what} is hard to read: ${l.fill} on ${paper} is under 4.5:1`);
    if (l.cls.includes('elabel') && l.text.length > 14) notes.push(`${l.what} is over 14 characters; shorten it or number the step`);
  }
  // The source is committed and published too, so its attributes and comments count as much as its labels.
  for (const [what, text] of [...labels.map((l) => [l.what, l.text]), ['the <title>', title], ['the <desc>', desc], ...comments.map((c) => ['a comment', c]), ...items.filter((i) => i.a.from).map((i) => ['a from="…"', i.a.from])])
    if (/\b\d{12}\b|\barn:aws/.test(text)) (allowIds ? notes : problems).push(`${what} shows an account ID or an ARN; take it out, or pass --allow-ids if the person asked for it`);
  if (SECRET.test(raw)) problems.push('something in the source looks like a secret (a key, a token or a password); take it out');
  const nodes = icons.filter((i) => !i.corner).length, lines = edges.filter((e) => !e.sample).length;
  if (nodes > 12) notes.push(`${nodes} nodes; over 12, split the picture unless they repeat one pattern`);
  if (lines > 14) notes.push(`${lines} edges; over 14, remove some or split the picture`);

  // Containment. AWS draws Auto Scaling and security groups across subnets.
  const spans = (g) => ['#ED7100', '#DD344C'].includes(g.stroke);
  pairs(groups, (a, b) => {
    if (!meets(a, b) || spans(a) || spans(b)) return;
    const [inner, outer] = inside(a, b) ? [a, b] : [b, a];
    if (!inside(inner, outer)) problems.push(`${a.what} and ${b.what} overlap; nest one in the other or separate them`);
    else if (!inside(inner, outer, 16)) problems.push(`${inner.what} sits less than 16px inside ${outer.what}`);
  });
  for (const i of icons.filter((i) => !i.corner))
    for (const g of groups) if (!straddles(i, g) && meets(i, g) && !inside(i, g, 16)) problems.push(`${i.what} ${inside(i, g) ? 'sits less than 16px inside' : 'crosses the border of'} ${g.what}`);
  return { problems: [...new Set(problems)], notes: [...new Set(notes)] };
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

// Short names (s3, sqs, alb) come from the Lede pack beside this folder, which already maps them to AWS's file names.
// A resource type (AWS::Lambda::Function) is looked up by its service.
function find(terms) {
  const index = load();
  let aliases = {};
  try { ({ aliases } = JSON.parse(fs.readFileSync(new URL('../aws.pack.json', import.meta.url), 'utf8'))); } catch { /* the helper works alone */ }
  const long = terms.map((t) => {
    const short = (t.match(/^AWS::(\w+)/)?.[1] ?? t).toLowerCase().replace(/^(aws|amazon)[ -]/, '');
    return Object.hasOwn(aliases, short) ? aliases[short] : short;
  });
  const all = search(index, long.join(' '));
  if (all.length) return console.log(all.join('\n'));
  for (const [k, t] of long.entries()) console.log(`${terms[k]}: ${search(index, t).join(', ') || `no match. Close: ${suggest(index, t)}`}`);
}

function report(cmd, { problems, notes }) {
  if (notes.length) console.error(`notes:\n- ${notes.join('\n- ')}`);
  if (problems.length) die(`${cmd} failed:\n- ${problems.join('\n- ')}`);
}

// Lints a source for a command, with its icon names when `index` is given, and returns it parsed.
function linted(cmd, src, index) {
  const doc = parse(src), result = lint(doc, ALLOW_IDS);
  const names = new Set(doc.items.filter((i) => i.tag === 'aws-icon').map((i) => i.a.name || ''));
  if (index) for (const name of names) if (!Object.hasOwn(index, name)) result.problems.push(`unknown icon "${name}". Close: ${suggest(index, name)}`);
  report(cmd, result);
  return doc;
}

function check(inputs) {
  const dir = iconsDir(), index = dir && hasIcons(dir) ? load() : null;
  const docs = inputs.map((input) => {
    const doc = linted(`check ${input}`, source(input), index);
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
    const shown = n.labels.map((t) => t.text).join(', ');
    const thing = { file, n, shown, icon: n.it.a.name };
    const key = n.it.a.from ? `from ${n.it.a.from.split(',').map((s) => s.trim()).sort().join()}` : flat(shown);
    const first = seen.get(key) ?? seen.set(key, thing).get(key);
    if (first.shown !== shown) problems.push(`"${first.shown}" in ${first.file} is "${shown}" in ${file}; use one name`);
    if (first.icon !== thing.icon) problems.push(`"${shown}" has ${first.icon} in ${first.file} and ${thing.icon} in ${file}`);
    return [key, thing];
  })));
  things.forEach((a, i) => things.slice(i + 1).forEach((b) => {
    const both = [...a.keys()].filter((k) => b.has(k));
    both.forEach((k, j) => both.slice(j + 1).forEach((l) => {
      const across = (m) => m.get(k).n.x - m.get(l).n.x;
      if (across(a) * across(b) < 0) notes.push(`"${a.get(k).shown}" and "${a.get(l).shown}" change sides between ${a.get(k).file} and ${b.get(k).file}`);
    }));
  }));
  return { problems: [...new Set(problems)], notes };
}

function embed(input, output, dark) {
  if (path.resolve(input) === path.resolve(output)) die('embed writes a second file: the source keeps its <aws-icon> placeholders');
  const index = load(), src = source(input, dark);
  linted('embed', src, index);
  let count = 0;
  const svg = src.replace(/<!--[\s\S]*?-->|<aws-icon\b[^>]*?(?:\/>|>\s*<\/aws-icon>)/g, (tag) => {
    if (tag.startsWith('<!--')) return /^<!--\s*left out:/i.test(tag) ? '' : tag; // a note for `compare`, not for the reader
    const { name, x, y, size } = attrs(tag);
    count++;
    return `<image x="${x}" y="${y}" width="${size}" height="${size}" href="data:image/svg+xml;base64,${fs.readFileSync(index[name]).toString('base64')}"/>`;
  });
  fs.writeFileSync(output, svg);
  console.log(`${output}: ${count} icons embedded, ${(svg.length / 1024).toFixed(1)} KB`);
}

async function png(input, output) {
  // Playwright from beside this file (or NODE_PATH), or from the project the command runs in.
  let chromium;
  for (const base of [import.meta.url, path.resolve('package.json')])
    for (const name of ['playwright', 'playwright-core', '@playwright/test'])
      try { chromium ??= createRequire(base)(name).chromium; } catch { /* try the next */ }
  if (!chromium) die('Playwright is not installed. Add it with `npm i -D playwright && npx playwright install chromium`, or open the SVG in a browser instead; the SVG is complete without it.');
  const browser = await chromium.launch().catch((e) => { throw new Error(`Playwright could not start Chromium (${e.message.split('\n')[0]}). Try \`npx playwright install chromium\`.`); });
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  if (input.endsWith('.html')) { // a built page, such as a Lede page: the whole page
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.goto(`file://${path.resolve(input)}`);
    await page.screenshot({ path: output, fullPage: true });
  } else {
    // As an <img>, the way a README shows it: strict XML, no script, nothing fetched.
    await page.setContent('<body style="margin:0"><img style="display:block"></body>');
    const img = page.locator('img');
    const shown = await img.evaluate((el, src) => { el.src = src; return el.decode().then(() => true, () => false); }, `data:image/svg+xml;base64,${fs.readFileSync(input).toString('base64')}`);
    if (!shown) { await browser.close(); die(`${input} does not display: it is not valid SVG`); }
    await img.screenshot({ path: output });
  }
  await browser.close();
  console.log(output);
}

// The source SVG as a draw.io file: icons become image shapes holding the same untouched icon, each node's name and
// sublabel ride on its icon, edges are connectors bound to the icons at both ends, and everything else keeps its place.
function drawio(input, output, dark) {
  const index = load();
  const { items, look: raw, title, W, H } = linted('drawio', source(input, dark), index);
  // These values go into draw.io's own style strings, so only plain colours, numbers and names pass.
  const look = (a) => Object.fromEntries(Object.entries(raw(a)).filter(([k, v]) => k.startsWith('marker') || /^[\w#.,% -]+$/.test(v)));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const paper = items.find((i) => isPaper(i, W, H))?.a.fill?.toUpperCase() || '#FFFFFF';

  const { nodes: icons, at: hit } = structure({ items, look });
  const nodeOf = new Map(icons.map((i) => [i.it, i])), owned = new Set(icons.flatMap((i) => i.labels));
  const ids = new Map(icons.map((i, n) => [i, `icon-${n + 1}`]));
  const font = 'fontFamily=Helvetica;';
  const cells = [];
  const num = (v, d) => (v === undefined || v === 'none' ? d : parseFloat(v));
  const dash = (c) => (c['stroke-dasharray'] && c['stroke-dasharray'] !== 'none' ? `dashed=1;dashPattern=${c['stroke-dasharray'].replace(/,/g, ' ')};` : '');
  // A shape belongs to the smallest group around it, so moving a group moves what is in it; its position is relative to that group.
  const groups = items.filter((i) => i.tag === 'rect' && look(i.a).stroke && look(i.a).stroke !== 'none')
    .map((i, k) => ({ it: i, id: `group-${k + 1}`, x: +i.a.x, y: +i.a.y, w: +i.a.width, h: +i.a.height })).sort((a, b) => a.w * a.h - b.w * b.h);
  const place = (x, y, w, h) => {
    const g = groups.find((o) => o.w * o.h > w * h && x >= o.x && y >= o.y && x + w <= o.x + o.w && y + h <= o.y + o.h);
    return `parent="${g?.id || 1}"><mxGeometry x="${x - (g?.x || 0)}" y="${y - (g?.y || 0)}" width="${w}" height="${h}" as="geometry"/>`;
  };
  // An edge may end at a group (a transit gateway to a VPC): just outside its border, as at an icon.
  const border = ([x, y]) => groups.find((g) => x >= g.x - 8 && x <= g.x + g.w + 8 && y >= g.y - 8 && y <= g.y + g.h + 8 && !(x > g.x && x < g.x + g.w && y > g.y && y < g.y + g.h));
  let n = 0;
  for (const it of items) {
    const c = look(it.a);
    if (it.tag === 'aws-icon') {
      const node = nodeOf.get(it);
      const data = fs.readFileSync(index[it.a.name]).toString('base64');
      const label = node.labels.map((t) => {
        const l = look(t.a);
        return `<div style="font-size:${num(l['font-size'], 12)}px;font-weight:${l['font-weight'] || 400};color:${l.fill || '#232F3E'}">${esc(t.text)}</div>`;
      }).join('');
      cells.push(`<mxCell id="${ids.get(node)}" value="${esc(label)}" style="shape=image;image=data:image/svg+xml,${data};aspect=fixed;imageAspect=1;html=1;verticalLabelPosition=bottom;verticalAlign=top;labelPosition=center;align=center;spacingTop=2;whiteSpace=nowrap;${font}" vertex="1" ${place(node.x, node.y, node.s, node.s)}</mxCell>`);
    } else if (it.tag === 'rect') {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => num(it.a[k], 0));
      const stroke = c.stroke && c.stroke !== 'none' ? c.stroke : null;
      if (!stroke && (isPaper(it, W, H) || c.fill?.toUpperCase() === paper)) continue; // the paper and the masks under edge labels
      cells.push(`<mxCell id="${groups.find((g) => g.it === it)?.id || `shape-${++n}`}" value="" style="rounded=0;${stroke ? 'container=1;collapsible=0;recursiveResize=0;' : ''}fillColor=${c.fill && c.fill !== 'none' ? c.fill : 'none'};strokeColor=${stroke || 'none'};strokeWidth=${num(c['stroke-width'], 1)};${dash(c)}html=1;" vertex="1" ${place(x, y, w, h)}</mxCell>`);
    } else if (it.tag === 'circle') {
      const [cx, cy, r] = ['cx', 'cy', 'r'].map((k) => num(it.a[k], 0));
      cells.push(`<mxCell id="shape-${++n}" value="" style="ellipse;fillColor=${c.fill || '#000000'};strokeColor=${c.stroke || 'none'};html=1;" vertex="1" parent="1"><mxGeometry x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}" as="geometry"/></mxCell>`);
    } else if (it.tag === 'text' && !owned.has(it)) {
      const size = num(c['font-size'], 12), anchor = c['text-anchor'] || 'start';
      const w = Math.ceil(it.text.length * size * 0.62) + 4, h = Math.ceil(size * 1.4);
      const x = +it.a.x - (anchor === 'middle' ? w / 2 : anchor === 'end' ? w : 0), y = +it.a.y - size * 1.05;
      const align = { start: 'left', middle: 'center', end: 'right' }[anchor];
      cells.push(`<mxCell id="text-${++n}" value="${esc(esc(it.text))}" style="text;html=1;align=${align};verticalAlign=middle;spacing=0;whiteSpace=nowrap;fontSize=${size};fontStyle=${num(c['font-weight'], 400) >= 600 ? 1 : 0};fontColor=${c.fill || '#232F3E'};${font}" vertex="1" ${(it.a.class || '').split(/\s+/).includes('group') ? place(Math.round(x), Math.round(y), w, h) : `parent="1"><mxGeometry x="${Math.round(x)}" y="${Math.round(y)}" width="${w}" height="${h}" as="geometry"/>`}</mxCell>`);
    } else if (it.tag === 'path' || it.tag === 'line') {
      const pts = edgePoints(it.tag, it.a);
      if (pts.length < 2) continue;
      const [first, last] = [pts[0], pts.at(-1)];
      // Keep only the points where the line turns.
      const corners = pts.slice(1, -1).filter(([px, py], k) => {
        const [[ax, ay], [bx, by]] = [pts[k], pts[k + 2]];
        return (px - ax) * (by - py) !== (py - ay) * (bx - px);
      });
      const from = hit(first) ?? border(first), to = hit(last) ?? border(last);
      const share = (v, size) => Math.min(1, Math.max(0, v / size)).toFixed(3);
      const end = (i, [px, py], side) => i ? `${side}X=${share(px - i.x, i.w ?? i.s)};${side}Y=${share(py - i.y, i.h ?? i.s)};${side}Perimeter=0;` : '';
      const arrow = (m) => (m && m !== 'none' ? 'open' : 'none');
      const style = `edgeStyle=orthogonalEdgeStyle;rounded=1;arcSize=16;html=1;endArrow=${arrow(c['marker-end'])};startArrow=${arrow(c['marker-start'])};endSize=6;startSize=6;strokeColor=${c.stroke || '#232F3E'};strokeWidth=${num(c['stroke-width'], 1)};${dash(c)}${end(from, first, 'exit')}${end(to, last, 'entry')}`;
      const pointsXml = corners.map(([px, py]) => `<mxPoint x="${px}" y="${py}"/>`).join('');
      cells.push(`<mxCell id="edge-${++n}" value="" style="${style}" edge="1" parent="1"${from ? ` source="${from.id ?? ids.get(from)}"` : ''}${to ? ` target="${to.id ?? ids.get(to)}"` : ''}><mxGeometry relative="1" as="geometry">` +
        `${from ? '' : `<mxPoint x="${first[0]}" y="${first[1]}" as="sourcePoint"/>`}${to ? '' : `<mxPoint x="${last[0]}" y="${last[1]}" as="targetPoint"/>`}` +
        `${pointsXml ? `<Array as="points">${pointsXml}</Array>` : ''}</mxGeometry></mxCell>`);
    }
  }
  const xml = `<mxfile host="aws-icons.mjs">\n  <diagram name="${esc(title || 'Diagram')}" id="diagram-1">\n    <mxGraphModel dx="${W}" dy="${H}" grid="0" gridSize="4" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="${W}" pageHeight="${H}" math="0" shadow="0"${paper === '#FFFFFF' ? '' : ` background="${paper}"`}>\n      <root>\n        <mxCell id="0"/>\n        <mxCell id="1" parent="0"/>\n` +
    cells.map((c) => `        ${c}\n`).join('') + '      </root>\n    </mxGraphModel>\n  </diagram>\n</mxfile>\n';
  fs.writeFileSync(output, xml);
  const bound = cells.filter((c) => / source="\S+" target="\S+"/.test(c)).length;
  console.log(`${output}: ${icons.length} icons, ${bound} bound connectors, ${(xml.length / 1024).toFixed(1)} KB`);
}

const ALLOW_IDS = process.argv.includes('--allow-ids');

async function main([cmd, ...rest]) {
  const dark = rest.includes('--dark');
  const args = rest.filter((a) => a !== '--dark' && a !== '--allow-ids');
  if (cmd === 'fetch') console.log(await fetchIcons(args.includes('--update')).catch((e) => die(`fetch failed: ${e.message}`)));
  else if (cmd === 'find' && args.length) find(args);
  else if (cmd === 'check' && args.length) check(args);
  else if (cmd === 'embed' && args.length === 2) embed(...args, dark);
  else if (cmd === 'png' && args.length === 2) await png(...args).catch((e) => die(`png failed: ${e.message}`));
  else if (cmd === 'drawio' && args.length === 2) drawio(...args, dark);
  else die(USAGE);
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
