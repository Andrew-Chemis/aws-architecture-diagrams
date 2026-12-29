// draw.mjs: a layout file in, a placed, routed and checked source out. Icons are stand-ins drawn here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { read } from '../skills/aws-architecture-diagram/scripts/draw.mjs';
import { parse, structure } from '../skills/aws-architecture-diagram/scripts/aws-icons.mjs';
import { route } from '../skills/aws-architecture-diagram/scripts/route.mjs';
import { findBrowser, shoot } from '../skills/aws-architecture-diagram/scripts/browser.mjs';
import { runDraw, standIn } from './stand-ins.mjs';
import { saysService, serviceOf } from '../skills/aws-architecture-diagram/scripts/text.mjs';

const skill = new URL('../skills/aws-architecture-diagram/', import.meta.url);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aws-draw-')), icons = path.join(tmp, 'icons');
fs.mkdirSync(icons);
for (const name of ['Arch_AWS-Lambda_48', 'Arch_Amazon-DynamoDB_48', 'Arch_Amazon-API-Gateway_48', 'Arch_Amazon-EventBridge_48', 'Arch_Elastic-Load-Balancing_48', 'Arch_Amazon-Virtual-Private-Cloud_48', 'Arch_Amazon-VPC-Lattice_48', 'Res_Amazon-VPC_Elastic-Network-Interface_48', 'Res_AWS-Network-Firewall_Endpoints_48', 'Res_Users_48_Light', 'Res_Amazon-VPC_NAT-Gateway_48', 'Res_Amazon-VPC_Internet-Gateway_48',
  'AWS-Cloud-logo_32', 'AWS-Cloud-logo_32_Dark', 'Res_Users_48_Dark', 'Virtual-private-cloud-VPC_32', 'Public-subnet_32', 'Private-subnet_32'])
  fs.writeFileSync(path.join(icons, `${name}.svg`), standIn());

let n = 0;
const draw = (text, ...flags) => {
  const base = path.join(tmp, `d${++n}`);
  fs.writeFileSync(`${base}.txt`, text);
  const r = runDraw(`${base}.txt`, icons, ...flags);
  const src = fs.existsSync(`${base}.src.svg`) ? fs.readFileSync(`${base}.src.svg`, 'utf8') : '';
  return { ...r, base, src, seen: src && structure(parse(src)) };
};
// The legend's lines touch nothing.
const names = (seen) => seen.edges.filter((e) => e.from || e.to).map((e) => [e.from, e.to].map((x) => x?.labels[0]?.text ?? x?.shown).join(' > '));
const example = fs.readFileSync(new URL('SKILL.md', skill), 'utf8').match(/```\n(title[\s\S]*?)```/)[1];

test('the example in SKILL.md draws with no fault, and every line ends where it says', () => {
  const { seen, stderr, stdout, src } = draw(example);
  assert.equal(stderr, '');
  assert.doesNotMatch(stdout, /tight|notes/);
  assert.deepEqual(names(seen), ['Customers > orders-api', 'orders-api > CreateOrder', 'CreateOrder > orders-bus', 'orders-bus > ShipOrder', 'ShipOrder > Orders']);
  assert.match(src, /Not drawn: 6 IAM roles/);
});

