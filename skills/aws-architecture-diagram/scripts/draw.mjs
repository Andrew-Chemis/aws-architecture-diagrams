#!/usr/bin/env node
// draw.mjs: turns a short layout file into a finished diagram: places it on a grid, routes and labels the lines, checks it, puts the icons in.
//   draw.mjs <diagram.txt> [--drawio] [--dark] [--traffic]     writes diagram.src.svg, diagram.svg and diagram.png beside it; --dark writes diagram-dark.svg and .png
// The format is in SKILL.md.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { aliases, drawio, embed, fetchIcons, leaks, load, NO_BROWSER, png, search, unalias } from './aws-icons.mjs';
import { wide, ZONE_GAP } from './layout.mjs';
import { frame, meets, placeLabels, route, strips } from './route.mjs';
import { badge, COLORS, esc, flow, INK, legend, MUTED, nameService, numbered, OUTLINES, page, RED, tokens as words, up } from './text.mjs';
import * as journey from './journey.mjs';
import { rows as trafficRows } from './traffic.mjs';
import * as vpc from './vpc.mjs';

// kind: [icon, border, dash, fill]
const GROUPS = {
  cloud: ['AWS-Cloud-logo_32', INK], account: ['AWS-Account_32', '#E7157B'], region: ['Region_32', '#00A4A6', '3 3'], az: [null, '#00A4A6', '6 4'],
  vpc: ['Virtual-private-cloud-VPC_32', '#8C4FFF'], public: ['Public-subnet_32', '#7AA116', null, '#F2F6E8'], private: ['Private-subnet_32', '#00A4A6', null, '#E6F6F7'],
  sg: [null, '#DD344C'], asg: ['Auto-Scaling-group_32', '#ED7100', '6 4'], datacenter: ['Corporate-data-center_32', '#7D8998'], group: [null, '#7D8998', '6 4', '#F6F8FA'],
};
const ACTORS = { user: 'Res_User_48_Light', developer: 'Res_User_48_Light', users: 'Res_Users_48_Light', client: 'Res_Client_48_Light', internet: 'Res_Internet_48_Light', git: 'Res_Git-Repository_48_Light', github: 'Res_Git-Repository_48_Light',
  nat: 'Res_Amazon-VPC_NAT-Gateway_48', igw: 'Res_Amazon-VPC_Internet-Gateway_48', endpoint: 'Res_Amazon-VPC_Endpoints_48', alb: 'Res_Elastic-Load-Balancing_Application-Load-Balancer_48', nlb: 'Res_Elastic-Load-Balancing_Network-Load-Balancer_48', rule: 'Res_Amazon-EventBridge_Rule_48',
  vpc: 'Arch_Amazon-Virtual-Private-Cloud_48', eni: 'Res_Amazon-VPC_Elastic-Network-Interface_48', 'firewall-endpoint': 'Res_AWS-Network-Firewall_Endpoints_48',
  mwaa: 'Arch_Amazon-Managed-Workflows-for-Apache-Airflow_48', airflow: 'Arch_Amazon-Managed-Workflows-for-Apache-Airflow_48' };

// The names of zones and subnets take the colour of their box, darkened where it is too light to read.
const TITLES = { az: '#007F80', public: '#56740D', private: '#007F80' };

export function read(text) {
  const doc = { title: '', subtitle: '', notes: [], flows: [], items: new Map(), edges: [], ways: [] }, open = [], errors = [];
  text.split('\n').forEach((line, i) => {
    const fail = (m) => errors.push(`line ${i + 1}: ${m}`);
    const { strings, bare, first } = words(line);
    if (first === undefined || first.startsWith('#')) return;
    const [a, b, c] = bare;
    if (a === '}') { if (!open.pop()) fail('a } with nothing open'); return; }
    if (['title', 'subtitle', 'note', 'flow'].includes(a) && bare.some((w) => /^@\d/.test(w))) return fail(`"${a}" is a word of this file; give the thing another id`);
    if (a === 'title' || a === 'subtitle') { doc[a] = strings[0] ?? line.trim().slice(a.length + 1); return; }
    if (a === 'note') { doc.notes.push(strings[0] ?? line.trim().slice(5)); return; }
    if (a === 'way' && !strings.length) { doc.ways.push({ ids: bare.slice(1).filter((w) => w !== '->'), line: i + 1 }); return; }
    if (a === 'flow') { doc.flows.push(flow(bare, strings)); return; }
    if (['->', '<->', '<-'].includes(b)) {
      const [from, to] = b === '<-' ? [c, a] : [a, c];
      doc.edges.push({ from, to, both: b === '<->', rest: bare.slice(3), lines: strings, line: i + 1 });
      return;
    }
    if (!b) return fail(`cannot read "${line.trim()}"`);
    if (doc.items.has(a)) return fail(`"${a}" is used twice`);
    const [kind, icon] = b.split(':'), at = bare.find((w) => w.startsWith('@')), cells = at?.match(/^@(\d+)(?:-(\d+))?,(\d+)(?:-(\d+))?$/);
    if (at && !cells) fail(`${at} is not a place; write @column,row or @1-2,3-4`);
    if (cells && (+cells[1] > +(cells[2] ?? cells[1]) || +cells[3] > +(cells[4] ?? cells[3]))) return fail(`${at} runs backwards; write the lower number first`);
    const item = { id: a, type: open.at(-1)?.kind === 'list' ? 'row' : ['card', 'list'].includes(kind) ? 'card' : GROUPS[kind] ? 'group' : 'node', kind, icon: ['card', 'list'].includes(kind) ? icon : GROUPS[kind] ? null : b, lines: strings, kids: [], parent: open.at(-1) ?? null, line: i + 1,
      color: bare.slice(2).map((w) => COLORS[w]).find(Boolean), from: bare.find((w) => w.startsWith('from:'))?.slice(5) };
    if (cells) { const [, c1, c2 = c1, r1, r2 = r1] = cells; item.cells = { c1: +c1, c2: +c2, r1: +r1, r2: +r2 }; }
    doc.items.set(a, item);
    item.parent?.kids.push(item);
    if (item.type === 'row' && (cells || !item.icon || bare.at(-1) === '{')) fail(`"${a}" is in a list, which holds services one under the other: no place, no box`);
    if (item.type === 'row' && strings.length > 2) fail(`"${a}" is in a list: a name and one line`);
    if (bare.at(-1) === '{') { open.push(item); item.box = kind !== 'list'; }
    if (bare.at(-1) === '}') item.box = true;
    if (item.type === 'group') item.box = true;
    // An address range goes under the name, which keeps the title narrow enough for a line to come down beside it.
    const range = ['vpc', 'public', 'private'].includes(kind) && item.lines.length === 1 && item.lines[0].match(/^(.+?),? (\d+\.\d+\.[\d./, -]+)$/);
    if (range) item.lines = range.slice(1);
    if (!item.lines.length) item.lines = ['node', 'row'].includes(item.type) ? [a] : [];
  });
  if (open.length) errors.push(`"${open.at(-1).id}" is never closed`);
  if (!doc.items.size) errors.push('nothing to draw: a file needs at least one thing, such as fn lambda "Orders" @1,1');
  for (const l of doc.items.values()) if (l.kind === 'list' && !l.kids.length) errors.push(`line ${l.line}: the list "${l.id}" is empty; name what is in it`);
  if (!doc.flows.length) doc.flows.push({ id: '', name: '', color: INK, dash: null });
  for (const e of doc.edges) {
    for (const end of [e.from, e.to]) if (!doc.items.has(end)) errors.push(`line ${e.line}: nothing is called "${end}"`);
    Object.assign(e, numbered(e.rest, doc.flows));
    if (e.no && !e.lines.length) e.lines = [''];
    e.style = e.flow ? doc.flows.find((f) => f.id === e.flow) : doc.flows[0];
    if (!e.style) errors.push(`line ${e.line}: no flow is called "${e.flow}"`);
  }
  const join = (list) => ({ c1: Math.min(...list.map((l) => l.c1)), c2: Math.max(...list.map((l) => l.c2)), r1: Math.min(...list.map((l) => l.r1)), r2: Math.max(...list.map((l) => l.r2)) });
  const span = (item) => {
    const all = [...item.kids.map(span), item.cells].filter(Boolean);
    if (!all.length) { errors.push(`line ${item.line}: "${item.id}" has no place; add @column,row`); return null; }
    return (item.cells = join(all));
  };
  // A list is one card to the grid, whatever is in it.
  for (const l of doc.items.values()) if (l.kind === 'list') { l.rows = l.kids; l.kids = []; }
  for (const item of doc.items.values()) if (!item.parent) span(item);
  for (const l of doc.items.values()) for (const q of l.rows ?? []) q.cells = l.cells;
  // A service is an icon with its name under it, as AWS draws it. Outside zones, one no line reaches is worth a note.
  const zoned = [...doc.items.values()].filter((i) => i.kind === 'az').map((z) => z.parent ?? z);
  for (const i of doc.items.values()) if (i.type === 'node' && !/_Light$/.test(ACTORS[i.icon.toLowerCase()]) && !zoned.some((z) => isIn(i, z))) {
    i.service = true;
    if (i.cells && (i.cells.c1 < i.cells.c2 || i.cells.r1 < i.cells.r2)) i.type = 'card'; // over several places it is a card, so lines run straight to it from each
  }
  const leaves = [...doc.items.values()].filter((i) => !i.box && i.cells && i.type !== 'row');
  // A group that lies over things in other boxes, such as a security group across two zones: an outline round them.
  for (const g of doc.items.values()) if (g.type === 'group' && !['public', 'private'].includes(g.kind) && !g.kids.length && g.cells && leaves.some((l) => l.cells.c1 >= g.cells.c1 && l.cells.c2 <= g.cells.c2 && l.cells.r1 >= g.cells.r1 && l.cells.r2 <= g.cells.r2 && l.parent !== g.parent)) g.over = true;
  // An internet gateway in the row above its VPC's zones sits on the VPC's border between them, and the zones reach out of the VPC, as AWS draws it.
  for (const v of doc.items.values()) {
    const zones = v.kind === 'vpc' ? v.kids.filter((k) => k.kind === 'az' && k.cells) : [], gate = v.kids.find((k) => /^igw$|Internet-Gateway/.test(k.icon ?? '') && k.cells);
    if (zones.length < 2 || !gate || gate.cells.r1 !== gate.cells.r2) continue;
    const top = Math.min(...zones.map((z) => z.cells.r1)), sorted = zones.toSorted((a, b) => a.cells.c1 - b.cells.c1);
    if (sorted.some((z, i) => i && z.cells.c1 <= sorted[i - 1].cells.c2) || zones.some((z) => z.cells.r1 !== top || z.cells.r2 !== v.cells.r2) || gate.cells.r1 >= top) continue;
    const ends = [sorted[0].cells.c1, sorted.at(-1).cells.c2], mid = gate.cells.c1 + gate.cells.c2;
    if (v.cells.r1 !== gate.cells.r1 || mid !== ends[0] + ends[1] || sorted.some((z) => gate.cells.c1 === gate.cells.c2 && gate.cells.c1 >= z.cells.c1 && gate.cells.c1 <= z.cells.c2)) continue;
    if (leaves.some((l) => l !== gate && isIn(l, v) && l.cells.r1 < top)) continue;
    gate.beside = v.gated = true;
    gate.next = sorted.find((z) => z.cells.c1 >= mid / 2);
    // The line that comes in already says what goes on to both zones.
    for (const e of doc.edges.filter((q) => q.from === gate.id)) if (doc.edges.some((q) => q.to === gate.id && String(q.lines) === String(e.lines))) e.lines = e.no ? [''] : [];
    for (const z of zones) { z.out = v; z.cells = { ...z.cells, r1: gate.cells.r1 }; }
  }
  // Zones one above the other are bands of one length, whatever each holds.
  for (const v of doc.items.values()) {
    const bands = stacked(v.kids?.filter((k) => k.kind === 'az' && k.cells) ?? []);
    for (const z of bands) z.cells = { ...z.cells, c1: Math.min(...bands.map((b) => b.cells.c1)), c2: Math.max(...bands.map((b) => b.cells.c2)) };
  }
  for (const w of doc.ways) w.stops = follow(w, doc, errors);
  trim(doc, leaves);
  // Between a list and the bus under it, the words say which way an event goes, not only the arrow.
  for (const e of doc.edges) {
    const [a, b] = [doc.items.get(e.from), doc.items.get(e.to)], bus = (i) => i?.type === 'card' && /eventbridge/i.test(i.icon ?? '');
    if (e.lines.length && !e.both && ![a, b].some((i) => i?.rows && i.cells.c1 < i.cells.c2) && ((a?.rows && bus(b)) || (bus(a) && b?.rows))) { e.head = true; e.lines = [a.rows ? 'publishes' : 'consumes', ...e.lines]; }
  }
  leaves.forEach((a, i) => leaves.slice(i + 1).forEach((b) => {
    if (a.cells.c1 <= b.cells.c2 && b.cells.c1 <= a.cells.c2 && a.cells.r1 <= b.cells.r2 && b.cells.r1 <= a.cells.r2) errors.push(`"${a.id}" and "${b.id}" share a place`);
  }));
  return { doc, errors };
}

