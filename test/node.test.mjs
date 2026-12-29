// node.sh: finds Node where a version manager put it, when the PATH has none.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../skills/aws-architecture-diagram/scripts/node.sh', import.meta.url));

test('node.sh finds a Node the PATH does not have, and skips one that is too old', { skip: process.platform === 'win32' }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'node-sh-'));
  try {
    const put = (version, body) => {
      const bin = path.join(home, '.local/share/mise/installs/node', version, 'bin');
      fs.mkdirSync(bin, { recursive: true });
      fs.writeFileSync(path.join(bin, 'node'), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    };
    put('18.0.0', 'echo 18');
    put('24.0.0', '[ "$1" = -p ] && echo 24 || echo "ran $*"');
    const bin = path.join(home, 'bin');
    fs.mkdirSync(bin);
    fs.symlinkSync(spawnSync('sh', ['-c', 'command -v dirname'], { encoding: 'utf8' }).stdout.trim(), path.join(bin, 'dirname'));
    const run = spawnSync('/bin/sh', [script, 'inventory.mjs', 'cdk.out'], { encoding: 'utf8', env: { HOME: home, PATH: bin } });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /^ran .*inventory\.mjs cdk\.out$/m);
    const whole = spawnSync('/bin/sh', [script, path.join(path.dirname(script), 'inventory.mjs'), 'cdk.out'], { encoding: 'utf8', env: { HOME: home, PATH: bin } });
    assert.equal(whole.stdout, run.stdout, 'a full path to the script works too');
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
