import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { createHash,randomBytes,scryptSync } from 'node:crypto';

const directory=await mkdtemp(path.join(os.tmpdir(),'otdushi-tests-'));
const password=randomBytes(16).toString('hex');
const email='owner@example.test';
const emailKey=createHash('sha256').update(email).digest('hex');
const env={...process.env,NODE_ENV:'test',HOST:'127.0.0.1',PORT:'0',DATA_DIR:directory,DATABASE_URL:'',PUBLIC_ORIGIN:'',STATIC_DIR:'public',PAYMENT_MODE:'test',ADMIN_EMAIL_SHA256:emailKey};
const staffHash='suite:'+scryptSync(password,'suite',64).toString('hex');
Object.assign(env,{PAYMENTS_PAUSED:'0',ROBOKASSA_LOGIN:'',ROBOKASSA_PASSWORD1:'',ROBOKASSA_PASSWORD2:'',ROBOKASSA_TEST_PROMO:'',SMTP_HOST:'',MAIL_FROM:''});
Object.assign(env,{SUPPORT_LOGIN:'test-support',SUPPORT_PASSWORD_HASH:staffHash,PUBLISHER_LOGIN:'test-publisher',PUBLISHER_PASSWORD_HASH:staffHash});
Object.assign(process.env,{DATA_DIR:directory,DATABASE_URL:'',NODE_ENV:'test',ADMIN_EMAIL_SHA256:emailKey});
const {requestOwnerLink,setOwnerPassword}=await import('../server/owner-access.mjs');
let setupToken;
await requestOwnerLink(email,async (_address,secret)=>{setupToken=secret;});
await setOwnerPassword(setupToken,password);
const {closeDb}=await import('../server/db.mjs');
await closeDb();
const server=spawn(process.execPath,['server/index.mjs'],{env,stdio:['ignore','pipe','inherit']});
const exited=once(server,'exit');
try {
  const url=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Server did not start')),45000);
    server.once('exit',code=>{clearTimeout(timer);reject(Error('Server exited '+code));});
    server.stdout.on('data',chunk=>{
      const match=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
      if(match){clearTimeout(timer);resolve(match[0]);}
    });
  });
  const args=process.argv.includes('--browser')?['scripts/browser-check.mjs']:['--test','scripts/acceptance.mjs','scripts/*-tests.mjs'];
  if (process.argv.includes('--browser') && process.argv.includes('--gift-only')) args.push('--gift-only');
  if (process.argv.includes('--browser') && process.argv.includes('--delivery-only')) args.push('--delivery-only');
  const run=spawn(process.execPath,args,{env:{...env,OTDUSHI_TEST_URL:url,TEST_OWNER_PASSWORD:password},stdio:'inherit'});
  const [code]=await once(run,'exit');
  process.exitCode=code??1;
}finally{
  if(server.exitCode===null) server.kill();
  await exited;
  await rm(directory,{recursive:true,force:true,maxRetries:4,retryDelay:150});
}

