#!/usr/bin/env node
// compare.mjs: is a diagram still true, and what moved?
//   compare.mjs <diagram.src.svg> <template.json | template.yaml | cdk.out>...   the diagram against its templates; exits 1 when they disagree
//   compare.mjs <old.src.svg> <new.src.svg>                                      what an update added, removed, renamed and moved
// An icon stands for the resource whose name is under it ("Create order" for CreateOrderFunction), or for what it says itself: from="Orders" in
// the source, from:Orders in a layout file (the inventory's name; several with commas). What was left out on purpose goes in a comment in
// the source, <!-- left out: AssetBucket, Worker -> AuditLog -->, or in the layout file, # left out: AssetBucket
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fromKey, list, parse, structure } from './aws-icons.mjs';
import { isFirm, NODES, readSystem } from './inventory.mjs';

const open = (file) => { const doc = parse(fs.readFileSync(file, 'utf8')); return { ...structure(doc), doc, comments: doc.comments }; };

// A name without its case, its punctuation and the word for its kind: `Create order`, `create-order` and `CreateOrderFunction` are one.
const flat = (s) => s.toLowerCase().replace(/[^a-z\d]/g, '');
const KIND = /(function|lambda|fn|handler|table|queue|topic|bucket|api|service|statemachine|cluster|repository|distribution|userpool|eventbus)$/;
const short = (s) => { const f = flat(s), cut = f.replace(KIND, ''); return cut.length > 2 ? cut : f; };
// Whether an icon, by its file name, is the picture of a service: AWS's files spell the short names out, and some services have more than one.
const SPELT = { s3: 'simplestorageservice', sqs: 'simplequeueservice', sns: 'simplenotificationservice', ecs: 'elasticcontainerservice|fargate', eks: 'elastickubernetesservice', ecr: 'elasticcontainerregistry', msk: 'managedstreamingforapachekafka',
  aurora: 'aurora|rds', rds: 'rds|aurora', rdsproxy: 'rds', ec2autoscaling: 'ec2|autoscaling', kinesisdatastreams: 'kinesis', sagemakerai: 'sagemaker', opensearchservice: 'opensearch', datafirehose: 'firehose' };
const pictures = (icon, service) => { const name = flat(service.replace(/^(Amazon|AWS) /, '')); return (SPELT[name] ?? name).split('|').some((n) => flat(icon).includes(n)); };
const PHYSICAL = ['Name', 'FunctionName', 'TableName', 'QueueName', 'TopicName', 'BucketName', 'RepositoryName', 'ServiceName', 'StateMachineName', 'UserPoolName', 'PipelineName', 'DBClusterIdentifier', 'DomainName'];

