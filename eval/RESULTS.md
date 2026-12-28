# Last run

2026-12-28, v0.1.6, Claude Sonnet 5.6 at medium effort, one fresh agent per case, one attempt each.

| Case | Facts | Lint failures before it passed | Asked for by nobody |
| --- | --- | --- | --- |
| `described-api` | 12 of 12 | 1 | none |
| `event-api` | 12 of 12 | 1 | none |
| `vpc-web` | 9 of 10 | 1 | none |

The miss in `vpc-web` is the label "Private subnet": the drawing named those subnets by tier ("App subnet", "Data
subnet") with their address ranges. One attempt per case shows that the skill can do this, not how often it does.
