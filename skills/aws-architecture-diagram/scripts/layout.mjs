// layout.mjs: what a reader would see as a fault in a drawn diagram, from its shapes alone.
// It knows nothing of SVG or draw.io: `lint` in aws-icons.mjs turns a source into these shapes, all in canvas pixels.
//   icons   { what, box, corner, listed, onVpcBorder }    corner: a group's own icon, not a node; listed: a row of a list; onVpcBorder: AWS draws it across that border
//   groups  { what, box, isVpc, isZone, spans, card }     spans: AWS draws it across other groups; card: a filled box drawn over them
//   labels  { what, box, text, fill, onEdge, ofNode }
//   edges   { what, pts, segs }                   segs: from `segment`
//   masks   { box }                               a paper-coloured patch that hides the line behind an edge label
//   dots    { what, box }                         a circle a label may sit in
import { meets } from './route.mjs';

export const box = (x, y, w, h) => ({ x0: x, y0: y, x1: x + w, y1: y + h });
/** Whether a point is in a box, or within `d` pixels of it. */
export const near = ([x, y], b, d) => x >= b.x0 - d && x <= b.x1 + d && y >= b.y0 - d && y <= b.y1 + d;
export const NODE_REACH = 12; // how far from an icon an edge may end and still belong to it
export const GROUP_REACH = 8; // the same, for a group's border

// Advance widths of Helvetica, in thousandths of the font size, from the space on. The bold is about 6% wider.
const WIDTHS = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
/** Characters as wide as they are high: Chinese, Japanese, Korean and emoji. */
export const FULL = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u;
/** The width of a line of text, in pixels. */
export const wide = (s, size, bold) => Math.ceil([...s].reduce((n, c) => n + (WIDTHS[c.charCodeAt(0) - 32] ?? (FULL.test(c) ? 1000 : 600)), 0) * size / 1000 * (bold ? 1.07 : 1));

const inside = (a, b, pad = 0) => a.x0 >= b.x0 + pad && a.x1 <= b.x1 - pad && a.y0 >= b.y0 + pad && a.y1 <= b.y1 - pad;
const strictlyIn = ([x, y], b, pad = 0) => x > b.x0 + pad && x < b.x1 - pad && y > b.y0 + pad && y < b.y1 - pad;
const onBorder = (p, g) => near(p, g.box, GROUP_REACH) && !strictlyIn(p, g.box, GROUP_REACH);
const middle = (b) => (b.x0 + b.x1) / 2;
const eachPair = (list, fn) => list.forEach((a, i) => list.slice(i + 1).forEach((b) => fn(a, b)));

/** One straight piece of an edge: its box, the axis it holds still on (0 for x, 1 for y, null when diagonal), where, and its span on the other. */
export function segment(p, q) {
  const axis = p[0] === q[0] ? 0 : p[1] === q[1] ? 1 : null;
  const [lo, hi] = axis === null ? [] : [p[1 - axis], q[1 - axis]].toSorted((a, b) => a - b);
  // A hair wider than the line, so that a line along a box's edge meets it.
  const around = { x0: Math.min(p[0], q[0]), y0: Math.min(p[1], q[1]), x1: Math.max(p[0], q[0]) + 0.01, y1: Math.max(p[1], q[1]) + 0.01 };
  return { box: around, axis, at: p[axis], lo, hi };
}

export const segments = (pts) => pts.slice(1).map((q, k) => segment(pts[k], q));

const crosses = (edge, b) => edge.segs.some((s) => meets(s.box, b));
const straddles = (icon, group) => icon.onVpcBorder && group.isVpc;
/** Whether a card hides the part of a group's border that a shape would otherwise lie across. */
const covered = (b, g, groups) => groups.some((c) => c.card && c !== g && inside(b, c.box) && !inside(g.box, c.box));

