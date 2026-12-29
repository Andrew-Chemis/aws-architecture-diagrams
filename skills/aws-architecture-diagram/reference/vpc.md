# A VPC with two Availability Zones

The zones stand side by side, with a tier of subnets in each row. Between them is the name of each service, once, with a line to its icon in
each zone. `draw.mjs` works out every place, so there are none to give.

```
title "Orders network"
subtitle "NetworkStack, from the synthesized template"
flow request blue "Request"
flow data green "Database"
flow out grey dashed "Outbound"

vpc "VPC" "10.0.0.0/16"
zones "Availability Zone 1" "Availability Zone 2"
internet internet "Internet"
tier public "Public" "10.0.0.0/24" "10.0.1.0/24" {
  nat nat "NAT" @1
  lb alb "orders-alb" "sg:LoadBalancerGroup"
}
tier private "App" "10.0.2.0/24" "10.0.3.0/24" {
  svc fargate "orders" "Fargate, 2 tasks" "sg:ServiceGroup"
  each "Task" "512 CPU, 1 GB"
}
tier private "Data" "10.0.4.0/24" "10.0.5.0/24" {
  db aurora "Orders cluster" "Aurora PostgreSQL" "sg:DatabaseGroup"
  @1 "Writer" "db.r8g.large"
  @2 "Reader" "db.r8g.large"
}
internet -> lb request "HTTPS :443"
lb -> svc request "HTTP :8080"
svc -> db data "TCP :5432"
svc -> nat out
note "The template does not say which zone holds the writer, or whether the service uses the reader."
note "Not drawn: route tables, Elastic IP."
```

- **tier** `public|private "name" "range in zone 1" "range in zone 2" {`. The top one is the one requests reach. Leave out a tier with nothing in it.
- **Service:** `id icon "name" "a fact" "sg:its security group"`. Under it, what its icon says in each zone: `each "Task" "size"` for both, or `@1`
  and `@2`. A line for only one zone means that it runs only there. Several services in a tier: one under the other, in the order they call.
- **nat** `id nat "NAT" @1`, `@2` or `@1-2`: the zones that have a gateway.
- **Lines** go between services by their ids, from outside to each service that takes requests (the first one among them), and one to the NAT gateway. The internet gateway and its
  lines draw themselves. A service calls the one under it; at most two lines go past the same service. A number
  before the words (`lb -> svc request 2 "HTTP :8080"`) shows the order, not on a line to the NAT gateway.
- What is outside the VPC (S3, ECR, logs) goes in a `note`.

`--traffic` adds the way each request takes as a row of icons under the picture. Use it when the person asks for the traffic flow.
