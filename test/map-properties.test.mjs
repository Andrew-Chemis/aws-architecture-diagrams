// What must hold for any map of services: every fault seen in a picture of one is a property here. Icons are stand-ins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idle, lay, read, svg } from '../skills/aws-architecture-diagram/scripts/draw.mjs';
import { lint, parse } from '../skills/aws-architecture-diagram/scripts/aws-icons.mjs';
import { placeLabels } from '../skills/aws-architecture-diagram/scripts/route.mjs';
import { eachOf, random } from './stand-ins.mjs';

/** People, then services in columns, some in a part of the system, each reached from the column before it. */
function map(seed) {
  const next = random(seed), upTo = (n) => Math.floor(next() * n), pick = (...list) => list[upTo(list.length)];
  const columns = Array.from({ length: 2 + upTo(4) }, () => 1 + upTo(3)), lines = [], things = [];
  const says = () => pick('', '"GET /orders"', '"key: customerId" "sort: orderId"', '"a longer line of what it does" "2 vCPU" "4 GB"');
  columns.forEach((n, c) => {
    const own = Array.from({ length: n }, (_, r) => `s${c}_${r} ${pick('lambda', 's3', 'dynamodb', 'alb', 'nat')} "${pick('Orders', 'assets-<env>', 'UpdateSearchCluster', 'q')}" ${says()} @${c + 1},${r + 1}`);
    things.push(...(next() < 0.3 ? [`g${c} group "Part ${c}" {`, ...own, '}'] : own));
    for (let r = 0; r < n; r++) lines.push(`${c ? `s${c - 1}_${Math.min(r, columns[c - 1] - 1)}` : 'users'} -> s${c}_${r} ${pick('call', 'event')} ${pick('', '', lines.length + 1)} ${pick('', '"HTTPS :443"', '"writes"')}`);
  });
  return `title "Map"\nflow call blue "Call"\nflow event purple dashed "Event"\nusers users "Customers" "in a browser" @0,1\naws cloud "AWS Cloud" {\n${things.join('\n')}\n}\n${lines.join('\n')}`;
}
const runs = Array.from({ length: 60 }, (_, seed) => {
  const { doc, errors } = read(map(seed));
  assert.deepEqual(errors, [], `seed ${seed}`);
  const laid = lay(doc);
  return { seed, doc, laid, src: svg(doc, laid, (i) => `Arch_${i.icon}_48`, () => '#ED7100') };
});
const each = eachOf(runs);

test('every generated map has all its lines and passes the lint', () => each(({ laid, src, doc }) => {
  assert.equal(laid.lost.length, 0);
  assert.deepEqual(lint(parse(src)).problems, []);
  assert.deepEqual(idle(doc), []);
}));

test('each service is an icon with all its words under it, in the middle of its column', () => each(({ laid }) => {
  const middle = new Map();
  for (const l of laid.leaves) {
    assert.equal(l.type, 'node', l.id);
    assert.equal(Boolean(l.service), l.icon !== 'users');
    assert.equal(middle.get(l.cells.c1) ?? l.cx, l.cx);
    middle.set(l.cells.c1, l.cx);
  }
}));

test('a line starts and ends 8px off an icon or under its last word, going straight out from it', () => each(({ laid }) => {
  for (const { a, b, pts } of laid.drawn) for (const [i, p, q] of [[a, pts[0], pts[1]], [b, pts.at(-1), pts.at(-2)]]) {
    const side = [[p[0] === i.cx - 32, q[0] < p[0]], [p[0] === i.cx + 32, q[0] > p[0]], [p[1] === i.cy - 32, q[1] < p[1]], [p[1] >= i.cy - 24 + i.textH, q[1] > p[1]]];
    assert.ok(side.some(([at, out]) => at && out), `${a.id} to ${b.id}: ${pts}`);
  }
}));

test('where every place for a label has a line behind it, the label cuts that line, never a border or the end of a line', () => {
  const lines = [[[100, 0], [100, 60]], [[68, 0], [68, 60]], [[132, 0], [132, 60]]], label = { w: 60, h: 12, pts: lines[0] };
  assert.ok(placeLabels([label], { busy: [], lines, borders: [] })[0].hits);
  const [spot] = placeLabels([label], { busy: [], lines, borders: [], cut: true });
  assert.deepEqual([spot.hits, spot.mask], [0, true]);
});

test('a line turns well before the thing it reaches, so its end can be seen', () => {
  const { doc, errors } = read('a alb "A" @1,2\nb lambda "B" "one" "two" @2,1\nc lambda "C" @2,2\nd nat "D" @1,1\na -> c "x"\nb -> d "y"\na -> b "z"');
  assert.deepEqual(errors, []);
  for (const { from, to, pts } of lay(doc).drawn) { const [p, q] = pts.slice(-2); assert.ok(Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) >= 16, `${from} to ${to}: ${pts}`); }
});