/** WCAG contrast of two #RRGGBB colours; anything else is not judged. */
function contrast(a, b) {
  if (![a, b].every((c) => /^#[\da-f]{6}$/i.test(c))) return Infinity;
  const luminance = (c) => {
    const [r, g, u] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * u;
  };
  const [hi, lo] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function offCanvas({ icons, groups, labels, dots, page }, { problems }) {
  for (const s of [...icons, ...groups, ...labels, ...dots]) if (!inside(s.box, page)) problems.push(`${s.what} runs off the canvas`);
}

// Where an edge runs: through an icon or a node's text, ending in an icon or in empty space, or diagonal.
function edgeRoutes({ icons, groups, labels, edges, masks, dots }, { problems }) {
  const nodeTexts = labels.filter((l) => !l.onEdge && !dots.some((d) => meets(l.box, d.box)));
  for (const e of edges) {
    const ends = [e.pts[0], e.pts.at(-1)];
    if (e.segs.some((s) => s.axis === null)) problems.push(`${e.what} has a diagonal segment`);
    if (masks.some((m) => ends.some((p) => near(p, m.box, 0)))) problems.push(`${e.what} has an end hidden under a mask; make the mask smaller`);
    for (const i of icons) {
      if (ends.some((p) => strictlyIn(p, i.box))) problems.push(`${e.what} ends inside ${i.what}; stop 4px short of it`);
      else if (crosses(e, i.box)) problems.push(`${e.what} passes through ${i.what}`);
    }
    for (const g of groups) // a line belongs in a card only when it starts or ends there
      if (g.card && crosses(e, g.box) && !ends.some((p) => near(p, g.box, GROUP_REACH))) problems.push(`${e.what} passes through ${g.what} and has no end there`);
    for (const l of nodeTexts) if (crosses(e, l.box)) problems.push(`${e.what} passes through ${l.what}`);
    for (const l of labels) // an edge label may sit on a line only when a mask cuts the line behind it
      if (l.onEdge && crosses(e, l.box) && !masks.some((m) => inside(l.box, m.box, -8)))
        problems.push(`${e.what} runs through ${l.what}; move the label or put a mask behind it`);
    const loose = looseEnds(e, { icons, groups, labels, edges });
    if (loose.length && !isLegendSample(e, loose))
      problems.push(`${e.what} ends in empty space at ${loose[0]}; end it at an icon, a group border or another edge`);
  }
}

/** The ends of an edge that touch no icon, group border or other edge. */
const looseEnds = (e, { icons, groups, labels, edges }) => [e.pts[0], e.pts.at(-1)].filter((p) =>
  !icons.some((i) => near(p, i.box, NODE_REACH)) && !labels.some((l) => l.ofNode && near(p, l.box, NODE_REACH)) && !groups.some((g) => onBorder(p, g)) &&
  !edges.some((o) => o !== e && o.segs.some((s) => near(p, s.box, 4))));

/** A short straight line that touches nothing shows what a line style means. */
function isLegendSample({ pts, segs }, loose) {
  const [[ax, ay], [bx, by]] = [pts[0], pts.at(-1)];
  return loose.length === 2 && segs.length === 1 && Math.abs(ax - bx) + Math.abs(ay - by) <= 48;
}

const hull = (all) => ({ x0: Math.min(...all.map((b) => b.x0)), y0: Math.min(...all.map((b) => b.y0)), x1: Math.max(...all.map((b) => b.x1)), y1: Math.max(...all.map((b) => b.y1)) });
// A mask hides the line behind its own label and nothing else.
function maskCuts({ icons, groups, labels, edges, masks }, { problems }) {
  for (const { box: m } of masks) {
    const at = `the mask at ${m.x0},${m.y0}`, own = labels.filter((l) => meets(l.box, m));
    for (const e of edges)
      if (crosses(e, m) && !(own.length && crosses(e, hull(own.map((l) => l.box))))) // the line may run between two lines of words
        problems.push(`${at} cuts ${e.what}; make it smaller or move its label`);
    for (const g of groups)
      if (meets(m, g.box) && !inside(m, g.box, 1) && !covered(m, g, groups) && !icons.some((i) => meets(i.box, m) && straddles(i, g)))
        problems.push(`${at} cuts the border of ${g.what}; make it smaller or move its label`);
  }
}

// Two edges side by side need room between them, and two that cross are worth a look.
function edgePairs({ edges }, { problems, notes }) {
  eachPair(edges, (a, b) => {
    let gap = Infinity, cross = false;
    for (const s of a.segs) for (const t of b.segs) {
      if (s.axis === null || t.axis === null) continue;
      if (s.axis !== t.axis) cross ||= t.at > s.lo && t.at < s.hi && s.at > t.lo && s.at < t.hi;
      else if (s.at === t.at && String(a.pts[0]) === String(b.pts[0]) && String(a.pts[1]) === String(b.pts[1])) continue; // one line that forks
      else if (Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo) > 16) gap = Math.min(gap, Math.abs(s.at - t.at));
    }
    if (gap < 16) problems.push(`${a.what} and ${b.what} run ${gap ? `${gap}px apart` : 'on top of each other'}; keep 16px between them`);
    else if (cross) notes.push(`${a.what} crosses ${b.what}`);
  });
}

// Text on text, icon on icon, text on an icon, and a node's text or an edge label across a group border.
function overlaps({ icons, groups, labels, dots, paper }, { problems, notes }) {
  eachPair(labels, (a, b) => { if (meets(a.box, b.box)) problems.push(`${a.what} overlaps ${b.what}`); });
  eachPair(icons, (a, b) => { if (meets(a.box, b.box)) problems.push(`${a.what} overlaps ${b.what} at ${b.box.x0},${b.box.y0}`); });
  // The name of a gateway on the VPC border crosses that border with it.
  const ridesBorder = ({ box: l }, g) => icons.some((i) => straddles(i, g) && meets(i.box, g.box) && !inside(i.box, g.box) &&
    Math.abs(middle(l) - middle(i.box)) <= 2 && l.y0 > i.box.y1 && l.y1 <= i.box.y1 + 40);
  for (const l of labels) {
    for (const i of icons) if (meets(l.box, i.box)) problems.push(`${l.what} overlaps ${i.what}`);
    if (l.onEdge || l.ofNode)
      for (const g of groups) if (meets(l.box, g.box) && !inside(l.box, g.box) && !covered(l.box, g, groups) && !ridesBorder(l, g)) problems.push(`${l.what} crosses the border of ${g.what}`);
    if (!dots.some((d) => meets(l.box, d.box)) && contrast(l.fill, paper) < 4.5) notes.push(`${l.what} is hard to read: ${l.fill} on ${paper} is under 4.5:1`);
    if (l.onEdge && l.text.length > 24 && /\s/.test(l.text)) notes.push(`${l.what} is over 24 characters; put the rest on a second line`);
  }
}

function density({ icons }, { notes }) {
  const nodes = icons.filter((i) => !i.corner && !i.listed).length;
  if (nodes > 45) notes.push(`${nodes} nodes; over 45, split the picture`);
}

// Groups nest whole or stay apart, and a node is well inside its group or outside it. A card may lie across groups, not across a card.
function containment({ icons, groups }, { problems }) {
  eachPair(groups, (a, b) => {
    if (!meets(a.box, b.box) || a.spans || b.spans || Boolean(a.card) !== Boolean(b.card)) return;
    const pad = a.card ? 8 : 16;
    const [inner, outer] = inside(a.box, b.box) ? [a, b] : [b, a];
    if (!inside(inner.box, outer.box)) problems.push(`${a.what} and ${b.what} overlap; nest one in the other or separate them`);
    else if (!inside(inner.box, outer.box, pad)) problems.push(`${inner.what} sits less than ${pad}px inside ${outer.what}`);
  });
  for (const i of icons.filter((x) => !x.corner))
    for (const g of groups) {
      const pad = g.card ? 8 : 16;
      if (!straddles(i, g) && !covered(i.box, g, groups) && meets(i.box, g.box) && !inside(i.box, g.box, pad))
        problems.push(`${i.what} ${inside(i.box, g.box) ? `sits less than ${pad}px inside` : 'crosses the border of'} ${g.what}`);
    }
}

export const ZONE_GAP = 160; // how far apart two Availability Zones side by side may be

// AWS puts a group's icon in its top left corner, and draws the zones of a VPC close together.
function awsLook({ icons, groups }, { problems }) {
  for (const i of icons.filter((x) => x.corner))
    if (!groups.some((g) => g.box.x0 === i.box.x0 && g.box.y0 === i.box.y0)) problems.push(`${i.what} at ${i.box.x0},${i.box.y0} is not in the top left corner of a group, where AWS always puts it`);
  const zones = groups.filter((g) => g.isZone).toSorted((a, b) => a.box.x0 - b.box.x0);
  zones.slice(1).forEach((b, k) => {
    const a = zones[k], gap = b.box.x0 - a.box.x1;
    // The names of the services may stand between the zones.
    const names = groups.filter((g) => g.card && g.box.x0 >= a.box.x1 && g.box.x1 <= b.box.x0).map((g) => g.box.x1 - g.box.x0);
    const most = names.length ? Math.max(...names) + ZONE_GAP + 32 : ZONE_GAP;
    if (gap > most && a.box.y0 === b.box.y0) problems.push(`${a.what} and ${b.what} are zones ${gap}px apart; keep them within ${most}px`);
  });
}

// A line with a short step in it, or many turns, looks like a mistake.
function bends({ edges }, { notes }) {
  for (const { what, pts } of edges) {
    // A rounded corner is several points; only a change of direction is a turn.
    const turns = pts.filter((p, k) => !k || k === pts.length - 1 || (p[0] - pts[k - 1][0]) * (pts[k + 1][1] - p[1]) !== (p[1] - pts[k - 1][1]) * (pts[k + 1][0] - p[0]));
    const segs = segments(turns), jog = segs.slice(1, -1).find((s) => s.axis !== null && s.hi - s.lo < 24);
    if (jog) notes.push(`${what} has a ${jog.hi - jog.lo}px step in it; line up its ends`);
    else if (segs.length > 4) notes.push(`${what} turns ${segs.length - 1} times; move one end so it turns less`);
  }
}

/** Every layout rule over one diagram's shapes. `problems` are faults; `notes` are for a person to judge. */
export function layout(shapes) {
  const found = { problems: [], notes: [] };
  for (const rule of [offCanvas, edgeRoutes, maskCuts, edgePairs, overlaps, density, containment, awsLook, bends]) rule(shapes, found);
  return found;
}
