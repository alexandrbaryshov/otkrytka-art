import test from 'node:test';
import assert from 'node:assert/strict';

const base = new URL(process.env.OTDUSHI_TEST_URL);
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname));

function client() {
  const cookies = new Map();
  return async (path, data, extra = {}) => {
    const headers = { Origin: base.origin, Cookie: [...cookies].map(([k,v]) => k+'='+v).join('; '), ...extra };
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(new URL(path, base), {
      method: data === undefined ? 'GET' : 'POST', headers, body: data === undefined ? undefined : JSON.stringify(data),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(';')[0];
      const at = pair.indexOf('=');
      cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return response;
  };
}

test('Attribution, deduplicated views and anonymous preview requests stay distinct', async () => {
  const owner = client(), author = client(), outsider = client();
  assert.equal((await owner('/api/admin/login', { email:'owner@example.test', password:process.env.TEST_OWNER_PASSWORD })).status, 200);
  const report = async () => (await (await owner('/api/admin/report?days=1')).json()).activity;
  const before = await report();
  const fromEmail = r => r.sources.find(s => s.source === 'email') || { visits: 0, drafts: 0 };
  const previewCount = r => r.actions.find(s => s.kind === 'preview')?.observations || 0;
  const botCount = r => r.previews.find(s => s.surface === 'recipient')?.requests || 0;
  const tag = 'do-not-retain-this@example.invalid';
  await author('/?utm_source=email&utm_campaign=' + encodeURIComponent(tag));
  await author('/api/metrics/visit/store', {});
  await author('/api/metrics/visit/store', {});
  const card = await (await author('/api/drafts', { mode:'personal', theme:'soviet', holiday:'birthday' })).json();
  assert.ok(card.id);
  const preview = '/api/metrics/action/preview/' + card.id;
  assert.equal((await author(preview, {})).status, 204);
  assert.equal((await author(preview, {})).status, 204);
  await outsider('/');
  assert.equal((await outsider(preview, {})).status, 404);
  const automation = client();
  const autoResponse = await automation('/gift/' + card.id, undefined, { 'User-Agent': 'TelegramBot (link preview)' });
  assert.ok(!autoResponse.headers.getSetCookie().some(line => line.startsWith('ot_visit=')));
  await automation('/api/metrics/visit/recipient', {}, { 'User-Agent': 'TelegramBot (link preview)' });
  const privateView = await client()('/?utm_source=vk', undefined, { DNT:'1' });
  assert.ok(!privateView.headers.getSetCookie().some(line => line.startsWith('ot_browser=')));
  const after = await report();
  assert.equal(fromEmail(after).visits - fromEmail(before).visits, 1);
  assert.equal(fromEmail(after).drafts - fromEmail(before).drafts, 1);
  assert.equal(previewCount(after) - previewCount(before), 1);
  assert.equal(botCount(after) - botCount(before), 1);
  assert.ok(!JSON.stringify(after).includes(tag));
  assert.ok(!JSON.stringify(after).includes(card.id));
  const cohort = after.cohorts.find(row => row.kind === 'visits' && row.days === 365);
  assert.ok(cohort && cohort.size >= 1);
  assert.equal(cohort.eligible, 0, 'A newly seeded installation has no mature 365-day cohort');
  const { monitor } = await (await owner('/api/admin/report?days=1')).json();
  assert.ok(Number(monitor.http) >= 5);
  assert.ok(Number(monitor.latest.rss_mib) > 0);
  assert.ok(Number(monitor.peak.h5) >= Number(monitor.peak.h1));
  assert.ok(monitor.p95);
});
