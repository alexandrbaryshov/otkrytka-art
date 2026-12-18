// Only this fixed list is interpolated into GRANT statements. Never grant access to
// unrelated tables, future tables, sequence resets or schema administration.
const access = [
  ['SELECT', 'promo_codes'],
  ['SELECT, UPDATE', 'postcard_total, catalog_listing'],
  ['SELECT, INSERT', 'events, metric_views, metric_actions'],
  ['SELECT, INSERT, DELETE', 'admin_sessions, staff_sessions, owner_links, managers'],
  ['SELECT, INSERT, UPDATE', 'owner_access, card_ideas, metric_visits, metric_previews, support_audit'],
  ['SELECT, INSERT, UPDATE, DELETE', 'drafts, replies, mail_queue, recovery_codes, buyer_codes, gift_promos, support_proofs, metric_minutes'],
];

export async function grantRuntime(tx) {
  await tx.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  await tx.query('GRANT USAGE ON SCHEMA public TO otdushi_runtime');
  await tx.query('GRANT USAGE ON SEQUENCE robokassa_invoice TO otdushi_runtime');
  for (const [privileges, tables] of access) {
    await tx.query(`GRANT ${privileges} ON TABLE ${tables} TO otdushi_runtime`);
  }
}

export async function verifyRuntime(db) {
  const {rows} = await db.query(`SELECT 1 FROM pg_roles r
    WHERE r.rolname=current_user AND current_user=session_user AND r.rolname='otdushi_runtime'
      AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls)
      AND NOT EXISTS (SELECT 1 FROM pg_auth_members WHERE member=r.oid)
      AND NOT has_database_privilege(current_database(),'CREATE')
      AND NOT has_schema_privilege('public','CREATE')
      AND has_sequence_privilege('public.robokassa_invoice','USAGE')
      AND NOT has_sequence_privilege('public.robokassa_invoice','UPDATE')`);
  if (!rows.length) throw Error('Use the restricted database login created by the migration.');

  const permissions = access.flatMap(([privileges, tables]) =>
    tables.split(', ').map(table => ['public.'+table, privileges.split(', ')]));
  const result = await db.query(`SELECT 1
    FROM jsonb_each($1::jsonb) required
    CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','TRIGGER','REFERENCES']) p(privilege)
    WHERE has_table_privilege(required.key, p.privilege) IS DISTINCT FROM (required.value ? p.privilege)
    LIMIT 1`, [JSON.stringify(Object.fromEntries(permissions))]);
  if (result.rows.length) throw Error('Unexpected runtime database privileges. Check the migration.');
  await db.query(`SELECT email_verified, manager_expires_at, reconcile_at, reconciled_at,
    reconcile_review, robokassa_op_key FROM public.drafts LIMIT 0`);
}
