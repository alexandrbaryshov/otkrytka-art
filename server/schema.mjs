import { catalog } from '../public/templates.js';

// One schema for the offline PGlite database and the one-shot PostgreSQL migration.
// Preserve existing data, invoice numbers and published editions on every upgrade.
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
  'CREATE INDEX IF NOT EXISTS replies_draft ON replies(draft)',
  `ALTER TABLE drafts
    ADD COLUMN IF NOT EXISTS email_verified boolean,
    ADD COLUMN IF NOT EXISTS manager_expires_at timestamptz,
    ADD COLUMN IF NOT EXISTS reconcile_at timestamptz,
    ADD COLUMN IF NOT EXISTS reconciled_at timestamptz,
    ADD COLUMN IF NOT EXISTS reconcile_review boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS robokassa_op_key text`,
  'CREATE UNIQUE INDEX IF NOT EXISTS drafts_robokassa_op ON drafts(robokassa_op_key) WHERE robokassa_op_key IS NOT NULL',
  // Allow one last transfer of old unpurchased drafts without keeping plaintext secrets.
  `UPDATE drafts SET manager=encode(sha256(convert_to(manager,'UTF8')), 'hex'),
      manager_expires_at=now()+interval '30 minutes'
    WHERE manager IS NOT NULL AND status IS NULL AND manager_expires_at IS NULL AND length(manager)=32`,
  `CREATE INDEX IF NOT EXISTS drafts_pending_reconcile ON drafts(reconcile_at)
    WHERE payment_mode='robokassa-live' AND status='pending'`,
  `CREATE TABLE IF NOT EXISTS buyer_codes (
    email_key text PRIMARY KEY, draft text NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
    owner text NOT NULL, proof text NOT NULL, attempts integer NOT NULL DEFAULT 0, expires_at timestamptz NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS staff_sessions (
    id text PRIMARY KEY, role text NOT NULL, login text NOT NULL, expires_at timestamptz NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS support_proofs (
    draft text REFERENCES drafts, purpose text NOT NULL, secret text NOT NULL, expires_at timestamptz NOT NULL,
    PRIMARY KEY(draft,purpose))`,
  `CREATE TABLE IF NOT EXISTS support_audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, draft text REFERENCES drafts,
    action text NOT NULL, actor text NOT NULL, reason text NOT NULL, previous jsonb, updated jsonb,
    created_at timestamptz NOT NULL DEFAULT now())`,
  'CREATE INDEX IF NOT EXISTS support_audit_order ON support_audit(draft,id)',
  `CREATE TABLE IF NOT EXISTS metric_visits (
    id text PRIMARY KEY, browser text NOT NULL, source text, campaign text,
    started_at timestamptz NOT NULL DEFAULT now(), touched_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS metric_views (
    visit text REFERENCES metric_visits(id), surface text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(visit,surface))`,
  `CREATE TABLE IF NOT EXISTS metric_actions (
    visit text REFERENCES metric_visits(id), kind text NOT NULL, subject text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(visit,kind,subject))`,
  `CREATE TABLE IF NOT EXISTS metric_previews (
    day date NOT NULL, surface text NOT NULL, total bigint NOT NULL DEFAULT 1, PRIMARY KEY(day,surface))`,
  'ALTER TABLE drafts ADD COLUMN IF NOT EXISTS entry_session text REFERENCES metric_visits(id)',
  'CREATE INDEX IF NOT EXISTS metric_views_time ON metric_views(created_at)',
  'CREATE INDEX IF NOT EXISTS metric_visits_browser_time ON metric_visits(browser,started_at)',
  'CREATE INDEX IF NOT EXISTS metric_actions_time ON metric_actions(created_at)',
  'CREATE INDEX IF NOT EXISTS drafts_entry_session ON drafts(entry_session)',
  `CREATE TABLE IF NOT EXISTS metric_minutes(
    minute timestamptz NOT NULL, instance text NOT NULL, http integer NOT NULL, errors integer NOT NULL, gifts integer NOT NULL,
    visits integer NOT NULL, latency integer[] NOT NULL, gift_latency integer[] NOT NULL, rss_mib integer, cpu_cores real,
    free_mib bigint, PRIMARY KEY(minute,instance))`,
  `CREATE TABLE IF NOT EXISTS catalog_listing (
    theme text PRIMARY KEY, edition integer, revision integer NOT NULL DEFAULT 1)`,
];

export async function installSchema(tx) {
  for (const sql of schema) await tx.query(sql);
  for (const theme of catalog) {
    await tx.query('INSERT INTO catalog_listing(theme,edition) VALUES ($1,$2) ON CONFLICT DO NOTHING', [theme.id, theme.version]);
  }
  // Upgrade default catalogue listings while keeping publisher selections.
  await tx.query(`UPDATE catalog_listing SET edition=3, revision=revision+1
    WHERE theme IN ('handmade', 'anime', 'soviet', 'hero', 'funny') AND edition=2 AND revision=1`);
  await tx.query(`UPDATE catalog_listing SET edition=4, revision=revision+1
    WHERE theme IN ('handmade', 'anime', 'soviet', 'hero', 'funny') AND edition=3 AND revision IN (1, 2)`);
  await tx.query(`UPDATE catalog_listing SET edition=5, revision=revision+1
    WHERE theme IN ('handmade', 'hero') AND edition=4 AND revision IN (1, 2, 3)`);
}
