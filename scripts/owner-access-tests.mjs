import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import express from 'express';
import nodemailer from 'nodemailer';

test('Only the pinned mailbox can set and recover the owner password', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'owner-access-'));
  const email = 'owner@example.test';
  Object.assign(process.env, {DATA_DIR:directory, DATABASE_URL:'', NODE_ENV:'test',
    ADMIN_EMAIL_SHA256:createHash('sha256').update(email).digest('hex'),
    SMTP_HOST:'example.invalid', MAIL_FROM:'site@example.test', PUBLIC_ORIGIN:'https://example.test'});
  const messages = [];
  t.mock.method(nodemailer, 'createTransport', () => ({sendMail:async message => messages.push(message)}));
  const {admin} = await import('../server/admin.mjs');
  const {query, closeDb} = await import('../server/db.mjs');
  const app = express();
  app.use(express.json());
  app.use('/api/admin', admin);
  app.use((err, _req, res, _next) => res.status(err.status || 500).json({error:err.message}));
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await closeDb();
    await rm(directory,{recursive:true,force:true,maxRetries:4,retryDelay:150});
  });
  const base = 'http://127.0.0.1:'+server.address().port+'/api/admin/';
  const post = (route, body, cookie='') => fetch(base+route,{method:'POST',
    headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body)});
  const link = async () => {
    assert.equal((await post('access-link',{email})).status,200);
    const mail = messages.at(-1);
    assert.equal(mail.to.address,email);
    const href = mail.text.match(/https:\/\/example\.test\/admin#access=([\w-]+)/);
    assert.ok(href);
    return href[1];
  };
  const password='original long password';
  const newPassword='replacement long password';
  assert.equal((await post('access-link',{email:'other@example.test'})).status,200);
  assert.equal(messages.length,0);
  const first=await link();
  await post('access-link',{email});
  assert.equal(messages.length,1);
  assert.equal((await post('password',{token:first,password})).status,200);
  assert.equal((await post('password',{token:first,password})).status,400);
  assert.equal((await post('login',{email:'other@example.test',password})).status,401);
  const login = await post('login',{email:email.toUpperCase(),password});
  assert.equal(login.status,200);
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const expired=await link();
  await query("UPDATE owner_links SET expires_at=now()-interval '1 second'");
  assert.equal((await post('password',{token:expired,password:newPassword})).status,400);
  await query('UPDATE owner_access SET requested_at=NULL');
  const fresh=await link();
  const results=await Promise.all([1,2].map(()=>post('password',{token:fresh,password:newPassword})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);
  assert.equal((await post('logout',{},cookie)).status,401);
  assert.equal((await post('login',{email,password})).status,401);
  assert.equal((await post('login',{email,password:newPassword})).status,200);
});
