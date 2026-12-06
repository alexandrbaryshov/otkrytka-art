import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { query, transaction } from './db.mjs';
import { digest, fail, token } from './domain.mjs';

const derive = promisify(scrypt);
// Pin the mailbox on the server before exposing the first-run form.
export const ownerKey = process.env.ADMIN_EMAIL_SHA256 || '65010d517f6ba297d27ca85994e59e4f82a4f2f650fbaacb2d542f6c992b5e89';

function ownerAddress(value) {
  if (typeof value !== 'string') return '';
  const address = value.trim().toLowerCase();
  return digest(address) === ownerKey ? address : '';
}

export async function requestOwnerLink(email, send) {
  const address = ownerAddress(email);
  if (!address) return;
  const secret = token();
  const key = digest(secret);
  const reserved = await transaction(async tx => {
    const result = await tx.query(`INSERT INTO owner_access (email_key, requested_at) VALUES ($1,now())
      ON CONFLICT (email_key) DO UPDATE SET requested_at=now()
      WHERE owner_access.requested_at IS NULL OR owner_access.requested_at < now()-interval '1 minute'
      RETURNING email_key`, [ownerKey]);
    if (!result.rows.length) return false;
    await tx.query('DELETE FROM owner_links WHERE expires_at <= now()');
    await tx.query("INSERT INTO owner_links VALUES ($1,$2,now()+interval '15 minutes')", [key, ownerKey]);
    return true;
  });
  if (!reserved) return;
  try {
    await send(address, secret);
  } catch {
    await query('DELETE FROM owner_links WHERE id=$1', [key]);
    fail(503, 'Не удалось отправить письмо. Повторите запрос через минуту.');
  }
}

export async function setOwnerPassword(secret, password) {
  const invalid = () => fail(400, 'Ссылка недействительна или устарела. Запросите новое письмо.');
  if (typeof secret !== 'string' || !/^[\w-]{32}$/.test(secret)) invalid();
  if (typeof password !== 'string' || password.length < 12 || password.length > 256)
    fail(400, 'Введите пароль длиной от 12 до 256 символов.');
  const key = digest(secret);
  const salt = randomBytes(16).toString('hex');
  await transaction(async tx => {
    await tx.query('SELECT email_key FROM owner_access WHERE email_key=$1 FOR UPDATE', [ownerKey]);
    const used = await tx.query('DELETE FROM owner_links WHERE id=$1 AND email_key=$2 AND expires_at>now() RETURNING id', [key, ownerKey]);
    if (!used.rows.length) invalid();
    const hash = await derive(password, salt, 64);
    await tx.query('UPDATE owner_access SET password_hash=$2, generation=$3, requested_at=NULL WHERE email_key=$1',
      [ownerKey, salt + ':' + hash.toString('hex'), token()]);
    await tx.query('DELETE FROM owner_links WHERE email_key=$1', [ownerKey]);
    await tx.query('DELETE FROM admin_sessions');
  });
}

export async function startOwnerSession(email, password) {
  const denied = () => fail(401, 'Проверьте почту и пароль.');
  if (!ownerAddress(email) || typeof password !== 'string' || password.length > 256) denied();
  const {rows:[account]} = await query('SELECT password_hash,generation FROM owner_access WHERE email_key=$1', [ownerKey]);
  if (!account?.password_hash) denied();
  const [salt, hash] = account.password_hash.split(':');
  const actual = await derive(password, salt, 64);
  if (!timingSafeEqual(actual, Buffer.from(hash, 'hex'))) denied();
  const secret = token();
  await query("INSERT INTO admin_sessions(id,generation,expires_at) VALUES ($1,$2,now()+interval '8 hours')", [digest(secret), account.generation]);
  return secret;
}