test('the number of a step stands in a circle right before the words of its line, and on a line without words alone', () => {
  const { doc, errors } = read('flow a blue "A"\nx lambda "X" @1,1\ny lambda "Y" @2,1\nz s3 "Z" @2,2\nx -> y a 1 "GET /orders" "twice"\nx -> z a B');
  assert.deepEqual(errors, []);
  assert.deepEqual(doc.edges.map((e) => [e.flow, e.no]), [['a', '1'], ['a', 'B']]);
  const src = svg(doc, lay(doc), (i) => `Arch_${i.icon}_48`, () => '#ED7100');
  assert.deepEqual(lint(parse(src)).problems, []);
  const at = (what) => src.match(what).slice(1).map(Number), [cx, cy] = at(/<circle cx="([\d.]+)" cy="([\d.]+)"/), [x, y] = at(/x="([\d.]+)" y="([\d.]+)"[^>]*>GET \/orders</);
  assert.ok(x - cx === 12 && y - cy === 4, `${cx},${cy} ${x},${y}`);
  assert.equal(src.match(/<circle/g).length, 2);
});

test('a label keeps away from other lines where it can', () => {
  // Between two upright lines 24px apart there is room on the far side only.
  const lines = [[[100, 0], [100, 200]], [[124, 0], [124, 200]]], [spot] = placeLabels([{ w: 14, h: 12, pts: lines[0] }], { busy: [], lines, borders: [] });
  assert.ok(spot.box.x1 < 100);
});

test('the address ranges of several subnets go under their name', () => {
  const lines = (name) => read(`p private "${name}" {\n  a lambda "A" @1,1\n}`).doc.items.get('p').lines;
  assert.deepEqual(lines('3 web subnets, 10.0.0.0/22, 10.0.4.0/22'), ['3 web subnets', '10.0.0.0/22, 10.0.4.0/22']);
  assert.deepEqual(lines('3 data subnets, 10.0.100-102.0/24')[1], '10.0.100-102.0/24');
  assert.deepEqual(lines('App 10.0.0.0/24'), ['App', '10.0.0.0/24']);
});

test('a label stands clear of a box beside its line where it can', () => {
  const [spot] = placeLabels([{ w: 40, h: 12, pts: [[100, 0], [100, 200]] }], { busy: [{ x0: 108, y0: 80, x1: 300, y1: 120 }], lines: [[[100, 0], [100, 200]]], borders: [] });
  assert.ok(spot.box.x1 < 100 || spot.box.y1 <= 72 || spot.box.y0 >= 128, JSON.stringify(spot.box));
});

test('the label of a long line stands near one of its ends', () => {
  const pts = [[100, 0], [100, 1200]], [spot] = placeLabels([{ w: 40, h: 12, pts }], { busy: [], lines: [pts], borders: [] });
  assert.ok(Math.min(spot.box.y0, 1200 - spot.box.y1) <= 200, JSON.stringify(spot.box));
});

test('a label keeps off the borders its line crosses where it can', () => {
  const pts = [[100, 0], [100, 120]], border = { x0: 0, y0: 60, x1: 300, y1: 300 }, [spot] = placeLabels([{ w: 40, h: 12, pts }], { busy: [], lines: [pts], borders: [border] });
  assert.ok(spot.box.y1 <= 55 || spot.box.y0 >= 65, JSON.stringify(spot.box));
});

/** Up to four columns and five rows, half of it in a VPC, with more lines than things: what a real system of 15 services looks like. */
function dense(seed) {
  const next = random(seed), upTo = (n) => Math.floor(next() * n), pick = (...list) => list[upTo(list.length)], C = 3 + upTo(2), R = 3 + upTo(3), inside = 2 + upTo(R - 1), ids = [], rows = { in: [], out: [] }, lines = new Map();
  for (let r = 1; r <= R; r++) for (let c = 1; c <= C; c++) if (next() < 0.75) { ids.push(`s${c}_${r}`); rows[r === inside ? 'in' : 'out'].push(`${ids.at(-1)} ${pick('lambda', 's3', 'dynamodb', 'alb')} "${pick('Orders', 'assets-<env>', 'UpdateSearchCluster')}" ${pick('', '"GET /orders"', '"key: id" "index: second"')} @${c},${r}`); }
  for (let i = 0; i < ids.length * 1.4; i++) { const [a, b] = [pick('users', ...ids), pick(...ids)]; if (a !== b) lines.set(a + b, `${a} -> ${b} ${pick('call', 'event')} ${pick('', i + 1)} ${pick('', '"HTTPS :443"', '"last 20 crawled"', '"read" "write"')}`); }
  return `flow call blue "Call"\nflow event green dashed "Event"\nusers users "Visitors" @1,0\naws cloud "AWS Cloud" {\n${rows.out.join('\n')}\n${rows.in.length ? `v vpc "VPC 10.0.0.0/16" {\np public "2 public subnets" {\n${rows.in.join('\n')}\n}\n}` : ''}\n}\n${[...lines.values()].join('\n')}`;
}

