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
  `CREATE TABLE IF NOT EXISTS drafts (
    id text primary key, owner text not null, invite text unique, gift text unique,
    version integer not null default 1, card jsonb not null, wishes jsonb not null default '[]',
    status text, email text, approved jsonb, publication jsonb,
    created_at timestamptz not null default now(), paid_at timestamptz,
    expires_at timestamptz, opened_at timestamptz, amount integer, refunded_at timestamptz)`,
  `CREATE TABLE IF NOT EXISTS replies (
    token text primary key, draft text references drafts, key text not null,
    template text not null, message text not null, created_at timestamptz default now(),
    unique (draft,key))`,
  `CREATE TABLE IF NOT EXISTS mail_queue (
    id bigint generated always as identity primary key, draft text references drafts, purpose text not null,
    recipient text not null, created_at timestamptz default now(), unique(draft,purpose))`,
  `CREATE TABLE IF NOT EXISTS admin_sessions (id text primary key, expires_at timestamptz not null)`,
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

