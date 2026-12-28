#!/usr/bin/env node
// Writes the files each release carries, dist/aws.pack.json and dist/aws-architecture-diagram-skill.zip, with no dependency.
// semantic-release runs it before it publishes (.releaserc.json), and picks the version.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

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
