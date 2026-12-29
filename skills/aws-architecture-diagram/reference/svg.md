# The SVG source

`draw.mjs` writes `<name>.src.svg`: plain SVG with a placeholder for each icon. Read this to move something in it by hand, to edit a
diagram that has no layout file, or to compare one with its templates. A change to the layout file is lost work here and the other way
round: once you edit the source, keep editing the source. `$S` is the `scripts/` folder.

```sh
node $S/aws-icons.mjs check diagram.src.svg                # the lint; several files are also checked against each other
node $S/aws-icons.mjs embed diagram.src.svg diagram.svg    # lint, then put the icons in; --dark for a dark one
node $S/aws-icons.mjs png diagram.svg diagram.png
node $S/aws-icons.mjs drawio diagram.src.svg diagram.drawio
node $S/compare.mjs diagram.src.svg cdk.out                # what the templates have and the diagram lacks, and the reverse
node $S/compare.mjs old.src.svg new.src.svg                # what an edit added, removed, renamed and moved
```

`embed` writes nothing until the source passes. A note (two lines cross) is yours to judge.

## Elements

In drawing order: paper, title, groups from the outside in, cards, lines, line labels, nodes, legend.

```svg
<rect x="504" y="136" width="384" height="408" fill="none" stroke="#00A4A6" stroke-dasharray="3 3"/>
<aws-icon name="Region_32" x="504" y="136" size="32"/>
<text class="group" x="544" y="156">us-west-2</text>

<rect class="card" rx="6" x="600" y="200" width="160" height="80" fill="#FFFFFF" stroke="#7D8998" from="BlueTargetGroup"/>

<path class="edge f0" d="M424 216 H464 Q472 216 472 224 V336 Q472 344 480 344 H572"/>
<text class="elabel" x="448" y="208">writes</text>

<aws-icon name="Arch_AWS-Lambda_48" from="Collector" x="576" y="320" size="48"/>
<text class="name" x="600" y="384">Collector</text>
<text class="sub" x="600" y="400">nodejs24.x</text>
```

- Only `<rect>`, `<circle>`, `<text>`, `<aws-icon>` and `<path class="edge">`, one `<text>` for each line. No transform, shadow or link.
- Everything but text baselines is on a 4px grid. Icons are 48px, or 32px in the top-left corner of the box they name.
- A line is horizontal and vertical pieces with 8px elbows. It ends 4px from an icon, a border or the text under an icon, never
  runs through a thing or a label, and stays 16px from a line beside it.
- Leave 16px between a box and what is in it, 8px in a card. Groups nest whole or stay apart; a card and a security group may lie across them.
- `from` holds the inventory's names for what an icon or a box stands for, comma-separated. `compare.mjs` uses it when the name under the icon is not the resource's own, and neither it nor
  `<!-- left out: AssetBucket, Worker -> AuditLog -->` reaches the built file. A thing inside another's box counts as connected to it.
- The lint stops secrets, account IDs and ARNs. `--allow-ids` lets IDs through when the person asked for them.

## Colours

Text is ink `#232F3E` or muted `#5F6B7A` on white. Lines are ink, muted, blue `#0972D3`, purple `#A21CAF` or green `#2E7D32`, and a line's label
has its colour. `--dark` swaps exactly these and the tints. Group borders are AWS's own and never change:

| Group | Icon | Border | Style |
| --- | --- | --- | --- |
| AWS Cloud | `AWS-Cloud-logo_32` | `#232F3E` | solid |
| AWS account | `AWS-Account_32` | `#E7157B` | solid |
| Region | `Region_32` | `#00A4A6` | dashed `3 3` |
| Availability Zone | none | `#00A4A6` | dashed `6 4` |
| VPC | `Virtual-private-cloud-VPC_32` | `#8C4FFF` | solid |
| Public subnet | `Public-subnet_32` | `#7AA116` | solid, tint `#F2F6E8` |
| Private subnet | `Private-subnet_32` | `#00A4A6` | solid, tint `#E6F6F7` |
| Security group | none | `#DD344C` | solid |
| Auto Scaling group | `Auto-Scaling-group_32` | `#ED7100` | dashed `6 4` |
| Corporate data center | `Corporate-data-center_32` | `#7D8998` | solid |
| Generic group (a stack, a tier) | none | `#7D8998` | dashed `6 4` |
