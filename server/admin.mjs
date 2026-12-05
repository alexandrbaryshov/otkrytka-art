import express from 'express';
import {activityReport} from './analytics.mjs';
import {monitorReport} from './monitoring.mjs';
import { scrypt as derive, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { rateLimit } from 'express-rate-limit';
import { query } from './db.mjs';
import { token,digest,fail } from './domain.mjs';
import { paymentMode } from './cards.mjs';

/** @type {import('express').CookieOptions} */
export const cookieOptions={httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/'};
export const getCookie=(req,name)=> (req.headers.cookie || '').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)||'';
const deriveAsync=promisify(derive);
export const admin=express.Router();
admin.post('/login',rateLimit({windowMs:900000,limit:8,skipSuccessfulRequests:true,message:{error:'Попробуйте войти через 15 минут.'}}),async(req,res)=>{
  const [salt,hash]=(process.env.ADMIN_PASSWORD_HASH || '').split(':');
  if(!salt || !/^[a-f0-9]{128}$/.test(hash || '') || !process.env.ADMIN_LOGIN) fail(503,'Учётная запись владельца пока не настроена.');
  if(typeof req.body.password!=='string' || req.body.password.length>256) fail(401,'Проверьте логин и пароль.');
  const check=await deriveAsync(req.body.password,salt,64);
  if(!timingSafeEqual(Buffer.from(hash,'hex'),check) || req.body.login!==process.env.ADMIN_LOGIN) fail(401,'Проверьте логин и пароль.');
  const secret=token();
  await query("INSERT INTO admin_sessions(id,expires_at) VALUES($1,now()+interval '8 hours')",[digest(secret)]);
  res.cookie('ot_admin',secret,{...cookieOptions,maxAge:8*3600000}).json({ok:true});
});
admin.use(async(req,_res,next)=>{
  const session=await query('SELECT 1 FROM admin_sessions WHERE id=$1 AND expires_at>now()',[digest(getCookie(req,'ot_admin'))]);
  if(!session.rows.length) fail(401,'Войдите в кабинет.');
  next();
});
admin.post('/logout',async(req,res)=>{
  await query('DELETE FROM admin_sessions WHERE id=$1',[digest(getCookie(req,'ot_admin'))]);
  res.clearCookie('ot_admin',cookieOptions).json({ok:true});
});
admin.get('/report',async(req,res)=>{
  const days=Number(req.query.days||7);
  if(![1,7,30].includes(days)) fail(400,'Выберите период отчёта.');
  const since=new Date(Date.now()-days*86400000).toISOString();
  const counts=await query(`SELECT card->>'mode' AS mode,
    count(*) FILTER(WHERE created_at >= $1)::int AS drafts,
    count(*) FILTER(WHERE paid_at >= $1)::int AS paid,
    count(*) FILTER(WHERE gift IS NOT NULL AND expires_at-interval '90 days'>=$1)::int AS published,
    count(*) FILTER(WHERE opened_at >= $1)::int AS opened,
    count(*) FILTER(WHERE status='paid' AND gift IS NULL)::int AS waiting
    FROM drafts GROUP BY card->>'mode'`,[since]);
  const empty=()=>({drafts:0,paid:0,published:0,opened:0,waiting:0});
  const formats={personal:empty(),team:empty()};
  for(const row of counts.rows) formats[row.mode]=row;
  const total={};
  for(const key of Object.keys(empty())) total[key]=formats.personal[key]+formats.team[key];
  const events=(await query('SELECT kind,count(*)::int AS count FROM events WHERE created_at >= $1 GROUP BY kind ORDER BY count(*) DESC',[since])).rows;
  const extras=(await query('SELECT (SELECT count(*)::int FROM replies WHERE created_at >= $1) AS replies,(SELECT count(*)::int FROM mail_queue) AS pending',[since])).rows[0];
  res.json({...total,...formats,days,wishes:events.find(e=>e.kind==='wish')?.count||0,replies:extras.replies,pendingDelivery:extras.pending,
    events,activity:await activityReport(since),monitor:await monitorReport(since),waitingHandover:total.waiting,updatedAt:new Date(),config:{payments:paymentMode,mail:'disabled'}});
});

