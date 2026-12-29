// Rules of the repository itself: no icon data in any tracked file, and a lean SKILL.md whose files exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);

test('no tracked file is an icon, an archive or a built diagram', () => {
  for (const file of tracked) {
    assert.ok(!/\.(zip|png|jpe?g|gif|webp|html|drawio)$/i.test(file), file);
    assert.ok(!/(^|\/)(Arch|Res)_[^/]*\.svg$/.test(file), file);
    if (file.endsWith('.svg')) assert.ok(file.endsWith('.src.svg'), `${file}: only diagram sources, which hold no icon data`);
  }
});

test('no tracked file holds embedded image data', () => {
  for (const file of tracked) {
    if (file.startsWith('test/')) continue;
    const text = fs.readFileSync(new URL(file, root), 'utf8');
    assert.ok(!/data:image\/[^"'\s$]{60}/.test(text), file);
  }
});

test('SKILL.md carries no copy of its files, and every file it names is beside it', () => {
  const dir = 'skills/aws-architecture-diagram/';
  const skill = fs.readFileSync(new URL(`${dir}SKILL.md`, root), 'utf8');
  assert.ok(!/^## (Helper script|Pack file)$/m.test(skill));
  assert.ok(!skill.includes('#!/usr/bin/env node'));
  for (const file of ['scripts/aws-icons.mjs', 'scripts/inventory.mjs', 'scripts/compare.mjs', 'reference/lede.md', 'reference/svg.md', 'scripts/draw.mjs', 'scripts/node.sh']) {
    assert.ok(skill.includes(file.split('/').pop()), file);
    assert.ok(fs.existsSync(new URL(dir + file, root)), file);
  }
});

test('SKILL.md has the front matter a skill needs', () => {
  const skill = fs.readFileSync(new URL('skills/aws-architecture-diagram/SKILL.md', root), 'utf8');
  assert.ok(Buffer.byteLength(skill) <= 8 * 1024, 'every run reads SKILL.md; move detail to reference/');
  assert.match(skill, /^---\nname: aws-architecture-diagram\ndescription: .{20,1024}\n---\n/);
});

test('releases stay on 0.x: a breaking marker is a minor, and every other type a patch', () => {
  const config = JSON.parse(fs.readFileSync(new URL('.releaserc.json', root), 'utf8'));
  const rules = config.plugins[0][1].commitAnalyzerConfig.releaseRules;
  assert.ok(rules.some((r) => r.breaking && r.release === 'minor'));
  assert.ok(rules.every((r) => r.release === 'patch' || (r.release === 'minor' && (r.breaking || r.scope === 'minor'))));
});