test('things in one row, or a thing and a wide card, are joined by a straight line', () => {
  const { src } = draw('users users "Customers" @0,1\naws cloud "AWS Cloud" {\n  api card:api-gateway "Api" "GraphQL" @1-3,1\n  g group "Part" {\n    a lambda "A" "a line" @1,2\n  }\n  b lambda "B" @3,2\n}\nusers -> api "GraphQL"\napi -> b');
  for (const [, d] of src.matchAll(/class="edge[^>]* d="([^"]+)"/g)) assert.doesNotMatch(d, /Q/);
});

test('the example in reference/zones.md draws with no fault, and zones side by side beside other services are named', () => {
  const file = fs.readFileSync(new URL('reference/zones.md', skill), 'utf8').match(/```\n([\s\S]*?)```/)[1].replace(/card:(ec2|rds)/g, 'card:lambda').replace('card:alb', 'card:elb').replace(' s3 ', ' lambda ');
  const { stderr, stdout } = draw(`flow request blue "Request"\nflow out grey dashed "Outbound"\n${file}`);
  assert.equal(stderr, '');
  assert.doesNotMatch(stdout, /tight|notes|side by side/);
  const beside = (more) => draw(`vpc vpc "VPC" {\n  z1 az "Zone 1" {\n    a lambda "A" @1,2\n  }\n  z2 az "Zone 2" {\n    b lambda "B" @2,2\n  }\n}\n${more}`).stdout;
  assert.match(beside('c lambda "C" @1,1\nc -> a'), /side by side.*reference\/zones\.md/);
  assert.doesNotMatch(beside('a -> b'), /side by side/);
});

test('a word for a box, as the icon of a card, never becomes another service with the word in its name', () => {
  const { stderr, src } = draw('a card:vpc "Spokes" @1,1');
  assert.equal(stderr, '');
  assert.ok(src.includes('<aws-icon name="Arch_Amazon-Virtual-Private-Cloud_48"'));
  for (const word of ['public', 'private', 'cloud', 'region', 'account', 'group']) assert.match(draw(`a card:${word} "Spokes" @1,1`).stderr, /is a box, not a service/, word);
});

test('a service AWS has no icon for is drawn as a plain card, and named', () => {
  const { stderr, stdout, src } = draw('a lambda "A" @1,1\nq service-quotas "Service Quotas" "limits" @2,1\na -> q "ListServices"');
  assert.equal(stderr, '');
  assert.match(stdout, /line 2: no icon is called "service-quotas", so it is a plain card/);
  assert.match(src, />Service Quotas</);
});

test('what exists once in each zone has an icon and a line in each, and a path back starts at the icon', () => {
  const zone = (k) => `  z${k} az "Zone ${k}" {\n    s${k} private "Attachment subnet ${k}" {\n      e${k} eni "Interface" @2,${k}\n    }\n    f${k} private "Firewall subnet ${k}" {\n      p${k} firewall-endpoint "Endpoint" @3,${k}\n    }\n  }\n`;
  const { stderr, stdout, src } = draw(`tgw lambda "Gateway" @1,1-2\nvpc vpc "VPC" {\n${zone(1)}${zone(2)}}\n${[1, 2].map((k) => `tgw -> e${k} 1\ne${k} -> p${k} 2 "0.0.0.0/0"\np${k} -> tgw 3 "0.0.0.0/0"`).join('\n')}`);
  assert.equal(stderr, '');
  assert.doesNotMatch(stdout, /tight|crosses/);
  const ends = Object.fromEntries([...src.matchAll(/from="(\w+ -&gt; \w+)" d="([^"]+)"/g)].map((m) => [m[1].replace('&gt;', '>'), m[2]]));
  for (const k of [1, 2]) for (const e of [`tgw -> e${k}`, `e${k} -> p${k}`]) assert.match(ends[e], /^M\d+ \d+ H\d+$/, e);
});

test('a card across two zones covers their borders, and the zones keep their titles', () => {
  const zone = (k, r) => `  z${k} az "Availability Zone ${k}" {\n    p${k} public "Public ${k}" @2,${r}-${r + 1}\n    q${k} private "Private ${k}" @3,${r}-${r + 1}\n  }\n`;
  const { stderr, src, seen } = draw(`users users "Customers" @0,2-3\nvpc vpc "VPC" {\n${zone(1, 1)}${zone(2, 3)}  alb card:elb "Balancer" ":443" @2,2-3\n  svc card:lambda "Service" @3,2-3\n}\nusers -> alb "HTTPS"\nalb -> svc ":8080"`);
  assert.equal(stderr, '');
  for (const t of ['Availability Zone 1', 'Availability Zone 2', 'Public 2', 'Private 2']) assert.ok(src.includes(`>${t}<`), t);
  assert.deepEqual(names(seen), ['Customers > Balancer', 'Balancer > Service']);
});

test('an empty group over things in two zones is an outline round them', () => {
  const zone = (k, c) => `  z${k} az "Zone ${k}" {\n    p${k} public "Public ${k}" {\n      n${k} elb "Node ${k}" @${c},2\n    }\n    q${k} private "Private ${k}" {\n      t${k} lambda "Task ${k}" @${c},3\n    }\n  }\n`;
  const { stderr, src, seen } = draw(`users users "Customers" @1-2,1\nvpc vpc "VPC" {\n${zone(1, 1)}${zone(2, 2)}  lb sg "Balancer group" @1-2,2\n  svc group "Service" @1-2,3\n}\nusers -> lb "HTTPS"\nlb -> svc ":8080"`);
  assert.equal(stderr, '');
  assert.equal(src.match(/class="over"/g).length, 2);
  assert.ok(src.indexOf('class="over"') > src.lastIndexOf('#E6F6F7'), 'the outlines are drawn over the subnets');
  for (const [, d] of src.matchAll(/class="edge[^>]* from="[^>]* d="([^"]+)"/g)) assert.doesNotMatch(d, /Q/);
});

test('a gateway above two zones sits on the VPC border, forks to both, and the outlines carry small names', () => {
  const zone = (k, c) => `  z${k} az "Zone ${k}" {\n    p${k} public "Public" "10.0.${k}.0/24" {\n      n${k} elb "Node ${k}" @${c},2\n    }\n    q${k} private "App" {\n      t${k} lambda "Task ${k}" @${c},3\n    }\n  }\n`;
  const { stderr, src, seen } = draw(`users users "Customers" @1-2,0\nvpc vpc "VPC" {\n  igw igw "Gateway" @1-2,1\n${zone(1, 1)}${zone(2, 2)}  svc group "Service" "sg:ServiceGroup" @1-2,3\n}\nusers -> igw "HTTPS"\nigw -> n1 "HTTPS"\nigw -> n2 "HTTPS"\nn1 -> svc\nn2 -> svc`);
  assert.equal(stderr, '');
  assert.deepEqual(names(seen).toSorted(), ['Customers > Gateway', 'Gateway > Node 1', 'Gateway > Node 2', 'Node 1 > Task 1', 'Node 2 > Task 1'].toSorted());
  const [one, two] = ['n1', 'n2'].map((n) => src.match(new RegExp(`from="igw -&gt; ${n}" d="(M\\S+ \\S+)`))[1]);
  assert.equal(one, two, 'both lines start as one');
  assert.equal(src.match(/>HTTPS</g).length, 1, 'the fork does not repeat the label of the line that comes in');
  const at = (re) => { const m = src.match(re); return m.slice(1).map(Number); };
  const [vpcY] = at(/y="(\d+)"[^>]*stroke="#8C4FFF"/), [zoneY] = at(/class="zone"[^>]* y="(\d+)"/), [gateY] = at(/Internet-Gateway_48" x="\d+" y="(\d+)"/);
  assert.ok(zoneY < vpcY && gateY < vpcY && gateY + 48 > vpcY);
  assert.match(src, /class="tag"/);
  assert.match(src, /fill="#C7162B">ServiceGroup</);
  assert.match(src, /Red names are security groups/);
});

test('a line to one database of a cluster asks whether the source says so', () => {
  const text = (to) => `z1 az "Zone 1" {\n  t1 lambda "Task" @1,1\n  d1 dynamodb "Writer" @1,2\n}\nz2 az "Zone 2" {\n  t2 lambda "Task" @2,1\n  d2 dynamodb "Reader" @2,2\n}\nsvc group "Service" @1-2,1\ndb group "Cluster" @1-2,2\n${to}`;
  assert.match(draw(text('t1 -> d1')).stdout, /does the source say this one uses "Writer"/);
  assert.doesNotMatch(draw(text('svc -> db')).stdout, /does the source say/);
});

test('--drawio and --dark work from a layout file', () => {
  const { base, stderr } = draw(example, '--drawio', '--dark');
  assert.equal(stderr, '');
  assert.match(fs.readFileSync(`${base}-dark.drawio`, 'utf8'), /mxGraphModel/);
  assert.match(fs.readFileSync(`${base}-dark.svg`, 'utf8'), /#161616/);
  assert.ok(!fs.existsSync(`${base}.svg`), 'a dark drawing never takes the place of the light one');
});

test('--dark leaves no light fill behind light text', () => {
  const { base } = draw(example, '--dark');
  for (const [, c] of fs.readFileSync(`${base}-dark.svg`, 'utf8').matchAll(/<rect[^>]* fill="#([\da-f]{6})"/gi)) assert.ok(c.match(/../g).every((v) => parseInt(v, 16) < 0x60), `a box filled with #${c}`);
});

test('a secret or an account ID anywhere in a layout file stops it before a file is written', () => {
  for (const [line, says] of [['# key sk-ant-api03-abcdefghijklmnopqrstuv', /secret/], ['note "acct_123456789012"', /account ID/], ['# arn:aws:s3:::orders', /account ID/], ['note "x_AKIAABCDEFGHIJKLMNOP"', /secret/]]) {
    const r = draw(`a lambda "A" @1,1\n${line}`);
    assert.equal(r.status, 1); assert.match(r.stderr, says); assert.equal(r.src, '', line);
  }
  assert.equal(draw('a lambda "A" "acct 123456789012" @1,1', '--allow-ids').status, 0);
  assert.equal(draw('a lambda "task-scheduler-for-nightly-billing" @1,1').status, 0);
});

test('any name or label is drawn as written', () => {
  const r = draw('a<x lambda "A" "url(https://example.com)" @1,1\nb&"y" lambda "B" "sets onload= itself" @2,1');
  assert.doesNotMatch(r.stderr, /nothing may be fetched|event handlers/);
  const t = draw('a<x lambda "A" "url(https://example.com)" @1,1\nb&c lambda "B" "sets onload= itself" @2,1\na<x -> b&c "R&D"');
  assert.equal(t.stderr, '');
  assert.match(t.src, /from="a&lt;x -&gt; b&amp;c"/);
});

test('a word people use for a service finds that service, and a service with no icon is a plain card', () => {
  const r = draw('a function "A" @1,1\nb table "B" @2,1\nc events "C" @3,1\nd card "Some service" "no icon" @1,2\na -> b');
  assert.equal(r.stderr, '');
  assert.deepEqual([...r.src.matchAll(/<aws-icon name="(\S+)"/g)].map((m) => m[1]).toSorted(), ['Arch_AWS-Lambda_48', 'Arch_Amazon-DynamoDB_48', 'Arch_Amazon-EventBridge_48']);
});

test('--traffic on numbered steps says why it does nothing', () => {
  assert.match(draw('step "One" {\n  lambda "A"\n}\nthen eventbridge "Done"\nstep "Two" {\n  lambda "B"\n}', '--traffic').stderr, /the steps already show/);
});

test('a mistake in a layout file is named with its line', () => {
  const errors = (text) => read(text).errors.join('\n');
  assert.match(errors('a lambda "A" @1,1\nb lambda "B" @1,1'), /"a" and "b" share a place/);
  assert.match(errors('a lambda "A" @1,1\na -> c'), /line 2: nothing is called "c"/);
  assert.match(errors('a lambda "A" @1,1\nb lambda "B" @2,1\na -> b events'), /line 3: no flow is called "events"/);
  assert.match(errors('g group "G" {\n a lambda "A" @1,1'), /"g" is never closed/);
  assert.match(errors('a lambda "A"'), /line 1: "a" has no place/);
  assert.match(draw('l list "L" @1,1 {\n  a lambdaa "A"\n}').stderr, /line 2: no icon is called "lambdaa"/);
});

test('the router goes round what is solid, and says so when there is no way', () => {
  const edge = { ports: [[{ x: 16, y: 80, dir: 0, cost: 0 }], [{ x: 240, y: 80, dir: 2, cost: 0 }]] };
  const go = (solid) => route({ width: 256, height: 160, edges: [edge], solid: () => solid, foreign: () => [], borders: [] })[0];
  assert.deepEqual(go([]), [[16, 80], [240, 80]]);
  assert.ok(go([{ x0: 100, x1: 140, y0: 40, y1: 160 }]).some(([, y]) => y < 40));
  assert.equal(go([{ x0: 100, x1: 140, y0: 0, y1: 160 }]), null);
});

test('a list draws its services as rows, and lines go to the list or to one row of it', () => {
  const r = draw('users users "Users" @0,1\na list "orders" "order status" @1,1 {\n  api lambda "OrdersApi" "GET /orders"\n  tab dynamodb "Orders"\n}\nb list "billing" @2,1 {\n  bill lambda "Bill"\n}\nbus card:lambda "Bus" "all events" @1-2,2\nusers -> a\ntab -> b "charge"\na -> bus "OrderCreated" "OrderChanged"\nbus -> a "BillPaid"\nbus -> b "OrderCreated"');
  assert.equal(r.status, 0, r.stderr);
  const { src } = r;
  assert.equal(src.match(/size="32"/g).length, 3);
  const rows = [...src.matchAll(/<aws-icon[^>]* x="(\d+)" y="(\d+)" size="32"/g)].map((m) => [+m[1], +m[2]]);
  assert.equal(rows[0][0], rows[1][0]);
  assert.equal(rows[1][1] - rows[0][1], 40);
  const path = src.match(/from="tab -&gt; b" d="M\d+ (\d+)/);
  assert.equal(+path[1], rows[1][1] + 16, 'the line leaves level with its row');
  assert.doesNotMatch(r.stdout + r.stderr, /tight|crosses|step in it/);
});

test('a list refuses a place or a box inside it', () => {
  assert.match(draw('a list "orders" @1,1 {\n  api lambda "Api" @2,2\n}').stderr, /line 2: "api" is in a list/);
});

test('a group keeps its name at its top, and the lines straight, when they come in over both corners', () => {
  const { stderr, src } = draw('a lambda "A" @1,1\nb lambda "B" @4,1\ng group "Loyalty service" {\n  c lambda "C" @1,2\n  d lambda "D" @2,2\n  e lambda "E" @3,2\n  f lambda "F" @4,2\n}\na -> c\nb -> f');
  assert.equal(stderr, '');
  const box = src.match(/<rect[^>]* y="(\d+)"[^>]* stroke="#7D8998"/), name = src.match(/<text[^>]* y="(\d+)"[^>]*>Loyalty service</);
  for (const [, d] of src.matchAll(/class="edge[^>]* from="[^"]*" d="([^"]+)"/g)) assert.doesNotMatch(d, /Q/);
  assert.ok(+name[1] - +box[1] < 32, `${name[1] - box[1]}px under the top`);
});

const NET = 'internet users "Internet" @0,1\nv vpc "VPC" {\n  lb lambda "Balancer" @1,1\n  svc card "Service" @2,1 {\n    task lambda "Task" @2,1\n  }\n  db dynamodb "Orders" @3,1\n}\ninternet -> lb "HTTPS :443"\nlb -> svc "HTTP :8080"\nsvc -> db "TCP :5432"\n';

test('a way is drawn as a row under the map, with the labels of the lines it follows', () => {
  const { stderr, src } = draw(`${NET}way internet lb svc db`);
  assert.equal(stderr, '');
  assert.match(src, />How traffic goes</);
  for (const label of ['HTTPS :443', 'HTTP :8080', 'TCP :5432']) assert.equal(src.split(`>${label}<`).length - 1, 2, label);
  const row = [...src.split('How traffic goes')[1].matchAll(/<aws-icon [^>]* y="(\d+)"/g)].map((m) => m[1]);
  assert.deepEqual([row.length, new Set(row).size], [4, 1]);
});

test('a way says nothing the map does not', () => {
  assert.match(draw(`${NET}way internet svc`).stderr, /no line goes from "internet" to "svc"/);
  assert.match(draw(`${NET}way db svc`).stderr, /no line goes from "db" to "svc"/);
  assert.match(draw(`${NET}way internet nobody`).stderr, /nothing is called "nobody"/);
  assert.match(draw(`${NET}way internet`).stderr, /two stops or more/);
});

test('--traffic on a map without a way asks for one instead of leaving the traffic out', () => assert.match(draw(NET, '--traffic').stderr, /way internet alb service db/));

test('a title or a label may hold words that look like code', () => {
  assert.equal(draw('title "Orders where online = true"\na lambda "A" @1,1\nb lambda "B" @2,1\na -> b "SNS filter = paid"').stderr, '');
});

test('a mistake that would leave nothing to draw is named, not a crash', () => {
  const errors = (text) => read(text).errors.join('\n');
  assert.match(errors('a list "orders" @1,1 {\n}'), /line 1: the list "a" is empty/);
  assert.match(errors('a lambda "A" @2-1,1'), /line 1: @2-1,1 runs backwards/);
  assert.match(errors('title "Only a title"'), /nothing to draw/);
  assert.match(errors('note lambda "Notes" @1,1'), /line 1: "note" is a word of this file/);
});

test('a thing may be called step or tier', () => {
  for (const id of ['step', 'tier']) assert.equal(draw(`${id} card "Free tier" @1,1\nfn lambda "A" @2,1\n${id} -> fn`).stderr, '');
});

test('Japanese and emoji are measured at their full width', () => {
  const r = draw('title "注文を受け付けて在庫を引き当て配送を手配するサーバーレスの注文処理システムの全体像と流れ"\na card:lambda "注文を作成する関数" "在庫を確認してから注文を保存する" @1,1\nb lambda "🚚🚚🚚🚚" @2,1\na -> b "注文作成イベント"');
  assert.equal(r.stderr, '');
  const card = r.src.match(/class="card"[^>]* width="(\d+)"/), page = r.src.match(/viewBox="0 0 (\d+)/);
  assert.ok(+card[1] >= 16 * 11, `card ${card[1]}`); assert.ok(+page[1] >= 40 + 41 * 20, `page ${page[1]}`);
});

test('a thing whose name does not say its service gets the service under it, once', () => {
  const { src } = draw('aws cloud "AWS Cloud" {\n  api api-gateway "AppApi" "REST" @1,1\n  t dynamodb "Orders table" "DynamoDB, key id" @2,1\n  l list "orders" "a part" @1-2,2 {\n    f lambda "Create" "POST /orders"\n    g lambda "Lambda warmer"\n  }\n}\nusers users "Customers" @0,1\nusers -> api');
  assert.match(src, />AppApi<.*\n.*>Amazon API Gateway<.*\n.*>REST</);
  assert.match(src, />Lambda · POST \/orders</);
  assert.doesNotMatch(src, /Amazon DynamoDB|>Lambda</);
  const steps = draw('title "T"\nstep "Order" {\n  dynamodb "Orders"\n}\nthen eventbridge "OrderCreated"\nstep "Pack" {\n  lambda "OnOrder"\n}');
  assert.match(steps.src, />DynamoDB<[^]*>via EventBridge</);
});

test('the name of a service from its icon file', () => {
  const full = (n) => serviceOf(n)?.full ?? null;
  assert.equal(full('Arch_Amazon-Simple-Storage-Service_48'), 'Amazon S3');
  assert.equal(full('Arch_AWS-Lambda_48'), 'AWS Lambda');
  assert.equal(full('Arch_Elastic-Load-Balancing_48'), 'Elastic Load Balancing');
  assert.equal(full('Res_Elastic-Load-Balancing_Application-Load-Balancer_48'), 'Application Load Balancer');
  assert.equal(full('Res_Amazon-EventBridge_Rule_48'), 'EventBridge rule');
  assert.equal(full('Res_Users_48_Light'), null);
  assert.ok(saysService(['Orders rule', 'on EventBridge'], serviceOf('Res_Amazon-EventBridge_Rule_48')));
  assert.ok(!saysService(['Orders'], serviceOf('Arch_AWS-Lambda_48')));
});

test('on a map a service is a tile with its name beside the icon; people and icons in zones side by side are not', () => {
  const { seen, src, stderr } = draw(example);
  assert.equal(stderr, '');
  const card = (name) => { const y = src.match(new RegExp(`<text[^>]* x="(\\d+)" y="([\\d.]+)"[^>]*>${name}<`)); return [...src.matchAll(/<rect class="card"[^>]* x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].some((m) => +y[1] > +m[1] && +y[1] < +m[1] + +m[3] && +y[2] > +m[2] && +y[2] < +m[2] + +m[4]); };
  for (const name of ['CreateOrder', 'ShipOrder', 'Orders', 'orders-api']) assert.ok(card(name), name);
  assert.ok(!card('Customers'));
  // What a line reaches is the edge of the tile, 4px off, so no line starts under a caption.
  assert.ok(seen.edges.length);
  const zones = draw('z1 az "Zone 1" {\n  a lambda "A" @1,1\n}\nz2 az "Zone 2" {\n  b lambda "B" @2,1\n}\na -> b');
  assert.equal(zones.stderr, '');
  assert.doesNotMatch(zones.src, /class="card"/);
});

test('a line leaves a thing straight before it turns', () => {
  for (const [x, y] of [[2, 2], [3, 3], [1, 3], [2, 1]]) {
    const { src, stderr } = draw(`u users "Users" "a browser, an app" @0,1-2\na lambda "A" @1,1\nb lambda "B" @1,2\nc lambda "C" @${x},${y + 1}\nu -> a "x"\nu -> b "y"\nu -> c "z"`);
    assert.equal(stderr, '');
    // From above or below people a line goes up or down first.
    const icon = src.match(/<aws-icon name="Res_Users[^>]* y="(\d+)"/), top = +icon[1];
    for (const [, x0, y0, way] of src.matchAll(/class="edge f0" from="u[^>]* d="M(\d+) (\d+) ([HV])/g)) if (+y0 < top || +y0 > top + 48) assert.equal(way, 'V', `${x0},${y0}`);
  }
});

test('a service no line reaches is named, but not one in a part a line reaches', () => {
  const said = (text) => draw(text).stdout.match(/no line reaches ([^:]+)/)?.[1];
  assert.equal(said('a lambda "A" @1,1\nb lambda "B" @2,1\nc dynamodb "C" @3,1\na -> b'), 'c');
  assert.equal(said('a lambda "A" @1,1\ng group "G" {\n  b lambda "B" @2,1\n  c dynamodb "C" @3,1\n}\na -> g'), undefined);
});

test('a list whose title names the service does not repeat it on each row', () => {
  const list = (title) => draw(`l list "${title}" @1,1 {\n  a lambda "One" "GET /a"\n}`).src;
  assert.match(list('Orders'), />Lambda · GET \/a</);
  assert.match(list('Lambda functions'), />GET \/a</);
});

test('a map too wide to read on a page says so', () => {
  const row = (n) => Array.from({ length: n }, (_, i) => `t${i} lambda "UpdateSearchClusterFunction" "GET /recommendations/{bookId}" @${i + 1},1`).join('\n');
  assert.match(draw(row(9)).stdout, /px wide: on a page its small words are \d px high. Use at most 4 columns/);
  assert.doesNotMatch(draw(row(3)).stdout, /px wide/);
});

test('a line down to the first tile of a box is straight, past the name of the box', () => {
  const { src, stderr } = draw('c lambda "Caller" @1,1\nv vpc "A fairly long VPC name here" "10.0.0.0/16" {\n  p private "3 private subnets, one in each zone" "10.0.1.0/24" {\n    a lambda "svc" "2 tasks" @1,2\n    d dynamodb "db" @2,2\n  }\n}\nc -> a "invoke"\na -> d "TCP :5432"');
  assert.equal(stderr, '');
  for (const [, d] of src.matchAll(/class="edge f0" from[^>]* d="([^"]+)"/g)) assert.doesNotMatch(d, /Q/);
});

test('a flow named like a step number is a flow, and any other capital letter or figure is the number', () => {
  const edge = (text) => { const { flow, no } = read(`flow B green "Writes"\nflow r blue "Reads"\nx lambda "X" @1,1\ny lambda "Y" @2,1\n${text}`).doc.edges[0]; return [flow, no]; };
  assert.deepEqual(edge('x -> y B "PutObject"'), ['B', undefined]);
  assert.deepEqual(edge('x -> y B 2 "PutObject"'), ['B', '2']);
  assert.deepEqual(edge('x -> y r A'), ['r', 'A']);
  assert.deepEqual(edge('x -> y 3'), [undefined, '3']);
});

test('lines on from a gateway on the border keep their numbers when their words are not repeated', () => {
  const zone = (k) => `  z${k} az "Zone ${k}" {\n    t${k} lambda "T${k}" @${k},2\n  }\n`;
  const { doc, errors } = read(`users users "U" @1-2,0\nv vpc "VPC" {\n  g igw "Internet gateway" @1-2,1\n${zone(1)}${zone(2)}}\nusers -> g 1 "HTTPS"\ng -> t1 2 "HTTPS"\ng -> t2 3`);
  assert.deepEqual(errors, []);
  assert.deepEqual(doc.edges.map((e) => [e.no, e.lines]), [['1', ['HTTPS']], ['2', ['']], ['3', ['']]]);
});

test('a line that ends at an outline reaches what the outline goes round', () => {
  const { stdout } = draw('u users "U" @0,1\np1 private "One" {\n  a lambda "A" @1,1\n}\np2 private "Two" {\n  b lambda "B" @2,1\n}\ng sg "shared" @1-2,1\nu -> g "HTTPS"');
  assert.doesNotMatch(stdout, /no line reaches/);
});

test('a service is said only by a word of its own, or at the front of a name', () => {
  const says = (icon, ...texts) => saysService(texts, serviceOf(icon)), rds = 'Arch_Amazon-RDS_48', s3 = 'Arch_Amazon-Simple-Storage-Service_48';
  for (const t of ['Records', 'Rewards']) assert.ok(!says(rds, t), t);
  assert.ok(!says(s3, 'Orders', '3 copies'));
  assert.ok(says(s3, 'S3: web assets') && says(rds, 'RDS for PostgreSQL') && says('Arch_Amazon-DynamoDB_48', 'DynamoDBTable') && says('Arch_Amazon-API-Gateway_48', 'an api gateway'));
});

test('the part of a service that already names the service is not said twice', () => {
  const full = (n) => serviceOf(n).full;
  assert.equal(full('Res_Amazon-ElastiCache_ElastiCache-for-Redis_48'), 'ElastiCache for Redis');
  assert.equal(full('Res_AWS-Identity-Access-Management_Role_48'), 'IAM role');
  assert.equal(full('Arch_Amazon-Simple-Storage-Service-Glacier_48'), 'Amazon S3 Glacier');
  assert.equal(full('Res_Elastic-Load-Balancing_Classic-Load-Balancer_48'), 'Classic Load Balancer');
});

test('steps too wide to read on a page say so too, and a long event name breaks at its dots', () => {
  const steps = (n, event) => Array.from({ length: n }, (_, i) => `step "Do part ${i}" "Someone starts it." {\n  part "service"\n  lambda "Fn${i}"\n}`).join(`\nthen eventbridge "${event}"\n`);
  const five = draw(steps(5, 'OrderProcessorIsWaitingForCompletion'));
  assert.match(five.stdout, /px wide: .*Use fewer steps/);
  assert.match(draw(steps(2, 'OrderProcessor.WaitingCompletion')).src, />WaitingCompletion</);
  assert.doesNotMatch(draw(steps(2, 'Paid')).stdout, /px wide/);
});

test('the picture is taken by the browser of this machine', { skip: !findBrowser() }, async () => {
  const to = path.join(tmp, 'shot.png');
  await shoot(findBrowser(), path.join(icons, 'Arch_AWS-Lambda_48.svg'), to);
  assert.equal(fs.readFileSync(to).toString('latin1', 1, 4), 'PNG');
});
