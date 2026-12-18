import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('Restart preserves the card and its management link grants access to one draft', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'otdushi-restart-'));
  let child;
  let exited;
  async function boot() {
    child = spawn(process.execPath, ['server/index.mjs'], {
      env: {...process.env, PORT:'0', HOST:'127.0.0.1', DATA_DIR:folder, DATABASE_URL:'', PUBLIC_ORIGIN:'', NODE_ENV:'test', PAYMENT_MODE:'test'},
      stdio: ['ignore','pipe','inherit']
    });
    exited = once(child, 'exit');
    for await (const chunk of child.stdout) {
      const url = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (url) return url;
    }
    throw Error('Server failed to start.');
  }
  async function stop() {
    if (child && child.exitCode === null) child.kill();
    if (exited) await exited;
    child = null;
  }
  const cookieOf = response => response.headers.getSetCookie().find(item => item.startsWith('ot_author=')).split(';')[0];
  const request = (url, method, data, cookie='') => fetch(url, {
    method, headers:{'Content-Type':'application/json', Cookie:cookie}, body:JSON.stringify(data)
  });
  try {
    const url = await boot();
    const body = {mode:'personal',holiday:'birthday',theme:'paper-cake'};
    const first = await request(url+'/api/drafts','POST',body);
    assert.equal(first.status,201);
    const author = cookieOf(first);
    const draft = await first.json();
    const route = '/api/drafts/'+draft.id;
    assert.equal((await request(url+route,'PATCH',{version:draft.version,name:'Аня'},author)).status,200);
    const another = await (await request(url+'/api/drafts','POST',body,author)).json();
    const link = await (await request(url+route+'/management-link','POST',{},author)).json();
    await stop();
    const restoredUrl = await boot();
    assert.equal((await fetch(restoredUrl+route)).status,404);
    const access = await request(restoredUrl+route+'/restore','POST',{secret:new URL(link.url,url).hash.slice(1)});
    assert.equal(access.status,200);
    const headers = {Cookie:cookieOf(access)};
    const restored = await (await fetch(restoredUrl+route,{headers})).json();
    assert.equal(restored.name,'Аня');
    const library = await (await fetch(restoredUrl+'/api/library',{headers})).json();
    assert.equal(library.length,1);
    assert.equal((await fetch(restoredUrl+'/api/drafts/'+another.id,{headers})).status,404);
    const restore=secret=>request(restoredUrl+route+'/restore','POST',{secret});
    assert.equal((await restore(new URL(link.url,url).hash.slice(1))).status,404);
    const spare=await (await request(restoredUrl+route+'/management-link','POST',{},author)).json();
    const saved=await (await request(restoredUrl+route,'PATCH',{version:restored.version,signature:'Test',message:'Happy birthday'},headers.Cookie)).json();
    const checkout=await request(restoredUrl+route+'/order','POST',{version:saved.version,email:'qa@example.test'},headers.Cookie);
    assert.equal(checkout.status,200);
    const order=restoredUrl+'/api'+(await checkout.json()).orderUrl;
    assert.equal((await fetch(order,{headers})).status,200);
    assert.equal((await fetch(order,{headers:{Cookie:author}})).status,404);
    assert.equal((await request(order+'/test-payment','POST',{result:'success'},headers.Cookie)).status,200);
    assert.equal((await restore(new URL(spare.url,url).hash.slice(1))).status,404);
    assert.equal((await fetch(order,{headers:{Cookie:author}})).status,404);
    assert.equal((await (await fetch(order,{headers})).json()).status,'paid');
  } finally {
    await stop();
    await rm(folder,{recursive:true,force:true,maxRetries:4,retryDelay:150});
  }
});
