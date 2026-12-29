# Numbered steps

For a system where one thing (an order, an upload, a message) goes through several services. The picture has 2 to 5 steps from left to
right, what a step calls under it, and a table of everything else. `draw.mjs` takes this file as it takes any other, and works out every
place, so there are none to give.

```
title "Orders platform"
subtitle "What happens to an order. Each arrow is an event on the shared bus."

step "Place the order" "The customer calls POST /orders on the HTTP API." {
  part "orders service"
  lambda "CreateOrder" "checks, then writes"
  dynamodb "Orders" "key: orderId"
  lambda "Publish" "on the table's stream"
}
aside "Two checks, by API call" "before it writes" {
  api-gateway "pricing" "GET /price"
  api-gateway "stock" "GET /stock/{sku}"
}
then eventbridge "OrderCreated"
step "Pack it" "Staff close the package in the admin site." {
  part "warehouse service"
  lambda "OnOrder"
  dynamodb "Packages" "key: orderId"
}
table "Everything else on the bus" "Event" "Published by" "Starts" {
  "PackingFailed" "warehouse" "orders OnFailed, which refunds"
  "OrderDeleted" "orders" "nothing here"
}
note "Not drawn: 6 IAM roles, 4 log groups."
```

- **step** `"what happens" "who or what starts it, and how"`: a verb and its object, then one sentence of up to 90 characters.
- **part** `"name"`: a service or stack inside the step, by its name in the source. Under it one icon a line, in the order they run, each with
  a name and at most one short line that reads on its own. Up to 5 icons in a step. A service may come back in a later step with another function.
- **then** `icon "event"`: what leads to the next step, with the exact name of the event, queue or call, and the icon of what carries it. No
  icon for a plain call.
- **aside** `"title" "when"`: what the step calls and waits for. One for a step, after it and before `then`. A `note` in it is a sentence below.
- **table** `"title" "column" "column" "column"`: failures, other events, scheduled jobs. A row for each, one string for each column.

Pick the path most users take. Every other service, event and trigger in the source goes in an aside, the table or a `note`: a reader has to
find all of them. A failure goes in the table, not in a step.
