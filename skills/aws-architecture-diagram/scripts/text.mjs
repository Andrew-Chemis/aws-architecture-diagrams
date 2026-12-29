// What both kinds of layout file share: reading a line of one, wrapping text, and the page round a drawing with its title, legend and notes.
import { FULL, wide } from './layout.mjs';

export const INK = '#232F3E', MUTED = '#5F6B7A';
export const COLORS = { ink: INK, blue: '#0972D3', purple: '#A21CAF', green: '#2E7D32', grey: MUTED, gray: MUTED };
export const RED = '#C7162B';
export const OUTLINES = { '#ED7100': '#C45500', '#8C4FFF': MUTED, '#C925D1': '#B01CB8' }; // the outline of a group across zones: its service's colour, readable and unlike the VPC's
export const up = (v, m = 8) => Math.ceil(v / m) * m;
export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A line's words: those in quotes, the others, and the first of either. */
export function tokens(line) {
  const all = [...line.matchAll(/"([^"]*)"|[^\s"]+/g)].map((m) => ({ s: m[1] ?? m[0], quoted: m[1] !== undefined }));
  return { strings: all.filter((t) => t.quoted).map((t) => t.s), bare: all.filter((t) => !t.quoted).map((t) => t.s), first: all[0]?.s };
}

/** What `flow request blue dashed "Request"` says, and the flows as the legend shows them: only those with a line. */
export const flow = (bare, strings) => ({ id: bare[1], name: strings[0] ?? bare[1], color: COLORS[bare.slice(2).find((w) => COLORS[w]) ?? 'ink'], dash: bare.includes('dashed') ? '6 4' : bare.includes('dotted') ? '2 4' : null });
/** The flow a line names and the number of its step, a figure or a capital letter that is not itself the name of a flow. */
export function numbered(words, flows) {
  const no = words.find((w) => /^(\d{1,2}|[A-Z])$/.test(w) && !flows.some((f) => f.id === w));
  return { no, flow: words.find((w) => w !== no) };
}
/** The number of a step in a circle, its figure on the baseline `y`. */
export const badge = (cx, y, no, color) => [`  <circle cx="${cx}" cy="${y - 4}" r="8" fill="${color}"/>`, `  <text class="elabel step" x="${cx}" y="${y}" fill="#FFFFFF">${no}</text>`];
export const legend = (flows, used) => flows.map((f, k) => ({ cls: `f${k}`, color: f.color, dash: f.dash, name: used(f) ? f.name : '' }));

// What AWS calls a service where its icon file says it at length, and other words that name it well enough.
const BRIEF = { 'Simple-Storage-Service': 'S3', 'Simple-Queue-Service': 'SQS', 'Simple-Notification-Service': 'SNS', 'Simple-Email-Service': 'SES', 'Elastic-Container-Service': 'ECS', 'Elastic-Kubernetes-Service': 'EKS', 'Elastic-Container-Registry': 'ECR', 'Elastic-File-System': 'EFS', 'Elastic-Block-Store': 'EBS',
  'Managed-Streaming-for-Apache-Kafka': 'MSK', 'Managed-Workflows-for-Apache-Airflow': 'MWAA', 'Identity-and-Access-Management': 'IAM', 'Identity-Access-Management': 'IAM', 'Simple-Storage-Service-Glacier': 'S3 Glacier', 'Key-Management-Service': 'KMS' };
const PARTS = { 'NAT-Gateway': 'NAT gateway', 'Internet-Gateway': 'Internet gateway', Endpoints: 'VPC endpoint', 'Application-Load-Balancer': 'Application Load Balancer', 'Network-Load-Balancer': 'Network Load Balancer', 'Classic-Load-Balancer': 'Classic Load Balancer', 'VPN-Gateway': 'VPN gateway' };
const ALSO = { ECS: 'fargate', RDS: 'aurora', EKS: 'kubernetes', MWAA: 'airflow', MSK: 'kafka', 'NAT gateway': 'nat gateway', 'Application Load Balancer': 'load balancer', 'Network Load Balancer': 'load balancer', 'VPC endpoint': 'endpoint' };
export const flat = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The AWS service an icon file stands for, as { full: 'Amazon S3', brief: 'S3' }; null for people, clients and other things outside AWS. */
export function serviceOf(icon) {
  const [, kind, name, part] = icon.match(/^(Arch|Res)_([^_]+)(?:_([^_]+))?_\d+/) ?? [], maker = name?.match(/^(Amazon|AWS)-/)?.[1];
  if (!name || (kind === 'Res' && !part)) return null;
  const own = name.replace(/^(Amazon|AWS)-/, ''), brief = BRIEF[own] ?? own.replace(/-/g, ' ');
  if (kind === 'Res') { const what = PARTS[part] ?? (flat(part).startsWith(flat(brief)) ? part.replace(/-/g, ' ') : `${brief} ${part.replace(/-/g, ' ').toLowerCase()}`); return { full: what, brief: what }; }
  return { full: maker ? `${maker} ${brief}` : brief, brief };
}

