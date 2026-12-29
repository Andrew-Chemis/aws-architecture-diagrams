# A VPC with two zones, beside more of the system

Each zone is a wide band, one above the other: public subnets on the left, private on the right. A request then runs straight from left to
right. One thing that works in both zones is one card across the two bands; a thing that exists once in each zone is an icon in each.

```
users users "Shoppers" @0,4-5
aws cloud "AWS Cloud" {
  images s3 "product-images" "private bucket" @3,1
  vpc vpc "ShopVpc 10.0.0.0/16" {
    igw igw "Internet gateway" @1,4-5
    az1 az "Availability Zone 1" {
      pub1 public "Public subnet 10.0.0.0/24" @2,3-4 {
        nat nat "NAT gateway" @2,3
      }
      app1 private "App subnet 10.0.2.0/24" @3,3-4
      db1 private "Data subnet 10.0.4.0/24" @4,3-4
    }
    az2 az "Availability Zone 2" {
      pub2 public "Public subnet 10.0.1.0/24" @2,5-6
      app2 private "App subnet 10.0.3.0/24" @3,5-6
      db2 private "Data subnet 10.0.5.0/24" @4,5-6
    }
    alb card:alb "shop-alb" "listener HTTPS :443" @2,4-5
    web card:ec2 "web servers" "Auto Scaling 2 to 4" "t4g.small" @3,4-5
    db card:rds "shop-db" "PostgreSQL, Multi-AZ" "db.t4g.medium" @4,4-5
  }
}
users -> igw request 1 "HTTPS :443"
igw -> alb request 2
alb -> web request 3 "HTTP :8080"
web -> db request 4 ":5432"
app1 -> nat out
nat -> igw out
web -> images request "GetObject"
```

- **Rows:** four for the two bands. The two in the middle are for what spans the zones and the lines between; the first and the last are for
  the NAT gateways. With one NAT gateway, only its zone has one; say in a `note` that the other zone uses it too.
- **Columns:** internet gateway, public, what is between (target groups as cards in the two middle rows, each with its own line, or nothing), private, data. Give both zones the same columns.
- **Across both zones** (`@2,4-5`): the load balancer, a service whose tasks run in either zone, a database cluster. They stand in the `vpc`, not in a zone.
- **One in each zone:** what has its own address or endpoint there, and what the source puts in a zone: NAT gateways, firewall endpoints
  (`firewall-endpoint`), the interfaces of a transit gateway attachment or of a VPC endpoint (`eni`), instances with a fixed subnet. Each stands in its
  subnet (`e1 eni "Attachment" @3,4` in zone 1, `e2` in zone 2), with its own lines, and both lines of a step have the same number. The service they belong to, such as the
  firewall with its policy, is a card across both beside the zones, with a line to each (`fw -> p1 setup "endpoint"`) in the flow for deploying, without a number.
- **A path that comes back** (inspection, a reply another way) starts at the icon it leaves, never at a subnet. Every step is a line of its own, never `<->`, to the last one at the destination. Where
  a request goes from one network to another, draw both, the source and the destination.
- **Outbound** through a NAT gateway starts at the subnet, not at the service, and goes back to the left along the outer rows.
- What is outside the VPC goes in the rows above, over what it works on, so its line drops straight down: the deploy stage above the service.
  A deploy that also shifts traffic has one line, to the service (`"blue/green," "shifts traffic"`): one to the load balancer would cross the bands.