/** The stops of a way, each with the line of the map that leads to it: a way says nothing that the map does not. */
function follow({ ids, line }, doc, errors) {
  const all = [...doc.items.values()];
  const same = (p, q) => covers(p, q) || covers(q, p), stops = [];
  if (ids.length < 2) errors.push(`line ${line}: a way is two stops or more: way internet alb service db`);
  for (const id of ids) {
    const item = doc.items.get(id), before = stops.at(-1)?.item;
    if (!item) { errors.push(`line ${line}: nothing is called "${id}"`); return []; }
    const inside = item.icon || !(['card', 'group', 'list'].includes(item.kind) || item.over) ? [] : all.filter((i) => i !== item && i.icon && (i.type === 'row' ? i.parent === item : covers(item, i)));
    const icon = item.icon ? item : inside[0];
    // A security group's outline: the name of what is in it, when that is the same in each zone, and the group in red.
    const shared = item.kind === 'sg' && inside.every((i) => i.lines[0] === icon.lines[0]) && icon?.lines[0];
    const said = shared ? [shared, `sg:${item.lines[0] ?? id}`] : [item.lines[0] ?? id, ...item.lines.slice(1).filter((l) => l.startsWith('sg:'))];
    if (!icon) errors.push(`line ${line}: "${id}" has no icon to show; name the service in it`);
    const joins = (p, q) => doc.edges.find((e) => { const [f, t] = [doc.items.get(e.from), doc.items.get(e.to)]; return f && t && ((p(f, before) && p(t, item)) || (q && e.both && p(t, before) && p(f, item))); });
    const by = before && (joins((x, y) => x === y, true) ?? joins(same, true));
    if (before && !by) errors.push(`line ${line}: no line goes from "${before.id}" to "${id}"; a way follows the lines of the map`);
    stops.push({ item, icon, said, by: by && { edge: by, label: by.lines.join(' ') } });
  }
  return stops;
}

/** The zones from top to bottom when each is wholly under the one before it, and none when they are not. */
function stacked(zones) {
  const all = zones.toSorted((a, b) => a.cells.r1 - b.cells.r1);
  return all.length > 1 && all.every((z, i) => !i || z.cells.r1 > all[i - 1].cells.r2) ? all : [];
}

/** Whether a VPC with its zones side by side stands beside other services: there, zones one above the other let a request run straight. */
const abreast = (doc) => [...doc.items.values()].some((v) => {
  const zones = v.kids?.filter((k) => k.kind === 'az' && k.cells) ?? [];
  return v.kind === 'vpc' && zones.length > 1 && !stacked(zones).length && [...doc.items.values()].some((i) => i.service && !isIn(i, v));
});

/** Zones side by side are drawn equally wide, so a column with nothing in it, there to make one as wide as the other, is not needed and would push what is in it off centre. */
function trim(doc, leaves) {
  const boxes = [...doc.items.values()].filter((i) => i.box && i.cells), zones = boxes.filter((b) => b.kind === 'az');
  if (zones.length < 2) return;
  const has = (c) => leaves.some((l) => l.cells.c1 === c || l.cells.c2 === c);
  const cut = new Map(boxes.map((b) => { let { c1, c2 } = b.cells; while (c2 > c1 && !has(c2)) c2--; while (c1 < c2 && !has(c1)) c1++; return [b, { ...b.cells, c1, c2 }]; }));
  if ([...cut.values()].every((c) => has(c.c1) && has(c.c2))) for (const [b, c] of cut) b.cells = c;
}

/** How wide the label of a line is, with the number of its step in front. */
const text = (e) => (e.no ? BADGE : 0) + Math.max(0, ...e.lines.map((l) => wide(l, SUB)));
const BADGE = 20, NAME = 13, SUB = 11, LINE = 15, PAD = 16, ROW = 40;
/** Where the picture starts, under the title. */
const headroom = (doc) => 40 + (doc.title ? 32 : 0) + (doc.subtitle ? 24 : 0);
/** One service on its own: an icon with its words. */
const single = (i) => i.type === 'node';
const isIn = (item, box) => { for (let p = item; p; p = p.parent) if (p === box) return true; return false; };

const covers = (g, i) => isIn(i, g) || (g.over && i !== g && i.cells && g.cells.c1 <= i.cells.c1 && g.cells.c2 >= i.cells.c2 && g.cells.r1 <= i.cells.r1 && g.cells.r2 >= i.cells.r2);

