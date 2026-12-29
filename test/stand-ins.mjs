// What several tests share: icons drawn here, since the real set never enters the repository, draw.mjs run on them, and seeded random cases.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DRAW = new URL('../skills/aws-architecture-diagram/scripts/draw.mjs', import.meta.url).pathname;
export const standIn = (fill = '#ED7100') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="${fill}"/></svg>`;
export function iconDir(dir, names) { fs.mkdirSync(dir, { recursive: true }); for (const n of names) fs.writeFileSync(path.join(dir, `${n}.svg`), standIn()); return dir; }
/** Without a browser: taking a picture that no test looks at is most of the time of a draw. */
export const runDraw = (file, icons, ...flags) => spawnSync('node', [DRAW, file, ...flags], { env: { ...process.env, AWS_ICONS_DIR: icons, CHROME_PATH: 'none' }, encoding: 'utf8' });
export const random = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
/** Runs a check on every case and says which one failed. */
export const eachOf = (runs) => (fn) => { for (const r of runs) try { fn(r); } catch (e) { e.message = `seed ${r.seed} ${JSON.stringify(r.o ?? '')}: ${e.message}`; throw e; } };
