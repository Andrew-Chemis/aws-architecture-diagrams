// The way each request takes, as a row of icons under a map: from each stop to the next, with the label of the line between them.
import { wide } from './layout.mjs';
import { esc, INK, up } from './text.mjs';

const NAME = 13, SUB = 11, LEFT = 40;

/** `ways` are lists of stops: { icon, said: [name, "sg:its group"], by: { color, cls, label } }, where `by` is the line that leads there. */
export function rows(ways, { right, bottom }) {
  const out = [`  <text class="text" x="${LEFT}" y="${bottom + 40}" font-size="15" font-weight="700" fill="${INK}">How traffic goes</text>`], over = [];
  const half = ({ said }) => up(Math.max(24, ...said.map((l, k) => wide(l.replace(/^sg:/, ''), k ? SUB : NAME, !k) / 2)), 4);
  // The rows share their columns, which spread over the width of the map, but never so close that a line has no room for its label.
  const cols = Array.from({ length: Math.max(...ways.map((w) => w.length)) }, (_, k) => ways.map((w) => w[k]).filter(Boolean)), w = cols.map((c) => Math.max(...c.map(half)));
  const least = cols.slice(1).map((c, k) => up(Math.max(w[k] + w[k + 1] + 16, ...c.map((s) => 72 + wide(s.by.label, SUB))), 4));
  const spare = least.length ? Math.max(0, Math.min(72, Math.floor((right - LEFT - w[0] - w.at(-1) - least.reduce((x, v) => x + v, 0)) / least.length / 4) * 4)) : 0;
  const at = least.reduce((xs, v) => [...xs, xs.at(-1) + v + spare], [LEFT + w[0]]);
  let cy = bottom + 88;
  for (const way of ways) {
    way.forEach(({ icon, said, by }, k) => {
      const x = at[k];
      if (k) {
        over.push(`  <path class="edge ${by.cls}" from="${esc(`${way[k - 1].said[0]} -> ${said[0]}`)}" d="M${at[k - 1] + 28} ${cy} H${x - 28}"/>`);
        if (by.label) over.push(`  <text class="elabel over" x="${(at[k - 1] + x) / 2}" y="${cy - 8}" fill="${by.color}">${esc(by.label)}</text>`);
      }
      out.push(`  <aws-icon name="${icon}" x="${x - 24}" y="${cy - 24}" size="48"/>`);
      said.forEach((l, j) => out.push(`  <text class="${j ? 'sub guard' : 'name'}" x="${x}" y="${cy + 40 + 16 * j}" font-size="${NAME}" fill="${INK}">${esc(l.replace(/^sg:/, ''))}</text>`));
    });
    right = Math.max(right, at[way.length - 1] + w[way.length - 1]); bottom = cy + 60; cy += 104;
  }
  return { out: [...out, ...over], right, bottom };
}
