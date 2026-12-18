import { SaxesParser } from 'saxes';
import { query } from './db.mjs';
import { digest } from './domain.mjs';
import { acceptsLive, confirmPayment, operationRequest } from './robokassa.mjs';

// https://docs.robokassa.ru/ru/xml-interfaces.html#opstateext
// The XML has no response signature or mandatory invoice echo. Bind it to the
// signed, server-initiated HTTPS POST. Never accept XML from a client or redirect.
const endpoint = 'https://auth.robokassa.ru/Merchant/WebService/Service.asmx/OpStateExt';
const namespace = 'http://merchant.roboxchange.com/WebService/';
const fields = new Set(['Result/Code','State/Code','State/StateDate','Info/OutSum',
  'Info/OutCurrLabel','Info/OpKey','InvoiceID','InvId','Info/InvoiceID','Info/InvId']);

function invalid() { throw Error('Unexpected OpStateExt response'); }

// Extract only the expected fields by exact path. Never resolve external
// entities, retain account details or log the XML (even on parse errors).
function readFields(xml) {
  const parser = new SaxesParser({xmlns:true});
  const path = [];
  const values = new Map();
  const sections = new Set();
  let active;
  parser.on('doctype',invalid);
  parser.on('cdata',invalid);
  parser.on('opentag',tag=>{
    if (tag.uri !== namespace || path.length>12 || active) invalid();
    if (!path.length && tag.local !== 'OperationStateResponse') invalid();
    if (path.length === 1) {
      if (sections.has(tag.local)) invalid();
      sections.add(tag.local);
    }
    path.push(tag.local);
    const key = path.slice(1).join('/');
    if (fields.has(key)) {
      if (values.has(key)) invalid();
      values.set(key,'');
      active = key;
    }
  });
  parser.on('text',value=>{ if (active) values.set(active,values.get(active)+value); });
  parser.on('closetag',()=>{ active=undefined; path.pop(); });
  parser.write(xml).close();
  return key=>values.get(key)?.trim();
}

async function responseXml(response) {
  if (response.status!==200 || response.redirected ||
      !/^(application|text)\/xml(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
    await response.body?.cancel();
    invalid();
  }
  const decoder = new TextDecoder('utf-8',{fatal:true});
  let size = 0, xml = '';
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size>32768) invalid();
    xml += decoder.decode(chunk,{stream:true});
  }
  return xml + decoder.decode();
}

async function checkInvoice(row, request) {
  const invoice = String(row.invoice);
  const response = await request(endpoint,{
    method:'POST',body:operationRequest(invoice),redirect:'error',cache:'no-store',
    signal:AbortSignal.timeout(6000),
  });
  const get = readFields(await responseXml(response));
  for (const name of ['InvoiceID','InvId','Info/InvoiceID','Info/InvId']) {
    if (get(name)!==undefined && get(name)!==invoice) invalid();
  }
  const result = get('Result/Code'), state = get('State/Code');
  // No transaction yet, newly initiated or cancelled. Never allocate a
  // replacement invoice. In particular, do not retry charges on hold/in transit.
  if (result==='3' && state===undefined) return 'pending';
  if (result!=='0') invalid();
  if (state==='5' || state==='10') return 'pending';
  if (state!=='100') return 'review';
  const key = get('Info/OpKey'), time = get('State/StateDate');
  if (!['RUB','RUR'].includes(get('Info/OutCurrLabel')) || !key || !/^[!-~]{1,256}$/.test(key)) invalid();
  if (!time || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,7})?(?:Z|[+-]\d\d:\d\d)$/.test(time)) invalid();
  const date = new Date(time);
  if (!Number.isFinite(date.getTime()) || date.getTime()>Date.now()+300000) invalid();
  await confirmPayment(invoice,get('Info/OutSum'),{id:row.id,date,keyHash:digest(key)});
  return 'paid';
}

// Claim one row in a single short transaction. The network request runs
// outside that transaction, and a crashed worker's reservation expires.
async function claim(id) {
  const {rows} = await query(`UPDATE drafts SET reconciled_at=now(), reconcile_review=true,
    reconcile_at=now()+CASE
      WHEN last_activity>now()-interval '15 minutes' THEN interval '2 minutes'
      WHEN last_activity>now()-interval '1 day' THEN interval '30 minutes'
      WHEN last_activity>now()-interval '30 days' THEN interval '1 day'
      ELSE interval '7 days' END
    WHERE id=(SELECT id FROM drafts WHERE payment_mode='robokassa-live' AND status='pending'
      AND invoice IS NOT NULL AND paid_at IS NULL AND refunded_at IS NULL
      AND (reconciled_at IS NULL OR reconciled_at<=now()-interval '30 seconds')
      AND (($1::text IS NULL AND COALESCE(reconcile_at,last_activity+interval '90 seconds')<=now()) OR id=$1)
      ORDER BY COALESCE(reconcile_at,last_activity+interval '90 seconds'),invoice LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING id,invoice,reconciled_at::text AS lease`,[id]);
  return rows[0];
}

// Non-null IDs must have been authorized by the caller. A null ID is reserved
// for the background worker. Failed or ambiguous checks never close the order.
export async function reconcileOrder(id, request=fetch) {
  if (!acceptsLive || (process.env.NODE_ENV!=='production' && request===fetch)) return 'skipped';
  try {
    const row = await claim(id);
    if (!row) {
      if (id===null) return 'skipped';
      const {rows:[current]} = await query(`SELECT status,reconcile_review FROM drafts
        WHERE id=$1 AND payment_mode='robokassa-live' AND invoice IS NOT NULL`,[id]);
      if (current?.status==='paid') return 'paid';
      if (current?.status==='pending') return current.reconcile_review ? 'review' : 'pending';
      return 'skipped';
    }
    const status = await checkInvoice(row,request);
    if (status==='pending') {
      await query(`UPDATE drafts SET reconcile_review=false
        WHERE id=$1 AND status='pending' AND reconciled_at=$2::timestamptz`,[row.id,row.lease]);
    }
    return status;
  } catch {
    console.error('Payment reconciliation deferred. Check pending invoices in Robokassa.');
    return 'review';
  }
}

export function startReconciliation() {
  if (!acceptsLive || process.env.NODE_ENV!=='production') return ()=>{};
  let stopped = false;
  async function run() {
    const status = await reconcileOrder(null);
    if (!stopped) timer = setTimeout(run,status==='skipped' ? 30000 : 3000).unref();
  }
  let timer = setTimeout(run,5000).unref();
  return ()=>{ stopped=true; clearTimeout(timer); };
}
