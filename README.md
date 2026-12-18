# aws-architecture-diagrams

[![CI](https://github.com/Andrew-Chemis/aws-architecture-diagrams/actions/workflows/ci.yml/badge.svg)](https://github.com/Andrew-Chemis/aws-architecture-diagrams/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Andrew-Chemis/aws-architecture-diagrams)](https://github.com/Andrew-Chemis/aws-architecture-diagrams/releases/latest)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

Draw clear AWS architecture diagrams with the official AWS Architecture Icons, from a plain description, a CDK app
or a CloudFormation template. Works as a Claude Code plugin, a Claude.ai skill, or a pack for Lede, and exports to
SVG, PNG and editable draw.io.

Three things live here:

| Path | What it is |
| --- | --- |
| `skills/aws-architecture-diagram/SKILL.md` | The skill: how to turn a description, a CDK app or a CloudFormation template into a readable diagram, drawn as a hand-placed SVG. |
| `skills/aws-architecture-diagram/scripts/aws-icons.mjs` | The helper: downloads the icon package from AWS once, finds icons by name, embeds them in an SVG, renders a PNG and converts a diagram to an editable draw.io file. |
| `skills/aws-architecture-diagram/aws.pack.json` | The Lede pack: teaches [Lede](https://github.com/lede-lang/lede) the `aws-` node kinds and the ten AWS group kinds. |

This repository holds no icon. AWS allows the icons in architecture diagrams and gives no licence to redistribute
the set, so each machine downloads its own copy from AWS and nothing here, in a release or in a test fixture, may
contain one.

## Use it

**As a Claude Code plugin.** The repository is a plugin (`.claude-plugin/plugin.json`) with the one skill. Another
plugin or marketplace should point at this repository and not copy the skill.

**As a Claude.ai skill.** Each release carries `aws-architecture-diagram-skill.zip`, the skill folder as Claude.ai
uploads it.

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

## The icons on your machine

`aws-icons.mjs fetch` reads the package link from https://aws.amazon.com/architecture/icons/ and unzips it to
`~/.cache/aws-architecture-icons/<release>/`. Later runs use that copy and touch no network. `AWS_ICONS_DIR` names
a copy elsewhere, `AWS_ICONS_ZIP` a zip you downloaded by hand, and `fetch --update` looks for a newer release.

## Develop

```sh
npm test          # node --test: the pack's shape, the helper's lint and draw.io export, the release script
```

No dependencies. Commits are Conventional Commits. Every push to `main` that changes something releases the next
patch version (`.github/workflows/release.yml`); a `chore(minor):` commit asks for a minor. Versions are tags only:
nothing is committed back.

## Contributing and support

- Questions and ideas: [Discussions](https://github.com/Andrew-Chemis/aws-architecture-diagrams/discussions).
- Bugs and requests: [issues](https://github.com/Andrew-Chemis/aws-architecture-diagrams/issues/new/choose). See [CONTRIBUTING.md](CONTRIBUTING.md) for the rules
  the repository keeps.
- Security problems: report privately, as [SECURITY.md](SECURITY.md) explains.
- If this saves you time, you can sponsor the work with the Sponsor button at the top of the repository.

## Licence

The skill, the helper, the pack and the examples are under the [Apache License 2.0](LICENSE), the same licence as
Lede. The AWS Architecture Icons are not part of this repository and are not covered by it: they stay under AWS's
own terms, which is why each machine downloads them from AWS.
