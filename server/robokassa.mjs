import { createHash, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { query, transaction } from './db.mjs';
import { event, fail, publish, queue } from './domain.mjs';

export const paymentMode = process.env.PAYMENT_MODE || 'test';
const external = ['robokassa-test','robokassa-live'].includes(paymentMode);
const login = process.env.ROBOKASSA_LOGIN;
const password1 = process.env.ROBOKASSA_PASSWORD1;
const password2 = process.env.ROBOKASSA_PASSWORD2;
if (!external && !['test','disabled'].includes(paymentMode)) throw Error('Unknown PAYMENT_MODE');
if (external && !(login && password1 && password2)) throw Error('Configure Robokassa credentials');
const signature = (...fields) => createHash('sha256').update(fields.join(':')).digest('hex');

export async function paymentUrl(tx, row) {
  if (row.status === 'paid') return '/orders/'+row.id;
  if (row.payment_mode !== paymentMode) fail(409,'Режим оплаты изменился. Создайте новую открытку.');
  if (!external) return '/test-bank/'+row.id;
  const result = await tx.query('UPDATE drafts SET invoice=COALESCE(invoice,nextval(\'robokassa_invoice\')) WHERE id=$1 RETURNING invoice',[row.id]);
  const InvId = String(result.rows[0].invoice);
  const OutSum = (row.amount/100).toFixed(2);
  const Description = row.card.mode === 'team' ? 'Коллективная открытка' : 'Личная открытка';
  const Receipt = encodeURIComponent(JSON.stringify({items:[{name:Description,quantity:1,sum:Number(OutSum),tax:'none',payment_object:'service',payment_method:'full_payment'}]}));
  const params = new URLSearchParams({MerchantLogin:login,OutSum,InvId,Description,Receipt,Email:row.email,
    SignatureValue:signature(login,OutSum,InvId,Receipt,password1)});
  if (paymentMode === 'robokassa-test') params.set('IsTest','1');
  return 'https://auth.robokassa.ru/Merchant/Index.aspx?'+params;
}

export const bank = express.Router();
bank.post('/result', express.urlencoded({extended:false,limit:'8kb'}), async(req,res)=>{
  if (!external) fail(503,'Приём подтверждений приостановлен.');
  const {InvId,OutSum,SignatureValue} = req.body || {};
  if (![InvId,OutSum,SignatureValue].every(v=>typeof v==='string') || !/^[1-9]\d{0,9}$/.test(InvId) ||
      !/^\d{1,9}(\.\d{1,6})?$/.test(OutSum) || !/^[a-f\d]{64}$/i.test(SignatureValue) ||
      !timingSafeEqual(Buffer.from(SignatureValue.toLowerCase()),Buffer.from(signature(OutSum,InvId,password2)))) fail(400,'Некорректное подтверждение.');
  await transaction(async tx=>{
    const {rows:[row]} = await tx.query('SELECT * FROM drafts WHERE invoice=$1 FOR UPDATE',[InvId]);
    if (!row || row.payment_mode!==paymentMode || Number(OutSum)!==row.amount/100) fail(409,'Заказ или сумма не совпадают.');
    if (row.status==='paid') return;
    if (row.status!=='pending') fail(409,'Заказ закрыт.');
    await tx.query("UPDATE drafts SET status='paid',paid_at=now(),last_activity=now(),version=version+1 WHERE id=$1",[row.id]);
    await event(tx,paymentMode==='robokassa-live'?'payment_confirmed':'test-payment',row.id);
    if(row.card.mode==='personal') await publish(tx,row); else await queue(tx,row,'paid-collection');
  });
  res.type('text').send('OK'+InvId);
});
bank.get(['/success','/fail'],async(req,res)=>{
  const invoice=req.query.InvId;
  if(typeof invoice!=='string' || !/^[1-9]\d{0,9}$/.test(invoice)) return res.redirect('/my');
  const {rows}=await query('SELECT id FROM drafts WHERE invoice=$1 AND owner=$2',[invoice,req.owner]);
  res.redirect(rows.length?'/orders/'+rows[0].id:'/my');
});
