---
name: aws-architecture-diagram
description: Draw an AWS architecture diagram as a self-contained SVG using the official AWS Architecture Icons, from a description, a CDK app or a CloudFormation template.
---

# AWS architecture diagram

Draws one architecture diagram as a hand-placed, self-contained SVG. The icons are the
official AWS Architecture Icons, downloaded from AWS when the skill runs and embedded
unmodified. The layout rules combine AWS's own diagram conventions (group borders, icon
and label placement) with the editorial discipline of Cathryn Lavery's `diagram-design`
skill (4px grid, orthogonal edges, a density budget, a remove test before output).

Use it when someone asks for an AWS architecture diagram, a diagram of a CDK app or
stack, or a deployment or request-flow picture of something that runs on AWS. For a
diagram with no AWS services in it, use a general diagram skill instead.

## Icon terms and the local copy

- AWS permits customers and partners to use the icons to create architecture diagrams,
  and to put them in whitepapers, presentations, data sheets and posters
  (https://aws.amazon.com/architecture/icons/). An icon embedded in a diagram is that use.
- AWS does not grant a right to redistribute the icon set: the package has no licence
  file. So this skill ships no icons, and neither may anything built from it. Never
  commit the zip or the extracted folders to a repository, publish them in a package, or
  copy them into a skill or plugin folder.
- The icons are therefore a local copy on the machine that draws the diagram, downloaded
  from AWS once and reused offline after that. The helper looks in this order:
  1. `AWS_ICONS_DIR`: a folder holding an unzipped package, anywhere on disk.
  2. The cache `~/.cache/aws-architecture-icons/<release>/`, filled by `fetch`.
  `fetch` downloads only when there is no local copy; `fetch --update` checks AWS for a
  newer release. `AWS_ICONS_ZIP=/path/to.zip fetch` unpacks a zip the person downloaded
  by hand, for machines that cannot reach AWS.
- Never alter an icon: no recolouring, cropping, rotating, flipping, skewing, outlining
  or redrawing. Scale uniformly only. Never draw a look-alike when an icon is missing;
  use the closest official icon or the service's category icon and say so.
- Don't imply AWS endorsement, and don't use the icons as a logo for a non-AWS product.

## Workflow

1. **Get the facts.** Read the source before drawing; never invent a service.
   - Description from the person: list the services and flows they named, and ask only
     if a flow's direction is unknown.
   - CDK app: read the stage and stack files, or run the repo's synth and read
     `cdk.out/*.template.json` with `jq '[.Resources[].Type] | group_by(.) | map({t: .[0], n: length})'`.
   - CloudFormation template: the same `jq` query.
2. **Decide the story.** One diagram answers one question: the request path, the data
   flow, the deploy path, or the network layout. Write that question as the `<desc>`.
3. **Reduce.** Apply the density budget and the remove test below. Collapse plumbing
   (see "From CloudFormation to nodes").
4. **Find icons** in the local copy: `node aws-icons.mjs fetch` (a no-op when a copy
   exists), then `node aws-icons.mjs find <term>` for each service to get exact names.
5. **Lay out on paper first.** Assign every node a column and a row, then turn them into
   coordinates on the 4px grid. Write the source SVG with `<aws-icon>` placeholders.
6. **Embed and lint**: `node aws-icons.mjs embed diagram.src.svg diagram.svg`. Fix every
   problem it reports, including an edge that passes through an icon or a node's label.
7. **Look at it.** `node aws-icons.mjs png diagram.svg diagram.png`, open the PNG, and
   run the review checklist. Fix and repeat until it passes.
8. **Deliver** `diagram.svg` (and the PNG if a raster is wanted). Keep `diagram.src.svg`
   beside it when the diagram lives in a repo, so later edits stay small; the source
   holds no icon data. Say which icon release was used and list anything left out.
9. **draw.io, when asked** (or when the person will keep editing the diagram by hand):
   `node aws-icons.mjs drawio diagram.src.svg diagram.drawio`. It converts the source
   SVG, so run it after `embed` passes. The file opens in draw.io and diagrams.net with
   the same layout: each icon is an image shape holding the untouched official icon, each
   name and sublabel moves with its icon, and each edge is a connector bound to the icons
   at both ends. Like the SVG, it holds icon data, so it never goes in a repository.

The helper is `scripts/aws-icons.mjs` beside this file. If it is not there, write the
block under "Helper script" to a temporary file and run that. It needs Node 20+ and
`unzip`; `png` needs Playwright; `drawio` needs nothing else. The first `fetch` needs `aws.amazon.com` and
`d1.awsstatic.com`; if they are blocked, say so and ask for them to be allowed, or use
`AWS_ICONS_DIR` or `AWS_ICONS_ZIP`.

## Source format

Plain SVG, plus one placeholder element the helper replaces with an `<image>` holding
the untouched icon as a data URI:

```svg
<aws-icon name="Arch_AWS-Lambda_48" x="576" y="320" size="48"/>
```

Skeleton, in drawing order:

```svg
<svg xmlns="http://www.w3.org/2000/svg" role="img" viewBox="0 0 960 640" width="960" height="640"
     font-family="system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">
  <title>…</title>
  <desc>One or two sentences that tell the whole flow.</desc>
  <defs>
    <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
      <path d="M1 1 L7 4 L1 7" fill="none" stroke="#232F3E" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
    </marker>
    <style>
      .title { font-size: 20px; font-weight: 600; fill: #232F3E; }
      .eyebrow { font-size: 10px; letter-spacing: 0.08em; fill: #5F6B7A; }
      .name { font-size: 12px; font-weight: 600; fill: #232F3E; text-anchor: middle; }
      .sub, .elabel { font-size: 10px; fill: #5F6B7A; text-anchor: middle; }
      .group { font-size: 12px; fill: #232F3E; }
      .legend { font-size: 10px; fill: #5F6B7A; }
      .edge { fill: none; stroke: #232F3E; stroke-width: 1.2; marker-end: url(#arrow); }
      .async { stroke-dasharray: 5 4; }
    </style>
  </defs>
  <rect width="960" height="640" fill="#FFFFFF"/>
  <!-- 1 title  2 groups, outermost first  3 edges  4 edge labels on masks  5 nodes  6 legend -->
</svg>
```

A group is a rect, its icon flush in the top-left corner, and its label to the right:

```svg
<rect x="504" y="136" width="384" height="408" fill="none" stroke="#00A4A6" stroke-dasharray="3 3"/>
<aws-icon name="Region_32" x="504" y="136" size="32"/>
<text class="group" x="544" y="156">us-west-2</text>
```

A node is an icon, its name centred 20px under the icon, and an optional sublabel 14px
under that:

```svg
<aws-icon name="Arch_AWS-Lambda_48" x="576" y="320" size="48"/>
<text class="name" x="600" y="388">AWS Lambda</text>
<text class="sub" x="600" y="402">analytics collector</text>
```

An edge runs centre-line to centre-line, stopping 4px short of each icon, with 8px
rounded elbows:

```svg
<path class="edge" d="M424 216 H464 Q472 216 472 224 V336 Q472 344 480 344 H572"/>
```

## Layout rules

**Canvas and grid**

- Canvas 960×640 by default; 960×720 when three rows and two nested groups don't fit;
  1280×720 for a slide. 40px outer margin. Title block in the
  top 72px, legend strip in the bottom 56px.
- Every x, y, width and height of an icon, a group or an edge is a multiple of 4. Text
  baselines are exempt.
- Columns sit 144 to 184px apart, rows 128 to 144px apart. One spacing per diagram.
- One flow direction: left to right for request and data flow. Actors and anything not
  on AWS stay outside the AWS Cloud group, on the left.

**Icons and labels**

- Service icons at 48px (64px on a slide). Group icons at 32px. Resource icons
  (`Res_…`) at 48px, used only when the diagram is about one service's parts.
- Non-AWS actors use the general resource icons: `Res_Users_48_Light`,
  `Res_Client_48_Light`, `Res_Internet_48_Light`, `Res_Git-Repository_48_Light` (also
  for a CI source such as GitHub Actions). Never a coloured service tile for them.
- Name line: the official service name with its "AWS" or "Amazon" prefix, one line.
  S3 is "Amazon S3", IAM is "AWS IAM".
- Sublabel: what this instance does in this system, at most three words ("static site",
  "deploy role"). Never a logical ID or an ARN. A mechanism of a flow (OIDC, OAC, a
  path) belongs on that edge, not in a sublabel.
- Words come from the request or the code. Don't add qualifiers nobody gave ("browser",
  "synchronous", "control plane").