test('a crowded map is drawn too, with every label on the page and off the lines and borders', () => {
  for (let seed = 0; seed < 14; seed++) {
    const { doc, errors } = read(dense(seed));
    assert.deepEqual(errors, []);
    const laid = lay(doc);
    assert.equal(laid.lost.length, 0, `seed ${seed}`);
    assert.deepEqual(lint(parse(svg(doc, laid, (i) => `Arch_${i.icon}_48`, () => '#ED7100'))).problems, [], `seed ${seed}`);
  }
});

test('a crowded map stays compact: only the gaps round a label without room grow', () => {
  // The database is reached by six lines through one gap; the row of services far from it keeps its usual gaps.
  const far = [1, 2, 3, 4].map((c) => `f${c} lambda "F${c}" @${c},6`), near = [1, 2, 3, 4].map((c) => `n${c} lambda "N${c}" @${c},1`), stores = [1, 2, 3, 4].map((c) => `d${c} dynamodb "D${c}" @${c},2`);
  const lines = [1, 2, 3, 4].flatMap((a) => [1, 2, 3, 4].map((b) => `n${a} -> d${b} "read" "and write"`));
  const rows = (list) => { const { doc, errors } = read([...near, ...stores, ...far, ...list].join('\n')); assert.deepEqual(errors, []); const laid = lay(doc), y = (id) => doc.items.get(id).cy; return { room: laid.room, grew: y('d1') - y('n1') }; };
  const packed = rows(lines), calm = rows(['n1 -> d1 "read"']);
  assert.ok(packed.grew > calm.grew, `${packed.grew} ${calm.grew}`);
  assert.ok(![...packed.room.keys()].includes('r2'), [...packed.room].join(' '));
});

test('things in one row change places where that takes most crossings away, and stay in their row and box', () => {
  const ids = [1, 2, 3, 4], text = `aws cloud "AWS Cloud" {\n${ids.map((c) => `a${c} lambda "A${c}" @${c},1`).join('\n')}\nv vpc "VPC" {\n${ids.map((c) => `b${c} dynamodb "B${c}" @${c},2`).join('\n')}\n}\n}\n${ids.map((c) => `a${c} -> b${5 - c}`).join('\n')}`;
  const { doc } = read(text), laid = lay(doc), x = (id) => doc.items.get(id).cx;
  for (const c of ids) assert.equal(x(`a${c}`), x(`b${5 - c}`), `a${c}`);
  for (const c of ids) { assert.equal(doc.items.get(`a${c}`).cells.r1, 1); assert.equal(doc.items.get(`b${c}`).parent.id, 'v'); assert.equal(doc.items.get(`b${c}`).cells.r1, 2); }
  assert.ok(laid.drawn.every((e) => e.pts.length === 2));
});

/** A VPC with two zones as bands, with one or two NAT gateways, with or without target groups and a database, beside other services. */
function bands(seed) {
  const next = random(seed), some = () => next() < 0.5, groups = some(), data = some(), nats = some() ? [1, 2] : [1], app = groups ? 4 : 3, last = data ? app + 1 : app;
  const zone = (k) => `az${k} az "Availability Zone ${k}" {\npub${k} public "Public subnet 10.0.${k}.0/24" @2,${2 * k + 1}-${2 * k + 2}${nats.includes(k) ? ` {\nnat${k} nat "NAT gateway ${k}" @2,${k === 1 ? 3 : 6}\n}` : ''}\npri${k} private "Private subnet" @${app},${2 * k + 1}-${2 * k + 2}\n${data && (k === 1 || some()) ? `dat${k} private "Data subnet" @${last},${2 * k + 1}-${2 * k + 2}\n` : ''}}`;
  return `flow request blue "Request"\nflow out grey dashed "Outbound"\nusers users "Users" @0,4-5\naws cloud "AWS Cloud" {\nrepo ecr "images" "tag: latest" @${app},1\nvpc vpc "VPC 10.0.0.0/16" {\nigw igw "Internet gateway" @1,4-5\n${zone(1)}\n${zone(2)}\nalb card:alb "Balancer" "HTTP :80" @2,4-5\n${groups ? 'blue card "blue-tg" @3,4\ngreen card "green-tg" @3,5\n' : ''}svc card:fargate "orders" "2 tasks" @${app},4-5${data ? `\ndb card:aurora "Orders" "PostgreSQL" @${last},4-5` : ''}\n}\n}\nusers -> igw request "HTTP :80"\nigw -> alb request "HTTP :80"\n${groups ? 'alb -> blue request\nalb -> green request\nblue -> svc request\ngreen -> svc request "after shift"' : 'alb -> svc request "HTTP :80"'}\n${data ? 'svc -> db request ":5432"\n' : ''}pri1 -> nat1 out\nnat1 -> igw out\n${nats[1] ? 'pri2 -> nat2 out\nnat2 -> igw out\n' : ''}svc -> repo out "image pull"`;
}

