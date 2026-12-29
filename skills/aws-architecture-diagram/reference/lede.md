# AWS diagrams in Lede

Lede (`.lede`, compiled by `lede build`) lays flow diagrams out itself and knows nothing about AWS. `aws.pack.json`, beside
`SKILL.md`, teaches it the AWS names. Use Lede lines when the diagram sits on a Lede page and automatic layout is good
enough; draw the SVG by hand when it goes in a README, a deck or a doc, or when the layout must be exact.

If `lede build --help` does not list `--pack`, draw the SVG and place it with an `image` line, which the CLI inlines:
`image diagram.svg "Alt text that tells the flow" caption="…"`.

Otherwise follow this file. The density budget, naming, edge-label and collapse rules of `SKILL.md` still apply; its grid,
`embed` and layout rules do not. Fix every `diagram-icon` warning, then look at the page with
`node scripts/aws-icons.mjs png page.html page.png`. A compiled page holds icon data; the `.lede` source holds none.

With this pack, a node kind that starts with `aws-` shows that service's official AWS icon in place of the kind tag, and a group with an `aws-` kind is drawn as AWS draws that boundary.
```
diagram site dir=LR title="Request path"
site: users "Visitors" aws-users
site: cdn "Amazon CloudFront" aws-cloudfront "flat-rate plan" focus
site: web "Amazon S3" aws-s3 "static site"
site: fn "AWS Lambda" aws-lambda "collector"
site: users -> cdn -> web
site: cdn -> fn : /api/*
site: group cloud "AWS Cloud" kind=aws-cloud cdn, region
site: group region "us-west-2" kind=aws-region web, fn
```
The name is the service's in lower case with hyphens, without "Amazon" or "AWS": `aws-lambda`, `aws-cloudfront`, `aws-dynamodb`, `aws-api-gateway`, `aws-cognito`, `aws-eventbridge`, `aws-cloudformation`, `aws-cloudwatch`, `aws-route-53`, `aws-waf`.
Short forms: `aws-s3`, `aws-iam`, `aws-sqs`, `aws-sns`, `aws-ses`, `aws-kms`, `aws-acm`, `aws-cfn`, `aws-ssm`, `aws-ecs`, `aws-eks`, `aws-ecr`, `aws-elb`, `aws-msk`. Parts of a VPC and kinds of load balancer: `aws-nat-gateway`, `aws-internet-gateway`, `aws-endpoints`, `aws-vpn-gateway`, `aws-application-load-balancer` (`aws-nat`, `aws-igw`, `aws-vpce`, `aws-vgw`, `aws-alb`, `aws-nlb` and `aws-tgw` are short forms). People and things outside AWS: `aws-users`, `aws-user`, `aws-client`, `aws-internet`, `aws-git-repository` (also a CI source such as GitHub Actions).
`kind=` on a group draws it as AWS draws that boundary, with its line and (under `--icons`) its corner icon: `aws-cloud`, `aws-account`, `aws-region`, `aws-az`, `aws-vpc`, `aws-public-subnet`, `aws-private-subnet`, `aws-security-group`, `aws-auto-scaling-group`, `aws-spot-fleet`, `aws-ec2-instance`, `aws-server`, `aws-data-center`. Nest them as AWS does (cloud or account, region, VPC, AZ, subnet) and draw only the boundaries the reader needs.
`->` is a solid edge (request and data flow); `-->` is a dashed one (async, deploy or control plane): `site: ci --> role : OIDC`. For a key, add `site: legend solid="request path" dashed="deploy path"`, naming each style in the request's words; Lede draws the key under the diagram with only the styles used, and AWS-styled groups need no entry. An older Lede warns `diagram-option` on that line: then drop it and say in the prose what each line style means. Put the mechanism a request names on its edge (`: OIDC`, `: OAC`, `: writes`), not in a sub label. Lede picks the row order; don't promise in the prose which path is on top.
Label the node with the official name ("Amazon S3", "AWS Lambda") and say what it does here in the sub label. One node per service, not per resource, and at most 12 nodes, for one flow; draw a system sheet (`complex.md`) as an SVG.
Build with `lede build page.lede --pack aws.pack.json --icons DIR`, DIR being a local copy of the AWS Architecture Icons package (`node scripts/aws-icons.mjs fetch` downloads it once and prints the folder; neither Lede nor this pack ships an icon). `lede check` with the same options warns `diagram-icon` for a name with no icon. Without the options a kind shows as a tag and a group is a plain box.
