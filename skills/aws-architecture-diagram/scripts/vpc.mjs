// A layout file for a VPC with two Availability Zones: tiers of subnets from top to bottom, the zones side by side, and between them the
// name of each service once, tied to its icon in each zone. The format is in reference/vpc.md.
import { wide } from './layout.mjs';
import { COLORS, esc, flow, INK, legend, MUTED, numbered, OUTLINES, page, RED, tokens, up, wrap } from './text.mjs';
import { rows as trafficRows } from './traffic.mjs';

const BOLD = 13, RAIL = 14, SUB = 12, TEAL = '#007F80', VPC = '#8C4FFF';
const LOOK = { public: ['#F2F6E8', '#56740D', 'Public-subnet_32'], private: ['#E6F6F7', TEAL, 'Private-subnet_32'] };
export const isKind = (text) => /^\s*tier\s+(public|private)\s/m.test(text);

/** Whether all lines from one thing say the same, so that saying it once, before they part, is enough. */
const alike = (doc, a) => new Set(doc.lines.filter((l) => l.a === a).map((l) => `${l.label} ${l.no ?? ''} ${l.style?.id}`)).size < 2;

/** The lines that go past a service on their way, from another service or from outside: they run beside the names. `side` is 1 right, -1 left, 0 where neither is free. */
function past(doc) {
  const all = doc.tiers.flatMap((t) => t.services), taken = { 1: [], [-1]: [] }, at = (n) => (n.kind === 'entry' ? -1 : all.indexOf(n));
  const upper = (l) => Math.min(at(l.a), at(l.b)); // from the top down, so each side is filled as far as it goes
  return doc.lines.filter((l) => l.a && ['service', 'entry'].includes(l.a.kind) && l.b?.kind === 'service' && at(l.b) - at(l.a) !== 1).sort((a, b) => upper(a) - upper(b)).map((l) => {
    const [lo, hi] = [at(l.a), at(l.b)].sort((a, b) => a - b), side = [1, -1].find((d) => taken[d].every(([a, b]) => b <= lo || a >= hi)) ?? 0;
    taken[side]?.push([lo, hi]);
    return Object.assign(l, { side });
  });
}

