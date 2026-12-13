import { availableOffer, checkoutPrice, handlePromoConflict, issueThanks, rememberRecipient } from './promos.mjs';
import { enqueueMail, mailEnabled, queueThanks } from './mail.mjs';
import { fitsHoliday, templateFor, upcomingHolidays } from '../public/templates.js';
import { chooseEdition } from './catalog.mjs';
import express from 'express';
import { attributeDraft } from './analytics.mjs';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { dataDir,query,transaction } from './db.mjs';
import { token, digest, fail, field, cardLimits, themes, holidays, offers, choose, event, authorize, active, viewCard,
  draftView, orderView, version, readRow, read, withOwner, publish, queue } from './domain.mjs';
import { cleanPhoto } from './media.mjs';

export const api=express.Router();
import { paymentMode, paymentUrl } from './robokassa.mjs';
export { paymentMode };
const db={query};
const directory=path.join(dataDir,'photos');
await mkdir(directory,{recursive:true});
api.get('/config',(_req,res)=>res.json({payments:paymentMode,testCards:true,mail:mailEnabled?'smtp':'disabled'}));
api.get('/library',async(req,res)=>{
  const {rows}=await query(`SELECT id, card->>'mode' AS mode,
    CASE WHEN expires_at<=now() THEN '' ELSE COALESCE(publication->>'name',card->>'name') END AS name,
    status, gift IS NOT NULL AS published, refunded_at IS NOT NULL AS refunded, expires_at<=now() AS expired, created_at AS date
    FROM drafts WHERE owner=$1 OR id IN (SELECT draft FROM managers WHERE owner=$1) ORDER BY created_at DESC LIMIT 200`,[req.owner]);
  res.json(rows.map(row=>({mode:row.mode,name:row.name,date:row.date,url:(row.status?'/orders/':'/create/')+row.id,
    state:row.refunded?'Тестовый возврат':row.expired?'Срок завершён':row.published?'Вручение по ссылке':row.status==='paid'?'Сбор продолжается':row.status?'Тестовый заказ':'Черновик'})));
});
function availableHoliday(value) {
  if (upcomingHolidays.has(value)) fail(409,'Открытки к этому празднику скоро появятся. Выберите другой праздник.');
  return choose(value,holidays);
}
function requireMatchingTemplate(template, holiday) {
  if (!fitsHoliday(template, holiday)) fail(409,'Выберите оформление для этого праздника.');
}
api.post('/drafts',async(req,res)=>{
  const {mode,theme,holiday}=req.body;
  choose(mode,offers); choose(theme,themes); availableHoliday(holiday);
  const id=token();
  const row=await transaction(async tx=>{
    const template=await chooseEdition(tx,theme,req.body.templateVersion);
    requireMatchingTemplate(template,holiday);
    const card={mode,theme,holiday,name:'',message:'',signature:'',photo:null,deadline:'',templateVersion:template.version,playerVersion:1};
    const result=await tx.query('INSERT INTO drafts(id,owner,invite,card) VALUES($1,$2,$3,$4) RETURNING *',[id,req.owner,mode==='team'?token():null,JSON.stringify(card)]);
    await attributeDraft(tx,req,id);
    await event(tx,'created',id);
    return result.rows[0];
  });
  res.status(201).json(draftView(row));
});
api.get('/drafts/:id',async(req,res)=>{
  const row=await read('id',req.params.id); await authorize(row,req);
  if(row.refunded_at || (row.gift && !active(row))) fail(410,'Доступ завершён.');
  const offer = !row.status && row.owner === req.owner ? await availableOffer(db,req.owner) : null;
  res.json({...draftView(row),offer});
});
function editable(req,row) {
  version(row,req.body.version);
  if(row.status) fail(409,'Для этой редакции уже создан заказ. Откройте страницу заказа.');
}
api.patch('/drafts/:id', async(req,res)=>res.json(await withOwner(req,async(tx,row)=>{
  editable(req,row);
  const card={...row.card};
  for(const [key,max] of Object.entries(cardLimits)) {
    if(key in req.body) card[key]=field(req.body[key],max);
  }
  if('deadline' in req.body) {
    const value=req.body.deadline || '';
    if(value && !/^\d{4}-\d\d-\d\d$/.test(value)) fail(400,'Проверьте дату окончания сбора.');
    card.deadline=value;
  }
  if('theme' in req.body || 'templateVersion' in req.body) {
    const theme=choose(req.body.theme??card.theme,themes);
    const template=await chooseEdition(tx,theme,req.body.templateVersion,card);
    if(!template) fail(400,'Такой версии оформления нет.');
    card.theme=theme;
    card.templateVersion=template.version;
  }
  if('holiday' in req.body) card.holiday=availableHoliday(req.body.holiday);
  if(card.theme!==row.card.theme || card.holiday!==row.card.holiday || card.templateVersion!==row.card.templateVersion) {
    requireMatchingTemplate(templateFor(card.theme,card.templateVersion),card.holiday);
  }
  if(req.body.photoUrl===null) card.photo=null;
  const result=await tx.query('UPDATE drafts SET last_activity=now(),card=$2,version=version+1 WHERE id=$1 RETURNING *',[row.id,JSON.stringify(card)]);
  return draftView(result.rows[0]);
})));
let processing=0;
async function mediaJob(work) {
  if(processing>=2) fail(429,'Обрабатываем другие файлы. Попробуйте ещё раз чуть позже.');
  processing++;
  try {return await work();}finally{processing--;}
}
api.post('/drafts/:id/photo',express.raw({type:()=>true,limit:'10mb'}),async(req,res)=>{
  const row=await read('id',req.params.id); await authorize(row,req);
  if(row.status) fail(409,'Для этой открытки уже создан заказ.');
  const expected=Number(req.query.version);
  version(row,expected);
  if(!Buffer.isBuffer(req.body)) fail(400,'Выберите фотографию JPEG или PNG.');
  let image;
  try {image=await mediaJob(()=>cleanPhoto(req.body));}catch(e){if(e.status)throw e;fail(400,'Не удалось обработать фото. Выберите JPEG или PNG до 10 МБ.');}
  const file=digest(image.bytes)+'.'+image.format;
  res.json(await withOwner(req,async(tx,current)=>{
    version(current,expected);
    if(current.status) fail(409,'Для этой открытки уже создан заказ.');
    await writeFile(path.join(directory,file),image.bytes);
    const card={...current.card,photo:file,photoInfo:{width:image.width,height:image.height,format:image.format,bytes:image.bytes.length}};
    const saved=await tx.query('UPDATE drafts SET last_activity=now(),card=$2,version=version+1 WHERE id=$1 RETURNING *',[current.id,JSON.stringify(card)]);
    return draftView(saved.rows[0]);
  }));
});
function requireActive(row) { if(!active(row)) fail(410,'Срок доступа к этой открытке закончился.'); }
for(const resource of ['drafts','gift']) {
  api.get('/'+resource+'/:id/photo',async(req,res)=>{
    const owner=resource==='drafts';
    const row=await read(owner?'id':'gift',req.params.id);
    if(owner) await authorize(row,req); else requireActive(row);
    if(row.refunded_at || (row.gift && !active(row))) fail(410,'Доступ завершён.');
    const card=owner?row.card:row.publication;
    if(!card.photo || card.photo!==req.query.file) fail(404,'Фото недоступно.');
    res.type('image/'+card.photo.split('.').at(-1)).send(await readFile(path.join(directory,card.photo)));
  });
}
api.get('/join/:id',async(req,res)=>{
  const row=await read('invite',req.params.id);
  if(row.gift || row.refunded_at) return res.json({closed:true});
  res.json({name:row.card.name,holiday:row.card.holiday,deadline:row.card.deadline,closed:false});
});
api.post('/join/:id',async(req,res)=>res.json(await transaction(async tx=>{
  const row=await readRow(tx,'invite',req.params.id,true);
  const key=field(req.body.key,100,true);
  if(row.wishes.some(w=>w.key===key)) return {ok:true};
  if(row.gift || row.refunded_at) fail(410,'Сбор завершён.');
  if(row.wishes.length>=200) fail(409,'В этой открытке уже 200 пожеланий.');
  const wish={signature:field(req.body.signature,cardLimits.signature,true),message:field(req.body.message,cardLimits.message,true),key};
  await tx.query('UPDATE drafts SET last_activity=now(),wishes=$2,version=version+1 WHERE id=$1',[row.id,JSON.stringify([...row.wishes,wish])]);
  await event(tx,'wish',row.id);return {ok:true};
})));
function testOnly() { if(paymentMode!=='test') fail(503,'Продажи пока закрыты. Открытка сохранена.'); }
api.post('/drafts/:id/order',async(req,res)=>res.json(await withOwner(req,async(tx,row)=>{
  if(paymentMode==='disabled') fail(503,'Продажи пока закрыты.');
  if(!row.status) {
    availableHoliday(row.card.holiday);
    version(row,req.body.version);
    const email=field(req.body.email,254,true).toLowerCase();
    if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) fail(400,'Проверьте адрес электронной почты.');
    if(!row.card.name || (row.card.mode==='personal' && (!row.card.message || !row.card.signature))) fail(400,'Заполните имя, пожелание и подпись.');
    const promo = field(req.body.promo ?? '',32).toUpperCase();
    const {amount,code} = await checkoutPrice(tx,row,req.owner,email,promo);
    Object.assign(row,{email,amount,payment_mode:paymentMode});
    await tx.query(`UPDATE drafts SET payment_mode=$5,last_activity=now(),status='pending',email=$2,
      approved=$3,amount=$4,buyer_hash=$6,promo_code=$7,version=version+1 WHERE id=$1`,
      [row.id,email,JSON.stringify({...row.card,wishes:draftView(row).wishes}),amount,paymentMode,digest(email),code ?? null])
      .catch(handlePromoConflict);
    await event(tx,'checkout',row.id);
  }
  return {orderUrl:'/orders/'+row.id,url:await paymentUrl(tx,row)};
})));
api.get('/orders/:id',async(req,res)=>{
  const row=await read('id',req.params.id);await authorize(row,req);
  res.json({...await orderView(row,db), paymentsDisabled:paymentMode === "disabled", mailEnabled});
});
api.post('/orders/:id/send-gift',async(req,res)=>res.json(await withOwner(req,async(tx,row)=>{
  requireActive(row);
  if (!mailEnabled) fail(503,'Отправка с сайта пока недоступна.');
  const recipient=field(req.body.email,254,true).toLowerCase();
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient)) fail(400,'Проверьте адрес получателя.');
  const prior=await tx.query("SELECT recipient FROM mail_queue WHERE draft=$1 AND purpose='gift'",[row.id]);
  if (prior.rows.length && prior.rows[0].recipient!==recipient) fail(409,'Письмо для этой открытки уже оформлено на другой адрес.');
  await enqueueMail(tx,row.id,'gift',recipient,'Для вас открытка',`Привет, ${row.publication.name}! Для тебя открытка.\n${new URL('/gift/'+row.gift,process.env.PUBLIC_ORIGIN).href}`);
  return {ok:true};
})));
api.post('/orders/:id/pay',async(req,res)=>res.json(await withOwner(req,async(tx,row)=>{
  if(paymentMode==='disabled') fail(503,'Продажи пока закрыты.');
  if(!row.status) fail(404,'Заказ не найден.');
  if(row.status==='cancelled') await tx.query("UPDATE drafts SET last_activity=now(),status='pending' WHERE id=$1",[row.id]);
  return {url:await paymentUrl(tx,row)};
})));
api.post('/orders/:id/test-payment',async(req,res)=>res.json(await withOwner(req,async(tx,row)=>{
  testOnly(); if(row.payment_mode!=='test') fail(409,'Другой режим оплаты.'); if(!row.status) fail(404,'Заказ не найден.');
  choose(req.body.result,{success:1,cancel:1});
  if(row.status==='pending') {
    if(req.body.result==='cancel') await tx.query("UPDATE drafts SET last_activity=now(),status='cancelled' WHERE id=$1",[row.id]);
    else {
      await tx.query("UPDATE drafts SET last_activity=now(),status='paid',paid_at=now(),version=version+1 WHERE id=$1",[row.id]);
      await event(tx,'test-payment',row.id);
      if(row.card.mode==='personal') await publish(tx,row); else await queue(tx,row,'paid-collection');
    }
  }
  return {orderUrl:'/orders/'+row.id};
})));
api.post('/orders/:id/hand',async(req,res)=>res.json(await withOwner(req,async(tx,row)=>{
  if(row.status!=='paid' || row.card.mode!=='team' || row.refunded_at) fail(409,'Сначала завершите тестовый заказ.');
  if(!row.gift) {
    version(row,req.body.version);
    if(!row.wishes.length && !row.approved.message) fail(409,'Добавьте хотя бы одно пожелание.');
    await publish(tx,row);
  }
  return {ok:true};
})));
api.post('/orders/:id/edit',async(req,res)=>res.json(await withOwner(req,async(tx,row)=>{
  if(row.card.mode!=='personal' || !active(row) || row.opened_at) fail(409,'Открытка уже открыта или срок доступа завершён.');
  version(row,req.body.version);
  const card={...row.publication,name:req.body.name===row.publication.name ? row.publication.name : field(req.body.name,cardLimits.name,true),
    message:req.body.message===row.publication.message ? row.publication.message : field(req.body.message,cardLimits.message,true)};
  await tx.query('UPDATE drafts SET last_activity=now(),publication=$2,version=version+1 WHERE id=$1',[row.id,JSON.stringify(card)]);
  return {ok:true};
})));
api.post('/gift/:id/open',async(req,res)=>res.json(await transaction(async tx=>{
  const row=await readRow(tx,'gift',req.params.id,true);requireActive(row);
  if(!row.opened_at) await tx.query('UPDATE drafts SET last_activity=now(),opened_at=now() WHERE id=$1',[row.id]);
  await rememberRecipient(tx,row,req.owner);
  await event(tx,'open',row.id);
  return {card:viewCard(row,row.publication,'gift'),expiresAt:row.expires_at};
})));
api.post('/gift/:id/thanks',async(req,res)=>res.json(await transaction(async tx=>{
  const row=await readRow(tx,'gift',req.params.id,true);requireActive(row);
  const key=field(req.body.key,100,true), template=choose(req.body.template,{warm:1,hug:1,day:1}),message=field(req.body.message||'',300);
  const result=await tx.query(`INSERT INTO replies(token,draft,key,template,message) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT(draft,key) DO UPDATE SET key=excluded.key RETURNING token`,[token(),row.id,key,template,message]);
  const url='/thanks/'+result.rows[0].token;
  if (mailEnabled) await queueThanks(tx,row,url,digest(result.rows[0].token));
  const offer = await issueThanks(tx,row,req.owner);
  return {url,mailQueued:mailEnabled,offer};
})));
api.get('/thanks/:id',async(req,res)=>{
  const result=await query('SELECT template,message FROM replies JOIN drafts ON drafts.id=replies.draft WHERE token=$1 AND expires_at>now() AND refunded_at IS NULL',[req.params.id]);
  if(!result.rows.length) fail(404,'Ответ недоступен.');
  res.json(result.rows[0]);
});
api.post('/drafts/:id/management-link',async(req,res)=>res.json(await withOwner(req,async(tx,row)=>{
  if(row.gift && !active(row)) fail(410,'Доступ завершён.');
  const secret=row.manager || token();
  if(!row.manager) await tx.query('UPDATE drafts SET last_activity=now(),manager=$2 WHERE id=$1',[row.id,secret]);
  return {url:'/manage/'+row.id+'#'+secret};
})));
api.post('/drafts/:id/restore',async(req,res)=>res.json(await transaction(async tx=>{
  const row=await readRow(tx,'id',req.params.id,true);
  if(!row.manager || row.manager!==req.body.secret) fail(404,'Ссылка управления недействительна.');
  if(row.gift && !active(row)) fail(410,'Доступ завершён.');
  await tx.query('INSERT INTO managers(draft,owner) VALUES($1,$2) ON CONFLICT DO NOTHING',[row.id,req.owner]);
  return {url:(row.status?'/orders/':'/create/')+row.id};
})));
api.post('/recover',(_req,_res)=>fail(503,'Почта пока не подключена. Откройте сохранённую ссылку управления или раздел «Мои открытки» в браузере автора.'));

