#!/usr/bin/env node
// Rewrites the two copies at the end of SKILL.md (the helper script and the pack file) from the files beside it.
// `--check` changes nothing and exits 1 when a copy is stale.
import fs from 'node:fs';

const dir = new URL('../skills/aws-architecture-diagram/', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, dir), 'utf8');

/** SKILL.md with the fenced block that follows `heading` replaced by `body`. */
export function withBlock(skill, heading, lang, body) {
  const at = skill.indexOf(`\n## ${heading}\n`);
  if (at < 0) throw new Error(`SKILL.md has no "## ${heading}" section`);
  const open = skill.indexOf('```' + lang + '\n', at);
  const close = skill.indexOf('\n```\n', open);
  if (open < 0 || close < 0) throw new Error(`"## ${heading}" has no ${lang} block`);
  return skill.slice(0, open) + '```' + lang + '\n' + body.replace(/\n$/, '') + skill.slice(close);
}

export function synced() {
  let skill = read('SKILL.md');
  skill = withBlock(skill, 'Pack file', 'json', read('aws.pack.json'));
  skill = withBlock(skill, 'Helper script', 'js', read('scripts/aws-icons.mjs'));
  return skill;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const next = synced();
  if (process.argv.includes('--check')) {
    if (next !== read('SKILL.md')) {
      console.error('SKILL.md is stale: run node scripts/sync-skill.mjs');
      process.exit(1);
    }
  } else fs.writeFileSync(new URL('SKILL.md', dir), next);
}
