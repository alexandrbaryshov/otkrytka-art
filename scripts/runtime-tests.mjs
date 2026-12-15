import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

test('Docker runtime includes every public module imported by the server', async () => {
  const dockerfile = await readFile('Dockerfile', 'utf8');
  const runtime = dockerfile.split(/^FROM /m).at(-1);
  const copied = new Set(runtime.split(/\r?\n/).filter(line => /^COPY .* public\/$/.test(line))
    .flatMap(line => line.split(/\s+/).slice(1,-1)));
  for (const file of await readdir('server')) {
    if (!file.endsWith('.mjs')) continue;
    const code = await readFile('server/'+file, 'utf8');
    for (const [, source] of code.matchAll(/['"]\.\.\/(public\/[^'"]+\.js)['"]/g)) {
      assert.ok(copied.has(source), file+' needs '+source+' in the final Docker image');
    }
  }
});