/** Pixel places for everything: columns and rows as wide as what is in them, with room for the borders and labels between them. */
function place(doc, extra, widen = new Map()) {
  const items = [...doc.items.values()].filter((i) => i.type !== 'row'), boxes = items.filter((i) => i.box), leaves = items.filter((i) => !i.box);
  for (const i of leaves) {
    i.textW = Math.max(0, ...i.lines.map((l, k) => wide(l, k ? SUB : i.type === 'card' ? NAME + 2 : NAME, !k)));
    const n = i.lines.length;
    i.textH = n ? 68 + LINE * (n - 1) : 48; // of icon and text together
    if (i.type === 'node' || i.icon) { i.w = up(Math.max(48, i.textW), 16); i.above = 24; i.below = 24 + (n ? 22 + LINE * (n - 1) + 2 : 0); }
    else { i.w = up(i.textW, 16); i.above = i.below = up((LINE * n) / 2); }
    if (i.beside) { i.w = 48; i.below = 24; }
    if (i.rows) { measure(i, doc.edges); continue; }
    // A long card says what it is beside its icon, which keeps it low.
    i.sideways = i.type === 'card' && i.icon && i.cells.r1 === i.cells.r2 && i.cells.c1 < i.cells.c2 && n < 4;
    if (i.sideways) { i.w = up(i.textW + 100, 16); i.above = i.below = up(Math.max(32, (LINE * n + 16) / 2)); continue; }
    if (i.type === 'card') { i.w += 32; i.above += i.icon ? 16 : 12; i.below += i.icon ? 14 : 12; i.above = up(i.above); i.below = up(i.below); }
  }
  // Lists in one row start level, and so do their first rows.
  for (const l of leaves.filter((i) => i.rows && !i.strip)) l.above = Math.max(...leaves.filter((i) => i.rows && !i.strip && i.cells.r1 === l.cells.r1).map((i) => i.first));
  for (const l of leaves.filter((i) => i.rows && !i.strip)) l.first = l.above;
  // They end level too, so a line from one to the next is straight.
  for (const l of leaves.filter((i) => i.rows && !i.strip && i.cells.r1 === i.cells.r2)) l.below = Math.max(...leaves.filter((i) => i.rows && !i.strip && i.cells.r1 === l.cells.r1 && i.cells.r2 === l.cells.r1).map((i) => i.below));
  for (const b of boxes) {
    b.titleW = wide(b.lines[0] ?? '', NAME, true);
    b.two = b.type === 'group' && GROUPS[b.kind][0] && b.lines.length > 1; // two lines fit beside a corner icon
    b.head = b.lines.length ? 40 + LINE * Math.max(0, b.lines.length - (b.two ? 2 : 1)) : PAD;
    if (b.kind === 'az') b.head = 32;
    b.aisle = b.over && b.cells.c1 < b.cells.c2 && b.cells.r1 === b.cells.r2; // its title goes in the space between the zones
    if (b.aisle) {
      b.tagW = up(Math.max(...b.lines.map((l, k) => wide(l.replace(/^sg:/, ''), k ? 10 : SUB, !k)), 0) + PAD, 16);
      // A line that ends at the outline stops well short of the icons in it.
      b.head = doc.edges.some((e) => doc.items.get(e.to) === b || doc.items.get(e.from) === b) ? 32 : PAD;
    }
    b.head = up(b.head);
    if (!b.aisle) for (const l of b.lines.slice(1)) b.titleW = Math.max(b.titleW, wide(l, SUB));
  }
  // How far a box reaches beyond its cells on one side: its own padding, outside that of every box in it that shares the side.
  const lies = (o) => o.type === 'card' || o.over;
  const apart = (a, b) => a.c1 > b.c2 || b.c1 > a.c2 || a.r1 > b.r2 || b.r1 > a.r2;
  const memo = new Map(), lanes = up(extra.get('side') ?? 0); // room inside the outermost box for lines that go round what is in it
  const reach = (b, side) => {
    const key = `${b.id} ${side}`;
    if (!memo.has(key) && side === 'r1' && b.gated) memo.set(key, -8);
    if (!memo.has(key) && side === 'r1' && b.out) memo.set(key, 32);
    if (!memo.has(key) && side === 'r2' && b.out) memo.set(key, reach(b.out, 'r2') + 24);
    if (!memo.has(key)) {
      const inner = boxes.filter((o) => o !== b && o.cells[side] === b.cells[side] && !isIn(b, o) && (o.out !== b || side[0] === 'c') && !(o.aisle && side[0] === 'c') && (isIn(o, b) || (lies(o) && !lies(b) && !apart(o.cells, b.cells))));
      memo.set(key, (side === 'r1' ? b.head : side === 'r2' && b.foot ? 32 : PAD) + (b.parent || b.type !== 'group' || side[0] === 'r' ? 0 : lanes) + Math.max(0, ...inner.map((o) => reach(o, side))));
      // Groups side by side in one parent start and end level.
      if (side[0] === 'r' && !lies(b)) for (const o of boxes) if (o !== b && o.parent === b.parent && !lies(o) && o.cells[side] === b.cells[side]) memo.set(key, Math.max(memo.get(key), reach(o, side)));
      // So do zones one above the other, left and right.
      if (side[0] === 'c' && b.kind === 'az' && b.parent) { const bands = stacked(b.parent.kids.filter((k) => k.kind === 'az')); if (bands.includes(b)) for (const o of bands) if (o !== b) memo.set(key, Math.max(memo.get(key), reach(o, side))); }
    }
    return memo.get(key);
  };
  const track = (lo, hi, size, base) => {
    const all = [...new Set(items.flatMap((i) => Array.from({ length: i.cells[hi] - i.cells[lo] + 1 }, (_, k) => i.cells[lo] + k)))].sort((a, b) => a - b)
      // A column with nothing of its own between two zones would only push them apart.
      .filter((t) => items.some((i) => i.cells[lo] === t || i.cells[hi] === t) || !boxes.some((b) => b.aisle && b.cells[lo] < t && b.cells[hi] > t));
    const sized = new Map(); let at = 0;
    all.forEach((t, k) => {
      const lead = Math.max(0, ...boxes.filter((b) => b.cells[lo] === t).map((b) => reach(b, lo)));
      const trail = k ? Math.max(0, ...boxes.filter((b) => b.cells[hi] === all[k - 1]).map((b) => reach(b, hi))) : 0;
      if (k) at += up(trail + base(all[k - 1], t, trail + lead));
      at += up(lead);
      const [a, b] = size(t);
      sized.set(t, { lo: at, axis: at + a, hi: at + a + b });
      at += a + b;
    });
    return sized;
  };
  // The label of a line from one outline to the next has only the space between the zones: a word to a line.
  for (const e of doc.edges) if ([e.from, e.to].every((id) => doc.items.get(id).aisle)) e.lines = e.lines.flatMap((l) => l.split(' '));
  const between = (e, hi, lo, a, b) => { const [p, q] = [doc.items.get(e.from).cells, doc.items.get(e.to).cells]; return (p[hi] === a && q[lo] === b) || (q[hi] === a && p[lo] === b); };
  const same = (e, lo, hi) => { const [p, q] = [doc.items.get(e.from).cells, doc.items.get(e.to).cells]; return p[lo] <= q[hi] && q[lo] <= p[hi]; };
  const across = (e, a, b) => between(e, 'c2', 'c1', a, b) && same(e, 'r1', 'r2'), down = (e, a, b) => between(e, 'r2', 'r1', a, b) && same(e, 'c1', 'c2');
  // A group's icon and name are always top left, so a line that comes in or out through the top of its first column runs beside them.
  const beside = (c) => Math.max(0, ...boxes.filter((b) => b.type === 'group' && !b.over && GROUPS[b.kind][0] && b.cells.c1 === c && b.cells.c2 >= c).map((b) => {
    const passes = doc.edges.some((e) => [[e.from, e.to], [e.to, e.from]].some(([i, o]) => {
      const [here, there] = [doc.items.get(i), doc.items.get(o)];
      return single(here) && here.cells.c1 === c && here.cells.c2 === c && there.cells.r2 < b.cells.r1 && here.cells.r1 >= b.cells.r1 && here.cells.r1 <= b.cells.r2 && !there.beside;
    }) || (doc.items.get(e.to).beside && isIn(doc.items.get(e.from), b) && doc.items.get(e.from).cells.c1 === c && doc.items.get(e.from).cells.r1 === b.cells.r1));
    // A card that comes down over the top of the group starts beside them too.
    const over = leaves.concat(boxes).filter((l) => l.type === 'card' && !isIn(l, b) && !isIn(b, l) && l.cells.c1 === c && l.cells.r1 < b.cells.r1 && l.cells.r2 >= b.cells.r1);
    return Math.max(passes ? b.titleW + 56 - reach(b, 'c1') : 0, ...over.map((l) => b.titleW + 56 - reach(b, 'c1') + (l.box ? reach(l, 'c1') : 0) + Math.max(24, (l.w ?? 0) / 2, ...leaves.filter((o) => o.cells.c1 === c && o.cells.c2 === c).map((o) => o.w / 2))));
  }));
  // Between zones one above the other a line can run straight to what covers them all, such as a load balancer.
  const seams = new Set(boxes.flatMap((b) => stacked(b.kids.filter((k) => k.kind === 'az')).slice(0, -1).map((z) => z.cells.r2)));
  let cols, rows;
  const nudge = new Map();
  // An outline across the zones needs the same room on both sides of the icons it goes round, or they are off centre.
  const room = (c) => (boxes.some((b) => b.aisle && (b.cells.c1 === c || b.cells.c2 === c)) ? 2 * PAD : 0);
  const single = (c) => Math.max(48, widen.get(c) ?? 0, room(c) + Math.max(48, ...leaves.filter((l) => l.cells.c1 === c && l.cells.c2 === c).map((l) => l.w)));
  for (let again = 0; again < 8; again++) {
    cols = track('c1', 'c2', (c) => {
      const w = single(c);
      const left = Math.max(up(w, 16) / 2, up(beside(c))) + (nudge.get(`left ${c}`) ?? 0);
      return [left, boxes.some((b) => b.kind === 'az' && b.cells.c1 === c && b.cells.c2 === c) ? left : up(w, 16) / 2 + (nudge.get(`right ${c}`) ?? 0)];
    }, (a, b, borders) => {
      const label = Math.max(0, ...doc.edges.filter((e) => across(e, a, b)).map(text));
      const slack = borders ? 0 : [a, b].map((c) => { const w = Math.max(48, ...leaves.filter((l) => l.cells.c1 === c && l.cells.c2 === c).map((l) => l.w)); return leaves.some((l) => l.type === 'card' && l.cells.c1 === c) ? 0 : (w - 48) / 2; }).reduce((x, y) => x + y);
      // The outlines across two zones have their names in the space between them, clear of the lines down each side; so does the label of a line from one to the next.
      const half = (c) => up(single(c), 16) / 2;
      const aisle = borders && Math.max(0, ...boxes.filter((o) => o.aisle && o.cells.c1 <= a && o.cells.c2 >= b).map((o) => up(o.tagW + 40 - borders - half(a) - half(b))),
        ...leaves.filter((l) => l.beside && l.cells.c1 <= a && l.cells.c2 >= b).flatMap((l) => [64, ...doc.edges.filter((e) => e.from === l.id && e.lines.length).map((e) => 2 * (text(e) + 16))]),
        ...doc.edges.filter((e) => [e.from, e.to].every((id) => { const o = doc.items.get(id); return o.aisle && o.cells.c1 <= a && o.cells.c2 >= b; })).map((e) => 2 * (text(e) + 12)));
      const lists = [a, b].every((c) => leaves.some((l) => l.rows && l.cells.c1 === c && l.cells.c2 === c));
      return Math.max(Math.min(aisle, ZONE_GAP), lists ? 24 : borders ? 32 : 40, label ? label + 36 - slack : 0) + (extra.get(`c${a}`) ?? 0);
    });
    let grew = false;
    for (const b of boxes) { // a title must fit in its box
      const have = cols.get(b.cells.c2).hi - cols.get(b.cells.c1).lo + reach(b, 'c1') + reach(b, 'c2'), need = b.titleW + 64;
      if (need > have) { const c = b.cells.c2, t = cols.get(c); widen.set(c, t.hi - t.lo + need - have); grew = true; }
    }
    // Zones side by side are equally wide: what is in one column is centred in its zone, and others grow at their outer side.
    for (const z of boxes.filter((b) => b.kind === 'az')) {
      const size = (b) => cols.get(b.cells.c2).hi - cols.get(b.cells.c1).lo;
      const row = boxes.filter((b) => b.kind === 'az' && b.parent === z.parent && b.cells.r1 === z.cells.r1), most = up(Math.max(...row.map(size)), 16), { c1, c2 } = z.cells;
      if (row.length < 2 || size(z) >= most) continue;
      if (c1 === c2) widen.set(c1, most);
      else { const side = row.some((b) => b.cells.c1 < c1) ? `right ${c2}` : `left ${c1}`; nudge.set(side, (nudge.get(side) ?? 0) + most - size(z)); }
      grew = true;
    }
    for (const l of leaves) if (l.type === 'card' && l.cells.c1 < l.cells.c2) { // and what a long card says, in the card
      const t = cols.get(l.cells.c2), have = t.hi - 2 * cols.get(l.cells.c1).axis + cols.get(l.cells.c1).hi;
      if (l.w > have) { widen.set(l.cells.c2, t.hi - t.lo + l.w - have); grew = true; }
    }
    if (!grew) break;
  }
  const deepen = new Map();
  for (let again = 0; again < 4; again++) {
  rows = track('r1', 'r2', (r) => {
    const here = leaves.filter((l) => l.cells.r1 === r && l.cells.r2 === r);
    return [up(Math.max(24, ...here.map((l) => l.above))), up(Math.max(24, deepen.get(r) ?? 0, ...here.map((l) => l.below)))];
  }, (a, b, borders) => Math.max(seams.has(a) ? 48 : borders ? 24 : 32, ...doc.edges.filter((e) => down(e, a, b) && e.lines.length).map((e) => e.lines.length * 14 + 28)) + (extra.get(`r${a}`) ?? 0));
    const short = leaves.filter((l) => l.rows && l.cells.r1 < l.cells.r2).map((l) => [l, l.above + l.below - rows.get(l.cells.r2).hi + rows.get(l.cells.r1).lo]).filter(([, d]) => d > 0);
    if (!short.length) break;
    for (const [l, d] of short) { const t = rows.get(l.cells.r2); deepen.set(l.cells.r2, Math.max(deepen.get(l.cells.r2) ?? 0, t.hi - t.axis + d)); }
  }

  // The middle of an even number of columns is between the two in the middle, however wide each is.
  const middle = ({ c1, c2 }) => { const own = [...cols.keys()].filter((c) => c >= c1 && c <= c2), h = own.length / 2; return up(h % 1 ? cols.get(own[h - 0.5]).axis : (cols.get(own[h - 1]).hi + cols.get(own[h]).lo) / 2); };
  const level = (r1, r2) => {
    const r = (r1 + r2 - 1) / 2;
    if (!seams.has(r)) return up((rows.get(r1).axis + rows.get(r2).axis) / 2);
    const next = [...rows.keys()].find((k) => k > r), edge = (side, at) => Math.max(...boxes.filter((b) => b.kind === 'az' && b.cells[side] === at).map((b) => reach(b, side)));
    return up((rows.get(r).hi + edge('r2', r) + rows.get(next).lo - edge('r1', next)) / 2);
  };
  for (const l of leaves) {
    const { c1, c2, r1, r2 } = l.cells, { axis, hi } = cols.get(c1), [x0, x1] = [2 * axis - hi, cols.get(c2).hi];
    l.cx = c1 === c2 ? cols.get(c1).axis : l.type === 'card' ? (x0 + x1) / 2 : middle(l.cells);
    l.cy = r1 === r2 ? rows.get(r1).axis : level(r1, r2);
    if (l.type === 'card') {
      const w = c1 === c2 ? Math.max(...leaves.filter((o) => o.type === 'card' && o.cells.c1 === c1 && o.cells.c2 === c1).map((o) => o.w)) : x1 - x0;
      l.rect = { x0: l.cx - w / 2, x1: l.cx + w / 2, y0: r1 === r2 ? l.cy - l.above : rows.get(r1).lo, y1: r1 === r2 ? l.cy + l.below : rows.get(r2).hi };
      l.axis = l.cy; // lines meet a tall card at the level of its row, and what it says is in its middle
      if (l.rows) { l.rows.forEach((q, k) => { q.dy = l.strip ? 0 : l.rect.y0 - l.cy + l.first + ROW * k; }); l.axis = l.cy + l.rows[0].dy; }
      else if (r1 !== r2) l.cy = up((l.rect.y0 + l.rect.y1 + (l.icon ? 48 - l.textH : 0)) / 2, 4);
    }
  }
  for (const b of boxes) {
    const { c1, c2, r1, r2 } = b.cells;
    b.rect = { x0: (b.type === 'card' ? 2 * cols.get(c1).axis - cols.get(c1).hi : cols.get(c1).lo) - reach(b, 'c1'), x1: cols.get(c2).hi + reach(b, 'c2'), y0: rows.get(r1).lo - reach(b, 'r1'), y1: rows.get(r2).hi + reach(b, 'r2') };
  }
  // A card with only plain cards in it closes up to them, unless one beside it has to stay level.
  for (const b of boxes.filter((o) => o.type === 'card' && o.kids.length && o.kids.every((i) => i.rect && !i.box))) {
    if (!boxes.some((o) => o !== b && o.type === 'card' && o.cells.r2 === b.cells.r2)) b.rect.y1 = Math.min(b.rect.y1, Math.max(...b.kids.map((i) => i.rect.y1)) + PAD);
  }
  // An outline across the zones fits the icons in it, not the columns they stand in.
  for (const b of boxes.filter((o) => o.aisle)) {
    const own = leaves.filter((l) => l.type === 'node' && !l.beside && l.cells.r1 >= b.cells.r1 && l.cells.r2 <= b.cells.r2), side = (c) => own.filter((l) => l.cells.c1 === c && l.cells.c2 === c);
    const [left, right] = [side(b.cells.c1), side(b.cells.c2)];
    if (left.length) b.rect.x0 = Math.max(b.rect.x0, Math.min(...left.map((l) => l.cx - l.w / 2)) - PAD);
    if (right.length) b.rect.x1 = Math.min(b.rect.x1, Math.max(...right.map((l) => l.cx + l.w / 2)) + PAD);
  }
  for (const b of boxes) if (b.over) b.axisX = middle(b.cells); else if (b.out) b.axisX = (b.rect.x0 + b.rect.x1) / 2;
  // A gateway's name is beside it: in the space between the zones, or past the border of the next one.
  for (const l of leaves) if (l.beside) l.nameX = l.cx + 44 + l.textW <= l.next.rect.x0 ? 36 : Math.max(36, l.next.rect.x0 + 8 - l.cx);
  const seen = [...items.filter((i) => i.rect).map((i) => i.rect), ...leaves.map((l) => ({ x0: l.cx - l.w / 2, x1: l.cx + l.w / 2, y0: l.cy - l.above, y1: l.cy + l.below }))];
  const top = headroom(doc);
  const dx = 40 + (extra.get('gutter') ?? 0) - Math.min(...seen.map((s) => s.x0)), dy = up(top) + (extra.get('head') ?? 0) - Math.min(...seen.map((s) => s.y0));
  for (const i of items) {
    if (i.cx !== undefined) { i.cx += dx; i.cy += dy; if (i.axis !== undefined) i.axis += dy; }
    if (i.axisX !== undefined) i.axisX += dx;
    if (i.rect) i.rect = { x0: i.rect.x0 + dx, x1: i.rect.x1 + dx, y0: i.rect.y0 + dy, y1: i.rect.y1 + dy };
  }
  for (const l of leaves) for (const q of l.rows ?? []) { q.host = l; q.rect = l.rect; q.cy = l.cy + q.dy; }
  for (const b of boxes) { b.title = null; b.cards = lies(b) ? [] : items.filter((i) => lies(i) && !isIn(i, b) && !isIn(b, i)).flatMap((i) => (i.over ? frame(i.rect) : [i.rect])); }
  // A title that a card covers everywhere gets room beside the card, where the box has a column of its own there.
  let grew = false;
  for (const b of boxes) {
    // One that went to the bottom gets a strip of its own there.
    if (titleBox(b).low && !b.foot && b.kids.some((i) => i.cells.r2 === b.cells.r2)) { b.foot = true; grew = true; }
    if (!b.title.hidden) continue;
    const c = b.cells.c2, t = cols.get(c), over = b.cards.filter((o) => meets(o, b.rect)), need = Math.max(...over.map((o) => o.x1)) + 8 - b.title.x0;
    if (over.every((o) => o.x1 < b.rect.x1 - 2 * PAD) && need > 0) { widen.set(c, Math.max(widen.get(c) ?? 0, t.hi - t.lo + need)); grew = true; }
  }
  if (grew && !widen.again) { widen.again = true; return place(doc, extra, widen); }
  const shift = (tracks, by) => new Map([...tracks].map(([t, { lo, hi }]) => [t, { lo: lo + by, hi: hi + by }]));
  return { items, boxes, leaves, cols: shift(cols, dx), rows: shift(rows, dy), right: Math.max(...seen.map((s) => s.x1)) + dx, bottom: Math.max(...seen.map((s) => s.y1)) + dy };
}

