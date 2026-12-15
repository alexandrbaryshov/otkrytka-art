import { enqueueMail, mailEnabled } from './mail.mjs';
import express from 'express';
import { randomBytes } from 'node:crypto';
import { query, transaction } from './db.mjs';
import { digest, fail, field, cardLimits, readRow, withOwner, version, event } from './domain.mjs';
import { initStaff, staffAuth } from './staff-auth.mjs';

export async function initSupport() {
  await initStaff();
  await query(`CREATE TABLE IF NOT EXISTS support_proofs (
    draft text REFERENCES drafts, purpose text NOT NULL, secret text NOT NULL, expires_at timestamptz NOT NULL,
    PRIMARY KEY(draft,purpose))`);
  await query(`CREATE TABLE IF NOT EXISTS support_audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, draft text REFERENCES drafts,
    action text NOT NULL, actor text NOT NULL, reason text NOT NULL, previous jsonb, updated jsonb,
    created_at timestamptz NOT NULL DEFAULT now())`);
  await query('CREATE INDEX IF NOT EXISTS support_audit_order ON support_audit(draft,id)');
}

export const support = express.Router();
const auth = staffAuth('support');
support.post('/orders/:id/contact', async (req,res) => res.json(await withOwner(req, async (tx,row) => {
  if (row.status !== 'paid' || row.refunded_at) fail(403,'Заказ недоступен.');
  const problem = field(req.body.problem,1000,true);
  if (!mailEnabled) fail(503,'Почта пока не подключена.');
  const recent = await tx.query("SELECT 1 FROM mail_queue WHERE draft=$1 AND purpose LIKE 'contact:%' AND created_at > now()-interval '5 minutes'",[row.id]);
  if (recent.rowCount) fail(429,'Обращение уже принято. Повторите через 5 минут.');
  const card = row.publication || row.approved;
  const body = ['Заказ '+row.id,'Сумма '+row.amount/100+' ₽','Ответить: '+row.email,card.mode,card.holiday,card.theme,
    'Получатель: '+card.name,'Подпись: '+card.signature,card.message,
    ...(card.wishes || row.wishes).map(w => w.signature+' — '+w.message),'Проблема:',problem].join('\n');
  await enqueueMail(tx,row.id,'contact:'+randomBytes(12).toString('hex'),process.env.SUPPORT_EMAIL || 'alexandrbaryshov@yandex.ru','Помощь с заказом '+row.id,body);
  return {ok:true};
})));
support.post('/orders/:id/idea', async (req,res) => res.json(await withOwner(req, async (tx,row) => {
  if (row.status !== 'paid' || !row.gift || row.refunded_at) fail(403,'Сначала завершите оформление открытки.');
  const idea = field(req.body.idea,1000,true);
  const result = await tx.query('INSERT INTO card_ideas(draft,idea,code) VALUES($1,$2,$3) ON CONFLICT(draft) DO UPDATE SET draft=excluded.draft RETURNING code,expires_at,idea,percent',[row.id,idea,randomBytes(8).toString('hex').toUpperCase()]);
  const saved = result.rows[0];
  if (process.env.IDEAS_EMAIL) await enqueueMail(tx,row.id,'idea',process.env.IDEAS_EMAIL,'Предложение открытки',saved.idea);
  return {percent:saved.percent,code:new Date(saved.expires_at)>new Date() ? saved.code : null, expiresAt:saved.expires_at};
})));
support.post('/orders/:id/review', async (req,res) => res.json(await withOwner(req, async (tx,row) => {
  if (row.status !== 'paid' || !row.gift || row.refunded_at) fail(403,'Сначала завершите оформление открытки.');
  await tx.query('UPDATE drafts SET review=$2 WHERE id=$1',[row.id,field(req.body.review,1000,true)]);
  return {ok:true};
})));
support.post('/orders/:id/proof', async (req, res) => res.json(await withOwner(req, async (tx, row) => {
  const purpose = req.body.type;
  if (!['correction','refund'].includes(purpose)) fail(400, 'Выберите действие поддержки.');
  if (row.status !== 'paid' || row.refunded_at) fail(409, 'Заказ недоступен для изменений.');
  const code = randomBytes(6).toString('hex').toUpperCase();
  const result = await tx.query(`INSERT INTO support_proofs VALUES($1,$2,$3,now()+interval '15 minutes')
    ON CONFLICT(draft,purpose) DO UPDATE SET secret=excluded.secret,expires_at=excluded.expires_at RETURNING expires_at`,
  [row.id, purpose, digest(code)]);
  return {code, expiresAt: result.rows[0].expires_at};
})));
support.post('/login', auth.login);
support.post('/logout', auth.logout);
support.use(auth.session);
support.get('/session', (_req, res) => res.json({ok: true}));