- System font stack only. Two weights, three sizes (20 title, 12 names, 10 the rest).

**Groups**

Border 1px, no fill, square corners, icon flush in the top-left corner. Nest with at
least 24px between a group border and anything inside it, and 40px of clear space under
the group icon before the first node.

| Group | Icon | Border | Style |
| --- | --- | --- | --- |
| AWS Cloud | `AWS-Cloud-logo_32` | `#232F3E` | solid |
| AWS account | `AWS-Account_32` | `#E7157B` | solid |
| Region | `Region_32` | `#00A4A6` | dashed `3 3` |
| Availability Zone | none, centred label | `#00A4A6` | dashed `6 4` |
| VPC | `Virtual-private-cloud-VPC_32` | `#8C4FFF` | solid |
| Public subnet | `Public-subnet_32` | `#7AA116` | solid |
| Private subnet | `Private-subnet_32` | `#00A4A6` | solid |
| Security group | none | `#DD344C` | solid |
| Auto Scaling group | `Auto-Scaling-group_32` | `#ED7100` | dashed `6 4` |
| Corporate data center | `Corporate-data-center_32` | `#7D8998` | solid |
| Generic group (a stack, a tier) | none | `#7D8998` | dashed `6 4` |

- Draw only the groups that carry meaning for the story. AWS Cloud always; Region when
  one is named or more than one is involved; VPC and subnets only when resources live in
  them. Global services (CloudFront, Route 53, IAM, WAF for CloudFront) sit inside AWS
  Cloud but outside any Region. AWS CloudFormation on a deploy path sits in the Region
  its stacks deploy to. Managed services with no VPC attachment stay out of the VPC box.
