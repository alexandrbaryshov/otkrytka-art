import { createHash, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { query, transaction } from './db.mjs';
import { event, fail, queue } from './domain.mjs';

const production = process.env.NODE_ENV === 'production';
const requested = process.env.PAYMENT_MODE || (production ? 'disabled' : 'test');
const login = process.env.ROBOKASSA_LOGIN;
const password1 = process.env.ROBOKASSA_PASSWORD1;
const password2 = process.env.ROBOKASSA_PASSWORD2;
const configured = Boolean(login?.trim() && password1?.trim() && password2?.trim());
const valid = (requested === 'disabled' || (!production && requested === 'test') ||
  (configured && (requested === 'robokassa-live' || (!production && requested === 'robokassa-test'))));
// Keep existing gifts accessible even if new checkout cannot safely start.
if (!valid || (production && !process.env.PAYMENT_MODE)) console.error('Payment configuration invalid or missing. Checkout disabled.');
export const paymentMode = valid ? requested : 'disabled';
export const paymentsPaused = paymentMode === 'disabled' || process.env.PAYMENTS_PAUSED === '1';
// A sales pause must not prevent settlement of outstanding live invoices.
// Never interpret credentials from an explicitly selected test shop as live.
export const acceptsLive = configured && (requested === 'robokassa-live' || requested === 'disabled');
const settlementMode = acceptsLive ? 'robokassa-live' : paymentMode === 'robokassa-test' ? paymentMode : null;
const signature = (...fields) => createHash('sha256').update(fields.join(':')).digest('hex');
const invoicePattern = /^[1-9]\d{0,9}$/;

export function operationRequest(invoice) {
  if (!acceptsLive || !invoicePattern.test(invoice)) throw Error('Invalid reconciliation request');
  return new URLSearchParams({MerchantLogin:login,InvoiceID:invoice,Signature:signature(login,invoice,password2)});
}

export async function paymentUrl(tx, row) {
  if (row.status === 'paid') return '/orders/'+row.id;
  if (paymentsPaused) fail(503,'Продажи пока закрыты.');
  if (row.payment_mode !== paymentMode) fail(409,'Режим оплаты изменился. Создайте новую открытку.');
  if (paymentMode === 'test') return '/test-bank/'+row.id;
  if (row.reconcile_review) fail(409,'Уточняем статус платежа. Если деньги уже списаны, не оплачивайте повторно.');
  const result = await tx.query(`UPDATE drafts SET invoice=COALESCE(invoice,nextval('robokassa_invoice')),
    last_activity=now(), reconcile_at=LEAST(reconcile_at,now()+interval '90 seconds')
    WHERE id=$1 RETURNING invoice`,[row.id]);
  const InvId = String(result.rows[0].invoice);
  const OutSum = (row.amount/100).toFixed(2);
  const Description = row.card.mode === 'team' ? 'Коллективная открытка' : 'Личная открытка';
  const Receipt = encodeURIComponent(JSON.stringify({items:[{name:Description,quantity:1,sum:Number(OutSum),tax:'none',payment_object:'service',payment_method:'full_payment'}]}));
  const params = new URLSearchParams({MerchantLogin:login,OutSum,InvId,Description,Receipt,Email:row.email,
    SignatureValue:signature(login,OutSum,InvId,Receipt,password1)});
  if (paymentMode === 'robokassa-test') params.set('IsTest','1');
  return 'https://auth.robokassa.ru/Merchant/Index.aspx?'+params;
}

// ResultURL and OpStateExt race safely on the same row. Neither publishes a gift.
export async function confirmPayment(invoice, outSum, operation = null) {
  if (!settlementMode || (operation && !acceptsLive)) fail(503,'Приём подтверждений приостановлен.');
  const amount = /^(\d{1,9})(?:\.(\d{1,2})0{0,4})?$/.exec(outSum);
  if (!invoicePattern.test(invoice) || !amount) fail(400,'Некорректное подтверждение.');
  const kopecks = Number(amount[1])*100 + Number((amount[2] || '').padEnd(2,'0'));
  await transaction(async tx=>{
    const {rows:[row]} = await tx.query('SELECT * FROM drafts WHERE invoice=$1 FOR UPDATE',[invoice]);
    if (!row || row.payment_mode!==settlementMode || kopecks<=0 || kopecks!==row.amount ||
        (operation && (row.id!==operation.id || operation.date < new Date(row.created_at)))) fail(409,'Заказ или сумма не совпадают.');
    if (row.status==='paid') return;
    if (row.status!=='pending' || row.refunded_at || row.paid_at) fail(409,'Заказ закрыт.');
    await tx.query(`UPDATE drafts SET status='paid',paid_at=COALESCE($2::timestamptz,now()),last_activity=now(),
      version=version+1,reconcile_at=NULL,reconcile_review=false,robokassa_op_key=$3 WHERE id=$1`,
      [row.id, operation?.date ?? null, operation?.keyHash ?? null]);
    await event(tx,acceptsLive?'payment_confirmed':'test-payment',row.id);
    if (operation) await event(tx,'payment_reconciled',row.id);
    if(row.card.mode==='team') await queue(tx,row,'paid-collection');
  });
}

export const bank = express.Router();
bank.post('/result', express.urlencoded({extended:false,limit:'8kb'}), async(req,res)=>{
  if (!settlementMode) fail(503,'Приём подтверждений приостановлен.');
  const {InvId,OutSum,SignatureValue} = req.body || {};
  if (![InvId,OutSum,SignatureValue].every(v=>typeof v==='string') || !/^[a-f\d]{64}$/i.test(SignatureValue) ||
      !timingSafeEqual(Buffer.from(SignatureValue.toLowerCase()),Buffer.from(signature(OutSum,InvId,password2)))) fail(400,'Некорректное подтверждение.');
  await confirmPayment(InvId,OutSum);
  res.type('text').send('OK'+InvId);
});
bank.get(['/success','/fail'],async(req,res)=>{
  const invoice=req.query.InvId;
  if(typeof invoice!=='string' || !invoicePattern.test(invoice)) return res.redirect('/my');
  const {rows}=await query('SELECT id FROM drafts WHERE invoice=$1 AND owner=$2',[invoice,req.owner]);
  res.redirect(rows.length?'/orders/'+rows[0].id:'/my');
});