/** The size of a list: its name, and a row for each service, wide enough for the labels of the lines under and over it. */
function measure(l, edges) {
  l.strip = l.cells.c1 < l.cells.c2 && l.cells.r1 === l.cells.r2; // a list along several columns has its services side by side
  const said = (i, k) => wide(i.lines[k] ?? '', k ? SUB : i.rows ? NAME + 2 : NAME, !k);
  l.head = (l.lines.length ? 28 + LINE * (l.lines.length - 1) : 8) + (l.icon ? 8 : 0);
  l.first = up(l.head + ROW / 2);
  const ends = edges.flatMap((e) => [[e.from, e.to], [e.to, e.from]].filter(([a]) => a === l.id).map(([, b]) => [e, b]));
  l.slots = {};
  for (const side of ['above', 'below']) {
    const own = ends.filter(([e]) => (side === 'above' ? e.up === l.id : e.down === l.id)).map(([e]) => e).sort((a, b) => (b.from === l.id) - (a.from === l.id));
    l.slots[side] = own.map((e) => [e, Math.max(16, text(e) + 18)]);
  }
  const taken = Object.values(l.slots).map((own) => own.reduce((n, [, w]) => n + w, own.length ? 16 : 0));
  l.w = up(Math.max(...l.lines.map((_, k) => said(l, k) + 24 + (l.icon ? 32 : 0)), ...l.rows.flatMap((q) => q.lines.slice(0, 2).map((_, k) => said(q, k) + 12 + 32 + 8 + 16)), ...taken), 16);
  l.above = l.first; l.below = up(ROW * (l.rows.length - 1) + ROW / 2 + 8);
  if (!l.strip) return;
  l.titleW = Math.max(...l.lines.map((_, k) => said(l, k)), 0) + 36 + (l.icon ? 32 : 0);
  let x = l.titleW;
  for (const q of l.rows) { q.dx = x; x += up(40 + Math.max(...q.lines.slice(0, 2).map((_, k) => said(q, k))) + 28, 4); }
  l.w = up(x, 16); l.above = l.below = l.first = 24;
}
/** Where along the top or bottom of a list one of its lines goes: each has room for its label on its right. */
function slot(l, edge) {
  for (const own of Object.values(l.slots)) {
    const k = own.findIndex(([e]) => e.line === edge.line), all = own.reduce((n, [, w]) => n + w, 0);
    if (k >= 0) return own.length === 1 && !edge.lines.length ? l.cx : up(l.rect.x0 + 16 + own.slice(0, k).reduce((n, [, w]) => n + w, 0) + Math.max(0, l.rect.x1 - l.rect.x0 - 16 - all) * (k / own.length));
  }
}

