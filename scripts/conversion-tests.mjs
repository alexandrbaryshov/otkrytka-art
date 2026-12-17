import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('Store conversion counts a visit once across orders and ignores simulated payments', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(),'conversion-'));
  Object.assign(process.env,{NODE_ENV:'test',DATA_DIR:directory,DATABASE_URL:'',PAYMENT_MODE:'test'});
  const {query,closeDb} = await import('../server/db.mjs');
  t.after(async () => {
    await closeDb();
    await rm(directory,{recursive:true,force:true});
  });
  const {installAnalytics,activityReport} = await import('../server/analytics.mjs');
  await installAnalytics({use() {}});
  const report = () => activityReport(new Date(0).toISOString());
  assert.deepEqual((await report()).sources, []);
  await query("INSERT INTO metric_visits(id,browser) VALUES ('a','x'),('b','y'),('c','z')");
  await query("INSERT INTO metric_views(visit,surface) VALUES ('a','store'),('b','store'),('c','store')");
  await query(`INSERT INTO drafts(id,owner,card,entry_session,payment_mode,amount,paid_at) VALUES
    ('1','x','{}','a','robokassa-live',100,now()),
    ('2','x','{}','a','robokassa-live',100,now()),
    ('3','y','{}','b','robokassa-test',100,now()),
    ('4','y','{}','b','test',100,now()),
    ('5','y','{}','b','robokassa-live',100,NULL),
    ('6','z','{}',NULL,'robokassa-live',100,now())`);
  assert.deepEqual((await report()).sources, [
    {source:null,campaign:null,visits:3,drafts:5,creators:2,checkouts:2,buyers:1,paid:2},
  ]);
});
