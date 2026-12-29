#!/usr/bin/env node
// compare.mjs: is a diagram still true, and what moved?
//   compare.mjs <diagram.src.svg> <template.json | template.yaml | cdk.out>...   the diagram against its templates; exits 1 when they disagree
//   compare.mjs <old.src.svg> <new.src.svg>                                      what an update added, removed, renamed and moved
// An icon or a box says what it stands for with from="Orders" (the inventory's name; several with commas). What was left out on purpose
// goes in a comment in the source: <!-- left out: AssetBucket, Worker -> AuditLog -->
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fromKey, list, parse, structure } from './aws-icons.mjs';
import { isFirm, NODES, readSystem } from './inventory.mjs';

const open = (file) => { const doc = parse(fs.readFileSync(file, 'utf8')); return { ...structure(doc), comments: doc.comments }; };

/** A diagram against its templates: `problems` are disagreements, `notes` are for a person to judge, and the counts score a drawing. */
export function againstTemplates(file, inputs) {
  const { nodes: icons, boxes, edges, comments } = open(file), nodes = [...icons, ...boxes];
  const sys = readSystem(inputs);
  const nodeKeys = [...sys.all.keys()].filter(sys.isNode);
  const any = Map.groupBy(sys.all.keys(), sys.label); // a gateway or a subnet may be named too
  const byLabel = Map.groupBy(nodeKeys, sys.label), byService = Map.groupBy(nodeKeys, (k) => NODES[sys.all.get(k).type]);
  const problems = [], notes = [];
  const leftOut = comments.flatMap((c) => list(c.match(/^left out:([\s\S]*)$/i)?.[1].replace(/\s+/g, ' ')));
  const tied = new Map(); // node to the resources it stands for
  const loose = [];
  for (const n of nodes) {
    const { from } = n;
    for (const name of from) if (!any.has(name)) problems.push(`"${n.shown}" is from ${name}, which is not in the templates`);
    if (from.length) tied.set(n, new Set(from.flatMap((name) => any.get(name) || [])));
    else if (/^Arch_/.test(n.it.a.name) && n.labels.length) loose.push(n);
  }
  const taken = new Set([...tied.values()].flatMap((s) => [...s]));
  for (const n of loose) { // no `from`: a service with one resource left can only be that one
    const service = n.labels[0].text, all = byService.get(service) || [], left = all.filter((k) => !taken.has(k));
    if (left.length === 1 && loose.filter((o) => o.labels[0].text === service).length === 1) { tied.set(n, new Set(left)); taken.add(left[0]); }
    else if (all.length) notes.push(`"${n.shown}" has no from="…", so it is compared with nothing; the templates have ${all.map(sys.label).join(', ')}`);
    else if (Object.values(NODES).includes(service)) problems.push(`"${n.shown}" is drawn and the templates have no ${service}`);
  }
  for (const [name, keys] of byLabel) if (!keys.some((k) => taken.has(k)) && !leftOut.includes(name)) problems.push(`${name} (${NODES[sys.all.get(keys[0]).type]}) is in the templates, not in the diagram and not in its "left out" comment`);
  for (const name of leftOut) if (!name.split('->').every((x) => any.has(x.trim()))) notes.push(`"left out" names ${name}, which is not in the templates`);

  const drawn = edges.filter((e) => tied.has(e.from) && tied.has(e.to) && e.from !== e.to);
  // A thing drawn inside another's box is shown as its part, with no arrow.
  const holds = ({ area: o }, n) => { const i = n.area ?? { x0: n.x, y0: n.y, x1: n.x + n.s, y1: n.y + n.s }; return o && i !== o && i.x0 >= o.x0 && i.x1 <= o.x1 && i.y0 >= o.y0 && i.y1 <= o.y1; };
  const nested = [...tied].flatMap(([o, a]) => [...tied].filter(([n]) => n !== o && holds(o, n)).map(([, b]) => [a, b]));
  const has = (a, b) => nested.some(([o, i]) => (o.has(a) && i.has(b)) || (o.has(b) && i.has(a))) || drawn.some((e) => tied.get(e.from).has(a) && tied.get(e.to).has(b));
  let expected = 0, found = 0;
  for (const [e, why] of sys.edges) {
    const [a, b] = e.split('\0\0');
    if (!taken.has(a) || !taken.has(b) || [...tied.values()].some((s) => s.has(a) && s.has(b))) continue;
    const name = `${sys.label(a)} -> ${sys.label(b)}`;
    if (leftOut.includes(name)) continue;
    const firm = isFirm(why), forward = has(a, b), backward = !forward && has(b, a);
    if (firm) expected++;
    if (firm && (forward || backward)) found++;
    if (backward) notes.push(`${name} (${[...why].join(', ')}) is drawn the other way`);
    else if (!forward) (firm ? problems : notes).push(`${name} (${[...why].join(', ')}) is declared and not drawn`);
  }
  for (const e of drawn) {
    const [a, b] = [tied.get(e.from), tied.get(e.to)];
    if (![...a].some((x) => [...b].some((y) => sys.joined(x, y)))) notes.push(`"${e.from.shown}" to "${e.to.shown}" is drawn and not declared; the code should show it`);
  }
  const wanted = [...byLabel].filter(([name]) => !leftOut.includes(name));
  return { problems: [...new Set(problems)], notes: [...new Set(notes)], nodes: { expected: wanted.length, found: wanted.filter(([, keys]) => keys.some((k) => taken.has(k))).length }, edges: { expected, found } };
}

