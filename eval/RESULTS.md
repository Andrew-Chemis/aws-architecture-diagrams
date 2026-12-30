# Scored cases

2026-12-28, v0.1.6, Claude Sonnet 5.6 at medium effort, one subagent per case, one attempt each. The
subagents could also read this repository's `CLAUDE.md`, so this is not a clean test of the skill alone.

| Case | Facts | Lint failures before it passed | Asked for by nobody |
| --- | --- | --- | --- |
| `described-api` | 12 of 12 | 1 | none |
| `event-api` | 12 of 12 | 1 | none |
| `vpc-web` | 9 of 10 | 1 | none |

The miss in `vpc-web` is the label "Private subnet": the drawing named those subnets by tier ("App subnet", "Data
subnet") with their address ranges. One attempt per case shows that the skill can do this, not how often it does.

# Against Claude alone

2026-12-29, Claude Opus 5.6 at medium effort, `claude -p` in an empty folder with no settings, servers or other plugins
loaded. The request was one line asking for an architecture diagram of a public repository the skill had never been run on.
For each repository: two runs without the skill, three with it. After each round the faults found were fixed, and the next round used
other repositories. Seconds are the model's own time. Two reviewers, also clean sessions, ranked the five pictures of a
repository without knowing which was whose; they agreed on first place in twelve of the fifteen.

| Repository | Seconds, alone / skill | Cost, alone / skill | First place |
| --- | --- | --- | --- |
| `aws-bookstore-demo-app` | 82 / 51 | $0.79 / $0.61 | alone |
| `amazon-ecs-fullstack-app-terraform` | 81 / 48 | $0.68 / $0.58 | alone |
| `data-lake-as-code` | 78 / 46 | $0.76 / $0.65 | alone |
| `aws-refarch-wordpress` | 101 / 82 | $0.98 / $1.01 | skill |
| `video-on-demand-on-aws` | 90 / 51 | $0.84 / $0.65 | alone |
| `amazon-rekognition-video-analyzer` | 68 / 31 | $0.63 / $0.43 | alone |
| `aws-serverless-shopping-cart` | 88 / 46 | $0.69 / $0.49 | alone (the reviewers disagreed which) |
| `live-streaming-on-aws` | 72 / 41 | $0.68 / $0.53 | skill |
| `ecs-refarch-cloudformation` | 99 / 37 | $0.72 / $0.44 | skill |
| `aws-cdk-changelogs-demo` | 80 / 74 | $0.66 / $0.70 | one each |
| `dynamic-image-transformation-for-amazon-cloudfront` | 91 / 71 | $1.31 / $1.04 | skill |
| `distributed-load-testing-on-aws` | 126 / 113 | $1.35 / $1.19 | alone |
| `centralized-network-inspection-on-aws` | 95 / 54 | $0.94 / $0.71 | alone |
| `workload-discovery-on-aws` | 115 / 99 | $1.19 / $1.12 | one each |
| `quota-monitor-for-aws` | 96 / 77 | $1.04 / $0.95 | skill |

The reviewers judged the pictures, not whether they match the code. For the image service each skill run drew two
pictures, one for each stack, so there they ranked eight, six of them the skill's. In the third round the average place was 2.8 without the skill and 3.1 with it, of five; in the fourth, on the changelogs repository, 2.5 and 3.3.
The best picture was often the skill's, and its three runs varied more.

The fourth round (the changelogs demo and the image service) was slower because the script refused layouts that it should have drawn: on crowded maps its own labels
ended up on lines or off the page, and Claude had to write them again. Since then all 150 crowded random maps pass, from 98, and the
layout it refused first draws as written. No blind test has covered that fix.

The person who owns this repository then graded eight pairs from earlier rounds, without being told which picture was whose: four systems, all of
them tuned samples by then. They preferred the skill's picture in six and called all eight of its pictures good enough to use, against two of
the other eight. Both losses were a container app whose zones the skill had put side by side. Since then a VPC beside
more of a system has one zone above the other.

The last four rows came after that grading. In the fifth round (the first two of them) both reviewers preferred Claude alone: 2.0 against
3.7 of five. On the network firewall, a card across both zones hid the endpoint that each zone has. In the sixth both averaged
3.0, and the skill was 17% quicker and 8% cheaper. The faults found in both rounds are fixed since: things that exist once in each zone are drawn in each,
lines with different labels no longer share a stem, and a service without an icon is a plain card instead of a refusal.

Three more runs on the network firewall with those fixes drew every endpoint in its zone, in 48 seconds against 95. The same reviewers still put both
pictures from Claude alone first: nothing joined the firewall to its endpoints, and two of the three paths did not end at the destination. The guide
covers both now; no test has.

Every picture in these rounds that has a box round each service came from an earlier look. A service is now an icon with its name under it,
at the owner's request; no blind test has covered that look.
