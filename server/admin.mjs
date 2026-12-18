import { mailEnabled, sendOwnerLink } from './mail.mjs';
import { ownerKey, requestOwnerLink, setOwnerPassword, startOwnerSession } from './owner-access.mjs';
import express from 'express';
import {activityReport} from './analytics.mjs';
import {monitorReport} from './monitoring.mjs';
import { rateLimit } from 'express-rate-limit';
import { query } from './db.mjs';
import { digest,fail } from './domain.mjs';
import { paymentMode } from './cards.mjs';

/** @type {import('express').CookieOptions} */
export const cookieOptions={httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/'};
export const getCookie=(req,name)=> (req.headers.cookie || '').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)||'';
export const admin=express.Router();
const linkLimiter = rateLimit({windowMs:900000,limit:10,message:{error:'Попробуйте ещё раз через 15 минут.'}});
admin.post('/access-link', linkLimiter, async (req,res) => {
  if (!mailEnabled) fail(503,'Отправка писем пока не настроена.');
  await requestOwnerLink(req.body?.email, sendOwnerLink);
  res.json({ok:true});
});
admin.post('/password', linkLimiter, async (req,res) => {
  await setOwnerPassword(req.body?.token, req.body?.password);
  res.json({ok:true});
});
admin.post('/login',rateLimit({windowMs:900000,limit:8,skipSuccessfulRequests:true,message:{error:'Попробуйте войти через 15 минут.'}}),async(req,res)=>{
  const secret=await startOwnerSession(req.body?.email,req.body?.password);
  res.cookie('ot_admin',secret,{...cookieOptions,maxAge:8*3600000}).json({ok:true});
});
admin.use(async(req,_res,next)=>{
  const session=await query(`SELECT 1 FROM admin_sessions s JOIN owner_access a ON a.generation=s.generation
    WHERE s.id=$1 AND s.expires_at>now() AND a.email_key=$2`,[digest(getCookie(req,'ot_admin')),ownerKey]);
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
    count(*) FILTER(WHERE paid_at >= $1 AND payment_mode='robokassa-live' AND amount>0)::int AS paid,
    coalesce(sum(amount) FILTER(WHERE paid_at >= $1 AND payment_mode='robokassa-live' AND amount>0),0)::float8 AS gross,
    count(*) FILTER(WHERE paid_at >= $1 AND payment_mode IN ('test','robokassa-test'))::int AS tests,
    count(*) FILTER(WHERE gift IS NOT NULL AND expires_at-interval '90 days'>=$1)::int AS published,
    count(*) FILTER(WHERE opened_at >= $1)::int AS opened,
    count(*) FILTER(WHERE status='paid' AND payment_mode='robokassa-live' AND refunded_at IS NULL AND gift IS NULL)::int AS waiting
    FROM drafts GROUP BY card->>'mode'`,[since]);
  const empty=()=>({drafts:0,gross:0,tests:0,paid:0,published:0,opened:0,waiting:0});
  const formats={personal:empty(),team:empty()};
  for(const row of counts.rows) formats[row.mode]=row;
  const total={};
  for(const key of Object.keys(empty())) total[key]=formats.personal[key]+formats.team[key];
  const events=(await query('SELECT kind,count(*)::int AS count FROM events WHERE created_at >= $1 GROUP BY kind ORDER BY count(*) DESC',[since])).rows;
  const extras=(await query('SELECT (SELECT count(*)::int FROM replies WHERE created_at >= $1) AS replies,(SELECT count(*)::int FROM mail_queue WHERE sent_at IS NULL AND subject IS NOT NULL) AS pending',[since])).rows[0];
  res.json({...total,...formats,days,wishes:events.find(e=>e.kind==='wish')?.count||0,replies:extras.replies,pendingDelivery:extras.pending,
    events,activity:await activityReport(since),monitor:await monitorReport(since),waitingHandover:total.waiting,updatedAt:new Date(),config:{payments:paymentMode,mail:mailEnabled?'smtp':'disabled'}});
});

