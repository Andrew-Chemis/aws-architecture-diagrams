// A diagram against its template, and one version against another, run on the event-driven example.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = new URL('../', import.meta.url).pathname;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aws-compare-'));
const run = (...args) => spawnSync('node', [`${root}skills/aws-architecture-diagram/scripts/compare.mjs`, ...args], { encoding: 'utf8' });
const example = `${root}examples/event-driven.src.svg`, template = `${root}examples/event-driven.template.yaml`;
const changed = (file, name, change) => { const before = fs.readFileSync(file, 'utf8'), after = change(before); assert.notEqual(after, before, name); const f = path.join(tmp, name); fs.writeFileSync(f, after); return f; };

test('the examples are in step with their template', () => {
  for (const f of [example, `${root}examples/orders-stock.src.svg`]) { const r = run(f, template); assert.equal(r.status, 0, r.stdout); }
});

test('a resource the diagram lacks fails, until it is listed as left out', () => {
  const t = changed(template, 'more.yaml', (s) => `${s}  AuditLog:\n    Type: AWS::S3::Bucket\n`);
  const r = run(example, t);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /AuditLog \(Amazon S3\) is in the templates, not in the diagram/);
  assert.equal(run(changed(example, 'listed.src.svg', (s) => s.replace('</defs>', '</defs>\n  <!-- left out: AuditLog -->')), t).status, 0);
});

test('a resource that is no node may be named, drawn or left out', () => {
  const r = run(changed(example, 'role.src.svg', (s) => s.replace('</defs>', '</defs>\n  <!-- left out: WorkerRole, OrderQueuePolicy -->')), template);
  assert.doesNotMatch(r.stdout, /not in the templates/);
});

test('a node the templates no longer have fails', () => {
  const r = run(changed(example, 'gone.src.svg', (s) => s.replace('from="StockTable"', 'from="OldTable"')), template);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /is from OldTable, which is not in the templates/);
});

test('a declared connection that is not drawn fails', () => {
  const r = run(example, changed(template, 'edge.yaml', (s) => s.replace("Action: ['dynamodb:UpdateItem'], Resource: !GetAtt StockTable.Arn }", "Action: ['dynamodb:UpdateItem'], Resource: !GetAtt StockTable.Arn }\n              - { Effect: Allow, Action: 'sns:Publish', Resource: !Ref ShippingUpdates }")));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /StockWorker -> ShippingUpdates .* is declared and not drawn/);
});

test('two versions: what was renamed and moved, and nothing else', () => {
  assert.equal(run(example, example).stdout.trim(), 'same nodes, places and edges');
  const r = run(example, changed(example, 'new.src.svg', (s) => s.replace('>stock table<', '>stock levels<')));
  assert.match(r.stdout, /renamed "Amazon DynamoDB, stock table" to "Amazon DynamoDB, stock levels"/);
  assert.doesNotMatch(r.stdout, /moved|removed "/);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
