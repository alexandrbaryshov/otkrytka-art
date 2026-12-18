import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import nodemailer from 'nodemailer';

// Only the API router runs here. Neither the mail transport nor the generated
// payment URL contacts an external service.
test('Live checkout verifies a code for this buyer, email and draft exactly once', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'buyer-code-'));
  Object.assign(process.env, {
    NODE_ENV:'test', DATA_DIR:directory, DATABASE_URL:'', PAYMENT_MODE:'robokassa-live', PAYMENTS_PAUSED:'0',
    ROBOKASSA_LOGIN:'customer-fixture', ROBOKASSA_PASSWORD1:'one', ROBOKASSA_PASSWORD2:'two',
    PUBLIC_ORIGIN:'https://example.test', SMTP_HOST:'example.invalid', MAIL_FROM:'site@example.test',
  });
  const messages = [];
  let smtpError = false;
  t.mock.method(nodemailer, 'createTransport', () => ({sendMail: async message => {
    if (smtpError) throw Error('Simulated transport error');
    messages.push(message);
  }}));
  const {api} = await import('../server/cards.mjs');
  const {query, transaction, closeDb} = await import('../server/db.mjs');
  const {consumeBuyerCode} = await import('../server/buyer-verification.mjs');
  const {digest} = await import('../server/domain.mjs');
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {req.owner=digest('buyer'); next();});
  app.use(api);
  app.use((err, _req, res, _next) => res.sendStatus(err.status || 500));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await closeDb();
    await rm(directory, {recursive:true, force:true, maxRetries:4, retryDelay:150});
  });
  const request = async (route, data, status=200, method=data ? 'POST' : 'GET') => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + route, {
      method, redirect:'error', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data),
    });
    assert.equal(response.status,status);
    if (response.ok) return response.json();
  };
  async function create() {
    const card = await request('/drafts',{mode:'personal',theme:'paper-cake',holiday:'birthday'},201);
    return request('/drafts/'+card.id,{version:card.version,name:'Ира',signature:'Оля',message:'С праздником!'},200,'PATCH');
  }
  const draft = await create();
  const second = await create();
  const route = '/drafts/'+draft.id;
  const email = 'buyer@example.com';
  const latest = () => messages.at(-1).text.match(/[0-9]{6}/)[0];
  const send = status => request(route+'/email-code',{email},status);
  const submit = (emailCode, status, extra={}) => request(route+'/order',{version:draft.version,email,emailCode,...extra},status);
  const expire = () => query("UPDATE buyer_codes SET expires_at=now()-interval '1 minute'");

  assert.equal((await request(route)).buyerEmailCheck,'required');
  await submit(undefined,400);
  smtpError = true;
  await send(503);
  assert.equal((await query('SELECT * FROM buyer_codes')).rows.length,0);
  smtpError = false;
  assert.deepEqual(await send(),{sent:true});
  assert.deepEqual(await send(),{sent:false});
  assert.equal(messages.length,1);
  assert.equal(messages[0].to.address,email);
  assert.ok(!messages[0].text.includes(draft.message));
  const first = latest();
  await submit(first,400,{email:'second@example.com'});
  await request('/drafts/'+second.id+'/order',{version:second.version,email,emailCode:first},400);
  assert.equal(await transaction(tx => consumeBuyerCode(tx,draft,digest('other'),email,first)),null);
  await expire();
  await submit(first,400);
  await send();
  for (let attempt=0; attempt<5; attempt++) await submit('000000',400);
  await submit(latest(),400);
  assert.equal((await query('SELECT attempts FROM buyer_codes')).rows[0].attempts,5);
  assert.equal((await request(route)).orderUrl,null);
  await expire();
  await send();
  await submit(latest(),400,{promo:'INVALID'});
  const {checkoutPrice} = await import('../server/promos.mjs');
  const price = (mode, promo) => checkoutPrice({query},{card:{mode}},'buyer',email,promo);
  process.env.ROBOKASSA_TEST_PROMO='   ';
  await submit(latest(),400,{promo:'FIXTURE99'});
  process.env.ROBOKASSA_TEST_PROMO='Fixture99';
  for (const [mode, full] of [['personal',9900],['team',39900]]) {
    assert.equal((await price(mode,'')).amount,full);
    assert.deepEqual(await price(mode,'FIXTURE99'),{amount:full/100});
    assert.deepEqual(await price(mode,'FIXTURE99'),{amount:full/100});
  }
  await submit(latest(),400,{promo:'FIXTURE98'});
  const order = await submit(latest(),200,{email:email.toUpperCase(),promo:'fixture99'});
  const params = new URL(order.url).searchParams;
  assert.equal(params.get('OutSum'),'0.99');
  assert.equal(params.has('IsTest'),false);
  assert.equal(JSON.stringify(order).toUpperCase().includes('FIXTURE99'),false);
  delete process.env.ROBOKASSA_TEST_PROMO;
  await assert.rejects(price('personal','FIXTURE99'),{status:400});
  const {rows:[saved]} = await query('SELECT status,email_verified FROM drafts WHERE id=$1',[draft.id]);
  assert.deepEqual(saved,{status:'pending',email_verified:true});
  assert.equal((await query('SELECT * FROM buyer_codes')).rows.length,0);
  const retry = await submit(undefined,200);
  assert.equal(retry.orderUrl,order.orderUrl);
  assert.equal(new URL(retry.url).searchParams.get('OutSum'),'0.99');
  assert.equal(new URL(retry.url).searchParams.get('InvId'),new URL(order.url).searchParams.get('InvId'));
  const {purgeExpiredCards}=await import('../server/retention.mjs');
  await query("UPDATE drafts SET last_activity=now()-interval '31 days' WHERE id=$1",[draft.id]);
  await purgeExpiredCards();
  assert.equal((await request(order.orderUrl)).status,'pending');
  await send(409);

  // Even if SMTP fails, an explicit purchase without mail must not grant
  // account recovery or private notifications to the unverified address.
  smtpError = true;
  const other = '/drafts/'+second.id;
  await request(other+'/email-code',{email},503);
  const payload = {version:second.version,email};
  await request(other+'/order',{...payload,withoutEmailAccess:'true'},400);
  await request(other+'/order',{...payload,withoutEmailAccess:true});
  const {rows:[unverified]} = await query('SELECT status,email_verified FROM drafts WHERE id=$1',[second.id]);
  assert.deepEqual(unverified,{status:'pending',email_verified:false});
});