test('a line that goes round the top, and its label, stay under the title', () => {
  // Every column of the row is taken, so the lines from the first to the last go over it or under it.
  for (const n of [3, 4, 5]) {
    const ids = Array.from({ length: n }, (_, k) => `s${k}`), { doc, errors } = read(`title "A title"\nsubtitle "A subtitle that is long enough to stand over the first of these services, and the next"\n${ids.map((id, k) => `${id} lambda "Service ${k}" @${k + 1},1`).join('\n')}\n${ids.slice(1).map((id, k) => `${ids[k]} -> ${id} "next"`).join('\n')}\ns0 -> s${n - 1} "round" "the others"\ns${n - 1} -> s0 "and back"\ns1 -> s${n - 1} "a third"`);
    assert.deepEqual(errors, []);
    const laid = lay(doc);
    for (const e of laid.drawn) assert.ok(Math.min(...e.pts.map((p) => p[1]), e.spot.box.y0) >= 88, `${n}: ${e.from} -> ${e.to}`);
  }
});

test('two lines with words of their own never share a stem', () => {
  const stems = (one, two) => { const { doc } = read(`a dynamodb "A" @1,1\nm lambda "M" @2,2\nb dynamodb "B" @3,1\nm -> a ${one}\nm -> b ${two}`), [p, q] = lay(doc).drawn.map((e) => e.pts); return String(p[0]) === String(q[0]); };
  assert.ok(!stems('"PutItem"', '"write and delete"'));
  assert.ok(!stems('1 "Scan"', '2 "Query"'));
});

test('zones one above the other are bands of one length, and a request runs straight from left to right through what covers both', () => {
  for (let seed = 0; seed < 16; seed++) {
    const { doc, errors } = read(bands(seed));
    assert.deepEqual(errors, []);
    const laid = lay(doc), [a, b, alb, svc] = ['az1', 'az2', 'alb', 'svc'].map((id) => doc.items.get(id).rect), why = `seed ${seed}`;
    assert.deepEqual([a.x0, a.x1], [b.x0, b.x1], why);
    assert.ok(b.y0 - a.y1 >= 48, why);
    for (const c of [alb, svc]) assert.ok(c.y0 < a.y1 && c.y1 > b.y0, why);
    for (const e of laid.drawn.filter((q) => q.style.id === 'request')) assert.ok(e.pts.length === 2 && e.pts[0][1] === e.pts[1][1] && e.pts[1][0] > e.pts[0][0], `${why}: ${e.from} -> ${e.to} ${JSON.stringify(e.pts)}`);
    const src = svg(doc, laid, (i) => `Arch_${i.icon}_48`, () => '#ED7100');
    assert.deepEqual(lint(parse(src)).problems, [], why);
    // Every box keeps its icon and name in its top left corner.
    for (const box of laid.boxes) assert.deepEqual([box.title.x0, box.title.y0], [box.rect.x0, box.rect.y0], `${why}: ${box.id}`);
  }
});

test('a service with parts in it has a light fill of its own colour, and its parts have none', () => {
  const { doc } = read('p card:codepipeline "Pipeline" {\n  a codebuild "Build" @1,1\n  b codedeploy "Deploy" @2,1\n}\na -> b'), src = svg(doc, lay(doc), (i) => `Arch_${i.icon}_48`, () => '#C925D1');
  assert.deepEqual([...src.matchAll(/class="card"[^>]* fill="(#\w+)"/g)].map((m) => m[1]), ['#FBF0FC']);
});

test('where lines are packed a label stands on its own line, with the line cut behind it', () => {
  const lines = [-32, -16, 0, 16, 32].map((d) => [[100, 100 + d], [500, 100 + d]]), [spot] = placeLabels([{ w: 40, h: 12, pts: lines[2] }], { busy: [], lines, borders: [] });
  assert.ok(spot.mask, JSON.stringify(spot));
  assert.equal((spot.box.y0 + spot.box.y1) / 2, 100);
});
