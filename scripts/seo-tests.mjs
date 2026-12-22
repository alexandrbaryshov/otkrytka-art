import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../public/templates.js';
import { sitemap } from '../server/seo.mjs';

const { origin } = new URL(process.env.OTDUSHI_TEST_URL);
const get = path => fetch(origin + path, { headers: { DNT: '1' }, redirect: 'manual' });
const locations = xml => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);

test('Only public canonical pages and available examples appear in the sitemap', async () => {
  const robots = await (await get('/robots.txt')).text();
  assert.ok(robots.includes('Sitemap: ' + origin + '/sitemap.xml'));
  assert.match(robots, /User-agent: \*\nAllow: \/\n/);
  for (const path of ['/api/', '/gift/', '/manage/', '/orders/', '/my', '/recover', '/support'])
    assert.ok(robots.includes('Disallow: ' + path));

  const urls = locations(await (await get('/sitemap.xml')).text());
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(urls.includes(origin + '/'));
  assert.ok(urls.includes(origin + '/catalog'));
  for (const holiday of ['birthday', 'christmas', 'new-year', 'wedding'])
    assert.ok(urls.includes(origin + '/catalog?holiday=' + holiday));
  assert.ok(urls.includes(origin + '/catalog/ded-moroz?holiday=new-year'));
  assert.ok(urls.includes(origin + '/catalog/fire-goat?holiday=new-year'));
  assert.ok(urls.includes(origin + '/catalog/anime?holiday=birthday'));
  assert.ok(urls.includes(origin + '/catalog/anime?holiday=new-year'));
  assert.ok(urls.every(url => url.startsWith(origin + '/') && /^\/(?:catalog(?:\/[\w-]+)?(?:\?holiday=[\w-]+)?)?$/.test(url.slice(origin.length))));
  const removed = sitemap(origin, catalog.filter(entry => entry.holiday !== 'christmas'));
  assert.ok(!removed.includes('christmas'));
});

test('The server renders titles, descriptions, JSON-LD and links without JavaScript', async () => {
  const titles = new Set(), descriptions = new Set();
  // The parallel publisher test takes hero offline briefly.
  for (const url of locations(sitemap(origin, catalog)).filter(url => !url.includes('/hero?'))) {
    const response = await get(url.slice(origin.length));
    assert.equal(response.status, 200, url);
    assert.equal(response.headers.get('x-robots-tag'), null);
    const html = await response.text();
    assert.ok(html.includes('<link rel="canonical" href="' + url + '">'), url);
    assert.ok(html.includes('<meta property="og:url" content="' + url + '">'));
    const info = html.match(/<section class="catalog-info">([\s\S]*?)<\/section>/)?.[1];
    const title = html.match(/<title>(.*?)<\/title>/)?.[1];
    const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1];
    assert.ok(title && !titles.has(title), title);
    assert.ok(description && !descriptions.has(description), description);
    titles.add(title);
    descriptions.add(description);
    assert.ok(info?.includes(description));
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
    assert.equal(data.url, url);
    assert.equal(data.description, description);
    assert.ok(html.includes('<meta property="og:image" content="' + data.image + '">'));
    if (url === origin + '/') {
      assert.equal(data['@type'], 'WebSite');
      assert.ok(info.includes('href="/catalog?holiday=christmas"'));
    } else {
      assert.equal(data.breadcrumb.itemListElement.at(-1).item, url);
      for (const entry of data.mainEntity.itemListElement || [])
        assert.ok(info.includes('href="' + entry.url.slice(origin.length) + '"'));
    }
  }
});

test('Aliases resolve to the right occasion and private links stay out of search', async () => {
  const alias = await (await get('/catalog/christmas-paper?utm_source=test')).text();
  assert.ok(alias.includes('rel="canonical" href="' + origin + '/catalog/christmas-paper?holiday=christmas"'));
  const selected = await (await get('/catalog?holiday=new-year&selected=anime&yclid=123')).text();
  assert.ok(selected.includes('rel="canonical" href="' + origin + '/catalog?holiday=new-year"'));
  assert.equal((await get('/catalog/anime?holiday=christmas')).status, 404);
  assert.equal((await get('/catalog?holiday=unknown')).status, 404);
  assert.equal((await get('/catalog?holiday=christmas&holiday=birthday')).status, 404);
  for (const path of ['/catalog?holiday=christmas&edit=abc', '/?mode=personal', '/create/abc', '/orders/abc',
    '/manage/abc', '/gift/abc', '/recover', '/my', '/support', '/admin', '/publisher', '/api/config']) {
    const response = await get(path);
    assert.match(response.headers.get('x-robots-tag'), /noindex/);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.ok(!(await response.text()).includes('application/ld+json'));
  }
});

test('Public media are cacheable and video supports partial requests', async () => {
  const path = '/assets/cards/christmas/christmas-paper.mp4';
  const clip = await fetch(origin + path, { headers: { Range: 'bytes=0-99' } });
  assert.equal(clip.status, 206);
  assert.equal((await clip.arrayBuffer()).byteLength, 100);
  const image = await get(path.replace('.mp4', '.webp'));
  assert.equal(image.status, 200);
  await image.arrayBuffer();
  for (const media of [clip, image]) {
    assert.match(media.headers.get('cache-control'), /public, max-age=[1-9]\d*, must-revalidate/);
    assert.ok(media.headers.get('etag'));
    assert.ok(media.headers.get('last-modified'));
  }
  const revalidated = await fetch(image.url, { headers: {
    'Cache-Control': 'max-age=0', 'If-None-Match': image.headers.get('etag'),
  } });
  assert.equal(revalidated.status, 304);
});
