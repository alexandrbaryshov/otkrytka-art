import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { randomBytes,scryptSync } from 'node:crypto';

const directory=await mkdtemp(path.join(os.tmpdir(),'otdushi-tests-'));
const password=randomBytes(16).toString('hex');
const env={...process.env,NODE_ENV:'test',HOST:'127.0.0.1',PORT:'0',DATA_DIR:directory,DATABASE_URL:'',PUBLIC_ORIGIN:'',STATIC_DIR:'public',PAYMENT_MODE:'test',ADMIN_LOGIN:'test-owner',ADMIN_PASSWORD_HASH:'suite:'+scryptSync(password,'suite',64).toString('hex')};
Object.assign(env,{SUPPORT_LOGIN:'test-support',SUPPORT_PASSWORD_HASH:env.ADMIN_PASSWORD_HASH,PUBLISHER_LOGIN:'test-publisher',PUBLISHER_PASSWORD_HASH:env.ADMIN_PASSWORD_HASH});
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
  const run=spawn(process.execPath,args,{env:{...env,OTDUSHI_TEST_URL:url,TEST_OWNER_PASSWORD:password},stdio:'inherit'});
  const [code]=await once(run,'exit');
  process.exitCode=code??1;
}finally{
  if(server.exitCode===null) server.kill();
  await exited;
  await rm(directory,{recursive:true,force:true,maxRetries:4,retryDelay:150});
}

