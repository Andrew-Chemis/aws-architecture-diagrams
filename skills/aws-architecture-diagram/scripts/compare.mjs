#!/usr/bin/env node
// compare.mjs: is a diagram still true, and what moved?
//   compare.mjs <diagram.src.svg> <template.json | template.yaml | cdk.out>...   the diagram against its templates; exits 1 when they disagree
//   compare.mjs <old.src.svg> <new.src.svg>                                      what an update added, removed, renamed and moved
// An icon says what it stands for with from="Orders" (the inventory's name; several with commas). What was left out on purpose
// goes in a comment in the source: <!-- left out: AssetBucket, Worker -> AuditLog -->
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse, structure } from './aws-icons.mjs';
import { NODES, readSystem } from './inventory.mjs';

const list = (s) => (s || '').split(',').map((x) => x.trim()).filter(Boolean);
const open = (file) => { const doc = parse(fs.readFileSync(file, 'utf8')); return { ...structure(doc), comments: doc.comments }; };
const shown = (n) => n.labels.map((t) => t.text).join(', ') || n.it.a.name;

/** A diagram against its templates: `problems` are disagreements, `notes` are for a person to judge, and the counts score a drawing. */
export function againstTemplates(file, inputs) {
  const { nodes, edges, comments } = open(file);
  const sys = readSystem(inputs);
  const byLabel = new Map(), any = new Map(), byService = new Map();
  for (const k of sys.all.keys()) any.set(sys.label(k), [...(any.get(sys.label(k)) || []), k]); // a gateway or a subnet may be named too
  for (const [k, r] of sys.all) if (sys.isNode(k)) {
    byLabel.set(sys.label(k), [...(byLabel.get(sys.label(k)) || []), k]);
    byService.set(NODES[r.type], [...(byService.get(NODES[r.type]) || []), k]);
  }
  const problems = [], notes = [];
  const leftOut = comments.flatMap((c) => list(c.match(/^left out:([\s\S]*)$/i)?.[1].replace(/\s+/g, ' ')));
  const tied = new Map(); // node to the resources it stands for
  const loose = [];
  for (const n of nodes) {
    const from = list(n.it.a.from);
    for (const name of from) if (!any.has(name)) problems.push(`"${shown(n)}" is from ${name}, which is not in the templates`);
    if (from.length) tied.set(n, new Set(from.flatMap((name) => any.get(name) || [])));
    else if (/^Arch_/.test(n.it.a.name) && n.labels.length) loose.push(n);
  }
  const taken = new Set([...tied.values()].flatMap((s) => [...s]));
  for (const n of loose) { // no `from`: a service with one resource left can only be that one
    const service = n.labels[0].text, all = byService.get(service) || [], left = all.filter((k) => !taken.has(k));
    if (left.length === 1 && loose.filter((o) => o.labels[0].text === service).length === 1) { tied.set(n, new Set(left)); taken.add(left[0]); }
    else if (all.length) notes.push(`"${shown(n)}" has no from="…", so it is compared with nothing; the templates have ${all.map(sys.label).join(', ')}`);
    else if (Object.values(NODES).includes(service)) problems.push(`"${shown(n)}" is drawn and the templates have no ${service}`);
  }
  for (const [name, keys] of byLabel) if (!keys.some((k) => taken.has(k)) && !leftOut.includes(name)) problems.push(`${name} (${NODES[sys.all.get(keys[0]).type]}) is in the templates, not in the diagram and not in its "left out" comment`);
  for (const name of leftOut) if (!name.split('->').every((x) => any.has(x.trim()))) notes.push(`"left out" names ${name}, which is not in the templates`);

  const drawn = edges.filter((e) => tied.has(e.from) && tied.has(e.to) && e.from !== e.to);
  const has = (a, b) => drawn.some((e) => tied.get(e.from).has(a) && tied.get(e.to).has(b));
  let expected = 0, found = 0;
  for (const [e, why] of sys.edges) {
    const [a, b] = e.split('\0\0');
    if (!taken.has(a) || !taken.has(b) || [...tied.values()].some((s) => s.has(a) && s.has(b))) continue;
    const name = `${sys.label(a)} -> ${sys.label(b)}`;
    if (leftOut.includes(name)) continue;
    const firm = [...why].some((w) => w !== 'environment' && !w.startsWith('may connect'));
    if (firm) expected++;
    if (has(a, b)) { if (firm) found++; } else if (has(b, a)) { if (firm) found++; notes.push(`${name} (${[...why].join(', ')}) is drawn the other way`); }
    else (firm ? problems : notes).push(`${name} (${[...why].join(', ')}) is declared and not drawn`);
  }
  for (const e of drawn) {
    const [a, b] = [tied.get(e.from), tied.get(e.to)];
    if (![...a].some((x) => [...b].some((y) => sys.edges.has(`${x}\0\0${y}`) || sys.edges.has(`${y}\0\0${x}`)))) notes.push(`"${shown(e.from)}" to "${shown(e.to)}" is drawn and not declared; the code should show it`);
  }
  const wanted = [...byLabel].filter(([name]) => !leftOut.includes(name));
  return { problems: [...new Set(problems)], notes: [...new Set(notes)], nodes: { expected: wanted.length, found: wanted.filter(([, keys]) => keys.some((k) => taken.has(k))).length }, edges: { expected, found } };
}

/** What changed between two versions of a source. A node is the same one while it keeps its `from`, or else its icon and label. */
export function betweenVersions(before, after) {
  const index = (nodes) => {
    const m = new Map();
    for (const n of nodes.filter((x) => x.labels.length)) {
      const base = n.it.a.from ? `from ${list(n.it.a.from).sort().join()}` : `${n.it.a.name} ${shown(n)}`;
      let k = base; for (let i = 2; m.has(k); i++) k = `${base} #${i}`;
      m.set(k, n);
    }
    return m;
  };
  const [a, b] = [open(before), open(after)], [old, now] = [index(a.nodes), index(b.nodes)], out = [];
  for (const [k, n] of now) if (!old.has(k)) out.push(`added "${shown(n)}" at ${n.x},${n.y}`);
  for (const [k, n] of old) {
    const m = now.get(k);
    if (!m) { out.push(`removed "${shown(n)}"`); continue; }
    if (shown(m) !== shown(n)) out.push(`renamed "${shown(n)}" to "${shown(m)}"`);
    if (m.x !== n.x || m.y !== n.y) out.push(`moved "${shown(m)}" from ${n.x},${n.y} to ${m.x},${m.y}`);
  }
  const ends = (s, keys) => {
    const key = new Map([...keys].map(([k, n]) => [n, k]));
    return new Map(s.edges.filter((e) => key.has(e.from) && key.has(e.to)).map((e) => [`${key.get(e.from)}\0${key.get(e.to)}`, `"${shown(e.from)}" to "${shown(e.to)}"`]));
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
