import { test } from 'node:test';
import assert from 'node:assert/strict';

const base = process.env.OTDUSHI_TEST_URL;
async function html(path) {
  const response = await fetch(base + path);
  assert.equal(response.status, 200);
  return response.text();
}

test('The initial HTML contains the chosen carousel and usable links before scripts run', async () => {
  for (const [holiday,theme,cover] of [
    ['christmas','christmas-fairy-tale','christmas/christmas-fairy-tale.webp'],
    ['new-year','fire-goat','new-year/fire-goat/cover.webp'],
    ['new-year','anime','new-year/anime/anime-new-year.webp'],
    ['birthday','paper-cake','birthday/paper-cake/cover.webp'],
    ['birthday','anime','birthday/anime/anime-birthday-cover.webp'],
    ['wedding','wedding-cats','wedding/cats/cover.webp'],
  ]) {
    const page = await html('/catalog?mode=personal&holiday='+holiday+'&selected='+theme);
    assert.match(page, /<body data-step="cards">/);
    assert.doesNotMatch(page, /src="\/(?:app|player|content)\.js"|href="\/player\.css"|<ul><li><a class="text-button"/);
    const active = page.match(/<button type="button" class="carousel-card[^"]*is-current"[\s\S]*?<\/button>/)?.[0];
    assert.ok(active?.includes('data-id="'+theme+'"'));
    assert.ok(active.includes('fetchpriority="high" src="/assets/cards/'+cover+'"'));
    assert.ok(active.includes('--cover-background:url(\'data:image/webp;base64,'));
    const next = page.match(/id="theme-next" href="([^"]+)"/)[1].replaceAll('&amp;','&');
    const example = await html(next);
    assert.ok(example.includes('data-theme="'+theme+'"'));
    assert.ok(example.includes('data-holiday="'+holiday+'"'));
    const back = example.match(/id="demo-back" href="([^"]+)"/)[1].replaceAll('&amp;','&');
    const url = new URL(back,base);
    assert.equal(url.pathname,'/catalog');
    assert.equal(url.searchParams.get('holiday'),holiday);
    assert.equal(url.searchParams.get('selected'),theme);
  }
});

test('The picker keeps an older draft edition while the public page uses the published one', async () => {
  const draft = 'A'.repeat(32);
  const markup = await html('/catalog?mode=team&holiday=birthday&theme=anime&edition=2&edit='+draft);
  const next = markup.match(/id="theme-next" href="([^"]+)"/)[1].replaceAll('&amp;','&');
  const sample = await html(next);
  assert.ok(sample.includes('data-theme="anime" data-edition="2"'));
  const back = new URL(sample.match(/id="demo-back" href="([^"]+)"/)[1].replaceAll('&amp;','&'),base);
  assert.equal(back.searchParams.get('edit'),draft);
  assert.equal(back.searchParams.get('edition'),'2');
  assert.equal(back.searchParams.get('mode'),'team');
  const direct = await html('/catalog/anime?holiday=new-year&edition=2');
  assert.match(direct, /class="demo-poster" src="\/assets\/cards\/new-year\/anime\/anime-new-year\.webp"/);
});

test('Birthday lists the paper cake only, keeping handmade for New Year', async () => {
  for(const path of ['/catalog','/catalog?holiday=birthday','/catalog?mode=personal&holiday=birthday&selected=handmade']) {
    const page=await html(path);
    assert.doesNotMatch(page,/data-id="handmade"/);
    assert.match(page,/data-id="paper-cake"/);
  }
  assert.match(await html('/catalog?holiday=new-year'),/data-id="handmade"/);
  assert.equal((await fetch(base+'/catalog/handmade?holiday=birthday')).status,404);
  const sitemap=await html('/sitemap.xml');
  assert.doesNotMatch(sitemap,/handmade\?holiday=birthday/);
  assert.match(sitemap,/paper-cake\?holiday=birthday/);
  assert.match(sitemap,/handmade\?holiday=new-year/);
});