- Size each group to its contents plus the 24px padding: no empty column or row inside.
- At most three levels of nesting. Deeper than that is a second diagram.

**Edges**

- Orthogonal only: horizontal and vertical segments with 8px rounded elbows. A straight
  line only when both ends share an axis. No diagonals, no curves.
- Ink `#232F3E`, 1.2px, open arrowhead. Solid for synchronous request flow; dashed
  `5 4` for async, deploy or control-plane flow. Explain both in the legend when both
  appear, in the request's words ("request path", "deploy path"), with each sample
  drawn exactly as its edges are, arrowhead included.
- One arrowhead per edge. Two directions are two edges, or one edge named for the initiator.
- Edges are drawn before nodes and never pass behind a node or a label. Parallel edges
  stay 16px apart. Two edges leaving one icon leave from different points on its side.
- Avoid crossings; if one is unavoidable, move a node before accepting it.
- Label an edge when the request or the code names its mechanism or verb (`/api/*`,
  `OAC`, `OIDC`, `writes`). Short, at most 14 characters. A label sits 8px above a
  horizontal segment on a paper-coloured mask rect, never on a group border: on an edge
  that crosses a border, put it on the longer side. When more than five edges need words, switch to numbered
  step callouts: a 16px `#232F3E` circle with a white 10px numeral beside the edge, and
  the steps listed under the diagram or in the surrounding text.

**Colour**

- The icons and group borders are the only colour. Everything else is ink `#232F3E`,
  muted `#5F6B7A` and paper `#FFFFFF`. No tinted node boxes, no gradients, no shadows,
  no accent hue invented for emphasis. Emphasis comes from position: the main path is
  the top row, straight and unbroken.
- Dark output: paper `#161616`, ink `#E6E6E6`, muted `#9A9A9A`, and the `_Dark`
  variants of group and general icons (`AWS-Cloud-logo_32_Dark`, `Res_…_48_Dark`).
  Service icons are the same on both.
- House theme: when the diagram is for a site or deck with its own palette, read its
  stylesheet and take only paper, ink, muted and the font stack from it. Group border
  colours and icons never change.

## Density budget and remove test

- Target 6 to 9 service nodes, hard cap 12. At most 14 edges, 3 nesting levels, 2 line styles.
- Over the cap: split into an overview and one detail diagram per zone. Say so.
- Before drawing, try to remove each node and edge:
  - A node nobody would ask about is plumbing. Remove it.
  - Two nodes that always act together are one node with a sublabel.
  - An edge whose meaning the layout already shows (containment, adjacency) goes.
  - A label that repeats the icon's name goes.
- If a table or two sentences would answer the question, say so instead of drawing.

## From CloudFormation to nodes

Draw services, not resources. Collapse by default:

| In the template | In the diagram |
| --- | --- |
| `AWS::IAM::Role`, `Policy`, `ManagedPolicy` | Omit, unless the story is access (a deploy role, cross-account trust) |
| `AWS::Logs::LogGroup`, `AWS::CDK::Metadata`, `Custom::*`, bucket policies, `AWS::Lambda::Permission`, `Version`, `Alias` | Omit |
| `AWS::KMS::Key`, `AWS::SSM::Parameter`, `AWS::SecretsManager::Secret` | Omit, unless the story is secrets or encryption |
| Several Lambdas behind one API | One "AWS Lambda" node, sublabel "N handlers" |
| `AWS::ApiGatewayV2::*`, `AWS::ApiGateway::*` | One "Amazon API Gateway" node |
| `AWS::CloudFront::Distribution` + OAC + functions | One "Amazon CloudFront" node |
| `AWS::Cognito::UserPool` + clients + domain | One "Amazon Cognito" node |
| `AWS::DynamoDB::Table` / `GlobalTable`, each | One node per table that the story distinguishes, else one |
| `AWS::S3::Bucket`, each | One node per role (site, uploads, logs); omit log and asset buckets |
| `AWS::CertificateManager::Certificate`, `AWS::Route53::RecordSet` | One node each only for a DNS or TLS story |
| `AWS::WAFv2::WebACL` | "AWS WAF", in front of what it protects |
| A CDK pipeline (GitHub Actions or CodePipeline) | A separate deploy-path row: source, role, AWS CloudFormation |

Edges come from the code, not from guesswork: event source mappings, integrations,
origins, environment variables that carry a table or bucket name, and grants
(`grantReadWriteData`, `grantInvoke`). Direction follows who initiates the call.

