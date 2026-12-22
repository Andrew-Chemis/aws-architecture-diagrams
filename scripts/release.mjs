#!/usr/bin/env node
// The release workflow's two steps, with no dependency:
//   next    prints the version to release (v0.x.y), or nothing when no commit has landed since the last tag
//   assets  writes dist/aws.pack.json and dist/aws-architecture-diagram-skill.zip
// Versions are tags only. Every commit type is a patch; a `chore(minor):` commit asks for a minor; the first release is v0.1.0.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

/** The version after `last` (`v0.3.1`, or null when there is no tag yet) given the commit subjects since it, or null when there are none. */
export function nextVersion(last, subjects) {
  if (last === null) return 'v0.1.0';
  if (subjects.length === 0) return null;
  const m = /^v(\d+)\.(\d+)\.(\d+)$/.exec(last);
  if (!m) throw new Error(`the last tag, ${last}, is not vX.Y.Z`);
  const [major, minor, patch] = m.slice(1).map(Number);
  return subjects.some((s) => /^chore\(minor\)!?:/.test(s)) ? `v${major}.${minor + 1}.0` : `v${major}.${minor}.${patch + 1}`;
}

/** The highest vX.Y.Z among `tags`, or null. */
export function latest(tags) {
  const key = (t) => t.slice(1).split('.').map(Number);
  const sorted = tags.filter((t) => /^v\d+\.\d+\.\d+$/.test(t)).toSorted((a, b) => {
    const [x, y] = [key(a), key(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  return sorted.at(-1) ?? null;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const lines = (text) => text.split('\n').filter(Boolean);

if (import.meta.url === `file://${process.argv[1]}`) {
  const cmd = process.argv[2];
  if (cmd === 'next') {
    const last = latest(lines(git('tag', '--merged', 'HEAD')));
    const next = nextVersion(last, last ? lines(git('log', '--format=%s', `${last}..HEAD`)) : []);
    if (next) console.log(next);
  } else if (cmd === 'assets') {
    const skill = 'skills/aws-architecture-diagram';
    fs.rmSync('dist', { recursive: true, force: true });
    fs.mkdirSync('dist');
    fs.copyFileSync(`${skill}/aws.pack.json`, 'dist/aws.pack.json');
    // The zip holds the folder itself, as Claude.ai uploads a skill.
    fs.cpSync(skill, 'dist/aws-architecture-diagram', { recursive: true });
    fs.copyFileSync('LICENSE', 'dist/aws-architecture-diagram/LICENSE');
    execFileSync('zip', ['-q', '-r', '-X', 'aws-architecture-diagram-skill.zip', 'aws-architecture-diagram'], { cwd: 'dist' });
    fs.rmSync('dist/aws-architecture-diagram', { recursive: true });
    console.log(fs.readdirSync('dist').join('\n'));
  } else {
    console.error('usage: release.mjs next | assets');
    process.exit(1);
  }
}
