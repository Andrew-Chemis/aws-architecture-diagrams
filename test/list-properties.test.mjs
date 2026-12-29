// What must hold for any system drawn as one list for each service over a shared bus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lay, read, svg } from '../skills/aws-architecture-diagram/scripts/draw.mjs';
import { lint, parse } from '../skills/aws-architecture-diagram/scripts/aws-icons.mjs';

const random = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };

function system(seed) {
  const next = random(seed), upTo = (n) => Math.floor(next() * n), pick = (...list) => list[upTo(list.length)];
  const count = 3 + upTo(5), event = () => `"${pick('OrderCreated', 'PackagingFailed', 'UserSignedUp', 'Paid')}"`, events = () => Array.from({ length: 1 + upTo(4) }, event).join(' ');
  const ids = Array.from({ length: count }, (_, k) => `s${k}`);
  return { ids, text: `title "System"
    flow call blue "Call"
    flow event purple dashed "Event"
    users users "Customers" @0,1
    aws cloud "AWS Cloud" {
      front card:appsync "front-api" "GraphQL API" @1-${count},1
      ${ids.map((id, k) => `${id} list "${pick('orders', 'billing', 'warehouse', 'delivery-pricing')}" ${pick('', '"what it does"')} @${k + 1},2 {
        ${Array.from({ length: 1 + upTo(7) }, (_, i) => `${id}r${i} lambda "${pick('Get', 'TableUpdate', 'OnPackageCreated')}" ${pick('', '"on table stream"', '"key: orderId and productId"')}`).join('\n')}
      }`).join('\n')}
      bus card:eventbridge "bus" "custom event bus" @1-${count},3
      side list "listener" "tests only" @1-${count},4 {
        hear lambda "OnEvents" "every event"
        keep dynamodb "Listeners"
      }
    }
    bus -> side event "every event"
    users -> front call "GraphQL"
    ${ids.map((id) => `front -> ${id} call "${pick('query', 'query, start and stop')}"\n${id} -> bus event ${events()}\nbus -> ${id} event ${events()}`).join('\n')}
    ${ids.slice(1).map((id, k) => (next() < 0.5 ? `s${k} -> ${id} call "${pick('price', 'validate')}"` : '')).join('\n')}` };
}

const runs = Array.from({ length: 40 }, (_, seed) => {
  const { ids, text } = system(seed), { doc, errors } = read(text);
  assert.deepEqual(errors, [], `seed ${seed}`);
  const laid = lay(doc);
  return { seed, ids, doc, laid, src: svg(doc, laid, (i) => `Arch_${i.icon}_48`, () => '#ED7100') };
});
const each = (fn) => { for (const r of runs) try { fn(r); } catch (e) { e.message = `seed ${r.seed}: ${e.message}`; throw e; } };

test('every generated system of lists passes the lint with nothing to note, no line crossing another', () => each((r) => {
  const found = lint(parse(r.src));
  assert.deepEqual([found.problems, found.notes, r.laid.lost.length, r.laid.tight.length], [[], [], 0, 0]);
}));

test('lists in one row start level, and every line of theirs is straight', () => each((r) => {
  assert.equal(new Set(r.ids.map((id) => r.doc.items.get(id).rect.y0)).size, 1);
  for (const e of r.laid.drawn) assert.equal(e.pts.length, 2, `${e.from} to ${e.to}`);
}));

test('what a list publishes and consumes is said in words, at one height, inside its own width', () => each((r) => {
  const own = r.laid.drawn.filter((e) => e.head);
  assert.equal(own.length, 2 * r.ids.length);
  assert.equal(new Set(own.map((e) => e.spot.box.y0)).size, 1);
  for (const e of own) {
    const l = e.a.rows ? e.a : e.b;
    assert.equal(e.lines[0], e.a.rows ? 'publishes' : 'consumes');
    assert.ok(e.spot.box.x0 >= l.rect.x0 && e.spot.box.x1 <= l.rect.x1, `${e.lines} runs out from under ${l.id}`);
  }
}));

test('a list along several columns has its services side by side', () => each((r) => {
  const [a, b] = r.doc.items.get('side').rows;
  assert.ok(a.cy === b.cy && b.dx > a.dx + 72);
}));

test('what a list says fits in it', () => each((r) => {
  for (const id of r.ids) { const l = r.doc.items.get(id); assert.ok(l.rect.x1 - l.rect.x0 >= l.w && l.rect.y1 >= l.rows.at(-1).cy + 24, id); }
}));
