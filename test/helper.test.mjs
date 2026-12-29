// The helper's embed lint and draw.io export, run against stand-in icons drawn here: the real set never enters the repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const helper = new URL('../skills/aws-architecture-diagram/scripts/aws-icons.mjs', import.meta.url).pathname;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aws-drawio-'));
const icons = path.join(tmp, 'icons');
fs.mkdirSync(icons);
const standIn = (fill) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="${fill}"/></svg>`;
for (const [name, fill] of [['Arch_AWS-Lambda_48', '#ED7100'], ['Arch_Amazon-DynamoDB_48', '#C925D1'], ['Region_32', '#00A4A6']])
  fs.writeFileSync(path.join(icons, `${name}.svg`), standIn(fill));

const source = `<svg xmlns="http://www.w3.org/2000/svg" role="img" viewBox="0 0 960 640" width="960" height="640">
  <title>Test &amp; diagram</title>
  <desc>Lambda writes to DynamoDB.</desc>
  <defs>
    <marker id="arrow"><path d="M1 1 L7 4 L1 7"/></marker>
    <style>
      .name { font-size: 12px; font-weight: 600; fill: #232F3E; text-anchor: middle; }
      .sub, .elabel { font-size: 10px; fill: #5F6B7A; text-anchor: middle; }
      .group { font-size: 12px; fill: #232F3E; }
      .edge { fill: none; stroke: #232F3E; stroke-width: 1.2; marker-end: url(#arrow); }
      .async { stroke-dasharray: 5 4; }
    </style>
  </defs>
  <rect width="960" height="640" fill="#FFFFFF"/>
  <rect x="504" y="136" width="384" height="408" fill="none" stroke="#00A4A6" stroke-dasharray="3 3"/>
  <aws-icon name="Region_32" x="504" y="136" size="32"/>
  <text class="group" x="544" y="156">us-west-2</text>
  <path class="edge" d="M628 344 H664 Q672 344 672 352 V448 Q672 456 680 456 H716"/>
  <path class="edge async" d="M40 612 H72"/>
  <rect x="650" y="430" width="44" height="12" fill="#FFFFFF"/>
  <text class="elabel" x="672" y="440">writes</text>
  <aws-icon name="Arch_AWS-Lambda_48" x="576" y="320" size="48"/>
  <text class="name" x="600" y="388">AWS Lambda</text>
  <text class="sub" x="600" y="402">collector</text>
  <aws-icon name="Arch_Amazon-DynamoDB_48" x="720" y="432" size="48"/>
  <text class="name" x="744" y="500">Amazon DynamoDB</text>
</svg>`;
const src = path.join(tmp, 'diagram.src.svg');
fs.writeFileSync(src, source);
const cli = (...args) => spawnSync('node', [helper, ...args], { env: { ...process.env, AWS_ICONS_DIR: icons }, encoding: 'utf8' });

const out = path.join(tmp, 'diagram.drawio');
const result = cli('drawio', src, out);
const xml = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
const cell = (id) => xml.match(new RegExp(`<mxCell id="${id}"[^>]*>`))?.[0] || '';

test('drawio writes one page with the root cells and the canvas size', () => {
  assert.equal(result.status, 0, result.stderr);
  assert.match(xml, /^<mxfile [^>]*>\n {2}<diagram name="Test &amp; diagram"/);
  assert.match(xml, /pageWidth="960" pageHeight="640"/);
  assert.match(xml, /<mxCell id="0"\/>\n\s*<mxCell id="1" parent="0"\/>/);
  // The XML parses in the sense draw.io needs: every opened mxCell is closed.
  assert.equal((xml.match(/<mxCell\b/g) || []).length, (xml.match(/<mxCell\b[^>]*\/>|<\/mxCell>/g) || []).length);
});

test('each icon is the untouched file, scaled only', () => {
  const lambda = Buffer.from(standIn('#ED7100')).toString('base64');
  assert.ok(xml.includes(`image=data:image/svg+xml,${lambda};`));
  assert.match(xml, /parent="group-1"><mxGeometry x="72" y="184" width="48" height="48" as="geometry"\/>/, 'placed in its group, so it moves with it');
  assert.equal((xml.match(/shape=image;/g) || []).length, 3);
  assert.ok(!/rotation=|flipH|flipV/.test(xml));
});

test("a node's name and sublabel ride on its icon", () => {
  const lambda = cell('icon-2');
  assert.match(lambda, /value="[^"]*AWS Lambda[^"]*collector[^"]*"/);
  assert.match(lambda, /verticalLabelPosition=bottom/);
  assert.ok(!/value="AWS Lambda"/.test(xml), 'no loose copy of the name');
});

test('an edge is a connector bound to the icons at both ends, through its corners', () => {
  const edge = xml.match(/<mxCell id="edge-\d+"[^>]*source="icon-2" target="icon-3"[^>]*>[\s\S]*?<\/mxCell>/)?.[0];
  assert.ok(edge, 'edge from Lambda to DynamoDB');
  assert.match(edge, /endArrow=open;/);
  assert.match(edge, /<mxPoint x="672" y="344"\/><mxPoint x="672" y="456"\/>/);
});

test('a free line keeps its points and its dash; the paper and label masks are dropped', () => {
  assert.match(xml, /dashed=1;dashPattern=5 4;[\s\S]*?<mxPoint x="40" y="612" as="sourcePoint"\/><mxPoint x="72" y="612" as="targetPoint"\/>/);
  assert.match(xml, /strokeColor=#00A4A6;strokeWidth=1;dashed=1;dashPattern=3 3;/);
  assert.equal((xml.match(/rounded=0;/g) || []).length, 1);
  assert.match(xml, /value="writes"/);
  assert.match(xml, /value="us-west-2" style="text;[^"]*align=left;/);
});

test('an unknown icon fails and names it', () => {
  const bad = path.join(tmp, 'bad.src.svg');
  fs.writeFileSync(bad, source.replace('Arch_AWS-Lambda_48', 'Arch_AWS-Lamda_48'));
  const r = cli('drawio', bad, path.join(tmp, 'bad.drawio'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /unknown icon "Arch_AWS-Lamda_48"/);
});

test('embed passes a clean diagram', () => {
  const r = cli('embed', src, path.join(tmp, 'diagram.svg'));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /3 icons embedded/);
  assert.ok(!r.stderr);
});

test('embed fails an edge through an icon it does not end at, or through a node label', () => {
  const bad = path.join(tmp, 'cross.src.svg');
  // A path from the left edge of the canvas straight through Lambda's icon to DynamoDB's row, and one through its name.
  fs.writeFileSync(bad, source.replace('<path class="edge async"', '<path class="edge" d="M500 344 H572"/>\n  <path class="edge" d="M560 384 H700"/>\n  <path class="edge async"'));
  const r = cli('embed', bad, path.join(tmp, 'cross.svg'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /edge "M560 384 H700" passes through "AWS Lambda"/);
  assert.ok(!/M500 344 H572/.test(r.stderr), 'an edge that ends at an icon is fine');
});

test('embed fails an edge that starts inside its own icon', () => {
  const bad = path.join(tmp, 'inside.src.svg');
  fs.writeFileSync(bad, source.replace('d="M628 344 H664', 'd="M600 344 H664'));
  const r = cli('embed', bad, path.join(tmp, 'inside.svg'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ends inside Arch_AWS-Lambda_48/);
});

// Each lint rule against the smallest change to the clean source that breaks it.
const variant = (name, change) => {
  const file = path.join(tmp, `${name}.src.svg`);
  fs.writeFileSync(file, change(source));
  return cli('check', file);
};
const addEdge = (d) => (s) => s.replace('<path class="edge async"', `<path class="edge" d="${d}"/>\n  <path class="edge async"`);
const faults = [
  ['diagonal', addEdge('M628 332 L716 440'), /has a diagonal segment/],
  ['curve', addEdge('M628 332 C640 332 700 440 716 440'), /uses a curve/],
  ['empty', addEdge('M600 316 V240'), /ends in empty space at 600,240/],
  ['doubled', addEdge('M628 352 H664 Q672 352 672 360 V440 Q672 448 680 448 H716'), /run \d+px apart|on top of each other/],
  ['own-icon', addEdge('M572 344 H716'), /passes through Arch_AWS-Lambda_48/],
  ['grid', (s) => s.replace('x="504" y="136" width="384"', 'x="504" y="136" width="383"'), /group at 504,136 \(383x408\) is off the 4px grid/],
  ['size', (s) => s.replace('x="576" y="320" size="48"', 'x="576" y="320" size="44"'), /render at 48 or 64/],
  ['canvas', (s) => s.replace('</svg>', '<text class="group" x="920" y="600">a label that runs off</text></svg>'), /runs off the canvas/],
  ['labels', (s) => s.replace('</svg>', '<text class="sub" x="604" y="390">clash</text></svg>'), /"AWS Lambda" at 600,388 overlaps "clash"/],
  ['corner-icons', (s) => s.replace('<path class="edge"', '<aws-icon name="Region_32" x="520" y="160" size="32"/>\n  <path class="edge"'), /Region_32 overlaps Region_32 at 520,160/],
  ['label-border', (s) => s.replace('</svg>', '<text class="elabel" x="504" y="300">on the line</text></svg>'), /crosses the border of the group at 504,136/],
  ['icon-border', (s) => s.replace('x="720" y="432" size="48"', 'x="864" y="432" size="48"'), /Arch_Amazon-DynamoDB_48 crosses the border/],
  ['groups', (s) => s.replace('<path class="edge"', '<rect x="400" y="200" width="160" height="80" fill="none" stroke="#7D8998"/>\n  <path class="edge"'), /overlap; nest one in the other/],
  ['mask', (s) => s.replace('<aws-icon name="Arch_AWS-Lambda_48"', '<rect x="624" y="336" width="20" height="16" fill="#FFFFFF"/>\n  <aws-icon name="Arch_AWS-Lambda_48"'), /has an end hidden under a mask/],
  ['ampersand', (s) => s.replace('>collector<', '>R&D<'), /a bare "&" is not valid/],
  ['script', (s) => s.replace('</svg>', '<script>1</script></svg>'), /no scripts/],
  ['handler', (s) => s.replace('role="img"', 'role="img" onload="x()"'), /no scripts, event handlers/],
  ['handler after a quoted >', (s) => s.replace('</svg>', `<text style='>' onclick="x()" x="40" y="600">a</text></svg>`), /no scripts, event handlers/],
  ['handler after a false from', (s) => s.replace('</svg>', `<rect data-a=' from="' onload="x()" data-b='"' x="4" y="4" width="4" height="4"/></svg>`), /no scripts, event handlers/],
  ['transform after a false from', (s) => s.replace('</svg>', `<rect data-a=' from="' transform="rotate(5)" x="4" y="4" width="4" height="4"/></svg>`), /no transforms/],
  ['handler hidden by a tag in a value', (s) => s.replace('</svg>', `<rect data='<text>' onload="x()" b='</text>'/></svg>`), /inside an attribute is not valid/],
  ['remote', (s) => s.replace('</svg>', '<a href="https://example.com"/></svg>'), /nothing may be fetched or linked/],
  ['remote-font', (s) => s.replace('.group {', '@import "https://example.com/a.css"; .group {'), /nothing may be fetched/],
  ['shape', (s) => s.replace('</svg>', '<polyline class="edge" points="0,0 8,8"/></svg>'), /other shapes are not checked/],
  ['no-class', (s) => s.replace('</svg>', '<path d="M560 344 H716" stroke="#232F3E"/></svg>'), /the path at 560,344 has no class="edge"/],
  ['tspan', (s) => s.replace('>collector<', '><tspan>collector</tspan><'), /uses <tspan>/],
  ['through-label', (s) => s.replace('<rect x="650" y="430" width="44" height="12" fill="#FFFFFF"/>', ''), /runs through "writes"/],
  ['circle', (s) => s.replace('</svg>', '<circle cx="956" cy="600" r="8"/></svg>'), /circle at 956,600 runs off/],
  ['transform', (s) => s.replace('<text class="group"', '<text transform="translate(4 0)" class="group"'), /no transforms/],
];
for (const [name, change, message] of faults)
  test(`check fails: ${name}`, () => {
    const r = variant(name, change);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, message);
  });

test('check lets through what AWS diagrams do: a security group across a border, a gateway on the VPC border, a crossing', () => {
  const scaling = variant('scaling', (s) => s.replace('<path class="edge"', '<rect x="400" y="200" width="160" height="80" fill="none" stroke="#DD344C"/>\n  <path class="edge"'));
  assert.equal(scaling.status, 0, scaling.stderr);
  const crossing = variant('crossing', addEdge('M504 400 H888'));
  assert.equal(crossing.status, 1, 'the straight line also runs through a label');
  const note = variant('note', addEdge('M504 416 H888'));
  assert.equal(note.status, 0, note.stderr);
  assert.match(note.stderr, /notes:\n- edge .* crosses edge/);
});

test('only gateways and endpoints may sit on a border, and only on that of a VPC', () => {
  const on = (icon, stroke) => (s) => s.replace('stroke="#00A4A6" stroke-dasharray="3 3"', `stroke="${stroke}"`).replace('<aws-icon name="Region_32"', `<aws-icon name="${icon}" x="864" y="200" size="48"/>\n  <aws-icon name="Region_32"`);
  assert.ok(!/crosses the border/.test(variant('igw', on('Res_Amazon-VPC_Internet-Gateway_48', '#8C4FFF')).stderr));
  assert.match(variant('igw-region', on('Res_Amazon-VPC_Internet-Gateway_48', '#00A4A6')).stderr, /crosses the border/);
  assert.match(variant('nat', on('Res_Amazon-VPC_NAT-Gateway_48', '#8C4FFF')).stderr, /crosses the border/);
});

test('notes: a faint label', () => {
  const r = variant('notes', (s) => s.replace('.sub, .elabel { font-size: 10px; fill: #5F6B7A', '.sub, .elabel { font-size: 10px; fill: #DDDDDD'));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /"collector" .* is hard to read/);
});

test('an account ID stops the build unless it was asked for, and a secret always does', () => {
  const id = (s) => s.replace('Lambda writes', 'Account 123456789012 writes');
  assert.match(variant('id', id).stderr, /the <desc> shows an account ID/);
  const r = cli('check', '--allow-ids', path.join(tmp, 'id.src.svg'));
  assert.equal(r.status, 0, r.stderr);
  // Joined here so that no scanner takes this file for a leak.
  for (const [i, secret] of [`AKIA${'ABCDEFGHIJKLMNOP'}`, `ghp_${'a1'.repeat(18)}`, 'password=correcthorse', 'postgres://app:hunter22@db/orders', `-----BEGIN ${'RSA PRIVATE KEY'}`].entries())
    assert.match(variant(`secret${i}`, (s) => s.replace('Lambda writes', `${secret} writes`)).stderr, /looks like a secret/, secret);
  assert.equal(variant('words', (s) => s.replace('Lambda writes', 'The secret rotation Lambda writes')).status, 0);
});

test('a mask cuts the line behind its own label and no other', () => {
  const mask = (x, y, w) => (s) => s.replace('<text class="elabel"', `<rect x="${x}" y="${y}" width="${w}" height="12" fill="#FFFFFF"/>\n  <text class="elabel"`);
  assert.match(variant('mask-edge', mask(664, 380, 16)).stderr, /the mask at 664,380 cuts edge/);
  assert.match(variant('mask-border', mask(880, 300, 20)).stderr, /the mask at 880,300 cuts the border/);
});

test('drawio binds an edge that ends at a group to the group', () => {
  const f = path.join(tmp, 'to-group.src.svg'), o = path.join(tmp, 'to-group.drawio');
  fs.writeFileSync(f, source.replace('<aws-icon name="Arch_AWS-Lambda_48"', '<path class="edge" d="M448 520 H500"/>\n  <aws-icon name="Arch_AWS-Lambda_48"').replace('</svg>', '  <aws-icon name="Arch_AWS-Lambda_48" x="396" y="496" size="48"/>\n  <text class="name" x="420" y="564">AWS Lambda</text>\n</svg>'));
  const r = cli('drawio', f, o);
  assert.equal(r.status, 0, r.stderr);
  assert.match(fs.readFileSync(o, 'utf8'), /source="icon-\d+" target="group-\d+"/);
});

test('several sources: one thing keeps one name and one icon', () => {
  const write = (name, change) => { const f = path.join(tmp, `${name}.src.svg`); fs.writeFileSync(f, change(source.replace('<aws-icon name="Arch_AWS-Lambda_48"', '<aws-icon name="Arch_AWS-Lambda_48" from="Collector"'))); return f; };
  const a = write('set-a', (s) => s), b = write('set-b', (s) => s.replace('>collector<', '>event collector<'));
  assert.equal(cli('check', a, write('set-c', (s) => s)).status, 0);
  const r = cli('check', a, b);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /"AWS Lambda, collector" in .*set-a.* is "AWS Lambda, event collector" in .*set-b/);
});

test('drawio refuses a faulty source and lets nothing out of a style value or a label', () => {
  const write = (name, change) => { const f = path.join(tmp, `${name}.src.svg`); fs.writeFileSync(f, change(source)); return [f, path.join(tmp, `${name}.drawio`)]; };
  assert.equal(cli('drawio', ...write('faulty', addEdge('M600 316 V240'))).status, 1);
  const [f, o] = write('hostile', (s) => s.replace('stroke="#00A4A6"', "stroke='#00A4A6;image=x'").replace('>us-west-2<', '>&lt;img src=x&gt;<'));
  assert.equal(cli('drawio', f, o).status, 0);
  const text = fs.readFileSync(o, 'utf8');
  assert.ok(!text.includes('image=x'));
  assert.match(text, /value="&amp;lt;img src=x&amp;gt;"/);
});

test('a comment is not drawn, and quotes of either kind are read', () => {
  const r = variant('quotes', (s) => s.replace('<aws-icon name="Region_32" x="504" y="136" size="32"/>', "<!-- <aws-icon name='Nope'/> --><aws-icon name='Region_32' x='504' y='136' size='32'></aws-icon>"));
  assert.equal(r.status, 0, r.stderr);
  const out = path.join(tmp, 'quotes.svg');
  assert.equal(cli('embed', path.join(tmp, 'quotes.src.svg'), out).status, 0);
  assert.equal((fs.readFileSync(out, 'utf8').match(/<image /g) || []).length, 3);
});

test('embed will not overwrite its source', () => {
  const r = cli('embed', src, src);
  assert.equal(r.status, 1);
  assert.equal(fs.readFileSync(src, 'utf8'), source);
});

test('--dark swaps the neutrals and leaves group colours; draw.io gets the paper as its background', () => {
  const dark = (cmd, out) => cli(cmd, '--dark', src, out);
  const [svg, dio] = ['dark.svg', 'dark.drawio'].map((f) => path.join(tmp, f));
  assert.equal(dark('embed', svg).status, 0);
  assert.equal(dark('drawio', dio).status, 0);
  const [s, d] = [svg, dio].map((f) => fs.readFileSync(f, 'utf8'));
  assert.match(s, /height="640" fill="#161616"/);
  assert.ok(!/#232F3E/.test(s) && /#00A4A6/.test(s));
  const themed = path.join(tmp, 'themed.src.svg');
  fs.writeFileSync(themed, source.replaceAll('#FFFFFF', '#FBF7F0'));
  assert.match(cli('embed', '--dark', themed, svg).stderr, /has colours of its own/);
  assert.match(d, /background="#161616"/);
  assert.equal((d.match(/rounded=0;/g) || []).length, 1, 'the dark label mask is dropped too');
});

test('find reads short names and answers several services in one call', () => {
  const find = (...terms) => cli('find', ...terms);
  assert.equal(find('amazon', 'dynamo').stdout.trim(), 'Arch_Amazon-DynamoDB_48');
  assert.equal(find('lambda', 'dynamodb', 'nope').stdout.trim(), 'lambda: Arch_AWS-Lambda_48\ndynamodb: Arch_Amazon-DynamoDB_48\nnope: no match. Close: none; use find with another word');
  for (const term of ['AWS Lambda', 'AWS::Lambda::Function']) assert.equal(find(term).stdout.trim(), 'Arch_AWS-Lambda_48', term);
  assert.match(find('lamda').stdout, /Close: Arch_AWS-Lambda_48/);
  assert.equal(find().status, 1);
});

test('every example source passes the lint without any icon on the machine', () => {
  const dir = new URL('../examples/', import.meta.url);
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.src.svg'))) {
    const r = spawnSync('node', [helper, 'check', new URL(file, dir).pathname], { env: { ...process.env, AWS_ICONS_DIR: '', XDG_CACHE_HOME: path.join(tmp, 'none') }, encoding: 'utf8' });
    assert.equal(r.status, 0, `${file}: ${r.stderr}`);
    assert.equal(r.stderr, '', file);
  }
});

test('fetch unpacks AWS_ICONS_ZIP over an older copy, and a failed unzip leaves the old copy in use', () => {
  const cache = path.join(tmp, 'cache'), root = path.join(cache, 'aws-architecture-icons');
  fs.mkdirSync(path.join(root, '01012026'), { recursive: true });
  fs.writeFileSync(path.join(root, '01012026', 'Arch_Old_48.svg'), standIn('#000000'));
  fs.writeFileSync(path.join(root, 'current'), '01012026');
  const fetchZip = (zip) => spawnSync('node', [helper, 'fetch'], { env: { ...process.env, AWS_ICONS_DIR: '', XDG_CACHE_HOME: cache, AWS_ICONS_ZIP: zip }, encoding: 'utf8' });
  const broken = path.join(tmp, 'Icon-package_02022026.zip');
  fs.writeFileSync(broken, 'not a zip');
  assert.equal(fetchZip(broken).status, 1);
  assert.equal(fs.readFileSync(path.join(root, 'current'), 'utf8'), '01012026');
  assert.deepEqual(fs.readdirSync(root).toSorted(), ['01012026', 'current']);
  const good = path.join(tmp, 'Icon-package_03032026.zip');
  spawnSync('zip', ['-q', '-r', good, '.'], { cwd: icons });
  const r = fetchZip(good);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(r.stdout.trim(), 'Arch_AWS-Lambda_48.svg')));
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));


test('an attribute holding a ">" does not hide an icon from embed', () => {
  const file = path.join(tmp, 'angle.src.svg'), built = path.join(tmp, 'angle.svg');
  fs.writeFileSync(file, source.replace('<aws-icon name="Arch_AWS-Lambda_48"', '<aws-icon from="A > B" name="Arch_AWS-Lambda_48"'));
  const r = cli('embed', file, built);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /3 icons embedded/);
  assert.ok(!fs.readFileSync(built, 'utf8').includes('<aws-icon'));
});
