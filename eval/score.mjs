#!/usr/bin/env node
// Scores a drawn source against a case: score.mjs <case> <diagram.src.svg>. See README.md.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse, structure, unalias } from '../skills/aws-architecture-diagram/scripts/aws-icons.mjs';
import { NODES } from '../skills/aws-architecture-diagram/scripts/inventory.mjs';

const helper = fileURLToPath(new URL('../skills/aws-architecture-diagram/scripts/aws-icons.mjs', import.meta.url));

const { aliases } = JSON.parse(fs.readFileSync(new URL('../skills/aws-architecture-diagram/aws.pack.json', import.meta.url), 'utf8'));

export function score(name, file) {
  const want = JSON.parse(fs.readFileSync(new URL(`${name}/expected.json`, import.meta.url), 'utf8'));
  const doc = parse(fs.readFileSync(file, 'utf8')), { nodes, edges } = structure(doc);
  // A node is the service its icon belongs to, whatever it is called: `Res_Amazon-EventBridge_Rule_48` is Amazon EventBridge.
  const plain = (t) => t.toLowerCase().replace(/[^a-z\d]+/g, ' ').replace(/^(aws|amazon) /, '').trim();
  const known = [...new Set([...Object.keys(want.services), ...want.optional, ...Object.values(NODES)])].flatMap((s) => [[plain(s), s], [plain(unalias(s, aliases)), s]]).concat([['fargate', 'Amazon ECS']]).sort((a, b) => b[0].length - a[0].length);
  const service = (n) => { const icon = plain((n?.it.a.name ?? '').replace(/^(Arch|Res)_/, '')); return known.find(([k]) => icon === k || icon.startsWith(`${k} `))?.[1]; };
  const drawn = nodes.map(service).filter(Boolean);
  const links = new Set(edges.filter((e) => e.from && e.to).flatMap((e) => [`${service(e.from)}|${service(e.to)}`, `${service(e.to)}|${service(e.from)}`]));
  const text = doc.items.filter((i) => i.tag === 'text').map((t) => t.text.toLowerCase().replaceAll(' ', '')).join('\n');
  const missing = [
    ...Object.entries(want.services).filter(([s, n]) => drawn.filter((d) => d === s).length < n).map(([s, n]) => `service ${s}${n > 1 ? ` (${n} of them)` : ''}`),
    ...want.connections.filter(([a, b]) => !links.has(`${a}|${b}`)).map(([a, b]) => `connection ${a} to ${b}`),
    ...(want.labels || []).filter((l) => !text.includes(l.toLowerCase().replaceAll(' ', ''))).map((l) => `label ${l}`),
  ];
  const invented = [...new Set(drawn)].filter((s) => !(s in want.services) && !want.optional.includes(s));
  const lint = spawnSync('node', [helper, 'check', file], { encoding: 'utf8' });
  const total = Object.keys(want.services).length + want.connections.length + (want.labels || []).length;
  return { lint: lint.status === 0, found: total - missing.length, total, missing, invented };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [name, file] = process.argv.slice(2);
  if (!file) { console.error('usage: score.mjs <case> <diagram.src.svg>'); process.exit(2); }
  const r = score(name, file);
  console.log(`${name}: ${r.found} of ${r.total} facts, lint ${r.lint ? 'passes' : 'fails'}${r.missing.length ? `\nmissing: ${r.missing.join('; ')}` : ''}${r.invented.length ? `\nnot asked for: ${r.invented.join(', ')}` : ''}`);
  process.exitCode = r.lint && !r.missing.length && !r.invented.length ? 0 : 1;
}