/** A diagram against its templates: `problems` are disagreements, `notes` are for a person to judge, and the counts score a drawing. */
export function againstTemplates(file, inputs) {
  const { nodes: icons, boxes, edges: lines, comments, doc } = open(file), nodes = [...icons, ...boxes];
  const sys = readSystem(inputs);
  const nodeKeys = [...sys.all.keys()].filter(sys.isNode);
  const any = Map.groupBy(sys.all.keys(), sys.label); // a gateway or a subnet may be named too
  const byLabel = Map.groupBy(nodeKeys, sys.label), byService = Map.groupBy(nodeKeys, (k) => NODES[sys.all.get(k).type]);
  const problems = [], notes = [];
  const leftOut = comments.flatMap((c) => list(c.match(/^left out:([\s\S]*)$/i)?.[1].replace(/\s+/g, ' ')));
  const tied = new Map(); // node to the resources it stands for
  const loose = [];
  // The names a resource goes by: the inventory's whole name, its last parts (CDK writes long ones as Stack123-main-EventRule), and the one it has in AWS.
  const names = new Map(nodeKeys.map((k) => { const parts = sys.label(k).split('/'); const tails = (parts.at(-1).split('-').map((_, i, all) => all.slice(i).join('')).filter((x) => x.length > 7)); return [k, [...parts.map((_, i) => parts.slice(i).join('')), ...tails, sys.all.get(k).id, ...PHYSICAL.map((n) => sys.all.get(k).p[n]).filter((v) => typeof v === 'string')]]; }));
  // Only a resource of the icon's own service: a table called Orders is no drawing of the queue called Orders.
  const called = (texts, icon) => {
    const mine = nodeKeys.filter((k) => pictures(icon, NODES[sys.all.get(k).type]));
    for (const as of [flat, short]) {
      const said = new Set(texts.flatMap((t) => [t, t.split(/[:,;]/)[0]]).map(as).filter(Boolean)), hits = mine.filter((k) => names.get(k).some((n) => said.has(as(n))));
      if (hits.length) return hits;
    }
    return [];
  };
  for (const n of nodes) {
    const { from } = n;
    for (const name of from) if (!any.has(name)) problems.push(`"${n.shown}" is from ${name}, which is not in the templates`);
    if (from.length) tied.set(n, new Set(from.flatMap((name) => any.get(name) || [])));
    else if (n.labels.length) {
      const hits = called(n.labels.map((l) => l.text), n.it.a.name ?? '');
      if (hits.length) tied.set(n, new Set(hits));
      else if (/^Arch_/.test(n.it.a.name)) loose.push(n);
    }
  }
  // The title of a box stands for the icon in its corner, and the name on an outline for the nearest icon of its service.
  const titled = doc.items.filter((i) => i.tag === 'text' && /^(group|tagged)( part)?$/.test(i.a.class));
  for (const t of titled) {
    const [x, y] = [+t.a.x, +t.a.y], near = icons.filter((n) => !tied.has(n) && (t.a.class !== 'tagged' ? n.s === 32 && n.x + 40 === x && y > n.y && y < n.y + 40 : true)).toSorted((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
    for (const n of near) { const hits = called([t.text], n.it.a.name); if (hits.length) { tied.set(n, new Set(hits)); break; } }
  }
  // A VPC drawn from tiers names a service between its zones and ties the name to an icon in each, with a line from="Orders in Zone 1"; its other
  // lines run between those names.
  const tiers = /\btiers\b/.test(doc.root.class), railed = new Map();
  if (tiers) for (const e of lines.filter((l) => /\btie\b/.test(l.it.a.class))) {
    const name = e.it.a.from.replace(/ in [^>]*$/, ''), icon = e.from ?? e.to, hits = icon ? called([name], icon.it.a.name) : [];
    if (hits.length) { tied.set(icon, new Set(hits)); railed.set(name, icon); }
  }
  const edges = tiers ? lines.map((e) => { const [a, b] = (e.it.a.from ?? '').split(' -> '); return { ...e, from: railed.get(a) ?? e.from, to: railed.get(b) ?? e.to }; }) : lines;
  for (const n of [...loose]) if (tied.has(n)) loose.splice(loose.indexOf(n), 1);
  const taken = new Set([...tied.values()].flatMap((s) => [...s]));
  for (const n of loose) { // no `from`: a service with one resource left can only be that one
    const service = n.labels[0].text, all = byService.get(service) || [], left = all.filter((k) => !taken.has(k));
    if (left.length === 1 && loose.filter((o) => o.labels[0].text === service).length === 1) { tied.set(n, new Set(left)); taken.add(left[0]); }
    else if (!Object.values(NODES).includes(service)) notes.push(`"${n.shown}" matches no resource of its service in the templates; if it stands for one, name it with from`);
    else if (all.length) notes.push(`"${n.shown}" has no from="…", so it is compared with nothing; the templates have ${all.map(sys.label).join(', ')}`);
    else if (Object.values(NODES).includes(service)) problems.push(`"${n.shown}" is drawn and the templates have no ${service}`);
  }
  // Named without an icon of its own: in the table under numbered steps, or in a note of what is not drawn.
  const wordsOf = (t) => t.split(/[\s,;:()]+/).map(flat).filter(Boolean), runs = (texts) => new Set(texts.map(wordsOf).flatMap((w) => w.flatMap((_, i) => w.slice(i, i + 6).map((_x, j) => w.slice(i, i + j + 1).join('')))));
  const inTable = runs(doc.items.filter((i) => i.tag === 'text' && i.a.class === 'cell').map((i) => i.text)), unshown = runs(comments.map((c) => c.match(/^not drawn:([\s\S]*)$/i)?.[1] ?? ''));
  const within = (set) => (keys) => keys.some((k) => names.get(k).some((n) => flat(n).length > 3 && set.has(flat(n)))), listed = within(inTable), omitted = within(unshown);
  for (const [name, keys] of byLabel) if (!keys.some((k) => taken.has(k)) && !listed(keys) && !omitted(keys) && !leftOut.includes(name)) problems.push(`${name} (${NODES[sys.all.get(keys[0]).type]}) is in the templates, not in the diagram and not in its "left out" comment`);
  for (const name of leftOut) if (!name.split('->').every((x) => any.has(x.trim()))) notes.push(`"left out" names ${name}, which is not in the templates`);

  const drawn = edges.filter((e) => tied.has(e.from) && tied.has(e.to) && e.from !== e.to);
  // A thing drawn inside another's box is shown as its part, with no arrow.
  const holds = ({ area: o }, n) => { const i = n.area ?? { x0: n.x, y0: n.y, x1: n.x + n.s, y1: n.y + n.s }; return o && i !== o && i.x0 >= o.x0 && i.x1 <= o.x1 && i.y0 >= o.y0 && i.y1 <= o.y1; };
  const nested = [...tied].flatMap(([o, a]) => [...tied].filter(([n]) => n !== o && holds(o, n)).map(([, b]) => [a, b]));
  const has = (a, b) => nested.some(([o, i]) => (o.has(a) && i.has(b)) || (o.has(b) && i.has(a))) || drawn.some((e) => tied.get(e.from).has(a) && tied.get(e.to).has(b));
  const steps = /\bsteps\b/.test(doc.root.class); // its lines join steps, not services
  let expected = 0, found = 0;
  if (steps) notes.push('the lines join numbered steps, so connections are not compared');
  for (const [e, why] of steps ? [] : sys.edges) {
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
  for (const e of steps ? [] : drawn) {
    const [a, b] = [tied.get(e.from), tied.get(e.to)];
    if (![...a].some((x) => [...b].some((y) => sys.joined(x, y)))) notes.push(`"${e.from.shown}" to "${e.to.shown}" is drawn and not declared; the code should show it`);
  }
  const wanted = [...byLabel].filter(([name, keys]) => !leftOut.includes(name) && (keys.some((k) => taken.has(k)) || !omitted(keys)));
  return { problems: [...new Set(problems)], notes: [...new Set(notes)], nodes: { expected: wanted.length, found: wanted.filter(([, keys]) => keys.some((k) => taken.has(k)) || listed(keys)).length }, edges: { expected, found } };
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
