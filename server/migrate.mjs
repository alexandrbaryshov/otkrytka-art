import pg from 'pg';
import { installSchema } from './schema.mjs';
import { grantRuntime, verifyRuntime } from './database-role.mjs';

const password = process.env.APP_DB_PASSWORD;
if (!password || !/^[A-Za-z0-9_-]{32,128}$/.test(password) || password === process.env.PGPASSWORD) {
  throw Error('Set a separate random APP_DB_PASSWORD (32–128 letters, digits, _ or -).');
}
if (!process.env.PGHOST || !process.env.PGDATABASE || !process.env.PGUSER || !process.env.PGPASSWORD) {
  throw Error('Use the dedicated migration service with the database owner connection.');
}

async function checkLogin(checkSchema) {
  const app = new pg.Client({user:'otdushi_runtime',password,connectionTimeoutMillis:10000});
  try {
    await app.connect();
    if (checkSchema) await verifyRuntime(app);
  } finally {
    await app.end();
  }
}

async function migrate() {
  const owner = new pg.Client({connectionTimeoutMillis:10000});
  await owner.connect();
  try {
    await owner.query('BEGIN');
    await owner.query("SET LOCAL lock_timeout = '5s'");
    await owner.query("SET LOCAL statement_timeout = '120s'");
    await owner.query('SET LOCAL search_path = public');
    await owner.query("SELECT pg_advisory_xact_lock(hashtext('otdushi.schema'))");
    const existing = await owner.query("SELECT 1 FROM pg_roles WHERE rolname='otdushi_runtime'");
    if (existing.rows.length) {
      // A typo in a later deployment must never rotate a live application's password.
      await checkLogin(false);
    } else {
      // PostgreSQL utility statements do not accept bound parameters. Bind the
      // password separately and let the database quote it inside the transaction.
      await owner.query('SET LOCAL log_parameter_max_length = 0');
      await owner.query('SET LOCAL log_parameter_max_length_on_error = 0');
      await owner.query("SET LOCAL password_encryption = 'scram-sha-256'");
      await owner.query("SELECT set_config('otdushi.runtime_password',$1,true)", [password]);
      await owner.query(`DO $$ BEGIN
        EXECUTE format('CREATE ROLE otdushi_runtime LOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L',
          current_setting('otdushi.runtime_password'));
      END $$`);
    }
    await installSchema(owner);
    await grantRuntime(owner);
    await owner.query('SET LOCAL SESSION AUTHORIZATION otdushi_runtime');
    await verifyRuntime(owner);
    await owner.query('COMMIT');
  } catch (error) {
    await owner.query('ROLLBACK');
    throw error;
  } finally {
    await owner.end();
  }
  await checkLogin(true);
}

try {
  await migrate();
  console.log('Database schema and restricted login ready.');
} catch (error) {
  console.error('Database migration failed. Check owner access, APP_DB_PASSWORD and runtime grants.',error.code || '');
  process.exitCode = 1;
}