const iconBox = (n) => ({ x0: n.cx - 24, y0: n.cy - 24, x1: n.cx + 24, y1: n.cy + 24 });
const textBox = (n) => (n.beside ? { x0: n.cx + n.nameX, y0: n.cy - 6, x1: n.cx + n.nameX + n.textW, y1: n.cy + 10 + LINE * (n.lines.length - 1) } : { x0: n.cx - n.textW / 2, y0: n.cy + 28, x1: n.cx + n.textW / 2, y1: n.cy + 44 + LINE * (n.lines.length - 1) });
const cornered = (b) => (b.type === 'card' ? b.icon : GROUPS[b.kind][0]) && !b.over;
/** Where a box's title goes: top left, or elsewhere along the top, or bottom left, where a card or a line is in the way. */
function titleBox(b, lines = []) {
  if (b.title && !lines.length) return b.title;
  const { x0, y0, x1, y1 } = b.rect;
  if (b.aisle) { const h = b.lines.length > 1 ? 16 : 12; return (b.title = b.lines.length ? { x0: b.axisX - b.tagW / 2, y0: y1 - h, x1: b.axisX + b.tagW / 2, y1: y1 + h, side: 'middle' } : { x0, y0, x1: x0, y1: y0, side: 'start' }); }
  if (b.out) return (b.title = { x0: b.axisX - b.titleW / 2, y0, x1: b.axisX + b.titleW / 2, y1: y0 + 32, side: 'middle' });
  if (b.head <= PAD) return (b.title = { x0, y0, x1: x0, y1: y0, side: 'start' });
  const w = b.titleW + 20 + (b.type === 'group' && GROUPS[b.kind][0] ? 32 : 0), h = b.head - 8, spots = [{ x0, y0, x1: x0 + (b.type === 'card' && b.icon ? w + 32 : w), y1: y0 + h, side: 'start' }, { x0: x1 - w, y0, x1, y1: y0 + h, side: 'end' },
    // Along the top, clear of a line that comes in at each corner; at the bottom only when the whole top is taken.
    ...Array.from({ length: Math.max(0, Math.floor((x1 - x0 - w) / 16)) }, (_, k) => ({ x0: x0 + 16 * k, y0, x1: x0 + 16 * k + w, y1: y0 + h, side: 'start' })), { x0, y0: y1 - h, x1: x0 + w, y1, side: 'start', low: true }];
  // A corner icon stays in its corner: lines keep off it, and only a card that covers it moves it.
  if (cornered(b) && !(b.cards || []).some((c) => meets(spots[0], c))) return (b.title = spots[0]);
  const free = spots.find((s) => ![...(b.cards || []), ...lines].some((c) => meets(s, c)));
  return (b.title = free ?? { ...spots[1], hidden: true });
}

/** Where a line may leave or reach an item, one step clear of it. dir: 0 right, 1 down, 2 left, 3 up. */
function ports(i, leaving, edge) {
  // A gateway on a border: what it sends goes down between the zones, and what comes to it comes from above or the side.
  if (i.beside) return (leaving ? [0, -16, 16] : []).map((o) => ({ x: i.cx + o, y: i.cy + 32, dir: 1, cost: o ? 3 : 0 })).concat(leaving ? [] : [{ x: i.cx, y: i.cy - 32, dir: 3, cost: 0 }, { x: i.cx - 32, y: i.cy, dir: 2, cost: 0 }, { x: i.cx + 32, y: i.cy + 16, dir: 0, cost: 3 }]);
  if (i.type === 'node') {
    const low = up((i.lines.length ? textBox(i).y1 : i.cy + 26) + 6);
    return [0, -16, 16].flatMap((o) => [
      { x: i.cx + 32, y: i.cy + o, dir: 0, cost: o ? 3 : 0 }, { x: i.cx - 32, y: i.cy + o, dir: 2, cost: o ? 3 : 0 },
      { x: i.cx + o, y: i.cy - 32, dir: 3, cost: o ? 3 : 0 }, { x: i.cx + o, y: low, dir: 1, cost: o ? 4 : 1 },
    ]);
  }
  const { x0, y0, x1, y1 } = i.rect, out = [];
  if (i.host?.strip) return [-1, 1].map((d) => ({ x: up(x0 + i.dx + 16), y: d < 0 ? y0 - 8 : y1 + 8, dir: d < 0 ? 3 : 1, cost: 0 }));
  if (i.type === 'row') return [0, 16, -16].flatMap((o) => [{ x: x0 - 8, y: i.cy + o, dir: 2, cost: o ? 3 : 0 }, { x: x1 + 8, y: i.cy + o, dir: 0, cost: o ? 3 : 0 }]);
  const [mx, my] = [(i.rows && slot(i, edge)) ?? i.axisX ?? up((x0 + x1) / 2), i.axis ?? up((y0 + y1) / 2)];
  const slack = i.over || i.rows ? 32 : i.box || i.cells.r1 !== i.cells.r2 || i.cells.c1 !== i.cells.c2 ? 240 : 32; // a small card is met in the middle, a long one anywhere
  // A line down from an outline across zones starts under its name.
  if (i.aisle && i.lines.length && leaving) out.push({ x: up(i.axisX), y: up(titleBox(i).y1) + 8, dir: 1, cost: 0 });
  for (let x = up(x0 + 16); x <= x1 - 16; x += 8) { const cost = Math.abs(x - mx) / slack; out.push({ x, y: y0 - 8, dir: 3, cost }, { x, y: y1 + 8, dir: 1, cost }); }
  for (let y = up(y0 + 16); y <= y1 - 16; y += 8) { const cost = Math.abs(y - my) / slack; out.push({ x: x0 - 8, y, dir: 2, cost }, { x: x1 + 8, y, dir: 0, cost }); }
  return out;
}

const TRIES = 12;
/** Places and draws the lines. A map with many crossings, or with long ways round to avoid them, is also tried with things of one row in another order, and that is kept when it is clearly easier to follow. */
export function lay(doc) {
  const first = settle(doc), was = crossings(first);
  const winds = first.drawn.reduce((n, e) => n + e.pts.length - 2, 0) > 2 * first.drawn.length;
  if (was < 2 && !winds) return first;
  const cells = new Map([...doc.items.values()].map((i) => [i, i.cells]));
  if (!reorder(doc)) return first;
  const second = settle(doc);
  if (!second.lost.length && second.tight.length <= first.tight.length && crossings(second) <= was * 0.7 && length(second) < length(first) * (was < 2 ? 0.8 : 1.05)) return second;
  for (const [i, c] of cells) i.cells = c;
  return settle(doc);
}

