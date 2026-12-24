# Last run

2026-12-24, Claude Sonnet 5.6 at medium effort, one fresh agent per case, one attempt each.

| Case | Facts | Lint failures before it passed | Asked for by nobody |
| --- | --- | --- | --- |
| `described-api` | 12 of 12 | 0 | none |
| `event-api` | 12 of 12 | 0 | none |
| `vpc-web` | 10 of 10 | 1 | none |

One attempt per case shows that the skill can do this, not how often it does. What the agents reported as unclear led to
the mask check in the lint, `compare` accepting resources that are not services, and the rule for edges to a lower row.