export function read(text) {
  const doc = { title: '', subtitle: '', notes: [], flows: [], vpc: ['VPC'], zones: ['Availability Zone 1', 'Availability Zone 2'], tiers: [], entry: null, lines: [] }, errors = [], ids = new Map();
  let tier = null, service = null;
  text.split('\n').forEach((line, i) => {
    const fail = (m) => errors.push(`line ${i + 1}: ${m}`), { strings, bare, first } = tokens(line), [a, b, c] = bare;
    if (first === undefined || first.startsWith('#')) return;
    const add = (item) => { if (ids.has(a)) fail(`"${a}" is used twice`); ids.set(a, item); return item; };
    if (a === '}') { if (!tier) fail('a } with nothing open'); tier = service = null; return; }
    if (tier) {
      const at = bare.find((w) => w.startsWith('@')), zones = at && ({ '@1': [0], '@2': [1], '@1-2': [0, 1] })[at];
      if (at && !zones) return fail(`${at} is not a zone; write @1, @2 or @1-2`);
      if (a === 'each' || a === at) {
        if (!service) return fail('say which service first; this line names its icon in a zone');
        for (const z of zones ?? [0, 1]) service.inZone[z] = strings;
        return;
      }
      if (!b) return fail('in a tier, write an id, an icon and a name: svc fargate "Orders service"');
      if (b === 'nat') { if (tier.nat) return fail('one line for the NAT gateways of a tier: nat nat "NAT" @1-2'); tier.nat = add({ id: a, kind: 'nat', icon: b, name: strings[0] ?? 'NAT', zones: zones ?? [0], line: i + 1 }); return; }
      service = add({ id: a, kind: 'service', icon: b, lines: strings.length ? strings : [a], inZone: [], line: i + 1 });
      tier.services.push(service);
      return;
    }
    if (a === 'way') fail('leave this out; --traffic works out the ways of a file with tiers');
    else if (a === 'title' || a === 'subtitle') doc[a] = strings[0] ?? '';
    else if (a === 'note') doc.notes.push(strings[0] ?? '');
    else if (a === 'vpc') doc.vpc = strings;
    else if (a === 'zones') { if (strings.length !== 2) fail('two zones; for one, or for three, use columns and rows as in SKILL.md'); else doc.zones = strings; }
    else if (a === 'flow') doc.flows.push(flow(bare, strings));
    else if (a === 'tier') {
      if (!LOOK[b] || bare.at(-1) !== '{') return fail('write tier public "Public" "10.0.0.0/24" "10.0.1.0/24" {');
      doc.tiers.push(tier = { kind: b, name: strings[0] ?? '', ranges: strings.slice(1, 3), services: [], nat: null, line: i + 1 });
    } else if (b === '->') doc.lines.push({ from: a, to: c, rest: bare.slice(3), label: strings[0] ?? '', line: i + 1 });
    else if (b && !doc.entry) doc.entry = add({ id: a, kind: 'entry', icon: b, name: strings[0] ?? a, line: i + 1 });
    else fail(b ? 'one thing outside the VPC; for more, use columns and rows as in SKILL.md' : `cannot read "${line.trim()}"`);
  });
  if (tier) errors.push(`the tier on line ${tier.line} is never closed`);
  for (const t of doc.tiers) if (!t.services.length && !t.nat) errors.push(`line ${t.line}: tier "${t.name}" is empty; name what runs in it, or leave it out and say so in a note`);
  if (!doc.flows.length) doc.flows.push({ id: '', color: COLORS.blue, dash: null, name: '' });
  const rows = doc.tiers.flatMap((t) => t.services), nats = doc.tiers.map((t) => t.nat).filter(Boolean);
  for (const l of doc.lines) {
    [l.a, l.b] = [ids.get(l.from), ids.get(l.to)];
    Object.assign(l, numbered(l.rest, doc.flows));
    l.style = l.flow ? doc.flows.find((f) => f.id === l.flow) : doc.flows[0];
    if (!l.style) errors.push(`line ${l.line}: no flow is called "${l.flow}"`);
    for (const [end, id] of [[l.a, l.from], [l.b, l.to]]) if (!end) errors.push(`line ${l.line}: nothing is called "${id}"; the internet gateway draws itself`);
    if (!l.a || !l.b) continue;
    if (l.a.kind === 'nat' || l.b.kind === 'entry') errors.push(`line ${l.line}: leave this out; a line to a NAT gateway goes on to the internet gateway by itself`);
    else if (l.b.kind === 'nat' && l.a.kind !== 'service') errors.push(`line ${l.line}: only a service has a line to a NAT gateway`);
    else if (l.b.kind === 'nat' && l.a.inZone.length && !l.b.zones.some((z) => l.a.inZone[z])) errors.push(`line ${l.line}: "${l.from}" and "${l.to}" are in different zones; draw this one with columns and rows as in SKILL.md, or give both a zone in common`);
    else if (l.a === l.b) errors.push(`line ${l.line}: a line from "${l.from}" to itself`);
  }
  if (nats.length > 1) errors.push('NAT gateways in one tier only');
  if (doc.lines.filter((l) => l.b?.kind === 'nat').length > 1) errors.push('one line to the NAT gateway, from the service that needs it most; name the others in a note');
  const lanes = past(doc);
  if (lanes.some((l) => !l.side)) errors.push(`${lanes.length} lines go past a service between their ends; put services that talk to each other one under the other, or name the lesser ones in a note (2 fit beside one service)`);
  for (const l of lanes) if ((l.a.kind === 'service' || !alike(doc, l.a)) && l.label.split(' ').some((v) => wide(v, 11) > 48)) errors.push(`line ${l.line}: "${l.label}" stands beside a line that goes past a service, where words of up to 8 letters fit; write the port`);
  const into = doc.lines.filter((l) => l.a?.kind === 'entry'), way = into[0];
  if (way && into.every((l) => l.b !== rows[0])) errors.push(`line ${way.line}: put "${way.to}" first in the first tier; the requests come in there`);
  return { doc, errors };
}

