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
three other repositories. Seconds are the model's own time. Two reviewers, also clean sessions, ranked the five pictures of a
repository without knowing which was whose; they agreed on first place in eight of the nine.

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

The reviewers judged the pictures, not whether they match the code. In the last round the average place was 2.8 without the skill and
3.1 with it, of five. The best picture was the skill's on two of the three, and its three runs varied more.
