# A VPC with two zones, beside more of the system

Each zone is a wide band, one above the other: public subnets on the left, private on the right. A request then runs straight from left to
right, and what works in both zones is one card across the two bands, drawn once.

```
users users "Web users" @0,4-5
aws cloud "AWS Cloud" {
  repo ecr "orders-images" "tag: latest" @4,1
  vpc vpc "OrdersVpc 10.0.0.0/16" {
    igw igw "Internet gateway" @1,4-5
    az1 az "Availability Zone 1" {
      pub1 public "Public subnet 10.0.0.0/24" @2,3-4 {
        nat1 nat "NAT gateway 1" @2,3
      }
      pri1 private "Private subnet 10.0.2.0/24" @4,3-4
    }
    az2 az "Availability Zone 2" {
      pub2 public "Public subnet 10.0.1.0/24" @2,5-6 {
        nat2 nat "NAT gateway 2" @2,6
      }
      pri2 private "Private subnet 10.0.3.0/24" @4,5-6
    }
    alb card:alb "orders-alb" "listener HTTP :80" @2,4-5
    blue card "blue-tg" "live first" @3,4
    green card "green-tg" "next version" @3,5
    svc card:fargate "orders" @4,4-5 {
      t1 card "Blue task set" "512 CPU, 1 GB" @4,4
      t2 card "Green task set" "512 CPU, 1 GB" @4,5
    }
  }
}
users -> igw request "HTTP :80"
igw -> alb request "HTTP :80"
alb -> blue request
alb -> green request
blue -> t1 request "HTTP :80"
green -> t2 request "after shift"
pri1 -> nat1 out
pri2 -> nat2 out
nat1 -> igw out
nat2 -> igw out
svc -> repo out "image pull"
```

- **Rows:** four for the two bands. The two in the middle are for what spans the zones and the lines between; the first and the last are for
  the NAT gateways. With one NAT gateway, only its zone has one, and both private subnets use it.
- **Columns:** internet gateway, public, what is between (target groups, or nothing), private, data. Give both zones the same columns.
- **Across both zones** (`@2,4-5`): the load balancer, a service whose tasks run in either zone, a database cluster. They stand in the `vpc`, not in a zone.
  What the source puts in one zone stands in that zone.
- **Outbound** starts at the subnet, not at the service, and goes back to the left along the outer rows.
- What is outside the VPC goes in the rows above, over what it works on, so its line drops straight down: the deploy stage above the service.
