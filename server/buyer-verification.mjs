import { randomInt, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { validBuyerEmail } from '../public/buyer-email.js';
import { query } from './db.mjs';
import { digest, fail, field, withOwner } from './domain.mjs';
import { mailEnabled, sendBuyerCode } from './mail.mjs';
import { paymentMode, paymentsPaused } from './robokassa.mjs';

export const buyerEmailCheck = paymentMode !== 'robokassa-live' ? 'off' : mailEnabled ? 'required' : 'unavailable';
export const buyerVerification = express.Router();
const requests = rateLimit({windowMs: 15 * 60000, limit: 10,
  message: {error: 'Слишком много запросов кода. Попробуйте через 15 минут.'}});

function proofFor(draft, owner, emailKey, code) {
  return digest(['checkout', draft, owner, emailKey, code].join(':'));
}

buyerVerification.post('/drafts/:id/email-code', requests, async (req, res) => {
  if (paymentsPaused || buyerEmailCheck !== 'required') fail(409, 'Условия оплаты изменились. Обновите страницу.');
  const email = field(req.body.email, 254, true).toLowerCase();
  if (!validBuyerEmail(email)) fail(400, 'Проверьте адрес электронной почты.');
  const key = digest(email);
  const code = String(randomInt(100000, 1000000));
  const proof = proofFor(req.params.id, req.owner, key, code);
  const issued = await withOwner(req, async (tx, row) => {
    if (row.status) fail(409, 'Для этой открытки уже создан заказ.');
    const result = await tx.query(`INSERT INTO buyer_codes(email_key,draft,owner,proof,expires_at)
      VALUES ($1,$2,$3,$4,now()+interval '15 minutes')
      ON CONFLICT(email_key) DO UPDATE SET draft=$2,owner=$3,proof=$4,attempts=0,expires_at=excluded.expires_at
      WHERE buyer_codes.expires_at<=now()+interval '14 minutes' RETURNING email_key`, [key, row.id, req.owner, proof]);
    if (result.rows.length) return true;
    // A reload or a lost HTTP response must not strand a buyer with an already delivered code.
    const {rows: [prior]} = await tx.query('SELECT draft,owner,attempts FROM buyer_codes WHERE email_key=$1', [key]);
    if (prior?.draft === row.id && prior.owner === req.owner && prior.attempts < 5) return false;
    fail(429, 'Запросите новый код через минуту.');
  });
  if (issued) {
    try {
      await sendBuyerCode(email, code);
    } catch {
      await query('DELETE FROM buyer_codes WHERE email_key=$1 AND proof=$2', [key, proof]);
      fail(503, 'Не удалось отправить код. Проверьте адрес и попробуйте ещё раз. Черновик сохранён.');
    }
  }
  res.json({sent: issued});
});

// Run inside the order transaction. Returning null (rather than throwing) commits
// a failed attempt. A later checkout failure rolls back consumption of a valid code.
export async function consumeBuyerCode(tx, row, owner, email, code, withoutEmailAccess = false) {
  if (buyerEmailCheck === 'off') return true;
  const key = digest(email);
  // An explicit opt-out permits payment only. It must never grant ownership
  // through this address or enable correspondence containing private links.
  if (withoutEmailAccess === true) {
    await tx.query('DELETE FROM buyer_codes WHERE email_key=$1 AND draft=$2 AND owner=$3', [key,row.id,owner]);
    return false;
  }
  if (buyerEmailCheck === 'unavailable') fail(409, 'Подтверждение почты недоступно. Обновите страницу и выберите оплату без восстановления по почте.');
  if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) return null;
  const {rows: [record]} = await tx.query(`UPDATE buyer_codes SET attempts=attempts+1
    WHERE email_key=$1 AND draft=$2 AND owner=$3 AND attempts<5 AND expires_at>now()
    RETURNING proof`, [key, row.id, owner]);
  if (!record || !timingSafeEqual(Buffer.from(record.proof), Buffer.from(proofFor(row.id, owner, key, code)))) return null;
  await tx.query('DELETE FROM buyer_codes WHERE email_key=$1', [key]);
  return true;
}