/** Whether these words already say which service it is: as words of their own, or at the front of a name like DynamoDBTable. */
export const saysService = (texts, { brief }) => [brief.split(' ').length > 1 && /^[A-Z]\w+ [a-z]/.test(brief) ? brief.split(' ')[0] : brief.replace(/ Service$/, ''), ...(ALSO[brief] ? [ALSO[brief]] : [])].some((w) => {
  const name = w.split(/[^A-Za-z0-9]+/).join('[^A-Za-z0-9]*'), whole = new RegExp(`(?<![a-z0-9])${name}s?(?![a-z0-9])`, 'i'), front = new RegExp(`(?<![A-Za-z0-9])${name}(?=[A-Z][a-z])`);
  return texts.some((t) => whole.test(t) || front.test(t));
});

/** Names the service with a thing whose own name does not: under the name, in a list at the start of its one line unless the list's own title says it, and on the way to a next step last. */
export function nameService(item, icon, place) {
  const service = icon && serviceOf(icon);
  if (!service || !item.lines?.length || saysService(item.lines, service) || (place === 'row' && item.parent?.lines && saysService(item.parent.lines, service))) return;
  const [first, ...rest] = item.lines;
  item.lines = place === 'then' ? [...item.lines, `via ${service.brief}`] : place === 'row' ? [first, [service.brief, ...rest].join(' · ')] : [first, service.full, ...rest];
}

export function wrap(s, width, size = 12) {
  const lines = [''];
  for (const w of s.split(' ')) { const next = `${lines.at(-1)} ${w}`.trim(); if (wide(next, size) > width) lines.push(w); else lines[lines.length - 1] = next; }
  // A script written without spaces breaks between any two characters.
  const cut = (l) => [...l].reduce((all, c) => (wide(all.at(-1) + c, size) > width ? [...all, c] : [...all.slice(0, -1), all.at(-1) + c]), ['']);
  return lines.filter((l, k) => l || k).flatMap((l) => (FULL.test(l) && wide(l, size) > width ? cut(l) : [l]));
}

/** The whole SVG source round a drawing. `lines` are the looks of its lines, by class; one with a `name` is explained in the legend. */
export function page(doc, { right, bottom, says, out, lines }) {
  const body = [...out], text = (x, y, s) => body.push(`  <text class="legend" x="${x}" y="${y}">${esc(s)}</text>`);
  const W = up(Math.max(right + 40, 80 + wide(doc.title, 20, true), 80 + wide(doc.subtitle, 13), 640));
  let H = bottom + 24;
  // Legend rows, as many as fit the width, and the notes under them.
  const rows = [[]]; let x = 40;
  for (const f of lines.filter((l) => l.name)) { const w = up(48 + wide(f.name, 12) + 32); if (x + w > W - 40) { rows.push([]); x = 40; } rows.at(-1).push({ f, x }); x += w; }
  const legendY = H + 16; if (rows[0].length) H = legendY + 24 * (rows.length - 1) + 16;
  const notes = doc.notes.flatMap((n) => wrap(n, W - 80)), notesY = H + 16; if (notes.length) H = notesY + 18 * (notes.length - 1) + 8;
  H = up(H + 24);
  rows.forEach((row, r) => row.forEach(({ f, x: lx }) => {
    const y = up(legendY + 24 * r, 4);
    body.push(`  <path class="edge ${f.cls}" d="M${lx} ${y} H${lx + 40}"/>`);
    text(lx + 48, y + 4, f.name);
  }));
  notes.forEach((n, k) => text(40, notesY + 4 + 18 * k, n));
  const head = [];
  if (doc.title) head.push(`  <text class="title" x="40" y="48">${esc(doc.title)}</text>`);
  if (doc.subtitle) head.push(`  <text class="subtitle" x="40" y="${doc.title ? 70 : 48}">${esc(doc.subtitle)}</text>`);
  const marker = (f) => `    <marker id="a-${f.cls}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0.5 L8 4 L0 7.5 Z" fill="${f.color}"/></marker>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img"${doc.look ? ` class="${doc.look}"` : ''} viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Helvetica, Arial, 'Liberation Sans', sans-serif">
  <title>${esc(doc.title || 'AWS architecture')}</title>
  <desc>${esc(`${doc.subtitle ? `${doc.subtitle}. ` : ''}${says || doc.title || 'AWS architecture'}`)}</desc>
  <defs>
${lines.map(marker).join('\n')}
    <style>
      .title { font-size: 20px; font-weight: 700; fill: ${INK}; }
      .subtitle { font-size: 13px; fill: ${MUTED}; }
      .name { font-size: 13px; font-weight: 700; fill: ${INK}; text-anchor: middle; }
      .sub { font-size: 11px; fill: ${MUTED}; text-anchor: middle; }
      .elabel { font-size: 11px; text-anchor: middle; }
      .strong { font-weight: 700; }
      .step { font-weight: 700; }
      .from { text-anchor: start; }
      .to { text-anchor: end; }
      .guard { fill: #C7162B; }
      .group { font-size: 13px; font-weight: 700; }
      .part { font-size: 15px; }
      .tagged { font-size: 11px; font-weight: 700; text-anchor: middle; }
      .more { font-size: 11px; font-weight: 400; }
      .tagged.more { font-size: 10px; }
      .legend { font-size: 12px; fill: ${MUTED}; }
      .edge { fill: none; stroke-width: 2; }
${lines.map((f) => `      .${f.cls} { stroke: ${f.color}; marker-end: url(#a-${f.cls});${f.dash ? ` stroke-dasharray: ${f.dash};` : ''} }`).join('\n')}
    </style>
  </defs>
  <rect width="${W}" height="${H}" fill="#FFFFFF"/>
${[...head, ...body].join('\n')}
</svg>
`;
}