Icon names follow the package: `Arch_<Service-Name>_48` for services (for example
`Arch_Amazon-Simple-Storage-Service_48`, `Arch_AWS-Identity-and-Access-Management_48`,
`Arch_Amazon-API-Gateway_48`). Always confirm with `find`; names change between releases.

## With Lede

Lede (`.lede`, compiled by `lede build`) draws flow diagrams itself and knows nothing about
AWS. This skill's pack file, `aws.pack.json` beside this file, teaches it the AWS names:
which icon a kind such as `aws-lambda` means and how each AWS boundary is drawn. If the
file is not there, write the block under "Pack file" to `aws.pack.json`.

- **Choosing:** use Lede lines when the diagram sits on a Lede page and automatic layout
  is good enough. Draw the SVG by hand with this skill when it goes in a README, a deck
  or a doc, or when the layout must be exact.
- **If `lede build --help` lists `--pack`:** write the diagram as Lede lines, following
  `reference/lede.md` (the node kinds, the group kinds, an example), and build with the
  pack and the local icons:
  `lede build page.lede --pack aws.pack.json --icons "$(node aws-icons.mjs fetch)"`.
  Run `lede check` with the same two options and fix every `diagram-icon` warning.
  The density budget, naming, edge-label and collapse rules above still apply; Lede does
  the layout and draws no legend, so the prose says what solid and dashed mean. Look at
  it with `node aws-icons.mjs png page.html page.png`. The grid, `<desc>`, `embed` and
  legend lines of the review checklist are for the hand-drawn SVG only.
- **Otherwise:** draw the SVG with this skill and place it with an `image` line. The Lede
  CLI inlines a local file as a data URI, so the page stays one file:
  `image diagram.svg "Alt text that tells the flow" caption="…"`.
- A compiled page holds the icons it uses, which is the permitted use. The `.lede`
  source, the pack and the repository hold none.

## Review checklist

Look at the rendered PNG, not the source, and check each line:

- The `<desc>` sentence can be read off the picture, left to right.
- Every service in the picture exists in the source material; nothing invented.
- Node and edge counts are inside the budget; the remove test was applied.
- Nothing overlaps: no label on a border, no edge behind a label or an icon, no label
  clipped by the canvas. Longest labels checked first.
- Rows and columns line up; spacing is even; the main path is straight.
- Every edge has one arrowhead that touches neither icon; line styles match the legend;
  the legend lists only styles that appear.
- Group icons sit flush in their corners; global services are outside the Region.
- Icons are unmodified, at 48 or 64, with official names underneath.
- `embed` passed: `role="img"`, `<title>`, `<desc>`, grid, no transforms, no filters.
- No account IDs, ARNs, client names or secrets in any label, unless the person asked.

## Don't

- Don't use Mermaid, Graphviz or any auto-layout for the final picture.
- Don't draw boxes around single icons, add drop shadows, or tint the canvas.
- Don't mix icon sizes among service nodes, or mix service and resource icons for the same thing.
- Don't commit the icon package, and don't fetch icons from third-party mirrors.
- Don't label a node with a logical ID, or draw one node per CloudFormation resource.

## Pack file

`aws.pack.json`, for `lede build --pack`:

```json
{
  "lede-pack": 1,
  "name": "aws",
  "prefix": "aws-",
  "icons": [
    { "prefix": "Arch_", "suffix": "_48", "strip": ["Amazon-", "AWS-"] },
    { "prefix": "Res_", "suffix": "_48_Light" }
  ],
  "aliases": {
    "s3": "simple-storage-service",
    "iam": "identity-and-access-management",
    "sqs": "simple-queue-service",
    "sns": "simple-notification-service",
    "ses": "simple-email-service",
    "kms": "key-management-service",
    "acm": "certificate-manager",
    "cfn": "cloudformation",
    "ssm": "systems-manager",
    "ecs": "elastic-container-service",
    "eks": "elastic-kubernetes-service",
    "ecr": "elastic-container-registry",
    "elb": "elastic-load-balancing",
    "apigw": "api-gateway",
    "r53": "route-53"
  },
  "groups": {
    "aws-cloud": { "stroke": "fg", "dash": "none", "icon": "AWS-Cloud-logo_32" },
    "aws-account": { "stroke": "#E7157B", "dash": "none", "icon": "AWS-Account_32" },
    "aws-region": { "stroke": "#00A4A6", "dash": "3 3", "icon": "Region_32" },
    "aws-az": { "stroke": "#00A4A6", "dash": "6 4" },
    "aws-vpc": { "stroke": "#8C4FFF", "dash": "none", "icon": "Virtual-private-cloud-VPC_32" },
    "aws-public-subnet": { "stroke": "#7AA116", "dash": "none", "icon": "Public-subnet_32" },
    "aws-private-subnet": { "stroke": "#00A4A6", "dash": "none", "icon": "Private-subnet_32" },
    "aws-security-group": { "stroke": "#DD344C", "dash": "none" },
    "aws-auto-scaling-group": { "stroke": "#ED7100", "dash": "6 4", "icon": "Auto-Scaling-group_32" },
    "aws-data-center": { "stroke": "#7D8998", "dash": "none", "icon": "Corporate-data-center_32" }
  }
}
```

