// What must hold for every two-zone VPC, over many generated ones: each fault once seen in a drawn picture is a property here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lay, read, svg } from '../skills/aws-architecture-diagram/scripts/draw.mjs';
import { lint, parse } from '../skills/aws-architecture-diagram/scripts/aws-icons.mjs';
import { ZONE_GAP } from '../skills/aws-architecture-diagram/scripts/layout.mjs';

const ICONS = { igw: 'Res_Amazon-VPC_Internet-Gateway_48', nat: 'Res_Amazon-VPC_NAT-Gateway_48', alb: 'Res_Elastic-Load-Balancing_Application-Load-Balancer_48', users: 'Res_Users_48_Light', fargate: 'Arch_AWS-Fargate_48', aurora: 'Arch_Amazon-Aurora_48' };

/** The same numbers on every run, so a failure can be repeated from its seed. */
const random = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };

function vpc(seed) {
  const next = random(seed), pick = (...list) => list[Math.floor(next() * list.length)];
  const o = {
    cloud: pick(true, false), nats: pick(0, 1, 2), data: pick(true, false), oneLine: pick(true, false), name: pick('Public', 'Public subnet', 'Ingress'), net: pick('10.0', '192.168'),
    alb: pick('alb', 'orders-alb', 'storefront-load-balancer'), task: pick('Task', 'orders-service-task'), port: pick('HTTPS :443', 'HTTP :80'), forkLabel: pick(true, false), size: pick('', ' "512 CPU, 1 GB"'),
    service: pick('Fargate service', 'orders'), group: pick('ServiceGroup', 'OrdersServiceSecurityGroup'),
  };
  const sub = (name, n) => (o.oneLine ? `"${name} ${o.net}.${n}.0/24"` : `"${name}" "${o.net}.${n}.0/24"`);
  // Columns: NAT, app | app, NAT.
  const zone = (k) => {
    const inner = k + 1, outer = k === 1 ? 1 : 4, cells = k === 1 ? '1-2' : '3-4';
    return `az${k} az "Availability Zone ${k}" {
      pub${k} public ${sub(o.name, k)} @${cells},2 {
        ${o.nats >= k ? `nat${k} nat "NAT" @${outer},2` : ''}
        lb${k} alb "${o.alb}" @${inner},2
      }
      app${k} private ${sub('App', k + 10)} @${cells},3 {
        task${k} fargate "${o.task}"${o.size} @${inner},3
      }
      ${o.data ? `data${k} private ${sub('Data', k + 20)} @${cells},4 {\n db${k} aurora "${k === 1 ? 'Writer' : 'Reader'}" @${inner},4\n}` : ''}
    }`;
  };
  return { o, text: `title "VPC"
    flow request blue "Request"
    flow out grey dashed "Outbound"
    users users "Customers" @2-3,0
    ${o.cloud ? 'aws cloud "AWS Cloud" {' : ''}
    vpc vpc "VPC ${o.net}.0.0/16" {
      igw igw "Internet gateway" @2-3,1
      ${zone(1)}
      ${zone(2)}
      lb group "Application Load Balancer" "sg:LoadBalancerGroup" @2-3,2
      svc group "${o.service}" "sg:${o.group}" @2-3,3
      ${o.data ? 'db group "Aurora cluster" "sg:DatabaseGroup" @2-3,4' : ''}
    }
    ${o.cloud ? '}' : ''}
    users -> igw request "${o.port}"
    igw -> lb1 request${o.forkLabel ? ` "${o.port}"` : ''}
    igw -> lb2 request${o.forkLabel ? ` "${o.port}"` : ''}
    lb1 -> task1 request "HTTP :8080"
    lb2 -> task2 request "HTTP :8080"
    ${o.data ? 'svc -> db request "TCP :5432"' : ''}
    ${[1, 2].filter((k) => o.nats >= k).map((k) => `task${k} -> nat${k} out\nnat${k} -> igw out`).join('\n')}` };
}