const length = ({ drawn }) => drawn.reduce((n, { pts }) => n + pts.slice(1).reduce((m, q, k) => m + Math.abs(q[0] - pts[k][0]) + Math.abs(q[1] - pts[k][1]), 0), 0);
function crossings({ drawn }) {
  const all = drawn.map((e) => strips([e.pts])); let n = 0;
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => { for (const p of a) for (const q of b) if ((p.x0 === p.x1) !== (q.x0 === q.x1) && meets(p, q)) n++; }));
  return n;
}

/** Puts things in another column of their own row and box where lines, taken as straight, would cross less and be shorter. True when anything moved. */
function reorder(doc) {
  const all = [...doc.items.values()].filter((i) => i.cells && i.type !== 'row');
  if (all.some((i) => i.kind === 'az' || i.over)) return false;
  const free = all.filter((i) => !i.box && i.cells.c1 === i.cells.c2), at = (i) => [(i.cells.c1 + i.cells.c2) / 2, (i.cells.r1 + i.cells.r2) / 2];
  const lines = doc.edges.map((e) => [doc.items.get(e.from), doc.items.get(e.to)]).filter(([a, b]) => a !== b);
  const turn = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const cost = () => {
    const ends = lines.map((l) => l.map(at)); let n = 0;
    ends.forEach(([a, b], i) => {
      n += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) * 0.5;
      for (const [c, d] of ends.slice(i + 1)) if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) n += 2;
      // A line straight along a row or column goes round what stands in between.
      for (const o of free) { const [x, y] = at(o); if (lines[i].includes(o)) continue; if ((a[0] === b[0] && x === a[0] && (y - a[1]) * (y - b[1]) < 0) || (a[1] === b[1] && y === a[1] && (x - a[0]) * (x - b[0]) < 0)) n += 1.5; }
    });
    return n;
  };
  const taken = (c, r1, r2, i) => all.some((o) => o !== i && !isIn(i, o) && o.cells.c1 <= c && o.cells.c2 >= c && o.cells.r1 <= r2 && o.cells.r2 >= r1);
  let now = cost(), moved = false;
  for (let k = 0; k < 20; k++) {
    let best = null;
    for (const i of free) {
      const { r1, r2 } = i.cells, span = i.parent?.cells ?? { c1: Math.min(...all.map((o) => o.cells.c1)), c2: Math.max(...all.map((o) => o.cells.c2)) };
      const tries = free.filter((o) => o !== i && o.parent === i.parent && o.cells.r1 === r1 && o.cells.r2 === r2).map((o) => [o, o.cells]);
      for (let c = span.c1; c <= span.c2; c++) if (!taken(c, r1, r2, i)) tries.push([null, { c1: c, c2: c, r1, r2 }]);
      for (const [o, cells] of tries) {
        const own = i.cells;
        i.cells = cells; if (o) o.cells = own;
        const n = cost();
        i.cells = own; if (o) o.cells = cells;
        if (n < (best?.n ?? now - 0.5)) best = { n, i, o, cells };
      }
    }
    if (!best) break;
    const own = best.i.cells;
    best.i.cells = best.cells; if (best.o) best.o.cells = own;
    now = best.n; moved = true;
  }
  return moved;
}

/** One placing, tried again with more space. Where a label finds no clean spot, only the space round that label grows, so one crowded corner does not spread the whole map. */
function settle(doc) {
  // Placing moves the items themselves, so a try that was the best but not the last is made again.
  let best, last, room = new Map();
  for (let k = 0; k < TRIES; k++) {
    last = attempt(doc, room);
    if (!best || last.score < best.score) best = last;
    if (!last.score || (k > 2 && last.score < 1)) break; // a short step in a line is worth a few tries only
    room = roomier(room, last);
  }
  if (best === last && !best.tight.length) return best;
  return attempt(doc, best.room, best.tight.length > 0);
}

/** The same extra space, and more where the labels of this try did not fit or a line had a short step: in the gap between columns and the gap between rows nearest to each. */
function roomier(room, { lost, tight, jogs, high, cols, rows, boxes }) {
  const more = new Map(room), add = (key, px) => more.set(key, (more.get(key) ?? 0) + px);
  const gap = (tracks, at) => { const all = [...tracks]; return all.slice(1).map(([, t], i) => ({ after: all[i][0], off: Math.max(all[i][1].hi - at, at - t.lo, 0) })).sort((a, b) => a.off - b.off)[0]?.after; };
  const spots = new Set(), outer = boxes.filter((b) => !b.parent && b.type === 'group');
  for (const e of tight) {
    const b = e.spot.box, side = outer.some((o) => (b.x0 < o.rect.x0 && b.x1 > o.rect.x0 - 24) || (b.x1 > o.rect.x1 && b.x0 < o.rect.x1 + 24));
    if (side) spots.add('side');
    else { spots.add(`c${gap(cols, (b.x0 + b.x1) / 2)}`); spots.add(`r${gap(rows, (b.y0 + b.y1) / 2)}`); }
    if (b.x0 < 8) spots.add('gutter');
  }
  for (const [x, y] of jogs) { spots.add(`c${gap(cols, x)}`); spots.add(`r${gap(rows, y)}`); }
  for (const e of lost) { spots.add(`c${e.a.cells.c1}`); spots.add(`r${e.a.cells.r1}`); }
  if (high) add('head', high);
  for (const key of spots) add(key, key === 'gutter' ? 96 : key[0] === 'r' ? 16 : 24);
  return more;
}

function attempt(doc, room, cut = false) {
  for (const e of doc.edges) { // which end is over the other
    const [a, b] = [doc.items.get(e.from), doc.items.get(e.to)];
    e.down = a.cells.r2 < b.cells.r1 ? a.id : b.cells.r2 < a.cells.r1 ? b.id : null;
    e.up = e.down && (e.down === a.id ? b.id : a.id);
  }
  const p = place(doc, room), { boxes, leaves } = p;
  const edges = doc.edges.map((e) => ({ ...e, a: doc.items.get(e.from), b: doc.items.get(e.to) }));
  for (const e of edges) e.ports = [ports(e.a, true, e), ports(e.b, false, e)];
  const things = leaves.flatMap((l) => (l.type === 'card' ? [grow(l.rect, 7)] : [grow(iconBox(l), 7), grow(textBox(l), 5)]));
  const headed = boxes.filter((b) => b.head > PAD || (b.aisle && b.lines.length)), body = (i) => i.rect ?? iconBox(i);
  const holds = (e, b) => isIn(e.a, b) || isIn(e.b, b);
  // Lines pay to run through a group's title, which can move out of their way; where it can't, a second round keeps them off it.
  // Then lines are kept off the places where a label found no clean spot.
  let paths, titles, crowded = [], firm = headed.filter((b) => b.type === 'card' || b.over || cornered(b));
  const draw = () => route({
    width: p.right + 40, height: p.bottom + 24, edges, borders: boxes.map((b) => b.rect),
    solid: (e) => [...things, ...firm.filter((b) => !b.aisle || (b !== e.a && b !== e.b)).map((b) => titleBox(b)), ...boxes.filter((b) => b === e.a || b === e.b || (b.type === 'card' && !holds(e, b))).map((b) => grow(b.rect, b === e.a || b === e.b ? 7 : 4))],
    foreign: (e) => [...crowded.filter((c) => c.edge !== e).map((c) => c.box), ...titles, ...boxes.filter((b) => b.type !== 'card' && !holds(e, b) && !meets(body(e.a), b.rect) && !meets(body(e.b), b.rect)).map((b) => b.rect)],
  });
  for (let round = 0; round < 2; round++) {
    titles = headed.map((b) => titleBox(b));
    paths = draw();
    const pieces = strips(paths.filter(Boolean));
    const stuck = headed.filter((b) => !firm.includes(b) && titleBox(b, [...pieces, ...things]).hidden);
    titles = headed.map((b) => titleBox(b));
    if (!stuck.length) break;
    if (!round) { for (const b of stuck) b.title = null; firm = [...firm, ...stuck]; }
  }
  const label = () => {
    fork(edges, paths);
    const drawn = edges.map((edge, k) => ({ ...edge, edge, pts: paths[k] })).filter((e) => e.pts);
    const labelled = drawn.filter((e) => e.lines.length).map((e) => Object.assign(e, { w: text(e) + 2, h: Math.max(e.no ? 16 : 0, e.lines.length * 14 - 2) }));
    const spots = placeLabels(labelled, {
      busy: [...leaves.flatMap((l) => (l.type === 'card' ? [l.rect] : [iconBox(l), textBox(l)])), ...titles], lines: drawn.map((e) => e.pts), borders: boxes.map((b) => b.rect), cut,
    });
    labelled.forEach((e, k) => { e.spot = spots[k]; });
    return { drawn, labelled, bad: labelled.filter((e) => e.spot.hits).length + 100 * (edges.length - drawn.length) };
  };
  let got = label();
  if (got.bad && got.bad < 100) {
    const kept = paths;
    crowded = got.labelled.filter((e) => e.spot.hits).map((e) => ({ edge: e.edge, box: e.spot.box }));
    paths = draw();
    const next = label();
    if (next.bad < got.bad) got = next; else paths = kept;
  }
  const { drawn, labelled } = got, lost = edges.filter((_, k) => !paths[k]);
  // What a list publishes and consumes stands right under it, at one height for all of them.
  for (const e of labelled.filter((q) => q.head && q.pts.length === 2 && q.pts[0][0] === q.pts[1][0])) {
    const l = e.a.rows ? e.a : e.b, x0 = e.pts[0][0] + 6, y0 = l.cy < e.pts[0][1] ? l.rect.y1 + 8 : l.rect.y0 - 8 - e.h;
    e.spot = { ...e.spot, box: { x0, y0, x1: x0 + e.w, y1: y0 + e.h }, anchor: 'start' };
  }
  const tight = labelled.filter((e) => e.spot.hits);
  const jogs = drawn.flatMap(({ pts }) => pts.slice(2, -1).filter((q, k) => Math.abs(q[0] - pts[k + 1][0]) + Math.abs(q[1] - pts[k + 1][1]) < 24).slice(0, 1));
    // The page reaches round the lines and labels too, not only round the boxes.
  const reached = [...strips(drawn.map((e) => e.pts)), ...labelled.map((e) => e.spot.box)];
  // A line that goes round the top keeps clear of the title.
  const high = up(Math.max(0, headroom(doc) - 8 - Math.min(...reached.map((b) => b.y0))));
  const right = Math.max(p.right, ...reached.map((b) => b.x1)), bottom = Math.max(p.bottom, ...reached.map((b) => b.y1));
  const score = lost.length * 100 + (high ? 10 : 0) + tight.length + jogs.length / 8;
  return { ...p, high, right, bottom, room, drawn, lost, tight, jogs, score };
}
/** Two lines that say the same, leave one thing side by side and turn opposite ways start as one line that forks. Lines with words of their own stay apart, or the things at their ends look joined. */
function fork(edges, paths) {
  edges.forEach((e, i) => edges.forEach((f, j) => {
    const [p, q] = [paths[i], paths[j]];
    if (i >= j || !p || !q || e.a !== f.a || e.style !== f.style || e.no !== f.no || String(e.lines) !== String(f.lines) || e.both || f.both || p.length !== 3 || q.length !== 3) return;
    const k = [0, 1].find((o) => p[0][o] === p[1][o] && q[0][o] === q[1][o] && p[0][1 - o] === q[0][1 - o]);
    if (k === undefined || p[1][1 - k] !== q[1][1 - k] || Math.sign(p[2][k] - p[1][k]) === Math.sign(q[2][k] - q[1][k])) return;
    const at = [p, q].map((l) => l[0][k]).sort((a, b) => Math.abs(a - (k ? e.a.cy : e.a.cx)) - Math.abs(b - (k ? e.a.cy : e.a.cx)))[0];
    for (const l of [p, q]) l[0][k] = l[1][k] = at;
  }));
}
const grow = (b, d) => ({ x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d });