## Helper script

`scripts/aws-icons.mjs`:

```js
#!/usr/bin/env node
// aws-icons.mjs: fetch, search and embed the official AWS Architecture Icons.
// Usage: fetch [--update] | find <term>... | embed <in.svg> <out.svg> | png <in.svg|page.html> <out.png> | drawio <in.src.svg> <out.drawio>
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PAGE = 'https://aws.amazon.com/architecture/icons/';
const CACHE = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'aws-architecture-icons');
const CURRENT = path.join(CACHE, 'current');
const die = (msg) => { console.error(msg); process.exit(1); };

// The local copy: AWS_ICONS_DIR (an unzipped package anywhere on this machine) or the one `fetch` cached.
function iconsDir() {
  if (process.env.AWS_ICONS_DIR) return process.env.AWS_ICONS_DIR;
  if (!fs.existsSync(CURRENT)) return null;
  return path.join(CACHE, fs.readFileSync(CURRENT, 'utf8').trim());
}

// Downloads once. Later runs use the local copy and touch no network; `fetch --update` looks for a newer release.
async function fetchIcons(update) {
  const have = iconsDir();
  if (have && !update) return have;
  let zip = process.env.AWS_ICONS_ZIP; // a package the person downloaded by hand
  let release = zip?.match(/_(\d{8})/)?.[1] || 'local';
  if (!zip) {
    const res = await fetch(PAGE, { headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!res.ok) die(`GET ${PAGE} returned ${res.status}. Allow aws.amazon.com and d1.awsstatic.com, or set AWS_ICONS_ZIP.`);
    const url = (await res.text()).match(/https:\/\/[^"'\s\\]*Icon-package_(\d{8})[^"'\s\\]*\.zip/);
    if (!url) die('No Icon-package zip link on the icons page; download it by hand and set AWS_ICONS_ZIP.');
    release = url[1];
    if (!fs.existsSync(path.join(CACHE, release))) {
      const z = await fetch(url[0]);
      if (!z.ok) die(`GET ${url[0]} returned ${z.status}`);
      fs.mkdirSync(CACHE, { recursive: true });
      zip = path.join(CACHE, `${release}.zip`);
      fs.writeFileSync(zip, Buffer.from(await z.arrayBuffer()));
    }
  }
  const dir = path.join(CACHE, release);
  if (zip) {
    fs.mkdirSync(dir, { recursive: true });
    execFileSync('unzip', ['-q', '-o', zip, '*.svg', '-x', '__MACOSX/*', '-d', dir]);
  }
  fs.writeFileSync(CURRENT, release);
  return dir;
}

function load() {
  const dir = iconsDir();
  if (!dir || !fs.existsSync(dir)) die('No local icons. Run `node aws-icons.mjs fetch`, or set AWS_ICONS_DIR to an unzipped package.');
  const index = {};
  for (const f of fs.readdirSync(dir, { recursive: true })) {
    if (!f.endsWith('.svg') || f.includes('__MACOSX')) continue;
    const key = path.basename(f, '.svg');
    // Service and category icons ship at 16/32/48/64: keep 48. Everything else has one size.
    if (/^Arch[_-]/.test(key) && !/_48$/.test(key)) continue;
    index[key] = f;
  }
  return { dir, index };
}

// The points of an orthogonal path, M/L/H/V/Q absolute or relative: each Q's control point is the corner it rounds.
function pathPoints(d) {
  const pts = [];
  let x = 0, y = 0;
  for (const [, op, args] of (d || '').matchAll(/([MLHVQmlhvq])([^MLHVQmlhvq]*)/g)) {
    const v = args.trim().split(/[\s,]+/).filter(Boolean).map(Number), rel = op === op.toLowerCase();
    const o = op.toUpperCase();
    if (o === 'M' || o === 'L') { x = rel ? x + v[0] : v[0]; y = rel ? y + v[1] : v[1]; pts.push([x, y]); }
    else if (o === 'H') { x = rel ? x + v[0] : v[0]; pts.push([x, y]); }
    else if (o === 'V') { y = rel ? y + v[0] : v[0]; pts.push([x, y]); }
    else if (o === 'Q') { pts.push([rel ? x + v[0] : v[0], rel ? y + v[1] : v[1]]); x = rel ? x + v[2] : v[2]; y = rel ? y + v[3] : v[3]; }
  }
  return pts;
}

// Edges that pass through an icon they don't start or end at, or through a node's name or sublabel.
// Text width is estimated (0.6em a character), so a near miss within 2px is let through.
function crossings(src) {
  const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
  const boxes = [];
  for (const [tag] of src.matchAll(/<aws-icon\b[^>]*\/>/g)) {
    const [x, y, s] = ['x', 'y', 'size'].map((a) => Number(attr(tag, a)));
    boxes.push({ what: attr(tag, 'name'), icon: true, x0: x, y0: y, x1: x + s, y1: y + s });
  }
  for (const [, tag, text] of src.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)) {
    const cls = attr(tag, 'class') || '';
    if (!/\b(name|sub)\b/.test(cls)) continue;
    const size = /\bname\b/.test(cls) ? 12 : 10, w = text.trim().length * size * 0.6, x = Number(attr(tag, 'x')), y = Number(attr(tag, 'y'));
    boxes.push({ what: `"${text.trim()}"`, x0: x - w / 2 + 2, y0: y - size * 0.8 + 2, x1: x + w / 2 - 2, y1: y + size * 0.2 - 2 });
  }
  const problems = [];
  for (const [tag] of src.matchAll(/<path\b[^>]*\bclass="[^"]*\bedge\b[^"]*"[^>]*\/>/g)) {
    const pts = pathPoints(attr(tag, 'd'));
    if (pts.length < 2) continue;
    const near = (b, [px, py]) => b.icon && px >= b.x0 - 12 && px <= b.x1 + 12 && py >= b.y0 - 12 && py <= b.y1 + 12;
    for (const b of boxes) {
      for (const [px, py] of [pts[0], pts.at(-1)])
        if (b.icon && px > b.x0 && px < b.x1 && py > b.y0 && py < b.y1) problems.push(`edge "${attr(tag, 'd')}" ends inside ${b.what}; stop 4px short of it`);
      if (near(b, pts[0]) || near(b, pts.at(-1))) continue;
      const hit = pts.slice(1).some(([bx, by], k) => {
        const [ax, ay] = pts[k];
        return Math.max(ax, bx) > b.x0 && Math.min(ax, bx) < b.x1 && Math.max(ay, by) > b.y0 && Math.min(ay, by) < b.y1;
      });
      if (hit) problems.push(`edge "${attr(tag, 'd')}" passes through ${b.what}`);
    }
  }
  return problems;
}

const search = (index, terms) =>
  Object.keys(index).filter((k) => terms.every((t) => k.toLowerCase().includes(t.toLowerCase()))).sort();

function embed(input, output) {
  const { dir, index } = load();
  const problems = [];
  let count = 0;
  const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
  const svg = fs.readFileSync(input, 'utf8').replace(/<aws-icon\b[^>]*\/>/g, (tag) => {
    const name = attr(tag, 'name');
    const [x, y, size] = ['x', 'y', 'size'].map((a) => Number(attr(tag, a)));
    if (!index[name]) {
      const hint = search(index, (name || '').replace(/^(Arch|Res)_|_48.*$/g, '').split(/[-_]/).slice(-1));
      problems.push(`unknown icon "${name}". Close: ${hint.slice(0, 6).join(', ') || 'none; use find'}`);
      return tag;
    }
    if (![x, y, size].every(Number.isFinite)) problems.push(`${name}: x, y and size are required`);
    if (x % 4 || y % 4) problems.push(`${name}: x=${x} y=${y} is off the 4px grid`);
    if (name.startsWith('Arch_') && size < 40) problems.push(`${name}: service icons render at 48 or 64`);
    count++;
    const data = fs.readFileSync(path.join(dir, index[name])).toString('base64');
    return `<image x="${x}" y="${y}" width="${size}" height="${size}" href="data:image/svg+xml;base64,${data}"/>`;
  });
  if (!/<svg[^>]*role="img"/.test(svg) || !/<title>/.test(svg) || !/<desc>/.test(svg))
    problems.push('root <svg> needs role="img", a <title> and a <desc>');
  if (/<image[^>]*transform=/.test(svg)) problems.push('icons must not carry a transform (no rotate, flip or skew)');
  if (/filter=|<filter|drop-shadow/.test(svg)) problems.push('no shadows or filters');
  problems.push(...crossings(fs.readFileSync(input, 'utf8')));
  if (problems.length) die(`embed failed:\n- ${problems.join('\n- ')}`);
  fs.writeFileSync(output, svg);
  console.log(`${output}: ${count} icons embedded, ${(svg.length / 1024).toFixed(1)} KB`);
}

async function png(input, output) {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
  catch { die('playwright is not installed; open the SVG in a browser instead'); }
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  if (input.endsWith('.html')) { // a built page, such as a Lede page: the whole page
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.goto(`file://${path.resolve(input)}`);
    await page.screenshot({ path: output, fullPage: true });
  } else {
    await page.setContent(`<body style="margin:0">${fs.readFileSync(input, 'utf8')}</body>`);
    await page.locator('svg').first().screenshot({ path: output });
  }
  await browser.close();
  console.log(output);
}

