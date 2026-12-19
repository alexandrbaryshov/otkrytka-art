import { deliverNextMail, mailEnabled } from './mail.mjs';
import { purgeExpiredCards } from './retention.mjs';
import { publicCatalog } from './catalog.mjs';
import { publisher } from './publisher.mjs';
import express from 'express';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { rateLimit } from 'express-rate-limit';
import { bank, paymentsPaused } from './robokassa.mjs';
import { startReconciliation } from './reconciliation.mjs';
import { api,paymentMode } from './cards.mjs';
import { installAnalytics,analytics } from './analytics.mjs';
import { query,closeDb } from './db.mjs';
import { admin,getCookie,cookieOptions } from './admin.mjs';
import { support } from './support.mjs';
import { installMonitoring } from './monitoring.mjs';
import { holidays, offers, digest,token,read,authorize,fail } from './domain.mjs';
import { birthdaySceneFor, fitsHoliday, holidayFilmFor, newYearSceneFor, templateFor, upcomingHolidays } from '../public/templates.js';
import { renderSearchPage, robots, sitemap } from './seo.mjs';
import { renderGallery } from './gallery.mjs';

const production=process.env.NODE_ENV==='production';
const root=path.resolve(process.env.STATIC_DIR || (production?'dist':'public'));
if(!existsSync(path.join(root,'index.html'))) throw Error('Build the public site with npm run build.');
if(production && !/^https:\/\//.test(process.env.PUBLIC_ORIGIN || '')) throw Error('PUBLIC_ORIGIN must start with https:// in production.');
const siteOrigin = process.env.PUBLIC_ORIGIN && new URL(process.env.PUBLIC_ORIGIN).origin;
const publicOrigin = req => siteOrigin || 'http://127.0.0.1:' + req.socket.localPort;
const privateHeaders = {'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive'};
const app=express();
if(production) app.set('trust proxy',1);
app.disable('x-powered-by');
const stopMonitoring=await installMonitoring(app);
app.use((req,res,next)=>{
  res.set({'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
    'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
  if(/^\/(api|create|join|orders|gift|thanks|test-bank|recover|publisher|admin|my|manage|support|robokassa|healthz)(\/|$)/i.test(req.path))
    res.set(privateHeaders);
  next();
});
app.use((req,res,next)=>{
  let secret=getCookie(req,'ot_author');
  if(!/^[a-zA-Z0-9_-]{32}$/.test(secret)){
    secret=token();
    if(req.path==='/' || req.path.startsWith('/catalog') || (req.method==='POST' && (req.path==='/api/drafts' || req.path==='/api/recover' || /^\/api\/gift\/[\w-]+\/open$/.test(req.path) || req.path.endsWith('/restore'))))
      res.cookie('ot_author',secret,{...cookieOptions,maxAge:400*86400000});
  }
  req.owner=digest(secret);next();
});
app.use('/robokassa',bank);
app.use('/api/recover',rateLimit({windowMs:900000,limit:20,standardHeaders:true,legacyHeaders:false,message:{error:'Повторите через 15 минут.'}}));
app.use('/api',rateLimit({windowMs:60000,limit:350,standardHeaders:true,legacyHeaders:false,message:{error:'Слишком много запросов. Попробуйте через минуту.'}}));
app.use('/api',(req,_res,next)=>{
  if(!['GET','HEAD','OPTIONS'].includes(req.method)) {
    const origin=req.get('origin');
    const expected=process.env.PUBLIC_ORIGIN || req.protocol+'://'+req.get('host');
    if(req.get('sec-fetch-site')==='cross-site' || (origin && origin!==expected)) fail(403,'Откройте страницу сайта заново.');
    if (!req.is('application/json')) fail(415,'Неподдерживаемый тип данных.');
  }
  next();
},express.json({limit:'24kb'}));
const salesMode=paymentsPaused?'disabled':paymentMode;
let mailTimer;
async function processMail() {
  try { await deliverNextMail(); }
  catch { console.error('Mail queue temporarily unavailable'); }
  mailTimer = setTimeout(processMail,3000);
  mailTimer.unref();
}
if (mailEnabled) await processMail();
await purgeExpiredCards();
const stopReconciliation=startReconciliation();
setInterval(() => purgeExpiredCards().catch(error => console.error('Retention cleanup failed', error.message)), 60000).unref();
await installAnalytics(app);
app.use('/api/metrics',analytics);
app.use('/api/admin',admin);
app.use('/api/publisher',publisher);
app.use('/api/support',support);
app.use('/api',api);
app.use('/api',(_req,res)=>res.status(404).json({error:'Такого адреса нет.'}));
const page = name => path.join(root,name);
app.get('/healthz',async(_req,res)=>{await query('SELECT 1');res.json({ok:true});});
app.get('/index.html',(_req,res)=>res.redirect(301,'/'));
app.get('/robots.txt',(req,res)=>res.type('text').send(robots(publicOrigin(req))));
app.get('/sitemap.xml',async(req,res)=>{
  res.type('xml').send(sitemap(publicOrigin(req), await publicCatalog()));
});
app.get(['/','/catalog','/catalog/:theme','/create/:id'],async(req,res)=>{
  const isCatalog=req.path.startsWith('/catalog');
  const params=req.query;
  const wizard=Object.hasOwn(params,'edit') || Object.hasOwn(params,'view') || Object.hasOwn(params,'mode');
  if (wizard) res.set(privateHeaders);
  const requested=typeof params.holiday==='string' ? params.holiday : undefined;
  if (isCatalog && Object.hasOwn(params,'holiday') && (!requested || !Object.hasOwn(holidays,requested)))
    return res.status(404).sendFile(page('missing.html'));
  if (isCatalog && upcomingHolidays.has(requested)) {
    const target = new URLSearchParams({view:'holiday', mode:params.mode==='team'?'team':'personal', holiday:requested});
    if (typeof params.edit === 'string') target.set('edit', params.edit);
    return res.redirect('/?'+target);
  }
  let html=await readFile(page('index.html'),'utf8');
  if (req.path==='/' && !wizard) {
    const {rows}=await query('SELECT total FROM postcard_total WHERE singleton');
    html=html.replace('id="card-total">2027', 'id="card-total">'+rows[0].total);
  }
  const entries=await publicCatalog();
  const slug=typeof req.params.theme==='string'?req.params.theme:'';
  const example=entries.find(theme=>theme.id===slug && fitsHoliday(theme, requested || theme.holiday || 'birthday'));
  if(slug && !example) return res.status(404).sendFile(page('missing.html'));
  const holiday=requested || example?.holiday || (isCatalog ? 'birthday' : undefined);
  const editions=JSON.stringify(entries.map(({id,version})=>[id,version]));
  html=html.replace('id="catalog-summary"', "id='catalog-summary' data-editions='" + editions + "'");
  html=html.replace(/(<span data-offer="(personal|team)">)[^<]+/g, (_match,tag,mode)=>tag+offers[mode]+' ₽');
  html=renderGallery({ html, entries, holiday, example, query:params, isCatalog, isEditor:Boolean(req.params.id), paymentMode:salesMode });
  if (!wizard && (req.path==='/' || isCatalog)) {
    const publicHtml=renderSearchPage({ html, entries, example, isCatalog, holiday:slug ? holiday : requested, origin:publicOrigin(req), paymentMode:salesMode });
    if (publicHtml) html=publicHtml;
    else res.set('X-Robots-Tag','noindex');
  }
  res.type('html').send(html);
});
app.get('/gift/:id',async(req,res)=>{
  const row=await read('gift',req.params.id);
  if(row.refunded_at || new Date(row.expires_at)<=new Date()) return res.status(410).sendFile(page('expired.html'));
  const card=row.publication;
  const template=templateFor(card?.theme,card?.templateVersion);
  const scene=holidayFilmFor(template,card.holiday) || birthdaySceneFor(template,card.holiday) || newYearSceneFor(template,card.holiday);
  if (scene) {
    const html=await readFile(page('service.html'),'utf8');
    // Only the catalogue artwork belongs in the initial document. Personal data waits for /open.
    const cover=scene.coverImage || '/assets/shared/envelope.webp';
    const poster=`<div class="gift-stage"><img class="gift-cover" fetchpriority="high" src="${cover}" alt="Для вас открытка"></div>`;
    return res.type('html').send(html.replace('<!--gift-cover-->',()=>poster)
      .replace('id="service"',`id="service" data-gift-theme="${template.id}" data-gift-edition="${template.version}" data-gift-holiday="${card.holiday}"`));
  }
  res.sendFile(page('service.html'));
});
app.get(['/join/:id','/orders/:id','/thanks/:id','/recover'],(_req,res)=>res.sendFile(page('service.html')));
app.get('/manage/:id',(_req,res)=>res.sendFile(page('manage.html')));
app.get('/my',(_req,res)=>res.sendFile(page('library.html')));
app.get('/support',(_req,res)=>res.sendFile(page('support.html')));
app.get('/publisher',(_req,res)=>res.sendFile(page('publisher.html')));
app.get('/admin',(_req,res)=>res.sendFile(page('admin.html')));
app.get('/test-bank/:id',async(req,res)=>{
  if(paymentMode!=='test') fail(404,'Тестовая касса выключена.');
  const row=await read('id',req.params.id); await authorize(row,req);
  if(!row.status) fail(404,'Заказ не найден.');
  res.sendFile(page('test-bank.html'));
});
app.use(express.static(root,{index:false,dotfiles:'deny',maxAge:0,setHeaders(res,file){
  if (file.endsWith('.html') && path.basename(file)!=='oferta.html')
    res.setHeader('X-Robots-Tag',privateHeaders['X-Robots-Tag']);
  if (/\.(?:webp|png|jpe?g|avif|svg|mp4|webm|m4a|mp3|woff2?)$/i.test(file)) {
    // Assets retain their URLs across releases. Keep validators and revalidate once stale.
    const ttl = /\.woff2?$/i.test(file) ? 2592000 : 86400;
    res.setHeader('Cache-Control','public, max-age=' + ttl + ', must-revalidate');
  }
}}));
app.use((_req,res)=>res.status(404).sendFile(page('missing.html')));
app.use((error,req,res,_next)=>{
  const code=error.status>=400 && error.status<600?error.status:500;
  if(code===500) console.error('Request failed',error.name,error.code || '',error.stack?.split('\n').slice(1,3).join(' '));
  const message=code===500?'Не удалось выполнить действие. Попробуйте ещё раз.':code===413?'Файл слишком большой. Максимум 10 МБ.':error.message;
  res.status(code);
  if(req.path.startsWith('/api')) return res.json({error:message,message});
  res.sendFile(page('missing.html'));
});
const port=Number(process.env.PORT||3000);
const host=process.env.HOST || '127.0.0.1';
const server=app.listen(port,host,()=>{
  const address=server.address();
  console.log('Открытка art · http://'+host+':'+(typeof address==='object'?address.port:port)+' · '+paymentMode);
});
function stop(){stopReconciliation();clearTimeout(mailTimer);server.close(async()=>{await stopMonitoring();await closeDb();process.exit(0);});}
process.once('SIGINT',stop);process.once('SIGTERM',stop);

