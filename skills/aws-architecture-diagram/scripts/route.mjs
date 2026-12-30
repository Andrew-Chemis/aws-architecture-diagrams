// route.mjs: orthogonal lines between placed boxes, and room for their labels. It knows boxes and pixels, nothing of AWS or SVG.
const STEP = 8;
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const BEND = 7, CROSS = 24, FOREIGN = 2, ALONG = 6; // in steps of 8px: what a turn, a crossing, a box it has no business in, and hugging a border cost

export const meets = (a, b, pad = 0) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad;
/** The four sides of a box, and the straight pieces of some lines, as boxes without a width. */
export const frame = (b) => [{ ...b, x1: b.x0 }, { ...b, x0: b.x1 }, { ...b, y1: b.y0 }, { ...b, y0: b.y1 }];
export const strips = (paths) => paths.flatMap((pts) => pts.slice(1).map((q, i) => ({ x0: Math.min(q[0], pts[i][0]), x1: Math.max(q[0], pts[i][0]), y0: Math.min(q[1], pts[i][1]), y1: Math.max(q[1], pts[i][1]) })));

/** A smallest-first queue. */
class Heap {
  #a = [];
  get size() { return this.#a.length; }
  push(cost, value) {
    const a = this.#a; let i = a.push([cost, value]) - 1;
    for (let p; i && a[p = (i - 1) >> 1][0] > cost; i = p) [a[i], a[p]] = [a[p], a[i]];
  }
  pop() {
    const a = this.#a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        let c = 2 * i + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++;
        if (a[c][0] >= a[i][0]) break;
        [a[i], a[c]] = [a[c], a[i]]; i = c;
      }
    }
    return top[1];
  }
}

/**
 * Routes `edges` ({ from, to, ports: [sources, targets] }), each port { x, y, dir, cost } on the 8px grid, one step clear of its box, `dir` pointing out.
 * `solid(edge)` gives the boxes a line may not enter, `foreign(edge)` those it should avoid, `borders` the group rectangles it should not run along.
 * Returns the corner points of each edge, or null where there was no way through.
 */
