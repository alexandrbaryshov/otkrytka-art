import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import express from 'express';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';

test('Robokassa validates the invoice, amount and signature before publishing once',async()=>{
  const directory=await mkdtemp(path.join(tmpdir(),'otk-bank-'));
  Object.assign(process.env,{DATA_DIR:directory,DATABASE_URL:'',PAYMENT_MODE:'robokassa-test',ROBOKASSA_LOGIN:'shop',ROBOKASSA_PASSWORD1:'first',ROBOKASSA_PASSWORD2:'second'});
  const {bank,paymentUrl}=await import('../server/robokassa.mjs');
  const {query,transaction,closeDb}=await import('../server/db.mjs');
  const app=express();
  app.use(bank);
  app.use((err,_req,res,_next)=>res.sendStatus(err.status || 500));
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  try {
    const {checkoutPrice}=await import('../server/promos.mjs');
    const price=(mode,code)=>checkoutPrice({query},{card:{mode}},'owner','test@example.test',code);
    process.env.ROBOKASSA_TEST_PROMO='sample334';
    assert.equal((await price('personal','SAMPLE334')).amount,99);
    assert.equal((await price('team','SAMPLE334')).amount,399);
    assert.equal((await price('personal','')).amount,9900);
    await assert.rejects(price('personal','INVALID'),{status:400});
    delete process.env.ROBOKASSA_TEST_PROMO;
    await assert.rejects(price('personal','SAMPLE334'),{status:400});
    const {rows:[row]}=await query(`INSERT INTO drafts(id,owner,card,approved,status,email,amount,payment_mode) VALUES('sample','owner','{"mode":"personal"}','{}','pending','test@example.test',9900,'robokassa-test') RETURNING *`);
    const params=new URL(await transaction(tx=>paymentUrl(tx,row))).searchParams;
    const id=params.get('InvId');
    const hash=s=>createHash('sha256').update(s).digest('hex');
    assert.equal(params.get('IsTest'),'1');
    assert.equal(params.get('SignatureValue'),hash(['shop','99.00',id,params.get('Receipt'),'first'].join(':')));
    const notify=(amount,password)=>fetch('http://127.0.0.1:'+server.address().port+'/result',{method:'POST',body:new URLSearchParams({InvId:id,OutSum:amount,SignatureValue:hash([amount,id,password].join(':'))})});
    assert.equal((await notify('98.00','second')).ok,false);
    assert.equal((await notify('99.00','first')).ok,false);
    assert.equal((await query('SELECT status FROM drafts')).rows[0].status,'pending');
    for(let i=0;i<2;i++) assert.equal(await (await notify('99.000000','second')).text(),'OK'+id);
    assert.equal((await query("SELECT * FROM events WHERE kind='published'")).rows.length,0);
    assert.equal((await query('SELECT status FROM drafts')).rows[0].status,'paid');
  } finally {
    await new Promise(resolve=>server.close(resolve));
    await closeDb();
    await rm(directory,{recursive:true,force:true});
  }
});
