import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { expect } from '@playwright/test';

// Hold bytes on the wire: going offline alone can leave the full film buffered.
export async function checkFilmInterruption(browser, mobile) {
  const page = await browser.newPage(mobile);
  const start = Promise.withResolvers();
  const release = Promise.withResolvers();
  const restore = Promise.withResolvers();
  const server = createServer(async (request, response) => {
    const video = request.url.endsWith('.mp4');
    // Keep the origin's audio range support so a seek does not restart the track.
    const headers = !video && request.headers.range ? {Range:request.headers.range} : {};
    const file = await fetch(new URL(request.url, mobile.baseURL), {headers});
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!video) {
      for (const key of ['content-type','accept-ranges','content-range']) {
        if (file.headers.has(key)) response.setHeader(key, file.headers.get(key));
      }
      response.writeHead(file.status, {'Content-Length':bytes.length});
      response.end(bytes);
      return;
    }
    const offset = Number(request.headers.range?.match(/bytes=(\d+)/)?.[1] || 0);
    const first = Math.floor(bytes.length * .3);
    const split = Math.floor(bytes.length * .55);
    response.writeHead(206, {
      'Content-Type':'video/mp4', 'Accept-Ranges':'bytes',
      'Content-Length':bytes.length-offset,
      'Content-Range':`bytes ${offset}-${bytes.length-1}/${bytes.length}`,
    });
    await start.promise;
    if (offset < first) response.write(bytes.subarray(offset, first));
    await release.promise;
    if (offset < split) response.write(bytes.subarray(Math.max(first, offset), split));
    await restore.promise;
    response.end(bytes.subarray(Math.max(offset,split)));
  });
  try {
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    await page.goto('http://127.0.0.1:'+server.address().port+'/catalog/funny?holiday=birthday',{waitUntil:'networkidle'});
    const card = page.locator('#demo-card funny-birthday');
    await card.locator('button').first().tap();
    const loader = card.locator('.film-loading');
    assert.match(await loader.locator('img').evaluate(img=>getComputedStyle(img).filter), /blur\(7px\)/);
    await expect(loader.locator('div')).toHaveCSS('opacity','1');
    await page.waitForTimeout(1500);
    assert.ok(await card.evaluate(el=>el.audio.paused && !el.audio.currentTime));
    start.resolve();
    await expect.poll(()=>card.evaluate(el=>el.video.buffered.length)).toBeGreaterThan(0);
    await page.waitForTimeout(4500);
    assert.ok(await card.evaluate(el=>el.video.buffered.end(0) < el.video.duration * .4 &&
      !el.video.currentTime && !el.audio.currentTime && el.audio.paused));
    await expect(loader).toBeVisible();
    release.resolve();
    await expect.poll(()=>card.evaluate(el=>el.audio.currentTime)).toBeGreaterThan(.1);
    await page.context().setOffline(true);
    await expect(loader).toBeVisible({timeout:10000});
    const stopped = await card.evaluate(el=>el.audio.currentTime);
    await page.waitForTimeout(1200);
    assert.equal(await card.evaluate(el=>el.audio.currentTime),stopped);
    await page.context().setOffline(false);
    restore.resolve();
    await expect(loader).toHaveCount(0);
    await expect.poll(()=>card.evaluate(el=>el.audio.currentTime)).toBeGreaterThan(stopped+.5);
    const drift = await card.evaluate(el=>Math.abs(el.audio.currentTime-el.querySelector('video').currentTime));
    console.log('Film resumed', {stopped, drift});
    assert.ok(drift < .1);
  } finally {
    start.resolve();
    release.resolve();
    restore.resolve();
    await page.close();
    server.close();
    server.closeAllConnections();
  }
}
