import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalog, templateFor } from '../public/templates.js';

test('Soviet edition 4 changes only the New Year clock sound', () => {
  const previous = templateFor('soviet', 3);
  assert.equal(previous.newYearScene.towerChimes, undefined);
  assert.deepEqual(catalog.find(item => item.id === 'soviet'), {
    ...previous, version: 4, newYearScene: { ...previous.newYearScene, towerChimes: true },
  });
});

test('Gatsby edition 5 extends the birthday confetti only for new cards', () => {
  const previous = templateFor('hero', 4);
  assert.equal(previous.birthdayScene.confetti, undefined);
  assert.deepEqual(catalog.find(item => item.id === 'hero'), {
    ...previous, version: 5, birthdayScene: { ...previous.birthdayScene, confetti: true },
  });
});

function client() {
  const cookies = new Map();
  return async (path, method = 'GET', data) => {
    const response = await fetch(process.env.OTDUSHI_TEST_URL + path, {
      method, headers: {'Content-Type':'application/json', Cookie:[...cookies.values()].join('; ')},
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(';')[0];
      cookies.set(pair.split('=')[0], pair);
    }
    return response;
  };
}
async function ok(response) {
  assert.ok(response.ok, String(response.status));
  return response.json();
}
test('Publisher rollout, withdrawal and rollback preserve existing template editions', async () => {
  const staff=client(), author=client();
  const auth='/api/publisher/';
  const path=auth+'designs/hero';
  assert.equal((await staff(auth+'designs')).status,401);
  await ok(await staff(auth+'login','POST',{login:'test-publisher',password:process.env.TEST_OWNER_PASSWORD}));
  assert.equal((await staff('/api/admin/report')).status,401);
  const rows=await ok(await staff(auth+'designs'));
  const hero=rows.find(row=>row.id==='hero');
  assert.ok(hero.editions.includes(1) && hero.editions.includes(2));
  const create=mode=>author('/api/drafts','POST',{mode,theme:'hero',holiday:'birthday'});
  const group=await ok(await create('team'));
  const personal=await ok(await create('personal'));
  async function purchase(draft) {
    const edit=await ok(await author('/api/drafts/'+draft.id,'PATCH',{version:draft.version,name:'Ира',message:'С праздником!',signature:'Маша'}));
    const order=await ok(await author('/api/drafts/'+draft.id+'/order','POST',{version:edit.version,email:'art@example.invalid'}));
    const base='/api'+order.orderUrl;
    await ok(await author(base+'/test-payment','POST',{result:'success'}));
    return base;
  }
  const teamOrder=await purchase(group), personalOrder=await purchase(personal);
  await ok(await author(personalOrder+'/hand','POST',{version:(await ok(await author(personalOrder))).version}));
  let revision=hero.revision;
  async function apply(edition) {
    const result=await ok(await staff(path,'PATCH',{edition,revision}));
    revision=result.revision;
  }
  try {
    await apply(1);
    const legacy=await ok(await create('personal'));
    assert.equal(legacy.templateVersion,1);
    assert.equal((await staff(path,'PATCH',{edition:2,revision:hero.revision})).status,409);
    assert.equal((await author('/api/drafts','POST',{mode:'personal',holiday:'birthday',theme:'hero',templateVersion:2})).status,409);
    await apply(null);
    assert.equal((await create('personal')).status,409);
    assert.equal((await author('/catalog/hero')).status,404);
    assert.ok(!(await (await author('/sitemap.xml')).text()).includes('/catalog/hero'));
    const oldDraft=await ok(await author('/api/drafts/'+legacy.id,'PATCH',{version:legacy.version,theme:'hero',name:'Ира'}));
    assert.equal(oldDraft.templateVersion,1);
    const paid=await ok(await author(teamOrder));
    await ok(await author(teamOrder+'/hand','POST',{version:paid.version}));
    for (const path of [personalOrder,teamOrder]) {
      const order=await ok(await author(path));
      const gift=await ok(await author('/api'+order.giftUrl+'/open','POST',{}));
      assert.equal(gift.card.templateVersion,hero.edition);
    }
    assert.equal(templateFor('hero').version,1);
    assert.equal(templateFor('hero').sceneImage,'/assets/shared/pigeon.png');
    await apply(2);
    const restored=await ok(await create('personal'));
    assert.equal(restored.templateVersion,2);
    assert.equal((await author('/catalog/hero')).status,200);
  } finally {
    await apply(hero.edition);
    await ok(await staff(auth+'logout','POST',{}));
  }
  assert.equal((await staff(auth+'designs')).status,401);
});