const runs = Array.from({ length: 60 }, (_, seed) => {
  const { o, text } = vpc(seed), { doc, errors } = read(text);
  assert.deepEqual(errors, [], `seed ${seed}`);
  const laid = lay(doc), src = svg(doc, laid, (i) => ICONS[i.icon], () => '#ED7100');
  return { seed, o, doc, laid, src, line: (from, to) => laid.drawn.find((e) => e.from === from && e.to === to)?.pts };
});
const each = (fn) => { for (const r of runs) try { fn(r); } catch (e) { e.message = `seed ${r.seed} ${JSON.stringify(r.o)}: ${e.message}`; throw e; } };
const box = (r, id) => r.doc.items.get(id).rect;

test('every generated VPC passes the lint with nothing to note, and no line or label is squeezed out', () => each((r) => {
  const found = lint(parse(r.src));
  assert.deepEqual([found.problems, found.notes, r.laid.lost.length, r.laid.tight.length], [[], [], 0, 0]);
}));

test('a group has its icon and name in its top left corner', () => each((r) => {
  for (const b of r.laid.boxes.filter((g) => ['cloud', 'vpc', 'public', 'private'].includes(g.kind))) assert.deepEqual([b.title.x0, b.title.y0, b.title.side], [b.rect.x0, b.rect.y0, 'start'], b.id);
}));

test('the zones are close together, and the outlines carry their names in small type', () => each((r) => {
  const gap = box(r, 'az2').x0 - box(r, 'az1').x1;
  assert.ok(gap >= 32 && gap <= ZONE_GAP, `${gap}px between the zones`);
  assert.match(r.src, /\.tagged \{ font-size: 11px/);
  for (const id of ['lb', 'svc']) assert.ok(r.src.includes(`>${r.doc.items.get(id).lines[0]}</text>`));
}));

test('the zones are equally wide, and what stands alone in a zone is in its middle', () => each((r) => {
  const [a, b] = [box(r, 'az1'), box(r, 'az2')];
  assert.equal(a.x1 - a.x0, b.x1 - b.x0);
  for (const k of [1, 2]) if (r.o.nats < k) for (const id of ['lb', 'task', ...(r.o.data ? ['db'] : [])]) assert.equal(r.doc.items.get(id + k).cx, (box(r, `az${k}`).x0 + box(r, `az${k}`).x1) / 2, id + k);
}));

test('the internet gateway is on the VPC border between the zones, under the zones\' own tops', () => each((r) => {
  const gate = r.doc.items.get('igw'), v = box(r, 'vpc');
  assert.ok(gate.cy - 24 < v.y0 && gate.cy + 24 > v.y0);
  assert.ok(gate.cx - 24 >= box(r, 'az1').x1 && gate.cx + 24 <= box(r, 'az2').x0);
  assert.ok(box(r, 'az1').y0 < v.y0 && box(r, 'az1').y1 > v.y1);
  assert.ok(r.src.indexOf('class="zone"') < r.src.indexOf('stroke="#8C4FFF"'), 'the VPC\'s corner icon is drawn over the zone lines');
}));

test('one line from the gateway forks to the load balancer in each zone, and its label is not repeated', () => each((r) => {
  const [a, b] = [r.line('igw', 'lb1'), r.line('igw', 'lb2')];
  assert.deepEqual(a.slice(0, 2), b.slice(0, 2));
  assert.equal(a.length, 3);
  assert.equal(r.src.split(`>${r.o.port}<`).length - 1, 1);
}));

test('traffic runs straight down each zone, and lines by way of a NAT gateway turn once', () => each((r) => {
  for (const k of [1, 2]) {
    assert.equal(r.line(`lb${k}`, `task${k}`).length, 2);
    if (r.o.nats >= k) for (const pts of [r.line(`task${k}`, `nat${k}`), r.line(`nat${k}`, 'igw')]) assert.ok(pts.length <= 3, `${pts.length - 2} turns by NAT ${k}: ${JSON.stringify(pts)}`);
  }
}));

test('a line between two outlines is one straight line that points at no icon', () => each((r) => {
  if (!r.o.data) return;
  const pts = r.line('svc', 'db');
  assert.equal(pts.length, 2);
  for (const id of ['db1', 'db2']) assert.ok(Math.abs(r.doc.items.get(id).cx - pts[0][0]) > 48, id);
}));
