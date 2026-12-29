# AWS Architecture Diagrams: an agent skill for Claude Code

[![CI](https://github.com/Andrew-Chemis/aws-architecture-diagrams/actions/workflows/ci.yml/badge.svg)](https://github.com/Andrew-Chemis/aws-architecture-diagrams/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Andrew-Chemis/aws-architecture-diagrams)](https://github.com/Andrew-Chemis/aws-architecture-diagrams/releases/latest)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![Sponsor](https://img.shields.io/badge/sponsor-AndrewChemis-ea4aaa?logo=githubsponsors)](https://github.com/sponsors/AndrewChemis)

Draw clear AWS architecture diagrams with the official AWS Architecture Icons, from a plain description, a CDK app
or a CloudFormation template. Works as a Claude Code plugin, a Claude.ai skill, or a pack for Lede, and exports to
SVG, PNG and editable draw.io.

![An AWS architecture diagram drawn by the skill. Visitors pass AWS WAF and Amazon CloudFront to Amazon S3; CloudFront sends /api/* to AWS Lambda, which writes to Amazon DynamoDB. Below, GitHub Actions signs in through OIDC to a deploy role in AWS IAM, and AWS CloudFormation deploys the stacks. A legend marks solid lines as requests and dashed lines as deploys.](https://andrewchemis.dev/blog/img/aws-architecture-diagram-skill/alternative-skill.png)

_Drawn by the skill from a short request for a website's request and deploy paths. A diagram source like it is in
[`examples/website.src.svg`](examples/website.src.svg); built pictures stay outside the repository because they hold
AWS icons._

## Quick start

In Claude Code:

```text
/plugin marketplace add Andrew-Chemis/aws-architecture-diagrams
/plugin install aws-architecture-diagrams@aws-architecture-diagrams
```

Then ask for a diagram in plain words:

```text
Draw the request path of the CDK app in this repository.
```

The skill lists what the synthesized CloudFormation templates deploy, writes a short layout file, and a script turns that
into a self-contained SVG: it places everything, routes and labels the lines, and checks the result. The skill looks at a
rendered PNG before it finishes. The first run downloads AWS's icon package once (about 14 MB) into
`~/.cache/aws-architecture-icons/`; later runs are offline. It needs Node 22 or later and `unzip`. The PNG is drawn by the Chrome, Chromium or Edge
already on the machine; without one you still get the SVG.

In Claude.ai: download `aws-architecture-diagram-skill.zip` from the
[latest release](https://github.com/Andrew-Chemis/aws-architecture-diagrams/releases/latest) and upload it as a skill in
Settings. The icon download needs network access to `aws.amazon.com` and `d1.awsstatic.com`.

Other prompts that work:

- "Draw an AWS architecture diagram for a serverless API: API Gateway, Lambda and DynamoDB behind Cognito."
- "Diagram the network of `cdk.out/MyStack.template.json`: VPC, subnets and what sits in each."
- "Draw the network account and the three workload accounts that share its Transit Gateway."
- "Make a dark version of that diagram."
- "Export that diagram to draw.io so I can edit it by hand."

A system too big for one picture becomes an overview and a detail diagram for each part.

## What is in the repository

Three things live here:

| Path | What it is |
| --- | --- |
| `skills/aws-architecture-diagram/SKILL.md` | The skill: how to turn a description, a CDK app or a CloudFormation template into a readable diagram. Claude writes a short layout file; the script draws it. |
| `skills/aws-architecture-diagram/scripts/draw.mjs` | Places a layout file on a grid, routes and labels its lines (`route.mjs`), checks the result and writes SVG, PNG and draw.io. |
| `skills/aws-architecture-diagram/scripts/journey.mjs` | Draws the other kind of layout file: numbered steps, what a step calls under it, and a table of the rest (`reference/journey.md`). |
| `skills/aws-architecture-diagram/scripts/vpc.mjs` | Draws a VPC with two Availability Zones from a list of its tiers, and with `--traffic` the way requests take under it (`reference/vpc.md`). |
| `skills/aws-architecture-diagram/scripts/traffic.mjs` | The row of icons under a map that shows the way a request takes: `way` lines in a map, `--traffic` for a VPC with tiers. |
| `skills/aws-architecture-diagram/scripts/aws-icons.mjs` | The helper: downloads the icon package from AWS once, finds icons by name, lints a diagram source, embeds the icons in an SVG (light or dark), renders a PNG and converts a diagram to an editable draw.io file. |
| `skills/aws-architecture-diagram/scripts/layout.mjs` | The layout rules the lint applies (overlaps, edges through icons, groups that don't nest), on plain shapes with no SVG in them. |
| `skills/aws-architecture-diagram/scripts/inventory.mjs` | Lists what a CloudFormation or SAM template (JSON or YAML) or a `cdk.out` folder deploys: services, subnets by Availability Zone, security group members, the connections it declares, and what it left out. |
| `skills/aws-architecture-diagram/scripts/compare.mjs` | Checks a diagram source against its templates and fails when they disagree, or lists what changed between two versions of a source. |
| `skills/aws-architecture-diagram/reference/` | Read only when needed: `svg.md` for editing a source by hand and comparing it with its templates, `lede.md` for Lede pages. |
| `examples/` | Diagram sources that hold no icon data: a small website, a VPC across two Availability Zones, a hub-and-spoke network across accounts, an event-driven flow with numbered steps and its template, the same system as an overview and a detail, and two Lede pages. |
| `skills/aws-architecture-diagram/aws.pack.json` | The Lede pack: teaches [Lede](https://github.com/lede-lang/lede) the `aws-` node kinds and the AWS group kinds. |

This repository holds no icon. AWS allows the icons in architecture diagrams and gives no licence to redistribute
the set, so each machine downloads its own copy from AWS and nothing here, in a release or in a test fixture, may
contain one.

## Use it

**As a Claude Code plugin.** The repository is a plugin (`.claude-plugin/plugin.json`) with the one skill, and a
one-plugin marketplace (`.claude-plugin/marketplace.json`), so the two commands in Quick start install it. Another
plugin or marketplace should point at this repository and not copy the skill.

**As a Claude.ai skill.** Each release carries `aws-architecture-diagram-skill.zip`, the skill folder as Claude.ai
uploads it; upload the new zip to update. If your workspace blocks `aws.amazon.com` and `d1.awsstatic.com`, download
the icon package from [AWS](https://aws.amazon.com/architecture/icons/) and attach the zip to the chat.

**With Lede.** Lede knows nothing about AWS. Give it the pack and your local icons:

```sh
ICONS="$(node skills/aws-architecture-diagram/scripts/aws-icons.mjs fetch)"   # downloads once, then prints the folder
lede build page.lede --pack skills/aws-architecture-diagram/aws.pack.json --icons "$ICONS"
```

```
diagram site dir=LR
site: cdn "Amazon CloudFront" aws-cloudfront
site: web "Amazon S3" aws-s3 "static site"
site: cdn -> web
site: group region "us-west-2" kind=aws-region web
```

`--pack` needs a Lede release that lists it in `lede build --help`. Each release here also carries `aws.pack.json`
by itself. `skills/aws-architecture-diagram/reference/lede.md` lists the kinds.

## What runs, and what Claude reads

The scripts run on your machine. They read the files you name, download the icons from AWS, and send nothing anywhere.
Claude reads what the inventory prints: names, types, connections and a few settings such as ports and schedules, never
the values of environment variables. For Terraform and plain code there is no inventory, so Claude reads the files
themselves and nothing checks that list for it. A layout file that holds an account ID, an ARN or something shaped like a key is refused before
anything is written; an account ID you want shown needs `--allow-ids`.

## Update and remove

- Claude Code: `claude plugin marketplace update aws-architecture-diagrams`, then `claude plugin update aws-architecture-diagrams@aws-architecture-diagrams`.
  `claude plugin uninstall aws-architecture-diagrams@aws-architecture-diagrams` removes it.
- Claude.ai: upload the new zip, or delete the skill in Settings.
- Icons: `aws-icons.mjs fetch --update` gets a newer package; delete `~/.cache/aws-architecture-icons/` to remove them.

Your version is the tag on the [releases page](https://github.com/Andrew-Chemis/aws-architecture-diagrams/releases). Diagrams you
have made keep working: an SVG holds everything it shows.

## Compared with AWS's own tools

AWS Labs publishes a skill with the same name, `aws-architecture-diagram`, in
[`awslabs/agent-plugins`](https://github.com/awslabs/agent-plugins). It writes draw.io XML with draw.io's built-in AWS
shapes. This one draws the official icon files in a plain SVG and lints the result. The AWS Labs skill needs no download, opens
straight in draw.io and adds a legend panel that explains each numbered step.

Against Claude with no skill, on eleven public repositories it had never seen, this one was quicker each time and cheaper on nine. Both
blind reviewers put its picture first on four of them, three of those in the last two rounds. [`eval/RESULTS.md`](eval/RESULTS.md) has every number.

The [Agent Toolkit for AWS](https://github.com/aws/agent-toolkit-for-aws), which AWS calls the successor to the AWS Labs
plugins, had no skill for drawing architecture diagrams on that date.
[Two Agent Skills for AWS Architecture Diagrams](https://andrewchemis.dev/blog/aws-architecture-diagram-skill.html)
has the full comparison. This is an independent project, not endorsed by AWS.

## The icons on your machine

`aws-icons.mjs fetch` reads the package link from https://aws.amazon.com/architecture/icons/ and unzips it to
`~/.cache/aws-architecture-icons/<release>/`. Later runs use that copy and touch no network. `AWS_ICONS_DIR` names
a copy elsewhere, `AWS_ICONS_ZIP` a zip you downloaded by hand, and `fetch --update` looks for a newer release.

The linter, the inventory and the comparison also work on their own, with no icons and no agent. In CI, the last one
fails the build when the diagram no longer matches what you deploy:

```sh
node skills/aws-architecture-diagram/scripts/aws-icons.mjs check docs/architecture.src.svg
node skills/aws-architecture-diagram/scripts/inventory.mjs cdk.out
node skills/aws-architecture-diagram/scripts/compare.mjs docs/architecture.src.svg cdk.out
```

`compare.mjs` ties an icon to the resource it is named after: "Create order" is `CreateOrderFunction`. Where the picture uses
another name, add `from:OrdersTable` to that line of the layout file (`from="Orders, OrdersReplica"` in a source written by hand), using the
names the inventory prints. The icon must be the resource's own service. What a diagram leaves out on purpose is named in a `note` that starts
with "Not drawn:", or in a comment: `# left out: AuditLog, Worker -> Metrics`
in a layout file, `<!-- left out: … -->` in a source. In a drawing of numbered steps it checks the services and not the connections.

## Develop

```sh
npm test          # node --test: the pack, the lint, the draw.io export, the inventory, the comparison, the examples
node scripts/names.mjs   # every icon name used here still exists in AWS's package; needs the local icons
```

`eval/` holds three requests with their expected services and connections, and a script that scores a drawn source
against them. `.github/workflows/icons.yml` runs the name check every week, since AWS renames icons between releases.

No dependencies, apart from the release tooling locked in `.github/release/`. Commits are Conventional Commits. Every push to `main` that changes something releases the next
patch version with semantic-release (`.github/workflows/release.yml`); a `chore(minor):` commit asks for a minor. The
release writes its notes to [CHANGELOG.md](CHANGELOG.md) and to the GitHub release.

## Contributing and support

- Questions and ideas: [Discussions](https://github.com/Andrew-Chemis/aws-architecture-diagrams/discussions).
- Bugs and requests: [issues](https://github.com/Andrew-Chemis/aws-architecture-diagrams/issues/new/choose). See [CONTRIBUTING.md](CONTRIBUTING.md) for the rules
  the repository keeps.
- Security problems: report privately, as [SECURITY.md](SECURITY.md) explains.
- If this saves you time, you can [sponsor the work on GitHub](https://github.com/sponsors/AndrewChemis).

## Licence

The skill, the helper, the pack and the examples are under the [Apache License 2.0](LICENSE), the same licence as
Lede. The AWS Architecture Icons are not part of this repository and are not covered by it: they stay under AWS's
own terms, which is why each machine downloads them from AWS.
