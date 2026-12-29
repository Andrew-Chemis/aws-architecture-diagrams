// Layout files with tiers: every fault once seen in a VPC picture is a property here, over many generated ones. Icons are stand-ins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pictured, read, svg } from '../skills/aws-architecture-diagram/scripts/vpc.mjs';
import { lint, parse } from '../skills/aws-architecture-diagram/scripts/aws-icons.mjs';
import { eachOf, random } from './stand-ins.mjs';

const ICONS = { igw: 'Res_Amazon-VPC_Internet-Gateway_48', nat: 'Res_Amazon-VPC_NAT-Gateway_48', internet: 'Res_Internet_48_Light' };

function vpc(seed) {
  const next = random(seed), pick = (...list) => list[Math.floor(next() * list.length)];
  const o = { inbound: pick(true, true, false), nat: pick(null, '@1', '@2', '@1-2'), tiers: pick(1, 2, 3), two: pick(true, false), net: pick('10.0', '192.168'), past: pick(true, false), label: pick('HTTP :8080', 'AMQP, TLS :5671', '') };
  o.second = o.inbound && !(o.two && o.past) && next() < 0.4; // another load balancer that takes requests itself
  const range = (n) => `"${o.net}.${n}.0/24" "${o.net}.${n + 1}.0/24"`, each = () => pick('', '  each "Task" "256 CPU, 512 MB"', '  each "orders-service-task"', '  @1 "Writer" "db.r8g.large"\n  @2 "Reader"', '  @1 "Primary"');
  const text = [
    'title "VPC"', 'flow request blue "Request"', 'flow out grey dashed "Outbound"', `vpc "VPC" "${o.net}.0.0/16"`,
    o.inbound ? 'net internet "Internet"' : '',
    `tier public "${pick('Public', 'Ingress subnets')}" ${range(0)} {`, o.nat ? `  nat nat "${pick('NAT', 'NAT gateway')}" ${o.nat}` : '', `  lb alb "${pick('Application Load Balancer', 'alb', 'storefront-public-load-balancer')}" "sg:LoadBalancerGroup"`, o.second ? '  api alb "api-alb" "HTTPS :443"' : '', '}',
    ...(o.tiers > 1 ? [`tier private "App" ${range(2)} {`, `  svc fargate "${pick('Fargate service', 'orders')}" "2 tasks" "sg:${pick('ServiceGroup', 'OrdersServiceSecurityGroup')}"`, each(), ...(o.two ? ['  work fargate "Worker"', each()] : []), '}'] : []),
    ...(o.tiers > 2 ? [`tier private "Data" ${range(4)} {`, '  db aurora "Aurora cluster" "PostgreSQL" "sg:DatabaseGroup"', each(), '}'] : []),
    o.inbound ? 'net -> lb request "HTTPS :443"' : '', o.second ? 'net -> api request "HTTPS :443"' : '', o.tiers > 1 ? `lb -> svc request "${o.label}"` : '',
    o.tiers > 2 && (!o.two || o.past) ? 'svc -> db request "TCP :5432"' : '', o.tiers > 2 && o.two ? 'work -> db request "TCP :5432"' : '',
    o.nat && o.tiers > 1 ? 'svc -> nat out' : '',
  ].join('\n');
  // A line runs to a gateway only where the service is in its zone too.
  return { o, text: o.nat === '@2' && /svc fargate .*\n  @1 "Primary"/.test(text) ? text.replace('svc -> nat out', '') : text };
}
const runs = Array.from({ length: 150 }, (_, seed) => {
  const { o, text } = vpc(seed), { doc, errors } = read(text), traffic = seed % 2 === 1;
  assert.deepEqual(errors, [], `seed ${seed}`);
  return { seed, o, doc, traffic, src: svg(doc, (i) => ICONS[i.icon] ?? 'Arch_AWS-Fargate_48', () => '#ED7100', { traffic }) };
});
const each = eachOf(runs);
const rects = (src, test) => parse(src).items.filter((i) => i.tag === 'rect' && test(i.a)).map(({ a }) => ({ x0: +a.x, y0: +a.y, x1: +a.x + +a.width, y1: +a.y + +a.height }));
const middle = (b) => (b.x0 + b.x1) / 2;

