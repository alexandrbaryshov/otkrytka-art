import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , originalRoot, ffmpeg = 'ffmpeg'] = process.argv;
assert(originalRoot, 'Usage: node scripts/verify-videos.mjs <original-public> [ffmpeg]');

function frameHash(file) {
  // Keep presentation timestamps, skip frame rate conversion and preserve decoded AAC precision.
  return execFileSync(ffmpeg, [
    '-nostdin', '-v', 'error', '-xerror', '-copyts', '-i', file, '-map', '0',
    '-vsync', '0', '-c:a', 'pcm_f32le', '-hash', 'sha256', '-f', 'framehash', '-',
  ], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
}

function checkFastStart(buffer, file) {
  for (let offset = 0; offset + 8 <= buffer.length;) {
    const size = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    assert(size >= 8 && offset + size <= buffer.length, `Invalid MP4 box in ${file}`);
    if (type === 'moov') return;
    if (type === 'mdat') break;
    offset += size;
  }
  assert.fail(`Missing faststart index in ${file}`);
}

const files = globSync('**/*.mp4', { cwd: 'public' }).sort();
assert(files.length > 0, 'No MP4 files found');
assert.deepEqual(files, globSync('**/*.mp4', { cwd: originalRoot }).sort());
let frames = 0, blocks = 0, saved = 0;
for (const file of files) {
  const original = join(originalRoot, file);
  const current = join('public', file);
  const bytes = readFileSync(current);
  checkFastStart(bytes, file);
  const hashes = frameHash(original);
  assert(hashes === frameHash(current), `Decoded video, audio or timing changed in ${file}`);
  assert(hashes.match(/^0,/m), `No frames in ${file}`);
  frames += hashes.match(/^0,/gm).length;
  blocks += hashes.match(/^1,/gm)?.length ?? 0;
  saved += readFileSync(original).length - bytes.length;
}
console.log(`Verified ${files.length} MP4 files, ${frames} frames and ${blocks} audio blocks. Saved ${saved} bytes.`);
