import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

export const dataDir = path.resolve(process.env.DATA_DIR || 'data');
await mkdir(dataDir, { recursive: true });
const external = Boolean(process.env.DATABASE_URL);
if (!external && process.env.NODE_ENV === 'production') throw Error('DATABASE_URL is required in production.');
const pool = external ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 12 }) : null;
const local = pool ? null : new (await import('@electric-sql/pglite')).PGlite(path.join(dataDir,'postgres'));

export const query = (sql, args = []) => pool ? pool.query(sql,args) : local.query(sql,args);
export async function transaction(work) {
  if (local) return local.transaction(work);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
const schema = [
  'CREATE TABLE IF NOT EXISTS recovery_codes (email_key text PRIMARY KEY, owner text NOT NULL, proof text NOT NULL, attempts integer NOT NULL DEFAULT 0, expires_at timestamptz NOT NULL)',
  'CREATE SEQUENCE IF NOT EXISTS robokassa_invoice',
  'CREATE TABLE IF NOT EXISTS postcard_total (singleton boolean PRIMARY KEY CHECK (singleton), total bigint NOT NULL)',
  'INSERT INTO postcard_total VALUES (true, 2027) ON CONFLICT DO NOTHING',
  `CREATE TABLE IF NOT EXISTS drafts (
    id text primary key, owner text not null, invite text unique, gift text unique,
    version integer not null default 1, card jsonb not null, wishes jsonb not null default '[]',
    status text, email text, approved jsonb, publication jsonb,
    created_at timestamptz not null default now(), paid_at timestamptz,
    expires_at timestamptz, opened_at timestamptz, amount integer, refunded_at timestamptz)`,
  `CREATE TABLE IF NOT EXISTS card_ideas (draft text PRIMARY KEY REFERENCES drafts ON DELETE CASCADE, idea text NOT NULL, code text UNIQUE NOT NULL, used boolean NOT NULL DEFAULT false)`,
  "ALTER TABLE card_ideas ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT (now() + interval '3 months')",
  'ALTER TABLE card_ideas ADD COLUMN IF NOT EXISTS percent smallint NOT NULL DEFAULT 20',
  'ALTER TABLE card_ideas ALTER COLUMN percent SET DEFAULT 15',
  'ALTER TABLE card_ideas ALTER COLUMN code DROP NOT NULL',
  'UPDATE card_ideas SET code=NULL WHERE used AND code IS NOT NULL',
  "ALTER TABLE drafts ADD COLUMN IF NOT EXISTS payment_mode text NOT NULL DEFAULT 'test', ADD COLUMN IF NOT EXISTS invoice bigint",
  'CREATE UNIQUE INDEX IF NOT EXISTS drafts_invoice ON drafts(invoice) WHERE invoice IS NOT NULL',
  'ALTER TABLE drafts ADD COLUMN IF NOT EXISTS review text',
  `CREATE TABLE IF NOT EXISTS promo_codes (
    code text PRIMARY KEY, percent smallint NOT NULL CHECK (percent BETWEEN 1 AND 99),
    enabled boolean NOT NULL DEFAULT true)`,
  "INSERT INTO promo_codes(code,percent) VALUES ('СПАСИБО',15) ON CONFLICT DO NOTHING",
  `ALTER TABLE drafts ADD COLUMN IF NOT EXISTS promo_code text REFERENCES promo_codes(code),
    ADD COLUMN IF NOT EXISTS buyer_hash text`,
  `UPDATE drafts SET buyer_hash=encode(sha256(convert_to(lower(trim(email)), 'UTF8')), 'hex')
    WHERE email IS NOT NULL AND buyer_hash IS NULL`,
  'CREATE INDEX IF NOT EXISTS paid_buyer ON drafts(buyer_hash) WHERE paid_at IS NOT NULL',
  'CREATE UNIQUE INDEX IF NOT EXISTS first_promo_browser ON drafts(owner) WHERE promo_code IS NOT NULL',
  'CREATE UNIQUE INDEX IF NOT EXISTS first_promo_email ON drafts(buyer_hash) WHERE promo_code IS NOT NULL',
  `CREATE TABLE IF NOT EXISTS gift_promos (
    source_id text PRIMARY KEY REFERENCES drafts(id) ON DELETE CASCADE,
    code text NOT NULL REFERENCES promo_codes(code), recipient text NOT NULL,
    opened_at timestamptz NOT NULL DEFAULT now(), issued_at timestamptz,
    order_id text UNIQUE REFERENCES drafts(id) ON DELETE SET NULL)`,
  'CREATE INDEX IF NOT EXISTS gift_promo_recipient ON gift_promos(recipient)',
  `CREATE TABLE IF NOT EXISTS replies (
    token text primary key, draft text references drafts, key text not null,
    template text not null, message text not null, created_at timestamptz default now(),
    unique (draft,key))`,
  `CREATE TABLE IF NOT EXISTS mail_queue (
    id bigint generated always as identity primary key, draft text references drafts, purpose text not null,
    recipient text not null, created_at timestamptz default now(), unique(draft,purpose))`,
  'ALTER TABLE mail_queue ADD COLUMN IF NOT EXISTS subject text, ADD COLUMN IF NOT EXISTS body text, ADD COLUMN IF NOT EXISTS sent_at timestamptz, ADD COLUMN IF NOT EXISTS retry_at timestamptz DEFAULT now()',
  `CREATE TABLE IF NOT EXISTS admin_sessions (id text primary key, expires_at timestamptz not null)`,
  'ALTER TABLE admin_sessions ADD COLUMN IF NOT EXISTS generation text',
  'CREATE TABLE IF NOT EXISTS owner_access (email_key text PRIMARY KEY, password_hash text, generation text, requested_at timestamptz)',
  'CREATE TABLE IF NOT EXISTS owner_links (id text PRIMARY KEY, email_key text NOT NULL REFERENCES owner_access, expires_at timestamptz NOT NULL)',
  `CREATE TABLE IF NOT EXISTS events (id bigint generated always as identity primary key,
    kind text not null, draft text, created_at timestamptz default now())`,
  'ALTER TABLE drafts ADD COLUMN IF NOT EXISTS last_activity timestamptz NOT NULL DEFAULT now()',
  'ALTER TABLE drafts ADD COLUMN IF NOT EXISTS manager text',
  'CREATE TABLE IF NOT EXISTS managers (draft text references drafts, owner text not null, primary key(draft,owner))',
  'CREATE INDEX IF NOT EXISTS drafts_owner_time ON drafts(owner,created_at DESC)',
  'CREATE INDEX IF NOT EXISTS events_time ON events(created_at)',
  'CREATE INDEX IF NOT EXISTS replies_draft ON replies(draft)'
];
for (const sql of schema) await query(sql);
export const closeDb = () => pool ? pool.end() : local.close();

