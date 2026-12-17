import express from 'express';
import { randomBytes, createHash } from 'node:crypto';
import { query } from './db.mjs';
import { storeVisitSeen } from './monitoring.mjs';

const MAX_VISIT_AGE = 30 * 60000;
const bot = /bot\b|crawler|spider|facebookexternalhit|whatsapp|telegrambot|vkshare|slackbot|discordbot|skypeuripreview|yandeximages/i;
const surfaces = new Set(['store', 'participant', 'recipient', 'reply', 'owner']);
const hash = value => createHash('sha256').update(value).digest('hex');
const fresh = () => randomBytes(24).toString('base64url');
const cookie = (req, name) => {
  const value = (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(name + '='))?.slice(name.length + 1);
  return /^[\w-]{32}$/.test(value || '') ? value : '';
};
const skip = req => req.get('DNT') === '1' || req.get('Sec-GPC') === '1' || Boolean(cookie(req,'ot_admin'));
const medium = { '/gift/': 'recipient', '/join/': 'participant', '/thanks/': 'reply', '/create/': 'owner', '/orders/': 'owner' };
const identify = pathname => {
  if (pathname === '/' || /^\/catalog(?:\/[\w-]+)?\/?$/.test(pathname)) return 'store';
  return Object.entries(medium).find(([prefix]) => pathname.startsWith(prefix))?.[1];
};

// Only explicitly permitted business tags can enter the database. A pasted URL,
// email address or gift token in a UTM parameter never becomes a report value.
function permittedTag(value, configured, defaults = []) {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(value)) return null;
  const allowed = new Set([...defaults, ...(configured || '').toLowerCase().split(',').map(tag => tag.trim()).filter(Boolean)]);
  const tag = value.toLowerCase();
  return allowed.has(tag) ? tag : null;
}

export async function installAnalytics(app) {
  const definitions = [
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
  ];
  for (const sql of definitions) await query(sql);
  app.use(async (req, res, next) => {
    const surface = identify(req.path);
    if (!surface || !['GET', 'HEAD'].includes(req.method) || skip(req)) return next();
    // Telemetry never gates delivery of the actual gift.
    try {
      if (bot.test(req.get('user-agent') || '')) {
        if (surface !== 'store' && surface !== 'owner')
          await query(`INSERT INTO metric_previews(day,surface) VALUES ((now() AT TIME ZONE 'Europe/Moscow')::date,$1)
            ON CONFLICT(day,surface) DO UPDATE SET total=metric_previews.total+1`, [surface]);
        return next();
      }
      if (req.method === 'HEAD') return next();
      const secureCookie = { path: '/', httpOnly: true, sameSite: /** @type {const} */ ('lax'), secure: process.env.NODE_ENV === 'production' };
      const browser = cookie(req, 'ot_browser') || fresh();
      let visit = cookie(req, 'ot_visit');
      if (visit) {
        const refreshed = await query("UPDATE metric_visits SET touched_at=now() WHERE id=$1 AND browser=$2 AND touched_at>=now()-interval '30 minutes' RETURNING id", [hash(visit), hash(browser)]);
        if (!refreshed.rows.length) visit = '';
      }
      if (!visit) {
        visit = fresh();
        const source = surface === 'store' ? permittedTag(req.query.utm_source, process.env.ANALYTICS_SOURCES, ['vk', 'telegram', 'yandex', 'organic', 'email']) : null;
        const campaign = surface === 'store' ? permittedTag(req.query.utm_campaign, process.env.ANALYTICS_CAMPAIGNS) : null;
        await query('INSERT INTO metric_visits(id,browser,source,campaign) VALUES($1,$2,$3,$4)', [hash(visit), hash(browser), source, campaign]);
      }
      res.cookie('ot_browser', browser, { ...secureCookie, maxAge: 365 * 86400000 });
      res.cookie('ot_visit', visit, { ...secureCookie, maxAge: MAX_VISIT_AGE });
    } catch { /* Business actions have their own durable journal. */ }
    next();
  });
}

export async function attributeDraft(tx, req, id) {
  const visit = cookie(req, 'ot_visit');
  const browser = cookie(req, 'ot_browser');
  if (!visit || !browser || skip(req) || bot.test(req.get('user-agent') || '')) return;
  await tx.query(`UPDATE drafts SET entry_session=(
    SELECT id FROM metric_visits WHERE id=$2 AND browser=$3 AND touched_at>=now()-interval '30 minutes')
    WHERE id=$1`, [id, hash(visit), hash(browser)]);
}

export const analytics = express.Router();
analytics.use(async (req, res, next) => {
  const visit = cookie(req,'ot_visit'), browser = cookie(req,'ot_browser');
  if (!visit || !browser || skip(req) || bot.test(req.get('user-agent') || '')) return res.sendStatus(204);
  const session = await query("SELECT id FROM metric_visits WHERE id=$1 AND browser=$2 AND touched_at>=now()-interval '30 minutes'", [hash(visit), hash(browser)]);
  if (!session.rows.length) return res.sendStatus(204);
  res.locals.metricVisit = hash(visit);
  next();
});
analytics.post('/visit/:surface', async (req, res) => {
  if (!surfaces.has(req.params.surface)) return res.sendStatus(400);
  const inserted = await query('INSERT INTO metric_views(visit,surface) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING visit', [res.locals.metricVisit, req.params.surface]);
  if (req.params.surface === 'store' && inserted.rows.length) storeVisitSeen();
  res.sendStatus(204);
});

