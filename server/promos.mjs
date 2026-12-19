import { digest, fail, offers } from './domain.mjs';
import { paymentMode } from './robokassa.mjs';

const thanks = 'СПАСИБО';

// A private link is a bearer credential. Bind one gift to its first non-author browser.
export async function rememberRecipient(tx, source, owner) {
  if (owner === source.owner) return null;
  await tx.query(`INSERT INTO gift_promos(source_id,code,recipient)
    SELECT $1,code,$2 FROM promo_codes WHERE code=$3 AND enabled
    AND NOT EXISTS (SELECT 1 FROM managers WHERE draft=$1 AND owner=$2)
    ON CONFLICT(source_id) DO NOTHING`, [source.id,owner,thanks]);
  // Opening the gift only previews the discount. A reply or a choice to create activates it.
  const grant = await findGrant(tx,owner,{sourceId:source.id,preview:true});
  return grant?.percent ?? null;
}

export async function issueThanks(tx, source, owner) {
  const {rows} = await tx.query(`UPDATE gift_promos SET issued_at=coalesce(issued_at,now())
    WHERE source_id=$1 AND recipient=$2 AND order_id IS NULL RETURNING source_id`,[source.id,owner]);
  return rows.length ? availableOffer(tx,owner,source.id) : null;
}

async function findGrant(db, owner, {sourceId = null, preview = false} = {}) {
  const {rows} = await db.query(`SELECT g.source_id, p.percent, d.expires_at,
      (SELECT recipient FROM mail_queue WHERE draft=d.id AND purpose='gift') AS delivery_email
    FROM gift_promos g JOIN promo_codes p ON p.code=g.code JOIN drafts d ON d.id=g.source_id
    WHERE g.recipient=$1 AND g.code=$2 AND p.enabled AND (g.issued_at IS NOT NULL OR $4::boolean)
      AND g.order_id IS NULL AND ($3::text IS NULL OR g.source_id=$3)
      AND d.expires_at>now() AND d.refunded_at IS NULL AND d.owner<>$1
      AND NOT EXISTS (SELECT 1 FROM managers WHERE draft=d.id AND owner=$1)
      AND NOT EXISTS (SELECT 1 FROM drafts WHERE owner=$1 AND (paid_at IS NOT NULL OR promo_code IS NOT NULL))
    ORDER BY d.expires_at DESC LIMIT 1`,[owner,thanks,sourceId,preview]);
  return rows[0];
}

export async function availableOffer(db, owner, sourceId) {
  const grant = await findGrant(db,owner,{sourceId});
  if (!grant) return null;
  return {code:'Спасибо',percent:grant.percent,expiresAt:grant.expires_at,byEmail:Boolean(grant.delivery_email)};
}

function unavailable() {
  fail(400,'«Спасибо» действует только для получателя на первую открытку. Проверьте почту и браузер или уберите промокод.');
}

export async function checkoutPrice(tx, row, owner, email, promo, emailVerified=false) {
  const full = offers[row.card.mode]*100;
  if (!promo) return {amount:full};
  if (promo !== thanks) {
    if (['robokassa-test','robokassa-live'].includes(paymentMode) &&
        promo === process.env.ROBOKASSA_TEST_PROMO?.trim().toUpperCase()) {
      return {amount:Math.round(full / 100)};
    }
    const redeemed = await tx.query('UPDATE card_ideas SET used=true,code=NULL WHERE code=$1 AND expires_at>now() RETURNING draft,percent',[promo]);
    if (!redeemed.rows.length) fail(400,'Промокод недействителен. Проверьте код и срок его действия.');
    return {amount:Math.round(full*(100-redeemed.rows[0].percent)/100)};
  }
  if (row.owner !== owner) unavailable();
  const grant = await findGrant(tx,owner);
  if (!grant || (grant.delivery_email && (!emailVerified || grant.delivery_email !== email))) unavailable();
  const previous = await tx.query('SELECT 1 FROM drafts WHERE buyer_hash=$1 AND paid_at IS NOT NULL LIMIT 1',[digest(email)]);
  if (previous.rows.length) unavailable();
  const claimed = await tx.query(`UPDATE gift_promos SET order_id=$1 WHERE source_id=$2
    AND recipient=$3 AND order_id IS NULL RETURNING code`,[row.id,grant.source_id,owner]);
  if (!claimed.rows.length) unavailable();
  return {amount:Math.round(full*(100-grant.percent)/100),code:thanks};
}

export function handlePromoConflict(error) {
  if (error.code === '23505' && ['first_promo_email','first_promo_browser'].includes(error.constraint)) unavailable();
  throw error;
}
