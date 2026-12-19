import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';

const base = new URL(process.env.OTDUSHI_TEST_URL || 'http://127.0.0.1:3000');
if (!['127.0.0.1', '[::1]', 'localhost'].includes(base.hostname)) {
  throw new Error('Run acceptance checks against a disposable loopback server.');
}

// Use independent cookie jars for the author, participant and gift recipient.
function browser() {
  const cookies = new Map();
  return async (path, method = 'GET', data) => {
    const url = new URL(path, base);
    assert.equal(url.origin, base.origin, 'Requests must stay on the local server');
    const headers = {
      Origin: base.origin,
      Cookie: [...cookies].map(([name, value]) => name + '=' + value).join('; '),
    };
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(url, {
      method, headers, redirect: 'manual',
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
    for (const item of response.headers.getSetCookie()) {
      const pair = item.split(';')[0];
      const separator = pair.indexOf('=');
      cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    return response;
  };
}

async function success(response) {
  const text = await response.text();
  assert.ok(response.ok, 'Unexpected HTTP ' + response.status + ': ' + text.slice(0, 500));
  return JSON.parse(text);
}

async function denied(response) {
  assert.ok([401, 403, 404].includes(response.status), 'Access unexpectedly returned ' + response.status);
}

function api(url) {
  return '/api' + new URL(url, base).pathname;
}

let paymentMode;
before(async () => {
  const config = await success(await browser()('/api/config'));
  assert.ok(['test', 'disabled'].includes(config.payments), 'A live checkout is enabled. Use a test server.');
  paymentMode = config.payments;
});

async function newDraft(author, mode) {
  const draft = await success(await author('/api/drafts', 'POST', {
    mode, theme: 'paper-cake', holiday: 'birthday',
  }));
  const route = '/api/drafts/' + draft.id;
  const input = { name: 'Лера', signature: 'Саша', message: 'Помнишь нашу поездку?', version: draft.version };
  const updated = await success(await author(route, 'PATCH', input));
  assert.notEqual(updated.version, draft.version);
  return { route, updated };
}

async function createOrder(author, route, version) {
  return success(await author(route + '/order', 'POST', {version, email: 'author@example.invalid'}));
}

async function confirmTestOrder(author, order) {
  const orderApi = api(order.orderUrl);
  const checkout = order.url ? order : await success(await author(orderApi + '/pay', 'POST', {}));
  const testBank = new URL(checkout.url, base);
  assert.equal(testBank.origin, base.origin);
  assert.match(testBank.pathname, /^\/test-bank\//);
  assert.equal((await author(testBank.href)).status, 200);
  await denied(await browser()(orderApi + '/test-payment', 'POST', {result: 'success'}));
  for (let retry = 0; retry < 2; retry++) {
    const result = await author(orderApi + '/test-payment', 'POST', {result: 'success'});
    assert.ok(result.ok, 'An identical test-payment result is idempotent');
  }
}

test('Only the author can restore or edit a draft and stale edits cannot overwrite it', async () => {
  const author = browser();
  const { route, updated } = await newDraft(author, 'personal');
  const stranger = browser();
  await denied(await stranger(route));
  await denied(await stranger(route, 'PATCH', {version: updated.version, name: 'Другое имя'}));
  const stale = await author(route, 'PATCH', { version: updated.version - 1, name: 'Старое имя' });
  assert.equal(stale.status, 409);
  const current = await success(await author(route));
  assert.equal(current.name, 'Лера');
  assert.equal(current.signature, 'Саша');
});

test('A personal publication is private until consciously opened and thank-you is idempotent', async (t) => {
  const author = browser();
  const { route, updated } = await newDraft(author, 'personal');
  if (paymentMode === 'disabled') {
    const response = await author(route + '/order', 'POST', {version: updated.version, email: 'author@example.invalid'});
    if (response.ok) {
      const pending = await success(response);
      const checkout = await author(api(pending.orderUrl) + '/pay', 'POST', {});
      assert.equal(checkout.ok, false, 'Disabled checkout cannot issue a payment URL');
    }
    t.diagnostic('Checkout is disabled. The payment simulator is tested in test mode.');
    return;
  }
  const order = await createOrder(author, route, updated.version);
  const orderApi = api(order.orderUrl);
  await denied(await browser()(orderApi));
  const pending = await success(await author(orderApi));
  assert.equal(pending.status, 'pending');
  assert.ok(!pending.giftUrl);
  const counter = async () => (await (await author('/')).text()).match(/id="card-total">(\d+)</)?.[1];
  const totalBefore = await counter();
  assert.ok(totalBefore);
  await confirmTestOrder(author, order);
  assert.equal(await counter(), totalBefore, 'Simulated orders must not increment the public counter');
  let paid = await success(await author(orderApi));
  assert.equal(paid.status, 'paid');
  const guest = browser();
  assert.equal(paid.giftUrl,null);
  const corrected = 'Увидимся этим летом!';
  const edit = await author(orderApi + '/edit', 'POST', {name: updated.name, signature: "Мария", message: corrected, version: paid.version});
  assert.ok(edit.ok);
  assert.equal((await author(orderApi+'/hand','POST',{version:paid.version})).status,409);
  const reviewed=await success(await author(orderApi));
  await success(await author(orderApi+'/hand','POST',{version:reviewed.version}));
  paid=await success(await author(orderApi));
  assert.ok(Math.abs(Date.parse(paid.expiresAt)-Date.now()-90*86400000)<60000);
  assert.equal((await author(orderApi+'/edit','POST',{version:paid.version,name:'Вася',message:'Привет'})).status,409);
  const envelope = await guest(paid.giftUrl);
  assert.equal(envelope.status, 200);
  assert.ok(envelope.headers.get('cache-control')?.includes('no-store'));
  const source = await envelope.text();
  assert.match(source, /<img class="gift-cover" fetchpriority="high" src="\/assets\/cards\/birthday\/paper-cake\/cover\.webp"/);
  assert.doesNotMatch(source, /<(?:audio|video)\b|\.(?:mp4|mp3|m4a)\b/);
  assert.ok(!source.includes(updated.name));
  assert.ok(!source.includes(updated.message));
  assert.ok(!source.includes(updated.signature));

  const gift = await success(await guest(api(paid.giftUrl) + '/open', 'POST', {}));
  assert.equal(gift.card.message, corrected);
  assert.equal(gift.card.signature, 'Мария');
  await success(await guest(api(paid.giftUrl)+'/open','POST',{}));
  assert.deepEqual((await success(await browser()(api(paid.giftUrl)+'/open','POST',{}))).card,gift.card);
  const current = await success(await author(orderApi));
  assert.ok(current.opened);
  const locked = await author(orderApi + '/edit', 'POST', {name: 'Лера', message: 'Поздняя правка', version: current.version});
  assert.ok([403, 409, 423].includes(locked.status));
  const reply = {template: 'warm', message: 'Мне очень приятно!', key: randomUUID()};
  const replies = [];
  for (let retry = 0; retry < 2; retry++) {
    replies.push(await success(await guest(api(paid.giftUrl) + '/thanks', 'POST', reply)));
  }
  assert.equal(replies[0].url, replies[1].url);
  const ownerView = await success(await author(orderApi));
  assert.equal(ownerView.thanks.length, 1);
  assert.equal(ownerView.giftUrl, paid.giftUrl);
  assert.equal(ownerView.expiresAt, paid.expiresAt);
});

test('Group collection accepts one wish per submission and requires review of its latest version', async (t) => {
  const author = browser();
  const guest = browser();
  const { route, updated } = await newDraft(author, 'team');
  const inviteApi = api(updated.inviteUrl);
  assert.equal((await success(await guest(inviteApi))).name, updated.name);
  const wish = {signature: 'Оля', message: 'С днём рождения!', key: randomUUID()};
  await success(await guest(inviteApi, 'POST', wish));
  await success(await guest(inviteApi, 'POST', wish));
  const draft = await success(await author(route));
  assert.equal(draft.wishes.length, 1);
  if (paymentMode !== 'test') {
    t.diagnostic('Verified unpaid collection. Paid handover requires a test-shop configuration.');
    return;
  }
  const order = await createOrder(author, route, draft.version);
  const orderApi = api(order.orderUrl);
  const unpaidHand = await author(orderApi + '/hand', 'POST', {version: draft.version});
  assert.equal(unpaidHand.ok, false);
  await confirmTestOrder(author, order);
  const paid = await success(await author(orderApi));
  assert.equal(paid.status, 'paid');
  assert.ok(!paid.giftUrl);
  await success(await guest(inviteApi, 'POST', {...wish, signature: 'Паша', key: randomUUID()}));
  const staleHand = await author(orderApi + '/hand', 'POST', {version: paid.version});
  assert.equal(staleHand.status, 409);
  const reviewed = await success(await author(orderApi));
  assert.equal(reviewed.card.wishes.length, 2);
  assert.ok((await author(orderApi + '/hand', 'POST', {version: reviewed.version})).ok);
  const handed = await success(await author(orderApi));
  assert.ok(handed.giftUrl);
  assert.ok((await author(orderApi + '/hand', 'POST', {version: reviewed.version})).ok);
  assert.equal((await success(await author(orderApi))).giftUrl, handed.giftUrl);
  const closed = await guest(inviteApi, 'POST', {...wish, key: randomUUID()});
  assert.ok([403, 409, 410].includes(closed.status));
  const gift = await success(await guest(api(handed.giftUrl) + '/open', 'POST', {}));
  assert.deepEqual(gift.card.wishes, reviewed.card.wishes);
});

test('An idea earns one three-month discount across simultaneous checkouts',async () => {
  const author = browser();
  const first = await newDraft(author,'personal');
  const order = await createOrder(author,first.route,first.updated.version);
  await confirmTestOrder(author,order);
  await success(await author(api(order.orderUrl)+'/hand','POST',{version:(await success(await author(api(order.orderUrl)))).version}));
  const path = '/api/support'+order.orderUrl+'/idea';
  const submitIdea = () => author(path,'POST',{idea:'Весенний сад'}).then(success);
  const promo = await submitIdea();
  assert.equal((await submitIdea()).code,promo.code);
  const daysLeft = (Date.parse(promo.expiresAt)-Date.now())/86400000;
  assert.ok(daysLeft>88 && daysLeft<=92);
  const cards = await Promise.all([newDraft(author,'personal'),newDraft(author,'personal')]);
  const attempts = await Promise.all(cards.map(card => author(card.route+'/order','POST',{
    version:card.updated.version,email:'creator@example.invalid',promo:promo.code,
  })));
  assert.deepEqual(attempts.map(response => response.status).sort(),[200,400]);
  const discounted = await success(attempts.find(response => response.ok));
  assert.equal((await success(await author(api(discounted.orderUrl)))).amount,84.15);
  assert.equal((await submitIdea()).code,null);
});

test('Greeting fields accept their exact limit and reject excess input', async () => {
  const author = browser();
  const {route, updated} = await newDraft(author, 'personal');
  let version = updated.version;
  for (const [key, length] of Object.entries({name:30, message:160, signature:30})) {
    const value = 'Я'.repeat(length);
    const result = await success(await author(route, 'PATCH', {version, [key]:value}));
    version = result.version;
    assert.equal(result[key], value);
    assert.equal((await author(route, 'PATCH', {version, [key]:value+'а'})).status, 400);
  }
});

test('Checkout checks the buyer domain before payment', async () => {
  const author = browser();
  const {route, updated} = await newDraft(author,'personal');
  for (const email of ['a@example.co','a@.ru','a@@example.com','a@example.ru.']) {
    assert.equal((await author(route+'/order','POST',{version:updated.version,email})).status,400);
  }
  await success(await author(route+'/order','POST',{version:updated.version,email:'buyer@почта.рф'}));
});
