import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {cleanPhoto} from '../server/media.mjs';
const base=process.env.OTDUSHI_TEST_URL;
test('Only the owner session can read reports, and logout revokes it',async()=>{
  const report=()=>base+'/api/admin/report?days=7';
  assert.equal((await fetch(report())).status,401);
  const response=await fetch(base+'/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'owner@example.test',password:process.env.TEST_OWNER_PASSWORD})});
  assert.equal(response.status,200);
  const cookie=response.headers.getSetCookie()[0].split(';')[0];
  const data=await fetch(report(),{headers:{Cookie:cookie}});
  assert.equal(data.status,200);
  assert.equal((await data.json()).config.payments,'test');
  await fetch(base+'/api/admin/logout',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:'{}'});
  assert.equal((await fetch(report(),{headers:{Cookie:cookie}})).status,401);
});
test('A sanitized photo preserves rendered pixels and removes private metadata',async()=>{
  const input=await sharp({create:{width:80,height:125,channels:3,background:'#a74233'}}).withMetadata({orientation:6}).withExif({IFD0:{Artist:'Private author'}}).jpeg().toBuffer();
  const result=await cleanPhoto(input);
  const pixels=buffer=>sharp(buffer).autoOrient().toColourspace('srgb').removeAlpha().raw().toBuffer();
  assert.deepEqual(await pixels(input),await pixels(result.bytes));
  assert.equal(result.width,125);
  assert.ok(!result.bytes.includes(Buffer.from('Private author')));
  assert.ok(result.bytes.length<=input.length);
  await assert.rejects(cleanPhoto(Buffer.from('no image')));
});

test('The editor accepts only text and retains the photo on an existing gift',async()=>{
  const response=await fetch(base+'/api/drafts/example/photo',{method:'POST',headers:{'Content-Type':'image/png'},body:'image'});
  assert.equal(response.status,415);
  // This test worker must not open the running HTTP server's PGlite database.
  process.env.DATA_DIR += '/legacy-card-test';
  const {textDraft,draftView,viewCard}=await import('../server/domain.mjs');
  const {closeDb}=await import('../server/db.mjs');
  await closeDb();
  const row={id:'old',gift:'published',wishes:[],card:{message:'С праздником!',photo:'legacy.png',photoInfo:{width:100}}};
  assert.deepEqual(textDraft(row),{message:'С праздником!',wishes:[]});
  assert.equal(draftView(row).photoUrl,null);
  assert.equal(viewCard(row,row.card,'gift').photoUrl,'/api/gift/published/photo?file=legacy.png');
});
