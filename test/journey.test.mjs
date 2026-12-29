// Layout files with numbered steps: random systems drawn and put through the lint, and what the reader refuses. Icons are stand-ins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pictured, read, svg } from '../skills/aws-architecture-diagram/scripts/journey.mjs';
import { lint, parse } from '../skills/aws-architecture-diagram/scripts/aws-icons.mjs';

const seeded = (n) => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };
const WORDS = 'order payment warehouse delivery customer catalogue shipping refund invoice stock package label report upload transcript'.split(' ');

function random(seed) {
  const r = seeded(seed + 1), to = (n) => Math.floor(r() * n), say = (n) => Array.from({ length: 1 + to(n) }, () => WORDS[to(WORDS.length)]).join(' ');
  const rows = (n) => Array.from({ length: 1 + to(n) }, () => `  lambda "${say(2)}"${r() < 0.6 ? ` "${say(4)}"` : ''}`).join('\n');
  const steps = 2 + to(4), out = [`title "${say(3)}"`, `subtitle "${say(9)}"`];
  for (let k = 0; k < steps; k++) {
    out.push(`step "${say(3)}" "${say(10)}" {`);
    for (let p = 0; p < 1 + to(2); p++) out.push(r() < 0.8 ? `  part "${say(2)}"` : '', rows(3));
    out.push('}');
    if (r() < 0.4) out.push(`aside "${say(3)}" "${say(5)}" {`, rows(4), r() < 0.5 ? `  note "${say(12)}"` : '', '}');
    if (k < steps - 1) out.push(`then ${['eventbridge ', 'sqs ', 'lambda ', ''][to(4)]}"${say(5)}"`);
  }
  if (r() < 0.7) out.push('table "Other events" "Event" "From" "Starts" {', ...Array.from({ length: 1 + to(14) }, () => `  "${say(3)}" "${say(2)}" "${say(20)}"`), '}');
  if (r() < 0.7) out.push(`note "${say(30)}"`);
  return out.join('\n');
}

const drawn = Array.from({ length: 80 }, (_, seed) => { const { doc, errors } = read(random(seed)); return { seed, doc, errors, src: svg(doc, () => 'Arch_AWS-Lambda_48') }; });
const all = (check) => { for (const d of drawn) check(d, `seed ${d.seed}`); };
const rects = (src) => parse(src).items.filter((i) => i.tag === 'rect' && i.a.class === 'card').map(({ a }) => ({ x: +a.x, y: +a.y, w: +a.width, h: +a.height }));

test('steps, asides and tables of any size pass every check with nothing to note', () => all(({ src, errors }, at) => {
  assert.deepEqual(errors, [], at);
  const { problems, notes } = lint(parse(src));
  assert.deepEqual([...problems, ...notes], [], at);
}));

test('steps are equally wide and high, equally far apart, and start level', () => all(({ src, doc }, at) => {
  const top = Math.min(...rects(src).map((b) => b.y)), steps = rects(src).filter((b) => b.y === top);
  assert.equal(steps.length, doc.steps.length, at);
  for (const k of ['w', 'h']) assert.equal(new Set(steps.map((b) => b[k])).size, 1, at);
  assert.ok(new Set(steps.slice(1).map((b, k) => b.x - steps[k].x)).size <= 1, at);
}));

test('the lines between steps are straight and level with each other', () => all(({ src }, at) => {
  const ys = [...src.matchAll(/class="edge (?:event|next)" from="[^"]*" d="M\d+ (\d+) H\d+"/g)].map((m) => m[1]);
  assert.equal(ys.length, (src.match(/class="edge (?:event|next)"/g) ?? []).length, at);
  assert.equal(new Set(ys).size, 1, at);
}));

test('text stays in the card it belongs to', () => all(({ src, doc }, at) => {
  const cards = rects(src), { items } = parse(src);
  for (const t of items.filter((i) => i.tag === 'text' && /^(text|name from|sub from)$/.test(i.a.class))) {
    const end = +t.a.x + t.text.length * 4, home = cards.filter((c) => +t.a.x > c.x && +t.a.x < c.x + c.w && +t.a.y > c.y && +t.a.y < c.y + c.h);
    assert.ok(home.length && home.every((c) => end <= c.x + c.w), `${at}: "${t.text}"`);
  }
  assert.equal(items.filter((i) => i.tag === 'aws-icon').length, pictured(doc).length, at);
}));

test('a long table under a wide row of steps stands in two halves, with every row once', () => {
  const rows = (n) => Array.from({ length: n }, (_, k) => `  "Event ${k}" "orders" "tells the customer"`).join('\n');
  const steps = Array.from({ length: 5 }, (_, k) => `step "Step ${k}" {\n  lambda "Fn"\n}`).join('\nthen "next"\n');
  const heads = (n) => { const { doc, errors } = read(`${steps}\ntable "Everything else" "Event" "From" "Does" {\n${rows(n)}\n}`); assert.deepEqual(errors, []); const src = svg(doc, () => 'x'); for (let k = 0; k < n; k++) assert.equal(src.split(`>Event ${k}<`).length, 2); return src.split('>From<').length - 1; };
  assert.deepEqual([heads(4), heads(12)], [1, 2]);
});

test('what a step calls is as high as what is in it', () => all(({ src, doc }, at) => {
  const green = parse(src).items.filter((i) => i.tag === 'rect' && i.a.fill === '#F2F6E8');
  const asides = doc.steps.filter((s) => s.aside).map((s) => s.aside);
  green.forEach(({ a }, k) => assert.ok(+a.height <= 56 + 40 * asides[k].parts.flatMap((p) => p.rows).length + 16 * asides[k].note.length, at));
}));

test('a file that cannot be drawn says what to write instead', () => {
  const step = 'step "A" "b" {\n  lambda "F"\n}\n', wrong = (text, says) => assert.match(read(text).errors.join('\n'), says);
  wrong(step, /draw 2 to 5/);
  wrong(step + step, /say what leads from the step before/);
  wrong(`${step}then sqs "Q"\n`, /nothing follows/);
  wrong(`${step}then sqs "Q"\n${step}a -> b`, /has no place here/);
  wrong(`${step}then sqs "Q"\n${step}table "T" "A" "B" {\n  "one"\n}`, /2 strings/);
  wrong(`${step}then sqs "Q"\nstep "B" "c" {\n  part "empty"\n}`, /has nothing in it/);
  wrong(`${step}then sqs "Q"\n${step.replace('}', '')}`, /never closed/);
});

test('the example in the reference draws from the command line', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aws-steps-')), icons = path.join(tmp, 'icons'), root = new URL('../skills/aws-architecture-diagram/', import.meta.url);
  fs.mkdirSync(icons);
  for (const name of ['Arch_AWS-Lambda_48', 'Arch_Amazon-DynamoDB_48', 'Arch_Amazon-API-Gateway_48', 'Arch_Amazon-EventBridge_48']) fs.writeFileSync(path.join(icons, `${name}.svg`), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#ED7100"/></svg>');
  fs.writeFileSync(path.join(tmp, 'd.txt'), fs.readFileSync(new URL('reference/journey.md', root), 'utf8').match(/```\n(title[\s\S]*?)```/)[1]);
  const r = spawnSync('node', [new URL('scripts/draw.mjs', root).pathname, path.join(tmp, 'd.txt')], { env: { ...process.env, AWS_ICONS_DIR: icons }, encoding: 'utf8' });
  assert.equal(r.stderr, '');
  assert.doesNotMatch(r.stdout, /notes/);
  assert.ok(fs.existsSync(path.join(tmp, 'd.svg')));
});
