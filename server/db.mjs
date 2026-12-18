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
if (process.env.NODE_ENV === 'production') {
  const { verifyRuntime } = await import('./database-role.mjs');
  await verifyRuntime({query});
} else {
  const { installSchema } = await import('./schema.mjs');
  await transaction(installSchema);
}
export const closeDb = () => pool ? pool.end() : local.close();

