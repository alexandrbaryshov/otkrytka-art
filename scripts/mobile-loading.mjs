import { checkFilmInterruption } from './film-interruption.mjs';
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

export async function checkMobileLoading(browser, base) {
  const mobile = { baseURL:base.origin, viewport:{width:390,height:844}, isMobile:true, hasTouch:true, locale:'ru-RU' };
  await checkFilmInterruption(browser, mobile);
  await checkGoatAudio(browser, mobile);
  await checkFilm4G(browser, mobile, '/catalog/funny?holiday=birthday');
  for (const theme of ['fire-goat', 'anime', 'ded-moroz']) {
    await checkFilm4G(browser, mobile, '/catalog/' + theme + '?holiday=new-year');
  }
  await checkFilm4G(browser, mobile, '/catalog/funny?holiday=birthday', 1875000);
  const cake = await browser.newPage({...mobile,javaScriptEnabled:false});
  try {
    await cake.goto('/catalog?mode=personal&holiday=birthday&selected=paper-cake');
    const image = cake.locator('.is-current[data-id="paper-cake"] .cover-image');
    await expect(image).toBeVisible();
    for (const [width,height] of [[390,844],[1366,768]]) {
      await cake.setViewportSize({width,height});
      assert.ok(await image.evaluate(img => {
        const frame = img.parentElement;
        return img.naturalWidth*4===img.naturalHeight*3 && img.naturalWidth>0 &&
          img.offsetWidth===frame.clientWidth && img.offsetHeight===frame.clientHeight &&
          getComputedStyle(img).objectFit==='cover';
      }), 'Paper cake cover must fill the frame');
    }
  } finally { await cake.close(); }
  const path = '/catalog?mode=personal&holiday=christmas';
  const current = '#cards-track .is-current img';
  const plain = await browser.newPage({...mobile,javaScriptEnabled:false});
  try {
    await plain.goto(path);
    await expect(plain.locator('.carousel-card')).toHaveCount(5);
    await expect(plain.locator(current)).toBeVisible();
    assert.ok(await plain.locator(current).evaluate(img=>img.naturalWidth>0));
    await plain.locator('.carousel-next').tap();
    await expect(plain.locator(current)).toHaveAttribute('src',/christmas-fairy-tale/);
    await plain.locator('#theme-next').tap();
    await expect(plain.locator('.demo-poster')).toHaveAttribute('src',/christmas-fairy-tale/);
    await plain.locator('#demo-back').tap();
    await expect(plain.locator(current)).toHaveAttribute('src',/christmas-fairy-tale/);
  } finally {
    await plain.close();
  }

  const page = await browser.newPage(mobile);
  const media = [], errors = [];
  page.on('pageerror', error=>errors.push(error.message));
  page.on('request', request=>{
    if (/\.(mp[34]|m4a)(\?|$)/.test(request.url())) media.push(request.url());
  });
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions',{
      offline:false, latency:150, downloadThroughput:200000, uploadThroughput:95000, connectionType:'cellular4g',
    });
    await page.goto(path);
    const cover = page.locator(current);
    await expect(cover).toBeVisible();
    const stats = await page.evaluate(()=>{
      const resources = performance.getEntriesByType('resource');
      const images = resources.filter(r=>r.name.includes('/assets/cards/'));
      const hero = images.find(r=>r.name.includes('christmas-watercolor'));
      return {
        covers:images.length, requests:resources.length,
        bytes:resources.reduce((sum,r)=>sum+r.encodedBodySize,0),
        heroMs:Math.round(hero.responseEnd),
        extra:resources.filter(r=>/player\.|birthday|arrival|api\/config/.test(r.name)).map(r=>r.name),
      };
    });
    assert.equal(stats.covers,3);
    assert.deepEqual(stats.extra,[]);
    assert.ok(stats.bytes < 370000, 'Cold mobile Christmas requests exceeded 370 kB excluding HTML');
    console.log('Mobile Christmas resources with 150 ms latency, 1.6 Mbps',stats);
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    let attempts = 0;
    await page.route('**/christmas-paper.webp*', route => ++attempts === 1 ? route.abort() : route.continue());
    await page.goto(path+'&selected=christmas-paper');
    await expect.poll(()=>cover.evaluate(img=>img.naturalWidth)).toBeGreaterThan(100);
    assert.equal(attempts,2);
    await page.unrouteAll();

    await page.setViewportSize(mobile.viewport);
    const xml = await (await page.request.get('/sitemap.xml')).text();
    const examples = [...xml.matchAll(/<loc>([^<]+\/catalog\/[^<]+)<\/loc>/g)];
    assert.ok(examples.length);
    for (const [,url] of examples) {
      const target = new URL(url);
      assert.equal(target.origin,base.origin);
      await page.goto(url);
      const holiday = target.searchParams.get('holiday');
      const theme = target.pathname.split('/').at(-1);
      await expect(page.locator('#demo-card')).toHaveAttribute('data-greeting',holiday+'-'+theme);
      const back = new URL(await page.locator('#demo-back').getAttribute('href'),base);
      assert.equal(back.searchParams.get('holiday'),holiday);
      assert.equal(back.searchParams.get('selected'),theme);
      await page.evaluate(()=>document.fonts.ready);
      for (const [width,height] of [[320,568],[360,640],[390,844],[412,915],[1366,768]]) {
        await page.setViewportSize({width,height});
        const fits = await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
          document.querySelector('#demo-personalize').getBoundingClientRect().bottom<=innerHeight+1);
        assert.ok(fits, url+' does not fit '+width+'x'+height);
      }
    }
    await page.setViewportSize(mobile.viewport);
    await page.goto('/');
    await page.waitForSelector('#featured-cards[data-ready]');
    assert.deepEqual(media,[]);
    await page.locator('#featured-cards .current').tap();
    await expect(page.locator('#featured-preview')).toBeVisible();
    await page.goBack();
    await expect(page.locator('#featured-preview')).toBeHidden();
    await page.goto('/catalog/nutcracker?holiday=new-year');
    const demo = page.locator('#demo-card');
    await demo.getByRole('button', {name:'Открыть открытку'}).tap();
    await expect(demo.getByRole('button')).toHaveCount(1);
    await expect(demo.locator('video')).toBeInViewport({ratio:.99});
    assert.equal((await demo.locator('video').boundingBox()).width, mobile.viewport.width);

    await page.goto('/catalog?mode=personal&holiday=new-year&selected=nutcracker');
    const url = page.url();
    const viewer = page.locator('#catalog-preview');
    let resume;
    const delay = new Promise(resolve => { resume = resolve; });
    await page.route('**/catalog-preview.js', async route => {
      await delay;
      await route.continue();
    }, {times:1});
    await page.locator('#theme-next').tap();
    await expect(viewer.locator('.demo-poster')).toBeVisible();
    await expect(viewer.locator('.loading-orbit svg')).toHaveCount(3);
    await expect(viewer.locator('.demo-poster')).toHaveCSS('filter', /blur\(7px\)/);
    await viewer.locator('.preview-back').tap();
    await expect(viewer).toHaveCount(0);
    resume();
    await page.locator('#theme-next').tap();
    const video = viewer.locator('video');
    const actions = viewer.locator('.preview-actions');
    await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(.1);
    assert.equal(page.url(),url);
    assert.ok(await viewer.locator('owl-new-year').evaluate(card => !card.audio.paused && !card.audio.muted));
    await expect(viewer.getByRole('button')).toHaveCount(1);
    await expect(video).toBeInViewport({ratio:.99});
    await video.evaluate(v => { v.currentTime = v.duration - .4; });
    await expect(viewer.locator('.new-year-message')).toBeVisible();
    const revealed = Date.now();
    await expect(actions).toBeHidden();
    await expect(actions).toBeVisible({timeout:6000});
    assert.ok(Math.abs(Date.now() - revealed - 4500) < 650);
    await expect(demo).toHaveCSS('filter',/blur/);
    for (const [width,height] of [[320,568],[360,640],[412,915],[844,390],[390,844]]) {
      await page.setViewportSize({width,height});
      for (const button of await actions.getByRole('button').all()) {
        await expect(button).toBeInViewport({ratio:1});
      }
    }
    await page.touchscreen.tap(40,220);
    await expect(actions).toBeHidden();
    await expect(demo).toHaveCSS('filter','none');
    await page.touchscreen.tap(40,220);
    await expect(actions).toBeVisible();
    await viewer.getByRole('button',{name:/Воспроизвести заново/}).tap();
    await expect(actions).toBeHidden();
    await expect.poll(() => video.evaluate(v => !v.paused && v.currentTime > 0 && v.currentTime < 2)).toBe(true);
    await viewer.locator('.preview-back').tap();
    await expect(viewer).toHaveCount(0);
    await expect(page.locator('#cards-track .is-current')).toHaveAttribute('data-id','nutcracker');
    await expect(page.locator('#theme-next')).toBeFocused();
    assert.deepEqual(errors,[]);
    console.log('No-script carousel, retries, '+examples.length+' examples at five sizes and home Back verified');
  } finally {
    await page.close();
  }
}

