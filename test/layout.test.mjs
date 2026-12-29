// The layout rules on plain shapes, with no SVG: what a check for another format has to reproduce.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { box, layout, segment } from '../skills/aws-architecture-diagram/scripts/layout.mjs';

const icon = (what, x, y) => ({ what, box: box(x, y, 48, 48) });
const group = (what, x, y, w, h) => ({ what, box: box(x, y, w, h) });
const edge = (what, ...pts) => ({ what, pts, segs: pts.slice(1).map((q, k) => segment(pts[k], q)) });
const check = (shapes) => layout({ icons: [], groups: [], labels: [], edges: [], masks: [], dots: [], page: box(0, 0, 960, 640), paper: '#FFFFFF', ...shapes });

test('two connected icons in one group have no fault', () => {
  const seen = check({
    icons: [icon('A', 120, 120), icon('B', 320, 120)], groups: [group('VPC', 80, 80, 400, 200)],
    edges: [edge('A to B', [172, 144], [316, 144])],
  });
  assert.deepEqual(seen, { problems: [], notes: [] });
});

test('one icon stacked on another is a problem', () => {
  assert.deepEqual(check({ icons: [icon('A', 120, 120), icon('B', 120, 120)] }).problems, ['A overlaps B at 120,120']);
});

test('groups that partly overlap, and an icon across a border, are problems', () => {
  assert.deepEqual(check({ groups: [group('one', 80, 80, 200, 200), group('two', 200, 200, 200, 200)] }).problems,
    ['one and two overlap; nest one in the other or separate them']);
  assert.deepEqual(check({ icons: [icon('A', 60, 120)], groups: [group('VPC', 80, 80, 200, 200)] }).problems, ['A crosses the border of VPC']);
});

test('an edge through an icon is a problem, and a crossing is a note', () => {
  const icons = [icon('A', 120, 120), icon('B', 320, 120), icon('C', 520, 120)];
  assert.deepEqual(check({ icons, edges: [edge('A to C', [172, 144], [516, 144])] }).problems, ['A to C passes through B']);
  const four = [icon('A', 120, 200), icon('B', 520, 200), icon('C', 320, 40), icon('D', 320, 400)];
  const seen = check({ icons: four, edges: [edge('A to B', [172, 224], [516, 224]), edge('C to D', [344, 92], [344, 396])] });
  assert.deepEqual(seen, { problems: [], notes: ['A to B crosses C to D'] });
});

test('45 things is the most for one picture', () => {
  const icons = (n) => Array.from({ length: n }, (_, i) => icon(`N${i}`, 4 + (i % 12) * 76, 4 + Math.floor(i / 12) * 76));
  assert.deepEqual(check({ icons: icons(45) }).notes, []);
  assert.match(check({ icons: icons(46) }).notes.join(), /over 45, split the picture/);
});

test('a card hides the borders behind it, and no line runs through one it has no business with', () => {
  const card = (what, ...at) => ({ ...group(what, ...at), card: true, spans: true });
  const zones = [group('zone 1', 80, 40, 400, 200), group('zone 2', 80, 260, 400, 200)];
  assert.deepEqual(check({ groups: [...zones, card('balancer', 120, 100, 120, 300)], icons: [icon('ALB', 156, 226)] }).problems, []);
  assert.match(check({ groups: zones, icons: [icon('ALB', 156, 226)] }).problems.join(), /ALB crosses the border of zone 1/);
  const seen = check({ groups: [card('balancer', 200, 100, 120, 300)], icons: [icon('A', 40, 200), icon('B', 400, 200)], edges: [edge('A to B', [92, 224], [396, 224])] });
  assert.deepEqual(seen.problems, ['A to B passes through balancer and has no end there']);
});

test('a group icon out of the top left corner of its group, and zones far apart, are problems', () => {
  const corner = (x, y) => ({ what: 'Public-subnet_32', corner: true, box: box(x, y, 32, 32) }), zone = (what, x) => ({ ...group(what, x, 80, 200, 200), isZone: true, spans: true });
  assert.deepEqual(check({ icons: [corner(80, 80)], groups: [group('subnet', 80, 80, 200, 200)] }).problems, []);
  assert.match(check({ icons: [corner(248, 80)], groups: [group('subnet', 80, 80, 200, 200)] }).problems.join(), /not in the top left corner/);
  assert.deepEqual(check({ groups: [zone('one', 80), zone('two', 360)] }).problems, []);
  assert.deepEqual(check({ groups: [zone('one', 80), zone('two', 480)] }).problems, ['one and two are zones 200px apart; keep them within 160px']);
});

test('a short step in a line, and many turns, are worth a note; a rounded corner is neither', () => {
  const icons = [icon('A', 120, 120), icon('B', 320, 104), icon('C', 320, 320)];
  assert.match(check({ icons, edges: [edge('A to B', [172, 144], [240, 144], [240, 128], [316, 128])] }).notes.join(), /16px step/);
  assert.deepEqual(check({ icons, edges: [edge('A to C', [172, 144], [232, 144], [240, 144], [240, 152], [240, 336], [240, 344], [248, 344], [316, 344])] }).notes, []);
  assert.match(check({ icons, edges: [edge('A to C', [144, 172], [144, 240], [200, 240], [200, 280], [260, 280], [260, 344], [316, 344])] }).notes.join(), /turns 5 times/);
});
