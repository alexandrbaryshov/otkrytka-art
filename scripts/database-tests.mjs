import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { grantRuntime, verifyRuntime } from '../server/database-role.mjs';
import { installSchema } from '../server/schema.mjs';

test('Compose starts the server after migration and keeps owner credentials out of the app', async () => {
  const compose = (await readFile('compose.yaml','utf8')).replaceAll('\r','');
  const app = compose.split('\n  app:\n')[1].split('\n  web:\n')[0];
  assert.match(compose, /command: \["node", "server\/migrate.mjs"\]/);
  assert.match(app, /migrate:\s+condition: service_completed_successfully/);
  assert.match(app, /DATABASE_URL: postgres:\/\/otdushi_runtime:\$\{APP_DB_PASSWORD:\?/);
  assert.doesNotMatch(app, /POSTGRES_PASSWORD|PGPASSWORD/);
  assert.match(app, /ROBOKASSA_TEST_PROMO: \$\{ROBOKASSA_TEST_PROMO:-\}/);
  assert.doesNotMatch(compose.split('\n  app:\n')[0], /ROBOKASSA_TEST_PROMO/);
  assert.match(app, /PAYMENT_MODE: \$\{PAYMENT_MODE:-disabled\}/);
});

test('Migrating an existing gift keeps its content, invoice sequence and restricted runtime access', async t => {
  // Dedicated in-memory Postgres, independent of all connection environment variables.
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE SEQUENCE robokassa_invoice START 273;
    CREATE TABLE drafts (
      id text PRIMARY KEY, owner text NOT NULL, invite text UNIQUE, gift text UNIQUE,
      version integer NOT NULL DEFAULT 1, card jsonb NOT NULL, wishes jsonb NOT NULL DEFAULT '[]',
      status text, email text, approved jsonb, publication jsonb, created_at timestamptz NOT NULL DEFAULT now(),
      paid_at timestamptz, expires_at timestamptz, opened_at timestamptz, amount integer, refunded_at timestamptz,
      payment_mode text NOT NULL DEFAULT 'test', invoice bigint);
    INSERT INTO drafts(id,owner,gift,card,status,publication,paid_at,expires_at,amount,payment_mode,invoice)
      VALUES('old','author','gift-link','{"mode":"personal"}','paid','{"message":"Привет!"}',
        now(),now()+interval '7 days',9900,'robokassa-live',nextval('robokassa_invoice'));
    CREATE ROLE otdushi_runtime LOGIN NOINHERIT;
  `);
  for (let i=0;i<2;i++) {
    await db.transaction(async tx => {
      await installSchema(tx);
      await grantRuntime(tx);
    });
  }
  await assert.rejects(verifyRuntime(db),/restricted database login/);
  await db.transaction(async tx => {
    await tx.query('SET LOCAL SESSION AUTHORIZATION otdushi_runtime');
    await verifyRuntime(tx);
    await tx.query('LOCK TABLE drafts IN EXCLUSIVE MODE');
    const {rows:[row]} = await tx.query(`SELECT invoice::text, owner, status, amount, publication, email_verified,
      payment_mode, expires_at>now() AS active FROM drafts WHERE gift='gift-link' FOR UPDATE`);
    assert.deepEqual(row, {invoice:'273',owner:'author',status:'paid',amount:9900,publication:{message:'Привет!'},
      email_verified:null,payment_mode:'robokassa-live',active:true});
    const {rows:[number]} = await tx.query("SELECT nextval('robokassa_invoice')::text AS invoice");
    assert.equal(number.invoice,'274');
    await tx.query("INSERT INTO events(kind,draft) VALUES('open','old')");
    await tx.query("INSERT INTO mail_queue(draft,purpose,recipient) VALUES('old','fixture','qa@example.test')");
    await tx.query("INSERT INTO support_audit(draft,action,actor,reason) VALUES('old','fixture','fixture','fixture')");
  });
});