/** Everything that has an icon the file names; the gateway's is looked up with them. */
const GATE = { icon: 'igw' };
export const pictured = (doc) => [...doc.tiers.flatMap((t) => [...t.services, ...(t.nat ? [t.nat] : [])]), ...(doc.entry ? [doc.entry] : []), GATE];

/** A name in as few lines as fit the width, about equally long. */
function even(s, width) {
  const size = RAIL + 1, count = wrap(s, width, size).length;
  let w = width;
  while (w > 40 && wrap(s, w - 8, size).length === count && !s.split(' ').some((v) => wide(v, size) > w - 8)) w -= 8;
  return wrap(s, w, size);
}

/** The ways through: from each start along the lines to each end, and what goes out by way of NAT. */
function ways(doc) {
  const out = [], next = (n) => doc.lines.filter((l) => l.a === n && l.b.kind !== 'nat');
  const walk = (n, path) => { const on = next(n).filter((l) => !path.some((p) => p.node === l.b)); if (!on.length) { if (path.length > 1) out.push(path); return; } for (const l of on) walk(l.b, [...path, ...(n === doc.entry ? [{ node: GATE, by: l }, { node: l.b, by: { ...l, label: '' } }] : [{ node: l.b, by: l }])]); };
  const services = doc.tiers.flatMap((t) => t.services);
  for (const n of [doc.entry, ...services.filter((s) => !doc.lines.some((l) => l.b === s))].filter(Boolean)) walk(n, [{ node: n }]);
  const egress = doc.lines.find((l) => l.b.kind === 'nat');
  if (egress) out.push([{ node: egress.a }, { node: egress.b, by: egress }, { node: GATE, by: { ...egress, label: '' } }, ...(doc.entry ? [{ node: doc.entry, by: { ...egress, label: '' } }] : [])]);
  return out;
}

