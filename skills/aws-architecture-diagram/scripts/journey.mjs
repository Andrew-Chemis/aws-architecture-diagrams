// The other kind of layout file: numbered steps from left to right, what each step checks under it, and a table of the rest.
// The format is in reference/journey.md. Nothing here has a place in the file: every place follows from what is in it.
import { wide } from './layout.mjs';
import { COLORS, esc, INK, MUTED, page, tokens, up, wrap } from './text.mjs';

const TITLE = 15, NAME = 13, SUB = 11, TEXT = 12, ROW = 40, PAD = 12, M = 40;
const EVENT = /eventbridge|event|sqs|sns|stream|kinesis|kafka|msk|queue|topic/i;

export const isKind = (text) => /^\s*step\s+"/m.test(text);

export function read(text) {
  const doc = { title: '', subtitle: '', notes: [], steps: [], table: null }, errors = [], open = [];
  text.split('\n').forEach((line, i) => {
    const fail = (m) => errors.push(`line ${i + 1}: ${m}`), { strings, bare, first } = tokens(line);
    if (first === undefined || (first.startsWith('#') && !strings.length)) return;
    const [word, icon] = bare, within = open.at(-1), opens = bare.at(-1) === '{';
    if (word === '}') { if (!open.pop()) fail('a } with nothing open'); return; }
    if (word === 'note') return void (within?.kind === 'aside' ? within : doc).notes.push(strings[0] ?? '');
    if (within?.kind === 'table') {
      if (word || strings.length !== within.head.length) return fail(`a row of this table is ${within.head.length} strings in quotes, one for each column`);
      return void within.rows.push(strings);
    }
    if (within) {
      if (word === 'part' && within.kind === 'step') return void within.parts.push({ name: strings[0] ?? '', rows: [], line: i + 1 });
      if (!word || opens || !strings.length || strings.length > 2) return fail(`in a ${within.kind}, write an icon, a name and at most one line: lambda "CreateOrder" "writes the order"`);
      if (!within.parts.length) within.parts.push({ name: '', rows: [], line: i + 1 });
      return void within.parts.at(-1).rows.push({ icon: word, lines: strings, line: i + 1 });
    }
    if (word === 'title' || word === 'subtitle') return void (doc[word] = strings[0] ?? '');
    if (word === 'step') {
      const step = { kind: 'step', name: strings[0] ?? '', says: strings[1] ?? '', parts: [], then: null, aside: null, notes: [], line: i + 1 };
      if (doc.steps.length && !doc.steps.at(-1).then) fail('say what leads from the step before to this one: then eventbridge "OrderCreated"');
      doc.steps.push(step);
      return void (opens && open.push(step));
    }
    const last = doc.steps.at(-1);
    if (word === 'then') {
      if (!last || last.then) return fail('"then" goes between two steps');
      if (!strings.length) return fail('say what leads to the next step: then eventbridge "OrderCreated"');
      last.then = { kind: 'then', icon: icon === '{' ? undefined : icon, lines: strings.flatMap(short), line: i + 1 };
      return;
    }
    if (word === 'aside') {
      if (!last || last.aside || last.then || !opens) return fail('an "aside" with its { } goes right after the step it belongs to, before "then", one for each step');
      last.aside = { kind: 'aside', name: strings[0] ?? '', label: strings[1] ?? '', parts: [], notes: [], line: i + 1 };
      return void open.push(last.aside);
    }
    if (word === 'table') {
      if (doc.table || strings.length < 3 || !opens) return fail('one table, with a title and two columns or more: table "Other events" "Event" "Published by" "Starts" {');
      doc.table = { kind: 'table', name: strings[0], head: strings.slice(1), rows: [], line: i + 1 };
      return void open.push(doc.table);
    }
    fail(`"${word ?? line.trim()}" has no place here; a file with steps holds title, subtitle, step, then, aside, table and note`);
  });
  if (open.length) errors.push(`the ${open.at(-1).kind} on line ${open.at(-1).line} is never closed`);
  if (doc.steps.length < 2 || doc.steps.length > 5) errors.push(`${doc.steps.length} steps; draw 2 to 5, and join two that nothing comes between`);
  if (doc.steps.at(-1)?.then) errors.push(`line ${doc.steps.at(-1).then.line}: nothing follows the last "then"`);
  for (const s of doc.steps) for (const p of [...s.parts, ...(s.aside?.parts ?? [])]) if (!p.rows.length) errors.push(`line ${p.line}: "${p.name}" has nothing in it`);
  return { doc, errors };
}

