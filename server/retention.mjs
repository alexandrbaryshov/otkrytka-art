import { readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { dataDir, transaction } from './db.mjs';

export async function purgeExpiredCards() {
  await transaction(async tx => {
    await tx.query('DELETE FROM recovery_codes WHERE expires_at<=now()');
    await tx.query('DELETE FROM buyer_codes WHERE expires_at<=now()');
    await tx.query('UPDATE drafts SET manager=NULL, manager_expires_at=NULL WHERE manager IS NOT NULL AND (status IS NOT NULL OR manager_expires_at<=now())');
    await tx.query('UPDATE card_ideas SET code=NULL WHERE code IS NOT NULL AND expires_at<=now()');
    await tx.query(`DELETE FROM gift_promos WHERE source_id IN
      (SELECT id FROM drafts WHERE expires_at<=now() OR refunded_at IS NOT NULL)`);
    const stale = await tx.query(`SELECT id, paid_at FROM drafts WHERE
      (paid_at IS NULL AND payment_mode<>'robokassa-live' AND last_activity <= now() - interval '30 days')
      OR (expires_at <= now() AND publication IS NOT NULL) FOR UPDATE`);
    for (const row of stale.rows) {
      for (const table of ['replies', 'mail_queue', 'support_proofs', 'managers']) {
        await tx.query('DELETE FROM ' + table + ' WHERE draft=$1', [row.id]);
      }
      await tx.query('UPDATE support_audit SET previous=NULL, updated=NULL, reason=$2, draft=NULL WHERE draft=$1', [row.id, 'Срок хранения завершён']);
      if (row.paid_at) {
        await tx.query(`UPDATE drafts SET card=jsonb_build_object('mode',card->'mode'), wishes='[]',
          approved=NULL, publication=NULL, invite=NULL, manager=NULL, email=NULL WHERE id=$1`, [row.id]);
      } else {
        await tx.query('DELETE FROM drafts WHERE id=$1', [row.id]);
      }
    }
  });
  // Uploaders lock their draft before writing the content-addressed photo.
  await transaction(async tx => {
    await tx.query('LOCK TABLE drafts IN EXCLUSIVE MODE');
    const photos = await tx.query(`SELECT card->>'photo' AS file FROM drafts
      UNION SELECT approved->>'photo' FROM drafts UNION SELECT publication->>'photo' FROM drafts`);
    const live = new Set(photos.rows.map(row => row.file));
    const directory = path.join(dataDir, 'photos');
    for (const file of await readdir(directory)) {
      if (/^[a-f0-9]{64}\.(jpeg|jpg|png|webp)$/.test(file) && !live.has(file)) await unlink(path.join(directory,file));
    }
  });
}
