#!/usr/bin/env node
// Every icon name this repository uses, looked up in the local copy of AWS's package. AWS renames icons between releases, and a
// name that is gone breaks a diagram on the next machine that downloads the set. Exits 1 with the names that no longer resolve.
import fs from 'node:fs';
import { load, search } from '../skills/aws-architecture-diagram/scripts/aws-icons.mjs';
import { NODES } from '../skills/aws-architecture-diagram/scripts/inventory.mjs';

const root = new URL('../', import.meta.url), skill = 'skills/aws-architecture-diagram/';
const read = (file) => fs.readFileSync(new URL(file, root), 'utf8');
const index = load(), gone = [];
const files = Object.keys(index);

const texts = [`${skill}SKILL.md`, `${skill}reference/complex.md`, ...fs.readdirSync(new URL('examples/', root)).filter((f) => f.endsWith('.src.svg')).map((f) => `examples/${f}`)];
let count = 0;
const need = (ok, where, name) => { count++; if (!ok) gone.push(`${where}: ${name}`); };
for (const file of texts)
  for (const name of new Set([...read(file).matchAll(/(?:`|name=")([A-Z][\w-]+_(?:32|48)(?:_Light)?)[`"]/g)].map((m) => m[1]))) need(Object.hasOwn(index, name), file, name);

const pack = JSON.parse(read(`${skill}aws.pack.json`));
const lower = new Set(files.map((f) => f.toLowerCase()));
for (const [alias, slug] of Object.entries(pack.aliases))
  need(pack.icons.some((r) => (r.strip ? ['', ...r.strip] : ['']).some((w) => lower.has(`${r.prefix ?? ''}${w}${slug}${r.suffix ?? ''}`.toLowerCase()))), 'pack alias', `${alias} (${slug})`);
for (const [kind, g] of Object.entries(pack.groups)) if (g.icon) need(Object.hasOwn(index, g.icon), `pack group ${kind}`, g.icon);

for (const service of new Set(Object.values(NODES))) {
  const short = service.replace(/^(AWS|Amazon) /, ''), slug = pack.aliases[short.toLowerCase()] ?? short;
  need(search(index, slug).some((f) => /^(Arch|Res)_/.test(f)), 'inventory service', service);
}

if (gone.length) { console.error(`no icon for:\n- ${gone.join('\n- ')}`); process.exit(1); }
console.log(`${count} names, all in the package`);
