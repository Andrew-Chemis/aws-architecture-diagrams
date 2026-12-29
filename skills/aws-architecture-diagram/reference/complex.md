# Larger diagrams

Read this when the system has a VPC with subnets, more than one account or Region, over 12 nodes, or when the
picture shows a whole system. The rules in `SKILL.md` still hold; this file says what changes.

## System sheet

The default for "draw this repo" or "the whole backend", and whenever the person asks for one picture. Its reader wants to
find the code behind each arrow, so keep the detail and give it room:

- One group per service or stack, titled with its name in the code. Up to 45 nodes; size the canvas to fit, 1600 to 2500px wide,
  with columns 120 to 144px apart and rows 144px apart.
- A function with its own trigger or caller is its own node. The name line is its name in the code (`CreateOrder`,
  `Orders`), and the legend shows which icon is which service. Share one node only when functions have the same caller and
  the same target, and list their names in the sublabel.
- A front API and an event bus are wide bars across the sheet: a group 80px high with its icon at the left. Edges end on the
  bar's border. Into a node from above, come straight down, clear of the group's title; from below, turn in at its side.
  `compare.mjs` can't see an edge to a bar and reports it as not drawn; check those by hand.
- Stacks repeat names (`Table`), and `from="Table"` then matches them all: read `compare.mjs` on several stacks as a hint.
- Write the event names on each event edge, one `<text class="elabel side">` per name, 8px right of the vertical line. Add
  `.side { text-anchor: start; }` after `.elabel`. Leave a lane between the services and the bus as tall as the longest list.
- Label each call with its path or verb. A third line style is allowed, for table reads and streams.
- Say in a short note what the code makes easy to get wrong: an event nobody consumes, a part not deployed in production.

## Split

Past 45 nodes, or when the person wants a set, draw an **overview** and one **detail** per part.

- The overview has one generic group per part, titled with the part's name, holding only the node or two where calls enter
  and leave it. Edges are the calls between parts.
- A detail shows one part in full. What it talks to outside sits at the edge of the canvas as one node each.
- Use the same name and sublabel for a thing in every picture, and keep a part in the same column and row order. Before
  delivering, run `check` on all the sources in one command: it fails when one thing has two names or two icons.
- Name the files as a set (`orders-overview`, `orders-ingest`, `orders-network`) and say which question each answers.
- In each detail, the `left out` comment names what the other pictures show.

In a network picture, count a repeated pattern (a tier in each Availability Zone, a VPC in each account) once.

## Canvas and nesting

| Picture | Canvas | Levels |
| --- | --- | --- |
| VPC across two Availability Zones | 960x944 | Cloud, Region, VPC, Availability Zone, subnet |
| Hub and spoke, up to four accounts | 1280x752 | Cloud, account, VPC |
| Event-driven pipeline, three rows and a step list | 1128x680 | Cloud, Region |

Four and five levels are fine for a network picture. Nest at 16px instead of 24px there, and leave out any level that
holds only one thing and is not named in the request (a lone Region, a lone account).

## VPC across Availability Zones

- Availability Zones are columns side by side; subnet tiers are rows (public, application, data), so one tier lines up
  across the zones. Request flow then runs top to bottom, the one exception to left to right.
- A subnet is at least 144px high: 32px corner icon, 48px node, two label lines, 16px clear.
- Draw a service that spans zones once, in a strip inside the VPC above the zones (a load balancer), or once per zone when
  the zone matters (tasks, NAT gateways, a database's writer and reader). Never both.
- Bring edges down a lane at the right of each zone's icons, clear of the subnet names on the left, with 16px between
  lanes and between the points where they meet an icon.
- An Auto Scaling group or a security group may cross the zone borders; it is the only box that may.
- Internet gateways, VPN gateways and VPC endpoints sit centred on the VPC border, with an 8px-wide paper rect behind the
  icon and its name so that the border does not run through them.
- Services with no VPC attachment (Amazon S3, Amazon DynamoDB, Amazon SQS) stay outside the VPC, inside the Region. An
  edge to one goes through the NAT gateway or a VPC endpoint only if the template has it.

The coordinates of a working one, with 144px subnets and 16px gaps: zones at x=240 and x=560, 304 wide, from y=312; subnets
16px inside them at y=344, 504 and 664, 272 wide; icons 40px below each subnet's top, centred at x=392 and x=712; lanes at
x=448 and x=472, and x=768 and x=792; the VPC from (216, 160) to (888, 840).

## Accounts, Regions and hybrid networks

- One account per box, titled with its role ("Network account"), never its number. The shared account goes in the middle
  or on the left; the accounts that use it line up on the other side.
- AWS Transit Gateway is one node in the network account with one edge to each VPC. Do not draw a mesh of peerings unless
  the system has one.
- A data center (`Corporate-data-center_32`) sits outside AWS Cloud on the left. AWS Direct Connect or AWS Site-to-Site VPN
  is the node on the edge between them.
- The coordinates of a working one: network account at (336, 152), 368 by 352, its transit gateway at (576, 396); workload
  accounts at x=832, 376 wide and 176 high, every 192px from y=128, each with its VPC 16px in and 40px down; edges leave
  the gateway 16px apart, turn at x=728 and end 4px short of each VPC's border.
- Two Regions are two equal columns with the same rows. Draw replication as one dashed edge between the paired data stores.
- A cross-account edge names its mechanism (`AssumeRole`, `RAM share`, `event bus`).

## Event-driven and stepwise flows

- Columns 176px apart, rows 136px apart: the main path on the top row, dead letters on the second, a second consumer on
  the third. Its edge leaves the bus 16px below the main one and turns 12px clear of the bus's name.
- Producers on the left, buses, queues and topics in the middle, consumers on the right, data stores last. A dead-letter
  queue sits directly under its queue.
- Number the steps when their order is the story. The numeral sits in a circle on the edge's own line, clear of icons:

```svg
<circle cx="336" cy="200" r="8" fill="#232F3E"/>
<text x="336" y="203" font-size="10" font-weight="600" text-anchor="middle" fill="#FFFFFF">1</text>
```

  List the steps as `.legend` lines in a strip under the groups, 16px apart, and number them in the order they happen.
- Several edges into one node may join: end each branch on the trunk's line, and give only the trunk an arrowhead. A
  branch is `class="edge join"`, with `.join { marker-end: none; }` after `.edge` in the style block.
