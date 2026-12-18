import { catalog, offers } from '../public/templates.js';
import { randomBytes, createHash } from 'node:crypto';
import { transaction, query } from './db.mjs';
export const token = () => randomBytes(24).toString('base64url');
export const digest = value => createHash('sha256').update(value).digest('hex');
export function fail(status,message) { throw Object.assign(new Error(message),{status}); }
export const cardLimits = {name:30, message:160, signature:30};
export function field(value,max,required=false) {
  if (typeof value !== 'string' || value.trim().length>max || (required && !value.trim())) fail(400,'Проверьте заполнение полей и длину текста.');
  return value.trim();
}
export const themes = Object.fromEntries(catalog.map(({ id, label }) => [id, label]));
export const holidays = {'victory-day':'С Днём Победы!', 'labour-day':'С Первомаем!', 'birthday':'С днём рождения!', 'new-year':'С Новым годом!', 'christmas':'С Рождеством Христовым!', 'march-8':'С 8 Марта!', 'february-23':'С 23 Февраля!', anniversary:'С юбилеем!',wedding:'С днём свадьбы!',valentine:'С Днём влюблённых!'};
export { offers };
export const event = (db,kind,id=null) => db.query('INSERT INTO events(kind,draft) VALUES($1,$2)',[kind,id]);
export async function authorize(row,req,db={query}) {
  if(row?.owner===req.owner) return;
  if(row && (await db.query('SELECT 1 FROM managers WHERE draft=$1 AND owner=$2',[row.id,req.owner])).rows.length) return;
  fail(404,'Страница недоступна. Откройте ссылку в браузере автора.');
}
export function active(row) { return row?.gift && !row.refunded_at && new Date(row.expires_at)>new Date(); }
export const wishes = row => row.wishes.map(({signature,message})=>({signature,message}));
export function viewCard(row,card,role='draft') {
  const {photo,...content}=card;
  return {templateVersion:1,...content,photoUrl:photo ? '/api/'+(role==='gift'?'gift/'+row.gift:'drafts/'+row.id)+'/photo?file='+photo : null};
}
// Keep existing orders and gifts intact, including their original attachments.
export function textDraft(row) {
  const card = {...row.card, wishes:wishes(row)};
  delete card.photo;
  delete card.photoInfo;
  return card;
}
export function draftView(row) {
  return {...viewCard(row,textDraft(row)),id:row.id, version:row.version,
    inviteUrl:row.invite?'/join/'+row.invite:null, orderUrl:row.status?'/orders/'+row.id:null};
}
export async function orderView(row,db) {
  if (!row.status) fail(404,'Заказ ещё не создан.');
  const card = row.publication || {...row.approved,wishes:wishes(row)};
  const answers = (await db.query('SELECT token,template,message FROM replies WHERE draft=$1 ORDER BY created_at',[row.id])).rows;
  return {id:row.id,mode:row.card.mode,status:row.status,amount:row.amount/100,version:row.version,
    card:(row.refunded_at || (row.gift && !active(row)))?null:viewCard(row,card),giftUrl:active(row)?'/gift/'+row.gift:null,inviteUrl:row.invite && !row.refunded_at?'/join/'+row.invite:null,
    refunded:Boolean(row.refunded_at),opened:Boolean(row.opened_at),expiresAt:row.expires_at,thanks:active(row)?answers.map(({token,...reply})=>({...reply,url:'/thanks/'+token})):[],
    editorUrl:'/create/'+row.id,expired:Boolean(row.gift && !active(row)), test:row.payment_mode!=='robokassa-live'};
}
export function version(row,n) { if(row.version!==n) fail(409,'Появилась новая редакция. Обновите страницу и проверьте её перед продолжением.'); }
export function choose(value,items) { if(!Object.hasOwn(items,value)) fail(400,'Такого варианта нет в каталоге.');return value; }
export async function readRow(db,column,value,lock=false) {
  if(!['id','invite','gift'].includes(column)) throw Error('Invalid lookup');
  const row=(await db.query('SELECT * FROM drafts WHERE '+column+'=$1'+(lock?' FOR UPDATE':''),[value])).rows[0];
  if(!row) fail(404,'Ссылка недоступна. Проверьте адрес.');
  return row;
}
export function withOwner(req,work) {
  return transaction(async db=>{
    const row=await readRow(db,'id',req.params.id,true);
    await authorize(row,req,db);
    return work(db,row);
  });
}
export async function publish(db,row) {
  const card={...row.approved,wishes:wishes(row)};
  await db.query(`UPDATE drafts SET gift=$2,publication=$3,expires_at=now()+interval '90 days',version=version+1 WHERE id=$1`,[row.id,token(),JSON.stringify(card)]);
  await queue(db,row,'published');
  await event(db,'published',row.id);
  await db.query(`UPDATE postcard_total SET total = total + 1 WHERE singleton
    AND NOT EXISTS (SELECT 1 FROM events WHERE draft=$1 AND kind='test-payment')`, [row.id]);
}
export const queue = (db,row,purpose)=>db.query('INSERT INTO mail_queue(draft,purpose,recipient) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[row.id,purpose,row.email]);
export const read = (column,value)=>readRow({query},column,value);

