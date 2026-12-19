import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

export async function openColdGift(page, url, mbps) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline:false, latency:150, downloadThroughput:mbps * 125000,
    uploadThroughput:95000, connectionType:'cellular4g',
  });
  let earlyRequests = 0;
  const beforeTap = request => {
    if (request.resourceType() === 'media' || new URL(request.url()).pathname.endsWith('/open')) earlyRequests++;
  };
  page.on('request', beforeTap);
  await page.goto(url);
  await expect(page.locator('.gift-open')).toBeVisible();
  await page.locator('.gift-cover').evaluate(image => image.decode());
  await expect(page.locator('.gift-cover')).toBeVisible();
  const coverRequests = await page.locator('.gift-cover').evaluate(image =>
    performance.getEntriesByName(image.currentSrc, 'resource').length);
  assert.equal(coverRequests, 1, 'Reuse the initial cover when the player loads');
  await expect(page.locator('#gift-card')).toBeEmpty();
  await page.evaluate(() => {
    const stage = document.querySelector('.gift-stage');
    const stats = stage.stats = {breaks:[], frames:0, maxDrift:0};
    stage.addEventListener('click', () => { stats.tap = performance.now(); }, {once:true, capture:true});
    const observer = new MutationObserver(() => {
      const card = stage.querySelector('funny-birthday');
      if (!card?.video) return;
      observer.disconnect();
      const {video, audio} = card;
      const start = () => {
        if (video.paused || video.playbackRate !== 1 || video.readyState < 3 || stats.start) return;
        stats.start = performance.now();
        stats.buffer = video.buffered.start(0) <= .05 ? video.buffered.end(0) / video.duration : 0;
      };
      video.addEventListener('playing', start);
      video.addEventListener('ratechange', start);
      video.addEventListener('ended', () => { stats.end = performance.now(); });
      audio.addEventListener('playing', () => { stats.music ??= performance.now(); });
      for (const track of [video, audio]) {
        for (const event of ['waiting','seeking','pause','ratechange']) {
          track.addEventListener(event, () => {
            if (stats.start && !track.ended && !(event === 'ratechange' && track.playbackRate === 1))
              stats.breaks.push(track.tagName + ' ' + event);
          });
        }
      }
      let last = -1;
      function frame(now, {mediaTime}) {
        if (mediaTime < last) stats.breaks.push('frame rewind');
        last = mediaTime;
        if (stats.start) {
          stats.frames++;
          stats.maxDrift = Math.max(stats.maxDrift, Math.abs(audio.currentTime - video.currentTime));
        }
        video.requestVideoFrameCallback(frame);
      }
      video.requestVideoFrameCallback(frame);
    });
    observer.observe(stage, {childList:true, subtree:true});
  });
  page.off('request', beforeTap);
  assert.equal(earlyRequests, 0, 'Private message and media must wait for the tap');
}

export async function checkGiftPlayback(film, mbps) {
  await expect.poll(() => film.evaluate(card => card.audio.ended), {timeout:7500}).toBe(true);
  const stats = await film.evaluate(card => {
    const {tap,start,end,music,buffer,breaks,frames,maxDrift} = card.closest('.gift-stage').stats;
    return {beforeTapMs:Math.round(tap), startMs:Math.round(start-tap), buffer,
      offsetMs:Math.round(music-start), elapsedMs:Math.round(end-start),
      audioSeconds:card.audio.currentTime, frames, maxDrift, breaks};
  });
  console.log('Cold gift', mbps, 'Mbps', stats);
  assert.ok(stats.startMs > 0 && stats.startMs < 3000, 'Gift must start within 3 s of the tap');
  assert.ok(stats.buffer >= .4);
  assert.ok(Math.abs(stats.offsetMs) < 150);
  assert.ok(stats.frames > 0 && stats.maxDrift < .15);
  assert.ok(Math.abs(stats.elapsedMs - 10000) < 500);
  assert.ok(stats.audioSeconds >= 14.9);
  assert.deepEqual(stats.breaks, []);
}
