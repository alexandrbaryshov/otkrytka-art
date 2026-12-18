import nodemailer from 'nodemailer';
import { transaction } from './db.mjs';

export const mailEnabled = Boolean(process.env.SMTP_HOST && process.env.MAIL_FROM && process.env.PUBLIC_ORIGIN);
const port = Number(process.env.SMTP_PORT || 465);
const transport = mailEnabled && nodemailer.createTransport({
  host: process.env.SMTP_HOST, port, secure: port === 465, requireTLS: port !== 465,
  auth: process.env.SMTP_USER ? {user:process.env.SMTP_USER, pass:process.env.SMTP_PASSWORD} : undefined,
  connectionTimeout: 8000, socketTimeout: 15000, greetingTimeout: 8000,
});

export async function sendOwnerLink(address, secret) {
  const link = new URL('/admin', process.env.PUBLIC_ORIGIN);
  link.hash = 'access=' + secret;
  await transport.sendMail({from:process.env.MAIL_FROM, to:{name:'',address},
    subject:'Пароль кабинета владельца · Открытка art',
    text:'Чтобы задать пароль кабинета, откройте ссылку в течение 15 минут.\n\n' + link.href +
      '\n\nЕсли вы не запрашивали письмо, просто закройте его. Ваш пароль продолжит работать.'});
}

export function enqueueMail(tx,draft,purpose,recipient,subject,body) {
  return tx.query(`INSERT INTO mail_queue(draft,purpose,recipient,subject,body)
    VALUES ($1,$2,$3,$4,$5) ON CONFLICT(draft,purpose) DO NOTHING`,[draft,purpose,recipient,subject,body]);
}

export function queueThanks(tx, row, url, replyKey) {
  const name = row.publication.name.replace(/[\r\n]+/g,' ');
  const subject = 'Вас поблагодарили за открытку · Открытка art';
  const message = [
    'Здравствуйте!',
    'Для вас пришёл ответ на открытку. Получатель — ' + name + '.',
    'Прочитать благодарность на сайте:\n' + new URL(url, process.env.PUBLIC_ORIGIN).href,
    'Ссылка доступна, пока действует открытка. По ней можно прочитать личный ответ.',
    'С теплом,\nОткрытка art',
  ].join('\n\n');
  return enqueueMail(tx,row.id,'thanks-'+replyKey,row.email,subject,message);
}

export async function deliverNextMail() {
  if (!transport) return;
  await transaction(async tx => {
    const {rows:[mail]} = await tx.query(`SELECT m.* FROM mail_queue m JOIN drafts d ON d.id=m.draft
      WHERE m.subject IS NOT NULL AND m.sent_at IS NULL AND m.retry_at<=now()
      AND d.refunded_at IS NULL AND d.status='paid'
      AND (d.expires_at>now() OR (m.purpose LIKE 'contact:%' AND d.expires_at IS NULL))
      AND (m.purpose NOT LIKE 'thanks-%' OR d.email_verified IS TRUE)
      ORDER BY m.retry_at,m.id LIMIT 1 FOR UPDATE OF m SKIP LOCKED`);
    if (!mail) return;
    try {
      await transport.sendMail({from:process.env.MAIL_FROM,to:{name:"",address:mail.recipient},subject:mail.subject,text:mail.body});
    } catch {
      await tx.query("UPDATE mail_queue SET retry_at=now()+interval '5 minutes' WHERE id=$1",[mail.id]);
      console.error('SMTP delivery deferred',mail.id);
      return;
    }
    await tx.query('UPDATE mail_queue SET sent_at=now() WHERE id=$1',[mail.id]);
  });
}

export async function sendRecoveryCode(address, code) {
  await transport.sendMail({from:process.env.MAIL_FROM,to:{name:'',address},
    subject:'Вход в «Мои открытки»',
    text:'Ваш одноразовый код — '+code+'. Введите его в течение 15 минут в браузере, где запросили код. Никому его не сообщайте. Если вы не запрашивали код, проигнорируйте письмо.'});
}

export async function sendBuyerCode(address, code) {
  await transport.sendMail({from:process.env.MAIL_FROM,to:{name:'',address},
    subject:'Подтверждение почты · Открытка art',
    text:'Код подтверждения почты перед оплатой — '+code+'. Он действует 15 минут в браузере покупки. Не сообщайте его никому. Если вы не оформляли открытку, проигнорируйте это сообщение.'});
}