/** Everything in the file that has an icon. */
export const pictured = (doc) => doc.steps.flatMap((s) => [...s.parts, ...(s.aside?.parts ?? [])].flatMap((p) => p.rows).concat(s.then?.icon ? s.then : []));

/** A line's label, in lines of at most 24 characters. */
const short = (s) => s.split(' ').flatMap((w) => (w.length > 20 ? w.split(/(?<=[.:/])(?=\w)/) : [w])).reduce((all, w) => { const next = `${all.at(-1)} ${w}`.trim(); return next.length <= 24 ? [...all.slice(0, -1), next] : [...all, w]; }, ['']).filter(Boolean);

const sum = (list) => list.reduce((a, b) => a + b, 0);
const rowW = (r) => 32 + 8 + Math.max(...r.lines.map((l, k) => wide(l, k ? SUB : NAME, !k)));

/** The drawing: steps equally wide and high, the lines between them level, asides under their steps, the table where there is room. */
export function svg(doc, iconOf) {
  const out = [], over = [], says = [];
  const text = (x, y, s, size, { bold, fill = INK, cls = 'text', anchor } = {}) => out.push(`  <text class="${cls}" x="${x}" y="${y}" font-size="${size}"${bold ? ' font-weight="700"' : ''}${anchor ? ` text-anchor="${anchor}"` : ''} fill="${fill}">${esc(s)}</text>`);
  const rect = (x, y, w, h, fill, stroke) => out.push(`  <rect class="card" rx="6" x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}"/>`);
  const row = (r, x, y) => {
    out.push(`  <aws-icon name="${iconOf(r)}" x="${x}" y="${y}" size="32"/>`);
    r.lines.forEach((l, k) => text(x + 40, y + (r.lines.length > 1 ? 14 : 20) + 15 * k, l, k ? SUB : NAME, { bold: !k, fill: k ? MUTED : INK, cls: k ? 'sub from' : 'name from' }));
  };
  const { steps, table } = doc, asides = steps.map((s) => s.aside);
  // One width for all steps, so that they read as one row of equals.
  const w = up(Math.max(216, ...steps.map((s) => 48 + wide(s.name, TITLE, true) + PAD),
    ...steps.flatMap((s) => s.parts.flatMap((p) => [wide(p.name, NAME, true) + 4 * PAD, ...p.rows.map((r) => rowW(r) + 4 * PAD)])),
    ...asides.filter(Boolean).flatMap((a) => [wide(a.name, NAME, true) + 2 * PAD, ...a.parts.flatMap((p) => p.rows.map((r) => rowW(r) + 2 * PAD))])), 8);
  const gap = up(Math.max(88, ...steps.filter((s) => s.then).map((s) => Math.max(...s.then.lines.map((l) => wide(l, SUB, true))) + 24)), 8);
  const X = steps.map((_, k) => M + k * (w + gap)), right = X.at(-1) + w;
  const top = up(M + (doc.title ? 32 : 0) + (doc.subtitle ? 24 : 0), 8);
  const told = steps.map((s) => (s.says ? wrap(s.says, w - 2 * PAD, TEXT) : [])), partsY = top + 48 + (Math.max(...told.map((t) => t.length)) ? up(16 * Math.max(...told.map((t) => t.length)) + 8, 4) : 0);
  const partH = (p) => (p.name ? 32 : 8) + ROW * p.rows.length;
  const tall = Math.max(...steps.map((s) => s.parts.reduce((n, p) => n + partH(p) + 8, 0))), bottom = partsY + Math.max(tall, 72) + 4;
  // A line runs level with the middle of the lowest part that starts at the top, or as near as its icon and words allow.
  const lineY = up(Math.max(top + 100, (partsY + bottom) / 2 + 16), 4);
  steps.forEach((s, k) => {
    rect(X[k], top, w, bottom - top, '#F6F8FA', '#7D8998');
    out.push(`  <circle cx="${X[k] + 24}" cy="${top + 24}" r="12" fill="${INK}"/>`);
    text(X[k] + 24, top + 29, String(k + 1), NAME, { bold: true, fill: '#FFFFFF', anchor: 'middle' });
    text(X[k] + 44, top + 29, s.name, TITLE, { bold: true });
    told[k].forEach((l, j) => text(X[k] + PAD, top + 56 + 16 * j, l, TEXT, { fill: MUTED }));
    let y = partsY;
    for (const p of s.parts) {
      rect(X[k] + PAD, y, w - 2 * PAD, partH(p), '#FFFFFF', '#7D8998');
      if (p.name) text(X[k] + 2 * PAD, y + 19, p.name, NAME, { bold: true, fill: COLORS.blue });
      p.rows.forEach((r, j) => row(r, X[k] + 2 * PAD, y + (p.name ? 28 : 8) + ROW * j));
      y += partH(p) + 8;
    }
  });
  // The table goes beside the asides when a run of columns under the steps is free and wide enough, else under them.
  let y = bottom;
  const under = steps.some((s) => s.aside), low = bottom + (under ? 56 : 32), asideH = (a) => 36 + ROW * a.parts.reduce((n, p) => n + p.rows.length, 0) + a.note.length * 16 + (a.note.length ? 12 : 4);
  for (const a of asides) if (a) a.note = a.notes.flatMap((n) => wrap(n, w - 2 * PAD, TEXT));
  const natural = table && table.head.map((_, c) => Math.max(...[table.head, ...table.rows].map((r, k) => wide(r[c], TEXT, k && !c))) + 20);
  let area = null;
  if (table) {
    const runs = []; let from = 0;
    for (let k = 0; k <= steps.length; k++) if (k === steps.length || asides[k]) { if (k > from) runs.push([X[from], X[k - 1] + w]); from = k + 1; }
    const best = runs.sort((a, b) => b[1] - b[0] - a[1] + a[0])[0], first = sum(natural.slice(0, -1)) + 2 * PAD + 160;
    area = under && best && best[1] - best[0] >= first ? { x0: best[0], x1: best[1], y: low } : { x0: M, x1: right, below: true };
  }
  const sideH = Math.max(0, ...asides.filter(Boolean).map(asideH));
  let tableH = 0, halves = [];
  if (table) {
    const fixed = sum(natural.slice(0, -1)), room = area.x1 - area.x0 - 2 * PAD, half = Math.floor((room - 2 * PAD) / 8) * 4;
    const set = (list, width) => list.map((r) => r.map((c, k) => (k === r.length - 1 ? wrap(c, width - fixed, TEXT) : [c]))), high = (list) => list.reduce((n, r) => n + 12 + 16 * r.at(-1).length, 0);
    const whole = set(table.rows, room), mid = Math.ceil(table.rows.length / 2);
    halves = [{ x: 0, w: room, cells: whole }];
    // A long table under a wide row of steps stands in two halves side by side, when that makes it at least a third lower.
    if (area.below && table.rows.length > 5 && half - fixed >= 160) {
      const two = [set(table.rows.slice(0, mid), half), set(table.rows.slice(mid), half)];
      if (Math.max(...two.map(high)) * 3 <= high(whole) * 2) halves = two.map((cells, k) => ({ x: k * (room - half), w: half, cells }));
    }
    tableH = up(60 + Math.max(...halves.map((h) => high(h.cells))) + 4, 4);
    if (area.below) area.y = under ? low + up(sideH, 4) + 24 : low;
  }
  const asideTall = up(Math.max(sideH, table && !area.below ? tableH : 0), 4);
  asides.forEach((a, k) => {
    if (!a) return;
    rect(X[k], low, w, up(asideH(a), 4), '#F2F6E8', COLORS.green);
    text(X[k] + PAD, low + 23, a.name, NAME, { bold: true });
    let ay = low + 36;
    for (const r of a.parts.flatMap((p) => p.rows)) { row(r, X[k] + PAD, ay); ay += ROW; }
    a.note.forEach((l, j) => text(X[k] + PAD, ay + 16 + 16 * j, l, TEXT, { fill: MUTED }));
    over.push(`  <path class="edge call" from="${esc(steps[k].name)} -> ${esc(a.name)}" d="M${X[k] + 48} ${bottom + 4} V${low - 4}"/>`);
    const label = short(a.label);
    label.forEach((l, j) => over.push(`  <text class="elabel from" x="${X[k] + 56}" y="${bottom + 32 + 14 * (j - (label.length - 1) / 2)}" fill="${COLORS.green}">${esc(l)}</text>`));
    says.push(`${steps[k].name}: ${a.name}`);
    y = low + asideTall;
  });
  if (table) {
    const h = area.below ? tableH : asideTall;
    rect(area.x0, area.y, area.x1 - area.x0, h, '#FFFFFF', '#7D8998');
    text(area.x0 + PAD, area.y + 23, table.name, NAME, { bold: true });
    for (const half of halves) {
      const x = area.x0 + PAD + half.x, at = natural.map((_, c) => x + sum(natural.slice(0, c)));
      table.head.forEach((c, k) => text(at[k], area.y + 48, c, TEXT, { fill: MUTED }));
      let ry = area.y + 56;
      for (const r of half.cells) {
        out.push(`  <rect x="${x}" y="${ry}" width="${half.w}" height="1" fill="#D5DBE1"/>`);
        r.forEach((c, k) => c.forEach((l, j) => text(at[k], ry + 18 + 16 * j, l, TEXT, { cls: 'cell', bold: !k, fill: k ? INK : COLORS.purple })));
        ry += 12 + 16 * r.at(-1).length;
      }
    }
    y = Math.max(y, area.y + h);
  }
  steps.forEach((s, k) => {
    if (!s.then) return;
    const { icon, lines } = s.then, event = EVENT.test(icon ?? ''), color = event ? COLORS.purple : COLORS.blue, cx = up(X[k] + w + gap / 2, 4);
    if (icon) over.push(`  <aws-icon name="${iconOf(s.then)}" x="${cx - 24}" y="${up(lineY - 60 - 14 * lines.length, 4)}" size="48"/>`);
    lines.forEach((l, j) => over.push(`  <text class="elabel strong" x="${cx}" y="${lineY - 8 - 14 * (lines.length - 1 - j)}" fill="${color}">${esc(l)}</text>`));
    over.push(`  <path class="edge ${event ? 'event' : 'next'}" from="${esc(s.name)} -> ${esc(steps[k + 1].name)}" d="M${X[k] + w + 4} ${lineY} H${X[k + 1] - 4}"/>`);
    says.push(`${s.name} to ${steps[k + 1].name} (${lines.join(' ')})`);
  });
  return page({ ...doc, look: 'steps' }, { right, bottom: y, says: says.join('; '), out: [...out, ...over], lines: [
    ['event', COLORS.purple, '6 4'], ['next', COLORS.blue], ['call', COLORS.green]].map(([cls, color, dash]) => ({ cls, color, dash })) });
}
