import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [, , original, mix] = process.argv;
if (!original) throw Error('Usage: node scripts/prepare-video.mjs original.mp4 [complete-mix.m4a]');
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
mkdirSync('data/video-review', { recursive: true });
const folder = mkdtempSync('data/video-review/take-');
const web = join(folder, 'web.mp4');
const comparison = join(folder, 'comparison.mp4');
const run = args => execFileSync(ffmpeg, ['-nostdin', '-v', 'error', '-n', ...args], {stdio:'inherit'});

// Only omit the original audio if the player has a complete external mix.
run(['-i', original, ...(mix ? ['-an'] : ['-c:a', 'copy']),
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-maxrate', '1000k',
  '-bufsize', '800k', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', web]);
run(['-i', original, '-i', web, ...(mix ? ['-i', mix] : []),
  '-filter_complex', '[0:v][1:v]hstack[v]', '-map', '[v]', '-map', mix ? '2:a:0' : '0:a:0?',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-c:a', 'aac', '-af', 'apad', '-shortest',
  '-movflags', '+faststart', comparison]);
console.log({original, originalBytes:statSync(original).size, web, webBytes:statSync(web).size, comparison});
