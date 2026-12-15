import test from 'node:test';
import assert from 'node:assert/strict';

const origin = process.env.OTDUSHI_TEST_URL;
assert.ok(origin && ['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname), 'Support checks require the isolated test server');
function client() {
  const jar = new Map();
  return async (path, data, status = 200, method = data === undefined ? 'GET' : 'POST') => {
    const cookie = [...jar].map(([k,v]) => k + '=' + v).join('; ');
    const response = await fetch(origin + path, {
      method,
      headers: {'Content-Type':'application/json', Cookie: cookie, Origin: origin},
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    for (const item of response.headers.getSetCookie()) {
      const pair = item.split(';')[0].split('=');
      jar.set(pair[0], pair[1]);
    }
    const json = await response.json();
    assert.equal(response.status, status, path + ' ' + JSON.stringify(json));
    return json;
  };
}

test('Support corrections and a full simulated refund need case-specific authorization and retain the audit history', async () => {
  const buyer = client(), staff = client(), guest = client();
  const own = await buyer('/api/drafts', {mode:'team',theme:'paper-cake',holiday:'birthday'}, 201);
  const owner = (url, method, data) => buyer(url, data, 200, method);
  const route='/api/orders/'+own.id, supportRoute='/api/support/orders/'+own.id;
  const saved = await owner('/api/drafts/'+own.id,'PATCH',{version:own.version,name:'Варя',message:'С праздником!',signature:'Коллеги'});
  await owner('/api/drafts/'+own.id+'/order','POST',{version:saved.version,email:'support@example.invalid'});
  await owner(route+'/test-payment','POST',{result:'success'});
  await staff(supportRoute,undefined,401);
  await staff('/api/support/login',{login:'test-support',password:process.env.TEST_OWNER_PASSWORD});
  await staff('/api/admin/report',undefined,401);
  await guest(supportRoute+'/proof',{type:'correction'},404);
  const first = await staff(supportRoute);
  const correction = {version:first.version, name:'Варвара',message:'Согласованные слова',reason:'Покупатель согласовал имя и текст'};
  const code = await owner(supportRoute+'/proof','POST',{type:'correction'});
  await staff(supportRoute+'/correct',{...correction,code:'INCORRECT'},403);
  await staff(supportRoute+'/correct',{...correction,code:code.code});
  const adjusted = await owner(route,'GET');
  assert.equal(adjusted.card.name,correction.name);
  await owner(route+'/hand','POST',{version:adjusted.version});
  const published = await owner(route,'GET');
  const gift='/api'+published.giftUrl;
  assert.equal((await guest(gift+'/open',{})).card.message,correction.message);
  const revised = {...correction,version:published.version,message:'Поздравляем от всей команды'};
  await staff(supportRoute+'/correct',{...revised,code:code.code},409);
  const secondCode=await owner(supportRoute+'/proof','POST',{type:'correction'});
  await staff(supportRoute+'/correct',{...revised,code:secondCode.code},409);
  const after=await owner(route,'GET');
  assert.equal(after.giftUrl,published.giftUrl);
  assert.equal(after.expiresAt,published.expiresAt);
  assert.equal((await guest(gift+'/open',{})).card.message,correction.message);

  const refundCode=await owner(supportRoute+'/proof','POST',{type:'refund'});
  const refund={version:after.version,reason:'Проверка возврата по заявке владельца',code:refundCode.code};
  const result=await staff(supportRoute+'/refund',refund);
  assert.deepEqual(await staff(supportRoute+'/refund',refund),result);
  const history = await staff(supportRoute);
  assert.equal(history.audit.length,2);
  assert.equal(history.audit[0].action,'test-refund');
  await guest(gift+'/open',{},410);
  assert.equal((await fetch(origin+gift+'/pdf')).status,404);
  await owner(route+'/test-payment','POST',{result:'success'});
  await guest(gift+'/open',{},410);
  await staff('/api/support/logout',{});
  await staff(supportRoute,undefined,401);
});