async function order(id, db, lock = false) {
  const row = await readRow(db, 'id', id, lock);
  if (!row.status) fail(404, 'Заказ не найден.');
  return row;
}
async function details(row, db) {
  const audit = await db.query('SELECT action,actor,reason,created_at FROM support_audit WHERE draft=$1 ORDER BY id DESC', [row.id]);
  const mail = await db.query('SELECT purpose,created_at FROM mail_queue WHERE draft=$1 AND sent_at IS NULL ORDER BY created_at', [row.id]);
  const active = row.publication || row.approved;
  return {id: row.id, status: row.status, mode: row.card.mode, version: row.version, amount: row.amount / 100,
    paidAt: row.paid_at, refundedAt: row.refunded_at, published: !!row.gift, opened: !!row.opened_at,
    expiresAt: row.expires_at, name: active?.name || '', message: active?.message || '',
    review: row.review, audit: audit.rows, queuedMail: mail.rows};
}
support.get('/orders/:id', async (req, res) => {
  const db = {query};
  res.json(await details(await order(req.params.id, db), db));
});

async function consumeProof(tx, row, purpose, body) {
  const code = field(body.code, 30, true).toUpperCase();
  const proof = await tx.query('DELETE FROM support_proofs WHERE draft=$1 AND purpose=$2 AND secret=$3 AND expires_at>now() RETURNING draft', [row.id, purpose, digest(code)]);
  if (!proof.rows.length) fail(403, 'Нужен действующий код владельца для этого действия.');
}
async function audit(tx, req, action, previous, updated) {
  const reason = field(req.body.reason, 1000, true);
  await tx.query('INSERT INTO support_audit(draft,action,actor,reason,previous,updated) VALUES($1,$2,$3,$4,$5,$6)',
    [req.params.id, action, req.staff.login, reason, JSON.stringify(previous), JSON.stringify(updated)]);
}
support.post('/orders/:id/correct', async (req, res) => {
  await transaction(async tx => {
    const row = await order(req.params.id, tx, true);
    if (row.gift || row.status !== 'paid' || row.refunded_at || (row.expires_at && new Date(row.expires_at) <= new Date())) fail(409, 'Заказ закрыт для исправлений.');
    version(row, req.body.version);
    const current = row.publication || row.approved;
    const name = req.body.name === current.name ? current.name : field(req.body.name, cardLimits.name, true);
    const message = req.body.message === current.message ? current.message : field(req.body.message, cardLimits.message, row.card.mode === 'personal');
    if (current.name === name && current.message === message) fail(400, 'Текст и имя уже совпадают.');
    await consumeProof(tx, row, 'correction', req.body);
    await audit(tx, req, 'correction', {name: current.name, message: current.message}, {name, message});
    const patch = JSON.stringify({name, message});
    await tx.query('UPDATE drafts SET approved=approved || $2::jsonb,card=card || $2::jsonb,version=version+1 WHERE id=$1', [row.id, patch]);
  });
  res.json({ok: true});
});
support.post('/orders/:id/refund', async (req, res) => {
  const result = await transaction(async tx => {
    const row = await order(req.params.id, tx, true);
    if (row.payment_mode==='robokassa-live') fail(409,'Оформите возврат в Робокассе.');
    if (row.refunded_at) return {refundedAt: row.refunded_at};
    if (row.status !== 'paid') fail(409, 'Возврат доступен для оплаченного тестового заказа.');
    version(row, req.body.version);
    await consumeProof(tx, row, 'refund', req.body);
    await audit(tx, req, 'test-refund', {amount: row.amount}, {refund: row.amount});
    const result = await tx.query('UPDATE drafts SET refunded_at=now(),version=version+1 WHERE id=$1 RETURNING refunded_at', [row.id]);
    await tx.query('DELETE FROM support_proofs WHERE draft=$1', [row.id]);
    await event(tx, 'test-refund', row.id);
    return {refundedAt: result.rows[0].refunded_at};
  });
  res.json(result);
});