/** What changed between two versions of a source. A node is the same one while it keeps its `from`, or else its icon and label. */
export function betweenVersions(before, after) {
  const index = (nodes) => {
    const m = new Map();
    for (const n of nodes.filter((x) => x.labels.length)) {
      const base = fromKey(n) ?? `${n.it.a.name} ${n.shown}`;
      let k = base; for (let i = 2; m.has(k); i++) k = `${base} #${i}`;
      m.set(k, n);
    }
    return m;
  };
  const [a, b] = [open(before), open(after)], [old, now] = [index(a.nodes), index(b.nodes)], out = [];
  for (const [k, n] of now) if (!old.has(k)) out.push(`added "${n.shown}" at ${n.x},${n.y}`);
  for (const [k, n] of old) {
    const m = now.get(k);
    if (!m) { out.push(`removed "${n.shown}"`); continue; }
    if (m.shown !== n.shown) out.push(`renamed "${n.shown}" to "${m.shown}"`);
    if (m.x !== n.x || m.y !== n.y) out.push(`moved "${m.shown}" from ${n.x},${n.y} to ${m.x},${m.y}`);
  }
  const ends = (s, keys) => {
    const key = new Map([...keys].map(([k, n]) => [n, k]));
    return new Map(s.edges.filter((e) => key.has(e.from) && key.has(e.to)).map((e) => [`${key.get(e.from)}\0${key.get(e.to)}`, `"${e.from.shown}" to "${e.to.shown}"`]));
  };
  const [was, is] = [ends(a, old), ends(b, now)];
  for (const [k, e] of is) if (!was.has(k)) out.push(`added the edge ${e}`);
  for (const [k, e] of was) if (!is.has(k)) out.push(`removed the edge ${e}`);
  return out;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, ...rest] = process.argv.slice(2);
  if (!rest.length || !file.endsWith('.svg')) { console.error('usage: compare.mjs <diagram.src.svg> <template | cdk.out>...\n       compare.mjs <old.src.svg> <new.src.svg>'); process.exit(2); }
  if (rest.length === 1 && rest[0].endsWith('.svg')) console.log(betweenVersions(file, rest[0]).join('\n') || 'same nodes, places and edges');
  else {
    const { problems, notes, nodes, edges } = againstTemplates(file, rest);
    if (notes.length) console.log(`to judge:\n- ${notes.join('\n- ')}`);
    if (problems.length) { console.log(`out of step:\n- ${problems.join('\n- ')}`); process.exitCode = 1; }
    else console.log(`${file}: in step with the templates (${nodes.found} of ${nodes.expected} resources drawn, ${edges.found} of ${edges.expected} connections)`);
  }
}
