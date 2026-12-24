# Scored drawings

Three requests, each with the services and connections a correct answer has. An agent gets the skill and the request in
`prompt.md`, with the files beside it, and nothing from `expected.json`. Then:

```sh
node eval/score.mjs event-api path/to/diagram.src.svg
```

It prints whether the lint passes, which expected services and connections are drawn, and which drawn AWS services nobody
asked for. It exits 1 unless all of them are right. The score covers facts, not looks: open the PNG for those.

| Case | Input |
| --- | --- |
| `described-api` | A description in words, no code |
| `event-api` | A CloudFormation template in YAML |
| `vpc-web` | A CloudFormation template in JSON with a VPC, subnets and security groups |

A connection counts in either direction, and through a node the case lists as `optional`. `RESULTS.md` holds the last run.
