import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

export async function checkMobileLoading(browser, base) {
  const mobile = { baseURL:base.origin, viewport:{width:390,height:844}, isMobile:true, hasTouch:true, locale:'ru-RU' };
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

    assert.deepEqual(errors,[]);
    console.log('No-script carousel, retries, '+examples.length+' examples at five sizes and home Back verified');
  } finally {
    await page.close();
  }
}