// The source SVG as a draw.io file: icons become image shapes holding the same untouched icon, each node's name and
// sublabel ride on its icon, edges are connectors bound to the icons at both ends, and everything else keeps its place.
function drawio(input, output) {
  const { dir, index } = load();
  const src = fs.readFileSync(input, 'utf8');
  const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const unesc = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const classes = {};
  for (const [, sel, body] of (src.match(/<style>([\s\S]*?)<\/style>/)?.[1] || '').matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const decl = Object.fromEntries(body.split(';').map((d) => d.split(':').map((x) => x.trim())).filter((d) => d[1]));
    for (const c of sel.split(',')) Object.assign((classes[c.trim().replace(/^\./, '')] ??= {}), decl);
  }
  // Inline attributes win over classes, as in SVG.
  const look = (a) => {
    const css = Object.assign({}, ...(a.class || '').split(/\s+/).map((c) => classes[c] || {}));
    for (const k of ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'font-size', 'font-weight', 'text-anchor', 'marker-end', 'marker-start'])
      if (a[k] !== undefined) css[k] = a[k];
    return css;
  };
  const [, , W, H] = (attrs(src.match(/<svg\b[^>]*>/)[0]).viewBox || '0 0 960 640').split(/\s+/).map(Number);
  const items = [];
  const re = /<(aws-icon|rect|circle|text|path|line)\b([^>]*?)(\/>|>([\s\S]*?)<\/\1>)/g;
  const body = src.replace(/<defs>[\s\S]*?<\/defs>/, '');
  for (const m of body.matchAll(re)) items.push({ tag: m[1], a: attrs(m[2]), text: m[4] === undefined ? '' : unesc(m[4]).trim() });

  const icons = items.filter((i) => i.tag === 'aws-icon').map((i) => Object.assign(i, { x: +i.a.x, y: +i.a.y, s: +i.a.size }));
  const problems = icons.filter((i) => !index[i.a.name]).map((i) => `unknown icon "${i.a.name}"`);
  if (problems.length) die(`drawio failed:\n- ${problems.join('\n- ')}`);
  // A centred text whose baseline is within 40px under an icon, on its axis, is that node's label.
  for (const t of items.filter((i) => i.tag === 'text')) {
    const tx = +t.a.x, ty = +t.a.y;
    const owner = icons.find((i) => look(t.a)['text-anchor'] === 'middle' && Math.abs(i.x + i.s / 2 - tx) <= 2 && ty > i.y + i.s && ty <= i.y + i.s + 40);
    if (owner) { (owner.labels ??= []).push(t); t.owned = true; }
  }
  const hit = (x, y) => icons.find((i) => x >= i.x - 12 && x <= i.x + i.s + 12 && y >= i.y - 12 && y <= i.y + i.s + 12);
  const ids = new Map(icons.map((i, n) => [i, `icon-${n + 1}`]));
  const font = 'fontFamily=Helvetica;';
  const cells = [];
  const num = (v, d) => (v === undefined || v === 'none' ? d : parseFloat(v));
  const dash = (c) => (c['stroke-dasharray'] && c['stroke-dasharray'] !== 'none' ? `dashed=1;dashPattern=${c['stroke-dasharray'].replace(/,/g, ' ')};` : '');
  const geo = (x, y, w, h) => `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/>`;
  let n = 0;
  for (const it of items) {
    const c = look(it.a);
    if (it.tag === 'aws-icon') {
      const data = fs.readFileSync(path.join(dir, index[it.a.name])).toString('base64');
      const label = (it.labels || []).map((t) => {
        const l = look(t.a);
        return `<div style="font-size:${num(l['font-size'], 12)}px;font-weight:${l['font-weight'] || 400};color:${l.fill || '#232F3E'}">${esc(t.text)}</div>`;
      }).join('');
      cells.push(`<mxCell id="${ids.get(it)}" value="${esc(label)}" style="shape=image;image=data:image/svg+xml,${data};aspect=fixed;imageAspect=1;html=1;verticalLabelPosition=bottom;verticalAlign=top;labelPosition=center;align=center;spacingTop=2;whiteSpace=nowrap;${font}" vertex="1" parent="1">${geo(it.x, it.y, it.s, it.s)}</mxCell>`);
    } else if (it.tag === 'rect') {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => num(it.a[k], 0));
      const stroke = c.stroke && c.stroke !== 'none' ? c.stroke : null;
      if (!stroke && ((w >= W && h >= H) || /^#?f{3,6}$/i.test(c.fill || ''))) continue; // the paper and the masks under edge labels
      cells.push(`<mxCell id="shape-${++n}" value="" style="rounded=0;fillColor=${c.fill && c.fill !== 'none' ? c.fill : 'none'};strokeColor=${stroke || 'none'};strokeWidth=${num(c['stroke-width'], 1)};${dash(c)}html=1;" vertex="1" parent="1">${geo(x, y, w, h)}</mxCell>`);
    } else if (it.tag === 'circle') {
      const [cx, cy, r] = ['cx', 'cy', 'r'].map((k) => num(it.a[k], 0));
      cells.push(`<mxCell id="shape-${++n}" value="" style="ellipse;fillColor=${c.fill || '#000000'};strokeColor=${c.stroke || 'none'};html=1;" vertex="1" parent="1">${geo(cx - r, cy - r, 2 * r, 2 * r)}</mxCell>`);
    } else if (it.tag === 'text' && !it.owned) {
      const size = num(c['font-size'], 12), anchor = c['text-anchor'] || 'start';
      const w = Math.ceil(it.text.length * size * 0.62) + 4, h = Math.ceil(size * 1.4);
      const x = +it.a.x - (anchor === 'middle' ? w / 2 : anchor === 'end' ? w : 0), y = +it.a.y - size * 1.05;
      const align = { start: 'left', middle: 'center', end: 'right' }[anchor];
      cells.push(`<mxCell id="text-${++n}" value="${esc(it.text)}" style="text;html=1;align=${align};verticalAlign=middle;spacing=0;whiteSpace=nowrap;fontSize=${size};fontStyle=${num(c['font-weight'], 400) >= 600 ? 1 : 0};fontColor=${c.fill || '#232F3E'};${font}" vertex="1" parent="1">${geo(Math.round(x), Math.round(y), w, h)}</mxCell>`);
    } else if (it.tag === 'path' || it.tag === 'line') {
      const pts = it.tag === 'line' ? [[+it.a.x1, +it.a.y1], [+it.a.x2, +it.a.y2]] : pathPoints(it.a.d);
      if (pts.length < 2) continue;
      const [first, last] = [pts[0], pts.at(-1)];
      // Keep only the points where the line turns.
      const corners = pts.slice(1, -1).filter(([px, py], k) => {
        const [[ax, ay], [bx, by]] = [pts[k], pts[k + 2]];
        return (px - ax) * (by - py) !== (py - ay) * (bx - px);
      });
      const from = hit(...first), to = hit(...last);
      const end = (i, [px, py], side) => i ? `${side}X=${Math.min(1, Math.max(0, (px - i.x) / i.s)).toFixed(3)};${side}Y=${Math.min(1, Math.max(0, (py - i.y) / i.s)).toFixed(3)};${side}Perimeter=0;` : '';
      const arrow = (m) => (m && m !== 'none' ? 'open' : 'none');
      const style = `edgeStyle=orthogonalEdgeStyle;rounded=1;arcSize=16;html=1;endArrow=${arrow(c['marker-end'])};startArrow=${arrow(c['marker-start'])};endSize=6;startSize=6;strokeColor=${c.stroke || '#232F3E'};strokeWidth=${num(c['stroke-width'], 1)};${dash(c)}${end(from, first, 'exit')}${end(to, last, 'entry')}`;
      const pointsXml = corners.map(([px, py]) => `<mxPoint x="${px}" y="${py}"/>`).join('');
      cells.push(`<mxCell id="edge-${++n}" value="" style="${style}" edge="1" parent="1"${from ? ` source="${ids.get(from)}"` : ''}${to ? ` target="${ids.get(to)}"` : ''}><mxGeometry relative="1" as="geometry">` +
        `${from ? '' : `<mxPoint x="${first[0]}" y="${first[1]}" as="sourcePoint"/>`}${to ? '' : `<mxPoint x="${last[0]}" y="${last[1]}" as="targetPoint"/>`}` +
        `${pointsXml ? `<Array as="points">${pointsXml}</Array>` : ''}</mxGeometry></mxCell>`);
    }
  }
  const title = esc(unesc(src.match(/<title>([\s\S]*?)<\/title>/)?.[1] || 'Diagram'));
  const xml = `<mxfile host="aws-icons.mjs">\n  <diagram name="${title}" id="diagram-1">\n    <mxGraphModel dx="${W}" dy="${H}" grid="0" gridSize="4" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="${W}" pageHeight="${H}" math="0" shadow="0">\n      <root>\n        <mxCell id="0"/>\n        <mxCell id="1" parent="0"/>\n` +
    cells.map((c) => `        ${c}\n`).join('') + '      </root>\n    </mxGraphModel>\n  </diagram>\n</mxfile>\n';
  fs.writeFileSync(output, xml);
  const bound = cells.filter((c) => / source="icon-\d+" target="icon-\d+"/.test(c)).length;
  console.log(`${output}: ${icons.length} icons, ${bound} connectors between icons, ${(xml.length / 1024).toFixed(1)} KB`);
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'fetch') console.log(await fetchIcons(args.includes('--update')));
else if (cmd === 'find') console.log(search(load().index, args).join('\n') || 'no match');
else if (cmd === 'embed' && args.length === 2) embed(...args);
else if (cmd === 'png' && args.length === 2) await png(...args);
else if (cmd === 'drawio' && args.length === 2) drawio(...args);
else die('usage: aws-icons.mjs fetch [--update] | find <term>... | embed <in.svg> <out.svg> | png <in.svg|page.html> <out.png> | drawio <in.src.svg> <out.drawio>');
```