export function route({ width, height, edges, solid, foreign, borders }) {
  const W = Math.ceil(width / STEP) + 1, H = Math.ceil(height / STEP) + 1, N = W * H;
  const cells = (b, fn, pad = 0) => {
    for (let y = Math.max(0, Math.ceil((b.y0 - pad) / STEP)); y <= Math.min(H - 1, Math.floor((b.y1 + pad) / STEP)); y++)
      for (let x = Math.max(0, Math.ceil((b.x0 - pad) / STEP)); x <= Math.min(W - 1, Math.floor((b.x1 + pad) / STEP)); x++) fn(y * W + x);
  };
  const hug = [new Uint8Array(N), new Uint8Array(N)]; // by axis of travel: 0 along x, 1 along y
  for (const [pad, near] of [[15, 1], [7, ALONG]]) for (const b of borders) {
    for (const x of [b.x0, b.x1]) cells({ x0: x, x1: x, y0: b.y0, y1: b.y1 }, (c) => { hug[1][c] = near; }, pad);
    for (const y of [b.y0, b.y1]) cells({ x0: b.x0, x1: b.x1, y0: y, y1: y }, (c) => { hug[0][c] = near; }, pad);
  }
  const maps = edges.map((e) => {
    const block = new Uint8Array(N), slow = new Uint8Array(N);
    for (const b of solid(e)) cells(b, (c) => { block[c] = 1; });
    for (const b of foreign(e)) cells(b, (c) => { slow[c] = 1; });
    // A corner right at an end leaves no line to see there, so it stands a few steps off where that costs nothing.
    const close = new Uint8Array(N);
    for (const [k, ports] of e.ports.entries()) for (const p of ports) for (let i = 0; i < 3; i++) {
      const x = p.x / STEP + DIRS[p.dir][0] * i, y = p.y / STEP + DIRS[p.dir][1] * i;
      if (x >= 0 && y >= 0 && x < W && y < H) close[y * W + x] = (3 - i) * (k + 1); // twice at the arrow
    }
    return { block, slow, close };
  });

  const one = (k, used) => {
    const { block, slow, close } = maps[k], [sources, targets] = edges[k].ports;
    const best = new Float64Array(N * 4).fill(Infinity), prev = new Int32Array(N * 4).fill(-1), heap = new Heap();
    const goal = new Map();
    for (const t of targets) goal.set((t.y / STEP) * W + t.x / STEP, t);
    const tx = targets.map((t) => t.x / STEP), ty = targets.map((t) => t.y / STEP);
    const [x0, x1, y0, y1] = [Math.min(...tx), Math.max(...tx), Math.min(...ty), Math.max(...ty)];
    const ahead = (c) => { const x = c % W, y = (c / W) | 0; return Math.max(0, x0 - x, x - x1) + Math.max(0, y0 - y, y - y1); };
    // A line may cross another at a right angle, and never lie on it or within 16px beside it.
    const cost = (c, d) => {
      const axis = d & 1;
      if (block[c] || used.turn[c] || used.near[axis][c]) return Infinity;
      return 1 + (used.on[1 - axis][c] ? CROSS : 0) + (slow[c] ? FOREIGN : 0) + hug[axis][c];
    };
    for (const s of sources) {
      const c = (s.y / STEP) * W + s.x / STEP, g = cost(c, s.dir) + s.cost;
      if (g < best[c * 4 + s.dir]) { best[c * 4 + s.dir] = g; heap.push(g + ahead(c), c * 4 + s.dir); }
    }
    const done = new Uint8Array(N * 4);
    let end = -1, endCost = Infinity;
    while (heap.size) {
      const s = heap.pop();
      if (done[s]) continue;
      done[s] = 1;
      const c = s >> 2, d = s & 3, g = best[s];
      if (g + ahead(c) >= endCost) break;
      const t = goal.get(c);
      if (t && d === (t.dir + 2) % 4 && g + t.cost < endCost) { end = s; endCost = g + t.cost; }
      const x = c % W, y = (c / W) | 0;
      for (let n = 0; n < 4; n++) {
        if (n === (d + 2) % 4) continue;
        const nx = x + DIRS[n][0], ny = y + DIRS[n][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const turn = n !== d;
        if (turn && prev[s] < 0) continue; // it goes a step straight out first
        if (turn && (used.on[0][c] || used.on[1][c] || used.near[n & 1][c])) continue; // no corner on another line
        const m = ny * W + nx, ng = g + cost(m, n) + (turn ? BEND + close[c] : 0);
        if (ng < best[m * 4 + n]) { best[m * 4 + n] = ng; prev[m * 4 + n] = s; heap.push(ng + ahead(m), m * 4 + n); }
      }
    }
    if (end < 0) return null;
    const path = [];
    for (let s = end; s >= 0; s = prev[s]) path.push(s >> 2);
    path.reverse();
    return { path, cost: endCost };
  };

  const mark = (used, path) => {
    path.forEach((c, i) => {
      const axes = new Set([path[i - 1], path[i + 1]].filter((o) => o !== undefined).map((o) => (Math.abs(o - c) === 1 ? 0 : 1)));
      if (axes.size > 1) used.turn[c] = 1;
      for (const a of axes) {
        used.on[a][c] = 1;
        for (const s of [-1, 0, 1]) { const o = c + s * (a ? 1 : W); if (o >= 0 && o < N) used.near[a][o] = 1; }
      }
    });
  };

  const far = (e) => { const [s, t] = e.ports.map((p) => p[0]); return Math.abs(s.x - t.x) + Math.abs(s.y - t.y); };
  let order = edges.map((_, k) => k).sort((a, b) => far(edges[a]) - far(edges[b])), kept = null;
  for (let pass = 0; pass < 7; pass++) {
    const used = { on: [new Uint8Array(N), new Uint8Array(N)], near: [new Uint8Array(N), new Uint8Array(N)], turn: new Uint8Array(N) };
    const found = [], over = [];
    let total = 0;
    for (const k of order) {
      const r = one(k, used);
      if (r) mark(used, r.path);
      found[k] = r?.path ?? null;
      total += r ? r.cost : 5000;
      over[k] = r ? r.cost - far(edges[k]) / STEP : 5000;
    }
    if (!kept || total < kept.total) kept = { total, found };
    const next = order.toSorted((a, b) => over[b] - over[a]); // the worst served goes earlier next time
    const moved = next.slice(0, 1 + pass);
    order = [...moved, ...order.filter((k) => !moved.includes(k))];
  }
  return kept.found.map((path) => path && corners(path.map((c) => [(c % W) * STEP, ((c / W) | 0) * STEP])));
}

const corners = (pts) => pts.filter((p, i) => !i || i === pts.length - 1 || (pts[i - 1][0] === p[0]) !== (pts[i + 1][0] === p[0]));

/**
 * A place for each label ({ w, h, pts }) on its own line: above or below a level piece, beside an upright one, or, where lines are packed, on
 * it with the line cut behind it (`mask`).
 * `busy` holds the boxes to stay off, `lines` every line's points, `borders` the group rectangles whose edges it may not sit on.
 */
export function placeLabels(labels, { busy, lines, borders, cut = false }) {
  const taken = [...busy];
  const pieces = strips(lines), others = new Map(labels.map((l) => [l, strips(lines.filter((o) => o !== l.pts))]));
  const edgesOf = borders.flatMap(frame), ends = lines.flatMap((l) => [l[0], l.at(-1)]).map(([x, y]) => ({ x0: x, y0: y, x1: x, y1: y }));
  const order = labels.map((l, i) => [l, i]).sort(([a], [b]) => reach(a.pts) - reach(b.pts));
  const out = [];
  // With `cut`, a label that finds no clean spot may cut a line that runs through it, but not a border a line that grazes it or the end of one.
  const place = (l, over) => {
    let best = null;
    const total = reach(l.pts), before = l.pts.map((_, k) => reach(l.pts.slice(0, k + 1)));
    l.pts.slice(1).forEach((q, k) => {
      const p = l.pts[k], level = p[1] === q[1], [lo, hi] = (level ? [p[0], q[0]] : [p[1], q[1]]).toSorted((a, b) => a - b), size = level ? l.w : l.h;
      const room = hi - lo - size, mid = (lo + hi) / 2 - size / 2;
      for (let off = 0; off <= Math.max(0, room / 2); off += 4) for (const at of off ? [mid - off, mid + off] : [mid])
        for (const side of room > 24 ? [0, 1, 2] : [0, 1]) {
          const on = side === 2, mask = on || over, x0 = level ? at : on ? p[0] - l.w / 2 : side ? p[0] - 6 - l.w : p[0] + 6, y0 = level ? (on ? p[1] - l.h / 2 : side ? p[1] + 5 : p[1] - 5 - l.h) : at;
          const b = { x0, y0, x1: x0 + l.w, y1: y0 + l.h };
          const hits = taken.filter((t) => meets(b, t, 2)).length * 8 + (on ? others.get(l) : pieces).filter((t) => (over ? meets(b, t, 5) && !meets(b, t, -8) : meets(b, t, on ? 7 : 2))).length * 5 + (over ? ends.filter((t) => meets(b, t, 8)).length * 5 : 0) + edgesOf.filter((t) => meets(b, t, mask ? 5 : 1)).length * 4 + (b.x0 < 8 || b.y0 < 8 ? 9 : 0);
          // On a long line it stands near one end, not halfway between two things a page apart.
          const along = before[k] + Math.abs(level ? at + l.w / 2 - p[0] : at + l.h / 2 - p[1]), away = Math.max(0, Math.min(along, total - along) - 160);
          // Right beside another line, or against a box, it reads as belonging to that.
          const cost = away / 8 + (level ? 0 : 6) + hits * 100 + (others.get(l).filter((t) => meets(b, t, 10)).length + busy.filter((t) => meets(b, t, 8)).length) * 25 + edgesOf.filter((t) => meets(b, t, 5)).length * 10 + [0, 12, 60][side] + Math.min(off, 48) / 4 + (room < 0 ? -room * 2 : 0) + (1 - (hi - lo) / total) * 30;
          if (!best || cost < best.cost) best = { cost, hits, box: b, mask, anchor: level || on ? 'middle' : side ? 'end' : 'start' };
        }
    });
    return best;
  };
  for (const [l, i] of order) {
    out[i] = place(l);
    if (cut && out[i].hits) out[i] = place(l, true);
    taken.push(out[i].box);
  }
  return out;
}
const reach = (pts) => pts.slice(1).reduce((s, q, i) => s + Math.abs(q[0] - pts[i][0]) + Math.abs(q[1] - pts[i][1]), 0);
