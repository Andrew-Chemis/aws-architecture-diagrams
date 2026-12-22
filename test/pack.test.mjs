// The pack file is what Lede's `--pack` reads (lede-lang/lede, spec section 9). These are the forms Lede checks when it reads one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const dir = new URL('../skills/aws-architecture-diagram/', import.meta.url);
const text = fs.readFileSync(new URL('aws.pack.json', dir), 'utf8');
const pack = JSON.parse(text);

test('the pack is a version 1 pack for the aws- prefix, under 64 KiB', () => {
  assert.equal(pack['lede-pack'], 1);
  assert.equal(pack.prefix, 'aws-');
  assert.ok(Buffer.byteLength(text) <= 64 * 1024);
  assert.deepEqual(Object.keys(pack).toSorted(), ['aliases', 'groups', 'icons', 'lede-pack', 'name', 'prefix']);
});

test('each icon rule holds a prefix, a suffix and words to drop, and nothing else', () => {
  assert.ok(pack.icons.length >= 1);
  for (const rule of pack.icons) {
    for (const key of Object.keys(rule)) assert.ok(['prefix', 'suffix', 'strip'].includes(key), key);
    assert.equal(typeof (rule.prefix ?? ''), 'string');
    assert.equal(typeof (rule.suffix ?? ''), 'string');
    for (const word of rule.strip ?? []) assert.equal(typeof word, 'string');
  }
});

test('the rules name the files of the AWS package as the skill says', () => {
  // File names as the package spells them. Names only: no icon is in this repository.
  const slug = (file) => {
    for (const r of pack.icons) {
      const [p, s] = [r.prefix ?? '', r.suffix ?? ''];
      if (!file.startsWith(p) || !file.endsWith(s) || file.length <= p.length + s.length) continue;
      let name = file.slice(p.length, file.length - s.length);
      const lead = (r.strip ?? []).find((w) => name.startsWith(w) && name.length > w.length);
      if (lead) name = name.slice(lead.length);
      return name.toLowerCase();
    }
    return null;
  };
  assert.equal(slug('Arch_AWS-Lambda_48'), 'lambda');
  assert.equal(slug('Arch_Amazon-Simple-Storage-Service_48'), 'simple-storage-service');
  assert.equal(slug('Arch_Amazon-CloudFront_48'), 'cloudfront');
  assert.equal(slug('Arch_Elastic-Load-Balancing_48'), 'elastic-load-balancing');
  assert.equal(slug('Res_Users_48_Light'), 'users');
  assert.equal(slug('Arch_AWS-Lambda_64'), null, 'only the 48-unit service icons');
  assert.equal(slug('Res_Users_48_Dark'), null, 'only the light general icons');
  assert.equal(slug('Res_Amazon-VPC_NAT-Gateway_48'), pack.aliases.nat);
  assert.equal(slug('Res_Amazon-VPC_Endpoints_48'), pack.aliases.vpce);
  assert.equal(slug('Res_Elastic-Load-Balancing_Application-Load-Balancer_48'), pack.aliases.alb);
  assert.equal(pack.aliases.s3, 'simple-storage-service');
});

test('every alias is a short lowercase word for a longer name', () => {
  for (const [short, long] of Object.entries(pack.aliases)) {
    assert.match(short, /^[a-z0-9]+$/);
    assert.match(long, /^[a-z0-9-]+$/);
  }
});

test('every group kind starts with the prefix and holds only a hex stroke, a dash pattern and a file name', () => {
  const kinds = Object.keys(pack.groups);
  assert.equal(kinds.length, 13);
  for (const [kind, look] of Object.entries(pack.groups)) {
    assert.match(kind, /^aws-[a-z][a-z0-9-]*$/);
    for (const key of Object.keys(look)) assert.ok(['stroke', 'dash', 'icon'].includes(key), `${kind}.${key}`);
    assert.match(look.stroke, /^(#[0-9a-fA-F]{6}|fg)$/, kind);
    assert.match(look.dash, /^(none|\d{1,2}( \d{1,2}){0,3})$/, kind);
    if (look.icon !== undefined) assert.match(look.icon, /^[\w.-]{1,120}$/, kind);
  }
  // AWS draws no corner icon for an Availability Zone or a security group.
  assert.equal(pack.groups['aws-az'].icon, undefined);
  assert.equal(pack.groups['aws-security-group'].icon, undefined);
});

test('the reference text names every group kind and alias the pack has', () => {
  const ref = fs.readFileSync(new URL('reference/lede.md', dir), 'utf8');
  for (const kind of Object.keys(pack.groups)) assert.ok(ref.includes('`' + kind + '`'), kind);
  for (const alias of Object.keys(pack.aliases)) {
    if (alias === 'apigw' || alias === 'r53') continue; // taught by their long names
    assert.ok(ref.includes('`aws-' + alias + '`'), alias);
  }
});
