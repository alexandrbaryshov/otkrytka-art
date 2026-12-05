import { randomUUID } from 'node:crypto';
import { statfs } from 'node:fs/promises';
import { query, dataDir } from './db.mjs';

// Fixed latency bounds in milliseconds. A sample retains counts only.
const bounds = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
const instance = randomUUID();
const pending = new Map();
let serial = Promise.resolve();
let lastCpu = process.cpuUsage();
let lastWall = performance.now();
let latestCpu = null;
const currentMinute = () => Math.floor(Date.now() / 60000) * 60000;
function sample() {
  const minute = currentMinute();
  if (!pending.has(minute)) {
    pending.set(minute, { http: 0, errors: 0, gifts: 0, visits: 0, latency: Array(bounds.length + 1).fill(0), giftLatency: Array(bounds.length + 1).fill(0) });
  }
  return pending.get(minute);
}

export function storeVisitSeen() { sample().visits++; }

function flush() {
  const save = async () => {
    const elapsed = performance.now() - lastWall;
    if (elapsed >= 1000) {
      const cpu = process.cpuUsage(lastCpu);
      latestCpu = Math.round((cpu.user + cpu.system) / (elapsed * 10)) / 100;
      lastCpu = process.cpuUsage();
      lastWall = performance.now();
    }
    const minute = currentMinute();
    sample();
    const memoryMiB = Math.round(process.memoryUsage.rss() / 1048576);
    let freeMiB = null;
    try {
      const stats = await statfs(dataDir);
      freeMiB = Math.round(stats.bavail * stats.bsize / 1048576);
    } catch { /* Some filesystems do not report their available space. */ }
    for (const [time, row] of pending) {
      // Full snapshots make a retry idempotent. The open minute stays in memory.
      await query(`INSERT INTO metric_minutes(minute,instance,http,errors,gifts,visits,latency,gift_latency,rss_mib,cpu_cores,free_mib)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT(minute,instance) DO UPDATE SET http=excluded.http,errors=excluded.errors,gifts=excluded.gifts,visits=excluded.visits,
        latency=excluded.latency,gift_latency=excluded.gift_latency,rss_mib=excluded.rss_mib,cpu_cores=excluded.cpu_cores,free_mib=excluded.free_mib`,
      [new Date(time),instance,row.http,row.errors,row.gifts,row.visits,[...row.latency],[...row.giftLatency],memoryMiB,latestCpu,freeMiB]);
      if (time < minute) pending.delete(time);
    }
  };
  serial = serial.catch(() => {}).then(save);
  return serial;
}

export async function installMonitoring(app) {
  await query(`CREATE TABLE IF NOT EXISTS metric_minutes(
    minute timestamptz NOT NULL, instance text NOT NULL, http integer NOT NULL, errors integer NOT NULL, gifts integer NOT NULL,
    visits integer NOT NULL, latency integer[] NOT NULL, gift_latency integer[] NOT NULL, rss_mib integer, cpu_cores real,
    free_mib bigint, PRIMARY KEY(minute,instance))`);
  let housekeepingDay;
  const timer = setInterval(async () => {
    try {
      await flush();
      const today = Math.floor(Date.now() / 86400000);
      if (today !== housekeepingDay) {
        await query("DELETE FROM metric_minutes WHERE minute<now()-interval '31 days'");
        housekeepingDay = today;
      }
    } catch {
      // Do not leak paths or request information into logs. A failed minute can
      // be retried while this process is alive.
      for (const time of pending.keys()) if (time < currentMinute() - 86400000) pending.delete(time);
    }
  }, 60000);
  timer.unref();
  app.use((req, res, next) => {
    const start = performance.now();
    const gift = req.method === 'POST' && /^\/api\/gift\/[\w-]+\/open$/.test(req.path);
    let recorded = false;
    const done = () => {
      if (recorded) return;
      recorded = true;
      const row = sample();
      const duration = performance.now() - start;
      const idx = bounds.findIndex(limit => duration <= limit);
      const bucket = idx === -1 ? bounds.length : idx;
      row.http++;
      row.latency[bucket]++;
      if (!res.writableFinished || res.statusCode >= 500) row.errors++;
      if (gift && res.writableFinished && res.statusCode < 400) {
        row.gifts++;
        row.giftLatency[bucket]++;
      }
    };
    res.once('finish', done);
    res.once('close', done);
    next();
  });
  return async () => { clearInterval(timer); await flush(); };
}

function percentile(hist) {
  const total = hist.reduce((sum, count) => sum + Number(count || 0), 0);
  if (!total) return null;
  let cumulative = 0;
  for (let i = 0; i < hist.length; i++) {
    cumulative += Number(hist[i] || 0);
    if (cumulative >= total * .95) return i === bounds.length ? '>10000' : '≤' + bounds[i];
  }
  return null;
}

export async function monitorReport(since) {
  await flush();
  const [totals, buckets, peaks, latest] = await Promise.all([
    query(`SELECT COALESCE(sum(http),0)::bigint AS http,COALESCE(sum(errors),0)::bigint AS errors,
      COALESCE(sum(gifts),0)::bigint AS gifts,COALESCE(sum(visits),0)::bigint AS visits FROM metric_minutes WHERE minute>=date_trunc('minute',$1::timestamptz)`,[since]),
    query(`SELECT i,sum(latency[i]) AS samples,sum(gift_latency[i]) AS gifts FROM metric_minutes,
      generate_series(1,11) i WHERE minute>=date_trunc('minute',$1::timestamptz) GROUP BY i ORDER BY i`,[since]),
    query(`WITH minute_totals AS (SELECT minute,sum(http) AS http,sum(gifts) AS gifts,sum(visits) AS visits
      FROM metric_minutes WHERE minute>=date_trunc('minute',$1::timestamptz) GROUP BY minute),
      windows AS (SELECT minute,http AS h1,gifts AS g1,visits AS v1,
        sum(http) OVER five AS h5,sum(gifts) OVER five AS g5,sum(visits) OVER five AS v5,
        sum(http) OVER hour_window AS h60,sum(gifts) OVER hour_window AS g60,sum(visits) OVER hour_window AS v60
        FROM minute_totals WINDOW five AS(ORDER BY minute RANGE BETWEEN interval '4 minutes' PRECEDING AND CURRENT ROW),
        hour_window AS(ORDER BY minute RANGE BETWEEN interval '59 minutes' PRECEDING AND CURRENT ROW))
      SELECT max(h1) AS h1,max(g1) AS g1,max(v1) AS v1,max(h5) AS h5,max(g5) AS g5,max(v5) AS v5,max(h60) AS h60,max(g60) AS g60,max(v60) AS v60,
        (array_agg(minute ORDER BY h1 DESC,minute DESC))[1] AS peak_at FROM windows`,[since]),
    query('SELECT minute,rss_mib,cpu_cores,free_mib,http,gifts,visits FROM metric_minutes WHERE instance=$1 ORDER BY minute DESC LIMIT 1',[instance]),
  ]);
  return { ...totals.rows[0], p95:percentile(buckets.rows.map(r=>r.samples)), giftP95:percentile(buckets.rows.map(r=>r.gifts)),
    peak:peaks.rows[0], latest:latest.rows[0] };
}
