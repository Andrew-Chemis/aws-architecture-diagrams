// Rules of the repository itself: no icon data in any tracked file, and the copies in SKILL.md match their files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { synced } from '../scripts/sync-skill.mjs';
import { latest, nextVersion } from '../scripts/release.mjs';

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
    assert.ok(!text.includes('data:image/svg+xml;base64,PHN2') && !text.includes('data:image/svg+xml,PHN2'), file);
  }
});

test('the copies of the helper and the pack at the end of SKILL.md are current', () => {
  assert.equal(fs.readFileSync(new URL('skills/aws-architecture-diagram/SKILL.md', root), 'utf8'), synced());
});

test('SKILL.md has the front matter a skill needs', () => {
  const skill = fs.readFileSync(new URL('skills/aws-architecture-diagram/SKILL.md', root), 'utf8');
  assert.match(skill, /^---\nname: aws-architecture-diagram\ndescription: .{20,1024}\n---\n/);
});

test('versions: first release, patch by default, minor on request, nothing when nothing landed', () => {
  assert.equal(nextVersion(null, []), 'v0.1.0');
  assert.equal(nextVersion('v0.1.0', []), null);
  assert.equal(nextVersion('v0.1.9', ['fix: a', 'docs: b']), 'v0.1.10');
  assert.equal(nextVersion('v0.1.9', ['feat: a']), 'v0.1.10');
  assert.equal(nextVersion('v0.1.9', ['fix: a', 'chore(minor): groups']), 'v0.2.0');
  assert.equal(latest(['v0.1.9', 'v0.1.10', 'v0.2.0', 'nightly', 'v0.1.2']), 'v0.2.0');
  assert.equal(latest([]), null);
});