// Capability tokens are used only for the same access check as the content
// route. Analytics subjects are irreversible hashes of internal identifiers.
analytics.post('/action/:kind/:token', async (req, res) => {
  const { kind, token } = req.params;
  if (!/^[\w-]{32}$/.test(token)) return res.sendStatus(400);
  let allowed;
  if (kind === 'preview') {
    allowed = await query('SELECT id FROM drafts WHERE id=$1 AND owner=$2', [token, req.owner]);
  } else if (kind === 'invite-action') {
    allowed = await query('SELECT id FROM drafts WHERE id=$1 AND owner=$2 AND invite IS NOT NULL AND gift IS NULL', [token, req.owner]);
  } else if (kind === 'answers-shown') {
    allowed = await query('SELECT d.id FROM drafts d WHERE d.id=$1 AND d.owner=$2 AND EXISTS(SELECT 1 FROM replies r WHERE r.draft=d.id)', [token, req.owner]);
  } else if (kind === 'words-shown') {
    allowed = await query('SELECT id FROM drafts WHERE gift=$1 AND opened_at IS NOT NULL AND expires_at>now() AND refunded_at IS NULL', [token]);
  } else if (kind === 'thanks-shown') {
    allowed = await query('SELECT r.token AS id FROM replies r JOIN drafts d ON d.id=r.draft WHERE r.token=$1 AND d.expires_at>now() AND d.refunded_at IS NULL', [token]);
  } else return res.sendStatus(400);
  if (!allowed.rows.length) return res.sendStatus(404);
  await query('INSERT INTO metric_actions(visit,kind,subject) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [res.locals.metricVisit, kind, hash(allowed.rows[0].id)]);
  res.sendStatus(204);
});

export async function activityReport(since) {
  const [streams, actions, sources, dates, previews, cohorts] = await Promise.all([
    query(`SELECT surface,count(*)::int AS visits,count(DISTINCT v.browser)::int AS browsers
      FROM metric_views s JOIN metric_visits v ON v.id=s.visit WHERE s.created_at>=$1 GROUP BY surface ORDER BY surface`, [since]),
    query(`SELECT kind,count(*)::int AS observations,count(DISTINCT subject)::int AS subjects
      FROM metric_actions WHERE created_at>=$1 GROUP BY kind ORDER BY kind`, [since]),
    query(`WITH traffic AS (SELECT v.id,v.source,v.campaign FROM metric_visits v JOIN metric_views s ON s.visit=v.id AND s.surface='store' WHERE s.created_at>=$1)
      SELECT t.source,t.campaign,count(DISTINCT t.id)::int AS visits,count(d.id)::int AS drafts,
        count(DISTINCT d.entry_session)::int AS creators,
        count(DISTINCT t.id) FILTER(WHERE d.payment_mode='robokassa-live' AND d.amount>0)::int AS checkouts,
        count(DISTINCT t.id) FILTER(WHERE d.payment_mode='robokassa-live' AND d.paid_at IS NOT NULL AND d.amount>0)::int AS buyers,
        count(d.id) FILTER(WHERE d.payment_mode='robokassa-live' AND d.paid_at IS NOT NULL AND d.amount>0)::int AS paid
      FROM traffic t LEFT JOIN drafts d ON d.entry_session=t.id GROUP BY t.source,t.campaign ORDER BY visits DESC`, [since]),
    query(`SELECT (created_at AT TIME ZONE 'Europe/Moscow')::date::text AS day,count(*)::int AS visits
      FROM metric_views WHERE surface='store' AND created_at>=$1 GROUP BY 1 ORDER BY 1`, [since]),
    query(`SELECT surface,sum(total)::int AS requests FROM metric_previews
      WHERE day>=($1::timestamptz AT TIME ZONE 'Europe/Moscow')::date GROUP BY surface ORDER BY surface`, [since]),
    // One storefront observation per browser and calendar day ignores refreshes;
    // live purchases count distinct paid orders, including two on the same day.
    query(`WITH visits AS (
      SELECT 'visits' AS kind,v.browser,(s.created_at AT TIME ZONE 'Europe/Moscow')::date AS day
      FROM metric_views s JOIN metric_visits v ON v.id=s.visit WHERE s.surface='store' GROUP BY 1,2,3
    ), purchases AS (
      SELECT 'purchases' AS kind,v.browser,(d.paid_at AT TIME ZONE 'Europe/Moscow')::date AS day
      FROM drafts d JOIN metric_visits v ON v.id=d.entry_session WHERE d.payment_mode='robokassa-live' AND d.paid_at IS NOT NULL AND d.amount>0
    ), sequenced AS (
      SELECT kind,browser,day,row_number() OVER ordering AS pos,lead(day) OVER ordering AS repeat_day
      FROM (SELECT * FROM visits UNION ALL SELECT * FROM purchases) t
      WINDOW ordering AS (PARTITION BY kind,browser ORDER BY day)
    )
    SELECT kind,to_char(day,'YYYY-MM') AS month,w AS days,count(*)::int AS size,
      count(*) FILTER(WHERE day+w <= (now() AT TIME ZONE 'Europe/Moscow')::date)::int AS eligible,
      count(*) FILTER(WHERE day+w <= (now() AT TIME ZONE 'Europe/Moscow')::date AND repeat_day <= day+w)::int AS returned
      FROM sequenced CROSS JOIN unnest(ARRAY[30,90,180,365]) w WHERE pos=1
      AND day >= (date_trunc('month', now() AT TIME ZONE 'Europe/Moscow')-interval '23 months')::date
      GROUP BY kind,month,w ORDER BY month DESC,kind,w`),
  ]);
  return { streams: streams.rows, actions: actions.rows, sources: sources.rows, dates: dates.rows, previews: previews.rows, cohorts:cohorts.rows };
}
