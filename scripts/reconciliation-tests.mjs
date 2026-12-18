import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import express from 'express';

const hash = value => createHash('sha256').update(value).digest('hex');
const xml = (body, status=200) => new Response(body,{status,headers:{'content-type':'text/xml; charset=utf-8'}});
const documentFor = body => `<OperationStateResponse xmlns="http://merchant.roboxchange.com/WebService/">${body}</OperationStateResponse>`;
const state = ({code=100,amount='99.000000',currency='RUB',key='sample-op',date=new Date().toISOString()}={}) =>
  documentFor(`<Result><Code>0</Code></Result><State><Code>${code}</Code><StateDate>${date}</StateDate></State>
    <Info><PaymentMethod><Code>Card</Code></PaymentMethod><OutSum>${amount}</OutSum>
    <OutCurrLabel>${currency}</OutCurrLabel><OpKey>${key}</OpKey></Info>`);

test('Robokassa settlement, isolation and reconciliation with synthetic responses only',async t=>{
  const directory = await mkdtemp(path.join(tmpdir(),'otk-reconcile-'));
  Object.assign(process.env,{NODE_ENV:'test',DATA_DIR:directory,DATABASE_URL:'',PAYMENT_MODE:'robokassa-live',
    PAYMENTS_PAUSED:'0',ROBOKASSA_LOGIN:'fixture',ROBOKASSA_PASSWORD1:'first',ROBOKASSA_PASSWORD2:'second'});
  const {query,transaction,closeDb}=await import('../server/db.mjs');
  const {paymentUrl}=await import('../server/robokassa.mjs');
  const {reconcileOrder}=await import('../server/reconciliation.mjs');
  const add = async (invoice,mode='robokassa-live')=>{
    const id = 'order-'+invoice;
    await query(`INSERT INTO drafts(id,owner,card,status,email,amount,payment_mode,invoice,created_at)
      VALUES($1,'owner','{"mode":"team"}','pending','team@example.test',9900,$2,$3,now()-interval '2 days')`,
      [id,mode,invoice]);
    return id;
  };
  const read = async id=>(await query('SELECT * FROM drafts WHERE id=$1',[id])).rows[0];
  try {
    await t.test('An absent transaction keeps the same invoice and limits repeated queries',async()=>{
      const id = await add(1);
      let attempts = 0;
      const absent = async ()=>{
        attempts++;
        return xml(documentFor('<Result><Code>3</Code></Result>'));
      };
      assert.equal(await reconcileOrder(id,absent),'pending');
      assert.equal(await reconcileOrder(id,absent),'pending');
      assert.equal(attempts,1);
      const row = await read(id);
      assert.equal(row.reconcile_review,false);
      const url = new URL(await transaction(tx=>paymentUrl(tx,row)));
      assert.equal(url.searchParams.get('InvId'),'1');
      assert.equal(url.searchParams.has('IsTest'),false);
    });

    await t.test('The background worker signs a POST and confirms only the selected live invoice once',async()=>{
      const id = await add(2);
      const other = await add(3,'robokassa-test');
      await query("UPDATE drafts SET last_activity=now()-interval '31 days' WHERE id IN ($1,$2)",[id,other]);
      const request = t.mock.fn(async ()=>xml(state()));
      assert.equal(await reconcileOrder(null,request),'paid');
      assert.equal(await reconcileOrder(null,request),'skipped');
      assert.equal(await reconcileOrder(other,request),'skipped');
      assert.equal(await reconcileOrder(id,request),'paid');
      assert.equal(request.mock.callCount(),1);
      const [url,options] = request.mock.calls[0].arguments;
      assert.equal(url,'https://auth.robokassa.ru/Merchant/WebService/Service.asmx/OpStateExt');
      assert.equal(options.method,'POST');
      assert.equal(options.redirect,'error');
      assert.ok(options.signal instanceof AbortSignal);
      assert.deepEqual(Object.fromEntries(options.body),{MerchantLogin:'fixture',InvoiceID:'2',Signature:hash('fixture:2:second')});
      assert.equal((await read(other)).status,'pending');
      const row = await read(id);
      assert.equal(row.status,'paid');
      assert.equal(row.robokassa_op_key,hash('sample-op'));
      assert.equal(row.gift,null);
      assert.equal(row.version,2);
      assert.equal((await query("SELECT 1 FROM events WHERE draft=$1 AND kind='payment_confirmed'",[id])).rows.length,1);
      assert.equal((await query("SELECT 1 FROM mail_queue WHERE draft=$1 AND purpose='paid-collection'",[id])).rows.length,1);
    });

    await t.test('Ambiguous, stale, duplicate or unavailable results cannot unlock delivery',async sub=>{
      const logs = sub.mock.method(console,'error',()=>{});
      const unused = options=>state({key:'yet-unassigned',...options});
      const checks = [
        ()=>xml(documentFor('<Result><Code>4</Code></Result>')),
        ()=>xml(unused({amount:'98.99'})),
        ()=>xml(unused({currency:'USD'})),
        ()=>xml(unused({date:'2000-01-01T00:00:00Z'})),
        ()=>xml(unused({code:50})),
        ()=>xml(state()), // operation already linked to invoice 2
        ()=>xml(unused().replace('<Info>','<Info><InvoiceID>1234</InvoiceID>')),
        ()=>xml(unused().replace('<Info>','<Info><OutSum>99</OutSum>')),
        ()=>xml('<!DOCTYPE OperationStateResponse>'+unused()),
        ()=>xml(' '.repeat(33000)+unused()),
        ()=>xml(unused(),503),
        ()=>{throw Error('synthetic timeout');},
      ];
      for (const [index,fixture] of checks.entries()) {
        const id = await add(10+index);
        assert.equal(await reconcileOrder(id,fixture),'review');
        const row = await read(id);
        assert.equal(row.status,'pending');
        assert.equal(row.reconcile_review,true);
        assert.equal(row.paid_at,null);
        await assert.rejects(paymentUrl(null,row),{status:409});
      }
      assert.ok(logs.mock.calls.every(call=>call.arguments.length===1 && !call.arguments[0].includes('sample-op')));
    });

    await t.test('Production cannot start a simulator, and paused or disabled stores still accept live notifications',async()=>{
      // The disposable DB module is already loaded. Only reload payment configuration.
      process.env.NODE_ENV='production';
      const app=express();
      for (const mode of ['test','robokassa-test','', 'disabled','robokassa-live']) {
        Object.assign(process.env,{PAYMENT_MODE:mode,PAYMENTS_PAUSED:mode==='robokassa-live'?'1':'0'});
        const config = await import('../server/robokassa.mjs?mode='+mode);
        assert.equal(config.paymentMode,mode==='robokassa-live'?mode:'disabled');
        assert.equal(config.paymentsPaused,true);
        assert.equal(config.acceptsLive,!mode.endsWith('test'));
        await assert.rejects(config.paymentUrl(null,{status:'pending'}),{status:503});
        if (mode) app.use('/'+mode,config.bank);
      }
      app.use((err,_req,res,_next)=>res.sendStatus(err.status || 500));
      const server = app.listen(0,'127.0.0.1');
      await once(server,'listening');
      try {
        const post=(mode,invoice)=>fetch('http://127.0.0.1:'+server.address().port+'/'+mode+'/result',{
          method:'POST',redirect:'error',body:new URLSearchParams({InvId:String(invoice),OutSum:'99.00',
            SignatureValue:hash('99.00:'+invoice+':second')}),
        });
        assert.equal((await post('disabled',3)).status,409);
        assert.equal((await post('test',1)).status,503);
        assert.equal((await post('robokassa-test',1)).status,503);
        assert.equal(await (await post('disabled',1)).text(),'OK1');
        assert.equal(await (await post('robokassa-live',2)).text(),'OK2');
        assert.equal((await read('order-1')).status,'paid');
        assert.equal((await read('order-2')).version,2);
        assert.equal((await read('order-3')).status,'pending');
      } finally {
        await new Promise(resolve=>server.close(resolve));
        process.env.NODE_ENV='test';
      }
    });
  } finally {
    await closeDb();
    if (path.dirname(directory)===tmpdir()) await rm(directory,{recursive:true,force:true,maxRetries:4});
  }
});