const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];

/** A path through the corners with rounded elbows, its ends drawn 4px closer to what they belong to. */
function pathOf(pts) {
  const p = pts.map((q) => [...q]);
  for (const [i, j] of [[0, 1], [p.length - 1, p.length - 2]]) { p[i][0] += 4 * Math.sign(pts[i][0] - pts[j][0]); p[i][1] += 4 * Math.sign(pts[i][1] - pts[j][1]); }
  let d = `M${p[0].join(' ')}`;
  for (let i = 1; i < p.length; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]], level = a[1] === b[1], k = level ? 0 : 1;
    if (!c) { d += ` ${level ? 'H' : 'V'}${b[k]}`; break; }
    const r = Math.min(8, Math.floor(Math.min(Math.abs(b[k] - a[k]), Math.abs(c[1 - k] - b[1 - k])) / 8) * 4);
    const s = [...b], e = [...b];
    s[k] -= r * Math.sign(b[k] - a[k]); e[1 - k] += r * Math.sign(c[1 - k] - b[1 - k]);
    d += ` ${level ? 'H' : 'V'}${s[k]} Q${b.join(' ')} ${e.join(' ')}`;
  }
  return d;
}

export function svg(doc, laid, iconOf, mainColor) {
  const out = [], { boxes, leaves, drawn } = laid;
  const tie = (n) => (n.from ? ` from="${esc(n.from)}"` : ''); // the resources it stands for, for compare.mjs
  const text = (cls, x, y, t, more = '') => out.push(`  <text class="${cls}" x="${x}" y="${y}"${more}>${esc(t)}</text>`);
  const rect = (b, cls, fill, stroke, dash) => out.push(`  <rect${cls ? ` class="${cls}"${cls === 'card' ? ' rx="6"' : cls === 'tag' ? ' rx="8"' : ''}` : ''} x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" fill="${fill}" stroke="${stroke}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);

  const tint = (hex) => `#${[1, 3, 5].map((k) => Math.round(255 - (255 - parseInt(hex.slice(k, k + 2), 16)) * 0.07).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

  const depth = (b) => (b.parent ? depth(b.parent) + 1 : 0);
  const rank = (b) => (b.type === 'card' ? 2 : b.over ? 1 : b.out ? -1 : 0); // zones that reach out of a VPC go under its corner icon
  const order = boxes.toSorted((a, b) => rank(a) - rank(b) || depth(a) - depth(b));
  for (const b of order) {
    let [icon, stroke, dash, fill] = b.type === 'card' ? [b.icon && iconOf(b), b.icon ? mainColor(iconOf(b)) : '#7D8998', null, b.icon ? tint(mainColor(iconOf(b))) : '#FFFFFF'] : GROUPS[b.kind];
    if (b.over && b.kind === 'group') {
      const inside = leaves.find((l) => l.icon && l.cells.r1 === b.cells.r1 && l.cells.c1 >= b.cells.c1 && l.cells.c2 <= b.cells.c2), tile = inside && mainColor(iconOf(inside));
      [stroke, dash] = [tile ?? stroke, '4 3'];
    }
    stroke = b.color ?? stroke;
    if (b.over) stroke = OUTLINES[stroke] ?? stroke;
    // A subnet is a plain tinted block, as in AWS's own pictures.
    rect(b.rect, b.type === 'card' ? 'card' : b.over ? 'over' : b.out ? 'zone' : '', (!b.over && fill) || 'none', ['public', 'private'].includes(b.kind) ? fill : stroke, dash);
    const at = titleBox(b), pad = icon ? 40 : 12, ink = TITLES[b.kind] ?? INK;
    if (icon) out.push(`  <aws-icon name="${icon}"${tie(b)} x="${b.aisle ? b.rect.x0 : at.side === 'end' ? at.x1 - 32 : at.x0}" y="${b.aisle ? b.rect.y0 : at.low ? at.y1 - 32 : at.y0}" size="32"/>`);
    if (b.aisle) {
      if (!b.lines.length) continue;
      rect(at, 'tag', '#FFFFFF', stroke);
      b.lines.forEach((l, k) => text(k ? 'tagged more' : 'tagged', b.axisX, b.lines.length > 1 ? at.y0 + 13 + 13 * k : at.y0 + 16, l.replace(/^sg:/, ''), ` fill="${l.startsWith('sg:') || b.kind === 'sg' ? RED : k ? MUTED : stroke}"`));
      continue;
    }
    const tx = at.side === 'middle' ? b.axisX : at.side === 'end' ? at.x1 - pad : at.x0 + pad;
    b.lines.forEach((l, k) => text(k ? 'group more' : 'group', tx, at.y0 + (at.low && !icon ? 13 : b.two ? 14 : 21) + LINE * k, l, `${at.side === 'start' ? '' : ` text-anchor="${at.side}"`} fill="${k ? MUTED : ink}"`));
  }
  for (const c of leaves.filter((l) => l.type === 'card')) rect(c.rect, 'card', c.sideways ? tint(mainColor(iconOf(c))) : '#FFFFFF', c.color ?? (c.icon ? mainColor(iconOf(c)) : '#7D8998'));
  // A gateway on a border hides it.
  for (const n of leaves.filter((l) => l.beside)) out.push(`  <rect x="${n.cx - 28}" y="${n.cy - 20}" width="56" height="8" fill="#FFFFFF"/>`);
  for (const e of drawn) out.push(`  <path class="edge f${doc.flows.indexOf(e.style)}" from="${esc(`${e.from} -> ${e.to}`)}" d="${pathOf(e.pts)}"${e.both ? ` marker-start="url(#a-f${doc.flows.indexOf(e.style)})"` : ''}/>`);
  for (const e of drawn.filter((q) => q.spot)) {
    const { box: b } = e.spot, anchor = e.no ? 'start' : e.spot.anchor, y = b.y0 + (e.no && e.lines.length < 2 ? 12 : 10);
    const lx = e.no ? b.x0 + BADGE : anchor === 'middle' ? (b.x0 + b.x1) / 2 : anchor === 'end' ? b.x1 : b.x0;
    if (e.spot.mask) out.push(`  <rect x="${b.x0 - 3}" y="${b.y0 - 2}" width="${b.x1 - b.x0 + 6}" height="${b.y1 - b.y0 + 4}" fill="#FFFFFF"/>`);
    if (e.no) out.push(...badge(b.x0 + 8, y, e.no, e.style.color));
    e.lines.forEach((l, k) => { if (l) text(`elabel${{ middle: '', start: ' from', end: ' to' }[anchor]}`, lx, y + 14 * k, l, ` fill="${e.head && !k ? MUTED : e.style.color}"`); });
  }
  for (const l of leaves.filter((n) => n.rows)) {
    const { x0, y0 } = l.rect, tx = x0 + (l.icon ? 40 : 12);
    if (l.icon) out.push(`  <aws-icon name="${iconOf(l)}" x="${x0}" y="${y0}" size="32"${tie(l)}/>`);
    l.lines.forEach((t, k) => text(k ? 'group more' : 'group part', tx, l.strip ? l.cy + (l.lines.length > 1 ? -2 : 4) + LINE * k : y0 + (l.icon && l.lines.length > 1 ? 14 : 22) + LINE * k, t, ` fill="${k ? MUTED : INK}"`));
    for (const q of l.rows) {
      const qx = l.strip ? up(x0 + q.dx, 4) : x0 + 12;
      out.push(`  <aws-icon name="${iconOf(q)}" x="${qx}" y="${q.cy - 16}" size="32"${tie(q)}/>`);
      const two = q.lines.length > 1;
      q.lines.slice(0, 2).forEach((t, k) => text(k ? 'sub from' : 'name from', qx + 40, q.cy + (two ? -2 : 4) + LINE * k, t));
    }
  }
  for (const n of leaves.filter((l) => l.sideways)) {
    const x = n.rect.x0 + 12, y = n.cy - ((n.lines.length - 1) * LINE) / 2 + 4;
    out.push(`  <aws-icon name="${iconOf(n)}" x="${x}" y="${n.cy - 24}" size="48"${tie(n)}/>`);
    n.lines.forEach((l, k) => text(k ? 'sub from' : 'name from part', x + 60, y + LINE * k, l));
  }
  for (const n of leaves.filter((l) => !l.rows && !l.sideways)) {
    if (n.beside) { n.lines.forEach((l, k) => text(k ? 'sub from' : 'name from', n.cx + n.nameX, n.cy + 5 + LINE * k, l)); }
    if (n.icon) out.push(`  <aws-icon name="${iconOf(n)}" x="${n.cx - 24}" y="${n.cy - 24}" size="48"${tie(n)}/>`);
    if (n.beside) continue;
    const y = n.icon ? n.cy + 40 : n.cy - ((n.lines.length - 1) * LINE) / 2 + 4;
    n.lines.forEach((l, k) => text(k ? 'sub' : 'name', n.cx, y + LINE * k + (k && n.icon ? 1 : 0), l));
  }
  let { right, bottom } = laid;
  if (doc.ways.length) {
    const under = trafficRows(doc.ways.map((w) => w.stops.map(({ icon, said, by }) => ({ icon: iconOf(icon), said, by: by && { cls: `f${doc.flows.indexOf(by.edge.style)}`, color: by.edge.style.color, label: by.label } }))), { right, bottom });
    out.push(...under.out); ({ right, bottom } = under);
  }
  const red = boxes.some((b) => b.aisle && b.lines.some((l) => l.startsWith('sg:'))) ? ['Red names are security groups.'] : [];
  return page({ ...doc, notes: [...red, ...doc.notes] }, { right, bottom, out,
    says: drawn.map((e) => `${e.a.lines[0] ?? e.from} to ${e.b.lines[0] ?? e.to}${e.lines.join('') ? ` (${e.lines.join(' ')})` : ''}`).join('; '),
    lines: legend(doc.flows, (f) => drawn.some((e) => e.style.id === f.id)) });
}

/** Services no line reaches, neither themselves nor a part they are in or an outline round them: a reader cannot tell what uses them. */
export function idle(doc) {
  const met = new Set(doc.edges.flatMap((e) => [e.from, e.to]).map((id) => doc.items.get(id)));
  return [...doc.items.values()].filter((i) => i.service && ![...met].some((m) => covers(m, i)));
}

/** Icon names for the short words of a layout file, and the words that match nothing. */
function icons(items, index, aliases) {
  const names = new Map(), errors = [], plain = [];
  for (const i of items) {
    if (!i.icon) continue;
    const word = i.icon.toLowerCase(), known = index[i.icon] ? i.icon : ACTORS[word];
    // A search for one of these finds another service with the word in its name.
    if (!known && GROUPS[word]) { errors.push(`line ${i.line}: "${word}" is a box, not a service; write card with no icon`); continue; }
    const hits = known ? [known] : search(index, unalias(word, aliases)).concat(search(index, word.split(/[-_]/).map((w) => unalias(w, aliases)).join(' ')));
    const name = hits.find((h) => !/_Dark$/.test(h));
    if (name && index[name]) names.set(i, name);
    else if (i.type === 'row' || i.parent?.kind === 'list' || i.kind === 'card') errors.push(`line ${i.line}: no icon is called "${i.icon}"; look it up with aws-icons.mjs find, or write card with no icon when AWS has none`);
    else plain.push(i);
  }
  return { names, errors, plain };
}

const WIDEST = 2000, PAGE = 900; // px: beyond this the small words are under 5 px on a page of text

async function main(args) {
  const input = args.find((a) => !a.startsWith('--')), die = (m) => { console.error(m); process.exit(1); };
  if (!input) die('usage: draw.mjs <diagram.txt> [--drawio] [--dark] [--traffic]');
  const written = fs.readFileSync(input, 'utf8'), kind = [journey, vpc].find((k) => k.isKind(written));
  const private_ = leaks(written, args.includes('--allow-ids'));
  if (private_.length) die(`${input}:\n- ${private_.join('\n- ')}`);
  const { doc, errors } = (kind?.read ?? read)(written);
  await fetchIcons(false);
  const index = load();
  const found = icons(kind ? kind.pictured(doc) : doc.items.values(), index, aliases());
  errors.push(...found.errors);
  // Not every service has an icon, so one without is drawn all the same.
  for (const i of found.plain) {
    if (kind) errors.push(`line ${i.line}: no icon is called "${i.icon}"; look it up with aws-icons.mjs find`);
    else console.log(`line ${i.line}: no icon is called "${i.icon}", so it is a plain card; if AWS has one under another name, aws-icons.mjs find shows it`);
    Object.assign(i, { type: 'card', kind: 'card', icon: null, service: false });
  }
  if (errors.length) die(`${input}:\n- ${errors.join('\n- ')}`);
  for (const [i, name] of found.names) nameService(i, name, i.type === 'row' ? 'row' : kind === journey ? (i.kind ?? 'row') : undefined);
  const iconOf = (i) => found.names.get(i), base = input.replace(/\.[^.\\/]+$/, ''), flags = { dark: args.includes('--dark'), allowIds: args.includes('--allow-ids') };
  const finish = async () => {
    const to = `${base}${flags.dark ? '-dark' : ''}`; // the light files stay
    embed(`${base}.src.svg`, `${to}.svg`, flags);
    if (args.includes('--drawio')) drawio(`${base}.src.svg`, `${to}.drawio`, flags);
    if (!await png(`${to}.svg`, `${to}.png`)) console.log(NO_BROWSER);
  };
  // `# left out: AuditLog` in the layout file, and a note that says what is not drawn, are for compare.mjs too, so the source keeps them.
  const omitted = () => [...[...written.matchAll(/^\s*#\s*(left out:.*)$/gim)].map((m) => m[1]), ...doc.notes.filter((n) => /^(not (drawn|shown)|left out)\b/i.test(n)).map((n) => `not drawn: ${n}`)];
  const save = (svg) => {
    const width = +svg.match(/viewBox="0 0 (\d+)/)[1];
    if (width > WIDEST) console.log(`${width} px wide: on a page its small words are ${Math.floor((11 * PAGE) / width)} px high. ${kind === journey ? 'Use fewer steps' : kind === vpc ? 'Use shorter names' : 'Use at most 4 columns and more rows, or a list for functions of one kind'}`);
    fs.writeFileSync(`${base}.src.svg`, svg.replace('</defs>', () => ['</defs>', ...omitted().map((m) => `  <!-- ${m.replace(/--+/g, '-').trim()} -->`)].join('\n')));
  };
  // The colour of a service's own tile, for the border of its card.
  const mainColor = (name) => fs.readFileSync(index[name], 'utf8').match(/fill="(#[\dA-Fa-f]{6})"/)?.[1].toUpperCase().replace('#FFFFFF', INK) ?? INK;
  if (args.includes('--traffic') && kind === journey) die(`${input}: the steps already show which way requests go; --traffic is for a map or a VPC`);
  if (args.includes('--traffic') && kind !== vpc && !doc.ways?.length) die(`${input}: say which way requests go, a line for each, and run it again:\nway internet alb service db`);
  if (kind) { save(kind.svg(doc, iconOf, mainColor, { traffic: args.includes('--traffic') })); return finish(); }
  const laid = lay(doc);
  if (laid.lost.length) die(`${input}: no way through for\n- ${laid.lost.map((e) => `line ${e.line}: ${e.from} to ${e.to}`).join('\n- ')}\nMove one end, or leave an empty column or row beside it.`);
  save(svg(doc, laid, iconOf, mainColor));
  for (const e of doc.edges) {
    const end = [e.from, e.to].map((id) => doc.items.get(id)).find((i) => single(i) && /\b(writer|reader|replica|primary)\b/i.test(i.lines.join(' ')) && [...doc.items.values()].some((g) => g.over && g.cells.r1 === i.cells.r1 && g.cells.c1 <= i.cells.c1 && g.cells.c2 >= i.cells.c2));
    if (end) console.log(`line ${e.line}: does the source say this one uses "${end.lines[0]}"? If not, end the line at the outline round the cluster.`);
  }
  if (abreast(doc)) console.log('the zones stand side by side, so lines from the rest of the system go up, over and down: put one zone above the other (reference/zones.md)');
  const alone = idle(doc);
  if (alone.length && doc.edges.length) console.log(`no line reaches ${alone.map((i) => i.id).join(', ')}: draw what uses it, or name it in a note and take it out`);
  if (laid.tight.length) console.log(`tight: ${laid.tight.map((e) => `the label of ${e.from} to ${e.to}`).join(', ')}`);
  await finish();
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
