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
repository without knowing which was whose; they agreed on first place in nine of the eleven.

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

The reviewers judged the pictures, not whether they match the code. For the image service each skill run drew two
pictures, one for each stack, so there they ranked eight, six of them the skill's. In the third round the average place was 2.8 without the skill and 3.1 with it, of five; in the fourth, on the changelogs repository, 2.5 and 3.3.
The best picture was often the skill's, and its three runs varied more.

The fourth round (the last two rows) was slower because the script refused layouts that it should have drawn: on crowded maps its own labels
ended up on lines or off the page, and Claude had to write them again. Since then all 150 crowded random maps pass, from 98, and the
layout it refused first draws as written. No blind test has covered that fix.

The person who owns this repository then graded eight pairs from earlier rounds, without being told which picture was whose: four systems, all of
them tuned samples by then. They preferred the skill's picture in six and called all eight of its pictures good enough to use, against two of
the other eight. Both losses were a container app whose zones the skill had put side by side. Since then a VPC beside
more of a system has one zone above the other.