export function svg(doc, iconOf, mainColor, { traffic = false } = {}) {
  const out = [], over = [], notes = [...doc.notes];
  const text = (x, y, s, { size = BOLD, bold, fill = INK, anchor, cls = 'text' } = {}) => out.push(`  <text class="${cls}" x="${x}" y="${y}" font-size="${size}"${bold ? ' font-weight="700"' : ''}${anchor ? ` text-anchor="${anchor}"` : ''} fill="${fill}">${esc(s)}</text>`);
  const icon = (name, x, y, size) => out.push(`  <aws-icon name="${name}" x="${x}" y="${y}" size="${size}"/>`);
  const rect = (b, { fill = 'none', stroke, dash, cls, rx, width } = {}) => out.push(`  <rect${cls ? ` class="${cls}"` : ''}${rx ? ` rx="${rx}"` : ''} x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" fill="${fill}" stroke="${stroke}"${dash ? ` stroke-dasharray="${dash}"` : ''}${width ? ` stroke-width="${width}"` : ''}/>`);
  const node = (n, cx, cy, lines) => { icon(iconOf(n), cx - 24, cy - 24, 48); lines.forEach((l, k) => text(cx, cy + 40 + 16 * k, l, { cls: k ? 'sub' : 'name' })); };
  const line = (d, style, from, tie) => over.push(`  <path class="edge ${tie ?? `f${doc.flows.indexOf(style)}`}"${from ? ` from="${esc(from)}"` : ''} d="${d}"${tie ? ` stroke="${style}"` : ''}/>`);
  const badge = (cx, y, no, style) => over.push(`  <circle cx="${cx}" cy="${y - 4}" r="8" fill="${style.color}"/>`, `  <text class="elabel step" x="${cx}" y="${y}" fill="#FFFFFF">${no}</text>`);
  const label = (x, y, s, style, anchor = 'from', no) => {
    if (no) badge(anchor === 'to' ? x - 8 - (s ? 6 + wide(s, 11) : 0) : x + 8, y, no, style);
    if (no && anchor !== 'to') x += 20;
     if (s) over.push(`  <text class="elabel ${anchor}" x="${x}" y="${y}" fill="${style.color}">${esc(s)}</text>`); };

  const { tiers, entry } = doc, rows = tiers.flatMap((t) => t.services.map((s) => ({ s, t }))), nat = tiers.find((t) => t.nat)?.nat;
  const gate = Boolean(entry || (nat && doc.lines.some((l) => l.b === nat)));
  // What stands between the zones: a service's name, what is worth knowing of it, and its security group.
  for (const { s } of rows) {
    s.name = even(s.lines[0], 160);
    s.rest = s.lines.slice(1);
    s.half = up((17 * s.name.length + 17 * s.rest.length + 20) / 2, 4);
    s.at = [0, 1].map((z) => s.inZone[z] ?? (s.inZone.length ? null : []));
  }
  const railW = up(Math.max(160, ...rows.flatMap(({ s }) => [...s.name.map((l) => wide(l, RAIL, true)), ...s.rest.map((l) => wide(l.replace(/^sg:/, ''), SUB))]).map((w) => w + 24)), 16);
  const lanes = past(doc);
  const side = up(32 + Math.max(0, ...lanes.map((l) => 16 + Math.max(...l.label.split(' ').map((v) => wide(v, 11))))), 8);
  // Across a zone, from the middle of the picture out: its icons, and the NAT gateway in a column of its own.
  const half = Math.max(24, ...rows.flatMap(({ s }) => s.at.flatMap((ls) => (ls ?? []).map((l, k) => wide(l, k ? 11 : BOLD, !k) / 2))));
  const titleW = Math.max(...tiers.map((t) => 44 + wide(t.name, BOLD, true))), rangeW = Math.max(0, ...tiers.flatMap((t) => t.ranges.map((r) => wide(r, SUB)))) + 12;
  const natHalf = nat ? Math.max(24, wide(nat.name, BOLD, true) / 2) : 0;
  const inner = up(half + 20), apart = nat ? up(Math.max(half + natHalf + 20, Math.max(titleW, rangeW) + 12 - inner)) : 0, need = titleW + rangeW + 16;
  let pad = inner, outer = nat ? up(Math.max(titleW + 12, natHalf + 16, rangeW + 12)) : inner;
  if (inner + apart + outer < need) { const more = up((need - inner - apart - outer) / 2); outer += more; pad += more; }
  const subW = pad + apart + outer, M = 40, first = M + 48, second = first + subW + 32 + 2 * side + railW, zoneX = [[first, first + subW], [second, second + subW]];
  const C = (zoneX[0][1] + zoneX[1][0]) / 2, X = [zoneX[0][1] - pad, zoneX[1][0] + pad], NX = [X[0] - apart, X[1] + apart], rail = [C - railW / 2, C + railW / 2];
  // Down the picture: the sender, the borders, the tiers with a row for each service.
  const top = up(40 + (doc.title ? 32 : 0) + (doc.subtitle ? 24 : 0)), actor = top + 24, cloud = entry ? top + 88 : top, zone = cloud + 40, V = zone + 40;
  let y = V + (gate ? 64 : 48), before = V + 44;
  for (const t of tiers) {
    t.y0 = y; let floor = y + 40;
    if (!t.services.length) floor += 80;
    for (const [k, s] of t.services.entries()) {
      const below = Math.max(...s.at.map((ls) => 24 + (ls?.length ? 6 + 16 * ls.length : 0)), nat === t.nat && nat && !k ? 46 : 0);
      s.cy = up(Math.max(floor + 24, before + (rows[0].s === s ? 40 : 56) + s.half), 4);
      before = s.cy + s.half; floor = s.cy + Math.max(below, s.half - 12) + 16;
    }
    if (t.nat) t.nat.cy = t.services[0]?.cy ?? t.y0 + 64;
    t.y1 = up(floor, 4); y = t.y1 + 24;
  }
  const vpc = { x0: zoneX[0][0] - 32, x1: zoneX[1][1] + 32, y0: V, y1: y - 24 + 16 }, zones = zoneX.map(([a, b]) => ({ x0: a - 16, x1: b + 16, y0: zone, y1: vpc.y1 + 16 }));
  const aws = { x0: M, x1: vpc.x1 + 16, y0: cloud, y1: vpc.y1 + 32 };

  rect(aws, { stroke: INK }); icon('AWS-Cloud-logo_32', aws.x0, aws.y0, 32); text(aws.x0 + 40, cloud + 21, 'AWS Cloud', { bold: true });
  zones.forEach((z, k) => { rect(z, { stroke: '#00A4A6', dash: '6 4', cls: 'zone' }); text((z.x0 + z.x1) / 2, zone + 24, doc.zones[k], { bold: true, fill: TEAL, anchor: 'middle' }); });
  rect(vpc, { stroke: VPC }); icon('Virtual-private-cloud-VPC_32', vpc.x0, V, 32); text(vpc.x0 + 40, V + (doc.vpc[1] ? 14 : 21), doc.vpc[0], { bold: true }); if (doc.vpc[1]) text(vpc.x0 + 40, V + 29, doc.vpc[1], { size: 11, fill: MUTED });
  for (const t of tiers) zoneX.forEach(([a, b], z) => {
    const [fill, ink, corner] = LOOK[t.kind];
    rect({ x0: a, x1: b, y0: t.y0, y1: t.y1 }, { fill, stroke: fill }); icon(corner, a, t.y0, 32);
    text(a + 40, t.y0 + 21, t.name, { bold: true, fill: ink }); if (t.ranges[z]) text(b - 10, t.y0 + 21, t.ranges[z], { size: SUB, fill: MUTED, anchor: 'end' });
  });
  for (const { s } of rows) {
    const tile = mainColor(iconOf(s)), color = OUTLINES[tile] ?? tile;
    rect({ x0: rail[0], x1: rail[1], y0: s.cy - s.half, y1: s.cy + s.half }, { fill: '#FFFFFF', stroke: color, cls: 'card', rx: 8, width: 1.5 });
    let ty = s.cy - (17 * (s.name.length + s.rest.length)) / 2 + 13;
    for (const l of s.name) { text(C, ty, l, { size: RAIL, bold: true, anchor: 'middle' }); ty += 17; }
    for (const l of s.rest) { const sg = l.startsWith('sg:'); text(C, ty, l.replace(/^sg:/, ''), { size: SUB, fill: sg ? RED : MUTED, anchor: 'middle' }); ty += 17; }
    s.at.forEach((ls, z) => {
      if (!ls) return;
      node(s, X[z], s.cy, ls);
      const [a, b] = z ? [rail[1], X[z] - 32] : [X[z] + 32, rail[0]];
      line(`M${a} ${s.cy} H${b}`, color, `${s.lines[0]} in ${doc.zones[z]}`, 'tie');
      over.push(`  <circle cx="${z ? b : a}" cy="${s.cy}" r="3" fill="${color}"/>`);
    });
  }
  if (nat) for (const z of nat.zones) node(nat, NX[z], nat.cy, [nat.name]);
  const goes = (l) => `${l.a.lines?.[0] ?? l.a.name} -> ${l.b.lines?.[0] ?? l.b.name}`;
  if (entry) { icon(iconOf(entry), C - 24, actor - 24, 48); text(C + 32, actor + 5, entry.name, { cls: 'name from' }); }
  if (gate) {
    out.push(`  <rect x="${C - 28}" y="${V - 4}" width="56" height="8" fill="#FFFFFF"/>`); icon(iconOf(GATE), C - 24, V - 8, 48);
    const fits = C + 34 + wide('Internet gateway', BOLD, true) < zones[1].x0 - 4; // its name stays beside it, under a line that comes from the right
    (fits ? ['Internet gateway'] : ['Internet', 'gateway']).forEach((l, k) => text(C + 34, V + (nat?.zones.includes(1) ? 32 : fits ? 21 : 16) + 15 * k, l, { bold: true }));
  }
  // Beside a line that passes the names: its number, then a word to a line, since the space there is narrow.
  const beside = (l, x, y) => {
    const anchor = l.side > 0 ? 'from' : 'to';
    if (l.no) { label(x, y, '', l.style, anchor, l.no); y += 16; }
    l.label.split(' ').forEach((v, k) => label(x, y + 14 * k, v, l.style, anchor));
  };
  for (const l of doc.lines) {
    if (l.a === entry) {
      const said = doc.lines.filter((o) => o.a === entry), once = alike(doc, entry);
      if (l === said[0]) { line(`M${C} ${actor + 28} V${V - 12}`, l.style, `${entry.name} -> Internet gateway`); if (once) label(C + 8, cloud + 28, l.label, l.style, 'from', l.no); }
      if (lanes.includes(l)) {
        const d = l.side, x = rail[d > 0 ? 1 : 0], lane = x + 16 * d, a = V + 52, b = l.b.cy - 12;
        line(`M${C + 12 * d} ${V + 44} V${a} H${lane - 8 * d} Q${lane} ${a} ${lane} ${a + 8} V${b - 8} Q${lane} ${b} ${lane - 8 * d} ${b} H${x + 4 * d}`, l.style, `Internet gateway -> ${l.b.lines[0]}`);
        if (!once) beside(l, lane + 8 * d, rows[0].s.cy + 28);
        continue;
      }
      line(`M${C} ${V + 44} V${rows[0].s.cy - rows[0].s.half - 4}`, l.style, `Internet gateway -> ${l.b.lines[0]}`);
      if (!once) label(C - 8, V + 66, l.label, l.style, 'to', l.no); // the others leave to the right first
      continue;
    }
    if (l.b === nat) {
      for (const z of nat.zones) {
        if (!l.a.at[z]) continue;
        const d = z ? -1 : 1, x = NX[z], level = l.a.cy === nat.cy;
        line(level ? `M${X[z] - 28 * d} ${l.a.cy} H${x + 28 * d}` : `M${X[z] - 28 * d} ${l.a.cy} H${x + 8 * d} Q${x} ${l.a.cy} ${x} ${l.a.cy - 8} V${nat.cy + 52}`, l.style, goes(l));
        line(`M${x} ${nat.cy - 28} V${V + 24} Q${x} ${V + 16} ${x + 8 * d} ${V + 16} H${C - 28 * d}`, l.style, `${nat.name} -> Internet gateway`);
      }
      if (nat.zones.length === 1 && l.a.at.every(Boolean)) notes.unshift(`${l.a.lines[0]} in both zones goes out through the one ${/gateway/i.test(nat.name) ? nat.name : `${nat.name} gateway`}.`);
      continue;
    }
    if (!lanes.includes(l)) { const [a, b] = [l.a.cy + l.a.half + 4, l.b.cy - l.b.half - 4]; line(`M${C} ${a} V${b}`, l.style, goes(l)); label(C + 8, up((a + b) / 2, 4), l.label, l.style, 'from', l.no); continue; }
    // One that goes past the service between runs beside the names.
    const right = l.side > 0, d = l.side, x = rail[right ? 1 : 0], lane = x + 16 * d, down = l.b.cy > l.a.cy ? 1 : -1, [a, b] = [l.a.cy + 12 * down, l.b.cy - 12 * down];
    line(`M${x + 4 * d} ${a} H${lane - 8 * d} Q${lane} ${a} ${lane} ${a + 8 * down} V${b - 8 * down} Q${lane} ${b} ${lane - 8 * d} ${b} H${x + 4 * d}`, l.style, goes(l));
    const words = l.label.split(' ').length + (l.no ? 1 : 0);
    beside(l, lane + 8 * d, l.a.cy + 28 - (down < 0 ? 40 + 14 * words : 0));
  }
  let bottom = aws.y1, right = aws.x1;
  const all = traffic ? ways(doc) : [];
  if (all.length) {
    const said = (n) => (n === GATE ? ['Internet gateway'] : n.kind === 'service' ? [n.lines[0], ...n.rest.filter((l) => l.startsWith('sg:'))] : [n.name]);
    const under = trafficRows(all.map((way) => way.map(({ node: n, by }) => ({ icon: iconOf(n), said: said(n), by: by && { cls: `f${doc.flows.indexOf(by.style)}`, color: by.style.color, label: by.label } }))), { right, bottom });
    out.push(...under.out); ({ right, bottom } = under);
  }
  if (rows.some(({ s }) => s.rest.some((l) => l.startsWith('sg:')))) notes.unshift('Red names are security groups.');
  return page({ ...doc, notes, look: 'tiers' }, { right, bottom, out: [...out, ...over], says: doc.lines.map((l) => `${goes(l)}${l.label ? ` (${l.label})` : ''}`).join('; '),
    lines: legend(doc.flows, (f) => doc.lines.some((l) => l.style === f)) });
}