test('every generated VPC passes the lint', () => each(({ src }) => {
  const { problems, notes } = lint(parse(src));
  assert.deepEqual([problems, notes.filter((n) => !/crosses/.test(n))], [[], []]);
}));

test('the zones mirror each other about the names between them', () => each(({ src, doc }) => {
  const [a, b] = rects(src, (r) => r.class === 'zone'), names = rects(src, (r) => r.class === 'card');
  assert.equal(a.x1 - a.x0, b.x1 - b.x0);
  for (const n of names) assert.equal(middle(n) * 2, a.x1 + b.x0);
  const map = src.slice(0, src.indexOf('How traffic goes') + 1 || undefined);
  for (const { cy, at } of doc.tiers.flatMap((t) => t.services)) if (at.every(Boolean)) {
    const xs = [...map.matchAll(/<aws-icon name="Arch[^"]*" x="(\d+)" y="(\d+)" size="48"/g)].filter((m) => +m[2] === cy - 24).map((m) => +m[1] + 24);
    assert.equal(xs.length, 2);
    assert.equal(xs[0] + xs[1], a.x1 + b.x0);
  }
}));

test('every tier has its icon top left in both zones, clear of the lines', () => each(({ src, doc }) => {
  const corners = [...src.matchAll(/name="(?:Public|Private)-subnet_32" x="(\d+)" y="(\d+)"/g)].map((m) => `${m[1]},${m[2]}`), subnets = rects(src, (r) => ['#F2F6E8', '#E6F6F7'].includes(r.fill));
  assert.equal(subnets.length, doc.tiers.length * 2);
  assert.deepEqual(corners, subnets.map((b) => `${b.x0},${b.y0}`));
}));

test('each service is named once between the zones, and once in each traffic row it is in', () => each(({ src, doc, traffic }) => {
  assert.equal(src.includes('How traffic goes'), traffic && doc.lines.length > 0);
  if (!traffic) for (const s of doc.tiers.flatMap((t) => t.services)) assert.equal(src.split(`>${s.name[0]}</text>`).length - 1, 1, s.name[0]);
}));

test('the name of the internet gateway stands beside its icon, outside the zones', () => each(({ src }) => {
  const icon = src.match(/name="Res_Amazon-VPC_Internet-Gateway_48" x="(\d+)" y="(\d+)"/), name = src.match(/<text[^>]* x="(\d+)" y="(\d+)"[^>]*>Internet(?: gateway)?<\/text>\n  <(?!aws-icon)/g)?.at(-1);
  if (!icon) return;
  const [, x, y] = src.slice(src.indexOf(icon[0])).match(/<text[^>]* x="(\d+)" y="(\d+)"/), [, right] = rects(src, (r) => r.class === 'zone');
  assert.ok(name && +x - (+icon[1] + 48) <= 16 && Math.abs(+y - (+icon[2] + 24)) <= 24 && +x < right.x0, `${x},${y}`);
}));

test('each service that takes requests from outside has its own line from the gateway', () => each(({ src, o }) => {
  if (o.second) assert.match(src, /from="Internet gateway -&gt; api-alb"/);
  assert.equal((src.match(/from="Internet -&gt; Internet gateway" d="M\d+ \d+ V/g) ?? []).length, o.inbound ? 1 : 0); // a traffic row has one along the page too
}));

test('traffic between neighbours is one straight line, and what goes out turns once each way', () => each(({ src, doc, o }) => {
  const path = (from) => src.match(new RegExp(`from="${from}" d="([^"]+)"`))?.[1] ?? '';
  if (!o.second) assert.doesNotMatch(path(`${doc.tiers[0].services[0].lines[0]} -> [^"]*`), /Q/);
  for (const [, d] of src.matchAll(/from="[^"]* -> (?:NAT[^"]*|Internet gateway)" d="([^"]+)"/g)) assert.ok((d.match(/Q/g) ?? []).length <= 1, d);
}));

test('a file that cannot be drawn says what to write instead', () => {
  const file = (more, tier = 'svc fargate "S"') => `tier private "App" {\n  ${tier}\n}\n${more}`, wrong = (text, says) => assert.match(read(text).errors.join('\n'), says);
  wrong(file('svc -> igw'), /the internet gateway draws itself/);
  wrong(file('', ''), /is empty/);
  wrong(file('', 'svc fargate "S" @3'), /not a zone/);
  wrong(file('zones "a" "b" "c"'), /two zones/);
  wrong(file('tier private "Data" {'), /never closed/);
  wrong(file('a -> svc'), /nothing is called "a"/);
  wrong(file('net internet "I"\nnet -> b', 'svc fargate "S"\n  b fargate "B"'), /first in the first tier/);
});

test('the example in the reference is a file the reader takes, with an icon for everything', () => {
  const { doc, errors } = read(fs.readFileSync(new URL('../skills/aws-architecture-diagram/reference/vpc.md', import.meta.url), 'utf8').match(/```\n(title[\s\S]*?)```/)[1]);
  assert.deepEqual(errors, []);
  assert.ok(pictured(doc).every((i) => i.icon));
});

test('a line to a NAT gateway in a zone the service is not in is refused, not dropped', () => {
  const file = (nat) => `vpc "VPC"\ntier public "Public" {\n  nat nat "NAT" ${nat}\n  lb alb "ALB"\n}\ntier private "App" {\n  svc fargate "Orders"\n  @1 "Task"\n}\nsvc -> nat`;
  assert.match(read(file('@2')).errors.join(), /line 10: "svc" and "nat" are in different zones/);
  assert.deepEqual(read(file('@1-2')).errors, []);
});

const drawn = (text) => { const { doc, errors } = read(text); assert.deepEqual(errors, []); const src = svg(doc, (i) => ICONS[i.icon] ?? 'Arch_AWS-Fargate_48', () => '#ED7100'); assert.deepEqual(lint(parse(src)).problems, []); return src; };
const TIER = (n) => `net internet "Internet"\ntier public "Public" {\n${Array.from({ length: n }, (_, i) => `  s${i} fargate "S${i}"`).join('\n')}\n}\n`;

test('a step number is drawn on every line that has one', () => {
  const src = drawn(`${TIER(3)}net -> s0 1 "HTTPS"\ns0 -> s1 2 "HTTP"\ns0 -> s2 3 "TCP :90"`);
  assert.deepEqual([...src.matchAll(/class="elabel step"[^>]*>(\w+)</g)].map((m) => m[1]).sort(), ['1', '2', '3']);
});

test('lines from outside that say different things say them after they part', () => {
  const at = (src, word) => +src.match(new RegExp(`y="(\\d+)"[^>]*>${word}<`))[1], gate = (src) => +src.match(/Internet-Gateway_48" x="\d+" y="(\d+)"/)[1];
  const two = drawn(`${TIER(2)}net -> s0 "HTTPS :443"\nnet -> s1 "TCP :9000"`), one = drawn(`${TIER(2)}net -> s0 "HTTPS :443"\nnet -> s1 "HTTPS :443"`);
  assert.ok(at(two, 'HTTPS :443') > gate(two) && at(two, ':9000') > gate(two));
  assert.ok(at(one, 'HTTPS :443') < gate(one));
});

test('lines past a service find room whatever order they are written in', () => {
  const lines = ['net -> s0', 'net -> s1', 's4 -> s6', 's0 -> s3', 's2 -> s5'];
  for (const order of [lines, lines.toReversed(), lines.toSorted()]) assert.deepEqual(read(`${TIER(7)}${order.join('\n')}`).errors, []);
});