// A fresh context per example prevents previous catalogue visits warming the cache.
export async function checkFilm4G(browser, mobile, url, downloadThroughput = 200000) {
  const page = await browser.newPage(mobile);
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline:false, latency:150, downloadThroughput, uploadThroughput:95000, connectionType:'cellular4g',
    });
    const media = [];
    page.on('request', req => {
      if (/\.(mp4|m4a|mp3)$/i.test(new URL(req.url()).pathname)) media.push(req.url());
    });
    await page.goto(url, {waitUntil:'networkidle'});
    assert.deepEqual(media, [], 'No media before opening ' + url);
    const demo = page.locator('#demo-card');
    await demo.evaluate(root => {
      root.addEventListener('click', () => { root.start = performance.now(); }, {once:true, capture:true});
      root.waits = 0;
      const audio = root.querySelector('funny-birthday, owl-new-year').audio;
      root.breaks = [];
      audio.addEventListener('playing', () => { root.musicStart ??= performance.now(); });
      for (const event of ['pause', 'waiting', 'seeking', 'ratechange']) {
        audio.addEventListener(event, () => {
          if (root.musicStart && !audio.ended) root.breaks.push(event);
        });
      }
      const video = root.querySelector('video');
      let last = -1;
      function trackFrame(now, frame) {
        if (frame.mediaTime < last) root.breaks.push('frame rewind');
        last = frame.mediaTime;
        video.requestVideoFrameCallback(trackFrame);
      }
      video.requestVideoFrameCallback(trackFrame);
      video.addEventListener('ratechange', () => {
        if (root.playing && video.playbackRate !== 1) root.breaks.push('video rate');
      });
      // A zero-rate playing event only primes the download.
      const markStart = ({target}) => {
        if (target.tagName === 'VIDEO' && target.playbackRate && !target.paused && target.readyState >= 3 && !root.playing) {
          root.playing = performance.now();
          root.bufferedFraction = target.buffered.end(0) / target.duration;
        }
      };
      root.addEventListener('playing', markStart, true);
      root.addEventListener('ratechange', markStart, true);
      root.addEventListener('waiting', e => {
        if (root.playing && e.target.tagName === 'VIDEO') root.waits++;
      }, true);
      root.addEventListener('ended', e => {
        if (e.target.tagName === 'VIDEO') root.endTime = performance.now();
      }, true);
    });
    await demo.locator('button').first().tap();
    await page.waitForFunction(() => document.querySelector('#demo-card').endTime, null, {timeout:16000});
    const stats = await demo.evaluate(root => {
      const video = root.querySelector('video');
      return {bufferedFraction:root.bufferedFraction, breaks:root.breaks, musicOffset:Math.round(root.musicStart-root.playing),
        startMs:Math.round(root.playing-root.start), waits:root.waits,
        elapsedMs:Math.round(root.endTime-root.playing), duration:video.duration, src:video.currentSrc};
    });
    console.log('Cold 4G', url, downloadThroughput, stats);
    // The approved 720×1080 snow scene has its own measured mobile limits.
    const snowScene = url === '/catalog/ded-moroz?holiday=new-year';
    const startLimit = snowScene ? 3500 : 3000;
    assert.ok(stats.startMs > 0 && stats.startMs < startLimit);
    assert.ok(stats.bufferedFraction >= .4);
    assert.equal(stats.waits, 0);
    assert.deepEqual(stats.breaks, []);
    assert.ok(Math.abs(stats.musicOffset) < 150);
    assert.ok(Math.abs(stats.elapsedMs - stats.duration * 1000) < 500);
    if (url.includes('/funny?')) {
      const film = demo.locator('funny-birthday');
      await expect(film.locator('.birthday-film-message')).toBeVisible();
      assert.ok(await film.evaluate(el => !el.audio.paused && !el.audio.loop &&
        Math.abs(el.audio.duration - 15) < .1 && Math.abs(el.audio.currentTime - 10) < 1));
      await expect.poll(() => film.evaluate(el => el.audio.ended && el.audio.paused), {timeout:7500}).toBe(true);
      await page.waitForTimeout(600);
      assert.ok(await film.evaluate(el => el.audio.ended && el.audio.currentTime >= 14.9));
    }
    if (snowScene) {
      const film = demo.locator('owl-new-year');
      await expect(film.locator('.new-year-message')).toBeVisible({timeout:500});
      assert.ok(await film.evaluate(el => !el.audio.paused && Math.abs(el.audio.currentTime - 10) < .5 &&
        Math.abs(el.audio.duration - 15) < .1));
      await expect.poll(() => film.evaluate(el => el.audio.ended), {timeout:7500}).toBe(true);
    }
    if (url.includes('/fire-goat?')) {
      const delay = await demo.evaluate(async root => {
        const el = root.querySelector('owl-new-year');
        while (el.message.hidden && performance.now()-root.endTime < 3000)
          await new Promise(resolve => setTimeout(resolve, 25));
        return performance.now()-root.endTime;
      });
      assert.ok(delay >= 1400 && delay < 2100);
      await expect(demo.locator('.new-year-message')).toBeVisible();
      assert.ok(await demo.locator('owl-new-year').evaluate(el =>
        !el.audio.paused && Math.abs(el.audio.currentTime-11.5)<0.5 && Math.abs(el.audio.duration-15)<0.1));
    }
    await page.waitForTimeout(1200);
    assert.deepEqual(await demo.evaluate(root => root.breaks), []);
    const range = await page.request.get(stats.src, {headers:{Range:'bytes=0-8191'}});
    assert.equal(range.status(), 206);
    assert.ok((await range.body()).includes(Buffer.from('moov')), 'Missing faststart');
    const bytes = Number(range.headers()['content-range'].split('/')[1]);
    const byteLimit = snowScene ? 1406894 : 125000 * stats.duration;
    assert.ok(bytes <= byteLimit, 'MP4 exceeds ' + byteLimit + ' bytes');
  } finally {
    await page.close();
  }
}

export async function checkGoatAudio(browser, mobile) {
  const page = await browser.newPage(mobile);
  try {
    // Let the video arrive first. The previous timeupdate handler repeatedly sought the mix.
    await page.route('**/mix.m4a', async route => {
      await new Promise(resolve => setTimeout(resolve, 1300));
      await route.continue();
    });
    await page.goto('/catalog/fire-goat?holiday=new-year');
    const card = page.locator('#demo-card owl-new-year');
    await page.locator('#demo-card button').first().tap();
    await card.evaluate(el => {
      const audio = el.audio;
      el.interruptions = [];
      for (const event of ['seeking', 'waiting', 'pause']) {
        audio.addEventListener(event, () => {
          if (audio.currentTime > 0 && !audio.ended) el.interruptions.push(event);
        });
      }
    });
    await expect.poll(() => card.evaluate(el => el.audio.ended), {timeout:21000}).toBe(true);
    assert.deepEqual(await card.evaluate(el => el.interruptions), []);
    assert.ok(await card.evaluate(el => el.querySelector('video').ended && !el.message.hidden));
  } finally {
    await page.close();
  }
}
