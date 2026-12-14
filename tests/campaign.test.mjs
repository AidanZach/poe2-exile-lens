import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {ROOT,readJson} from '../app/core.mjs';
import {campaign,zones,matchZone,composeCampaign} from '../app/campaign.mjs';
import {openStore} from '../app/store.mjs';
import {ingest} from '../app/ingest.mjs';

test('new acts have resolvable sources, unique identities, valid branch links and six established rewards',()=>{
  const added=campaign.acts.filter(a=>['act5','act6'].includes(a.id)).flatMap(a=>a.zones);
  assert.equal(added.length,31);
  const ids=zones.map(z=>z.id);assert.equal(new Set(ids).size,ids.length);
  const tasks=zones.flatMap(z=>z.tasks);assert.equal(new Set(tasks.map(t=>t.id)).size,tasks.length);
  const refs=new Set(campaign.sources.map(s=>s.id));
  for(const z of added){
    assert.equal(z.layout,null);assert.ok(z.tasks.length);
    for(const next of z.next)assert.ok(ids.includes(next),next);
    for(const t of z.tasks){
      assert.ok(t.source_refs.length);assert.ok(!(t.required&&t.optional));
      assert.equal(t.completion_policy,'requires_unambiguous_local_event');
      for(const ref of [...z.source_refs,...t.source_refs,...t.rewards.flatMap(r=>r.source_refs)])assert.ok(refs.has(ref),ref);
    }
  }
  const rewards=added.flatMap(z=>z.tasks.flatMap(t=>t.rewards)).filter(r=>r.kind==='perm');
  assert.equal(rewards.length,6);
  assert.equal(rewards.filter(r=>r.stat==='weapon_set_passive_points').reduce((n,r)=>n+r.value,0),8);
  assert.ok(!campaign.unresolved.some(x=>x.id==='beast-book'));
  assert.deepEqual(added.find(z=>z.id==='act6/oriana-dream').prerequisites,['saving-the-sekhema','saving-the-thaumaturge','saving-the-chieftain']);
  assert.equal(added.find(z=>z.id==='act6/corrupted-expanse').next.length,4);
  assert.equal(campaign.permanent_routes.length,6);
  assert.equal(new Set(campaign.permanent_routes.map(r=>r.id)).size,6);
  for(const r of campaign.permanent_routes){assert.ok(ids.includes(r.zone_id));assert.ok(r.related_zone_ids.every(id=>ids.includes(id)));assert.equal(r.completion,null);assert.ok(r.steps.length>=3);}
  assert.equal(campaign.permanent_routes.find(r=>r.id==='act5-armando').zone_id,'act5/den-of-pleasure');
  assert.equal(campaign.permanent_routes.find(r=>r.id==='act6-beast').zone_id,'act6/ziggurat-refuge');
});

test('extension composition preserves historical data without mixing Interludes into the active route',()=>{
  const base=readJson(path.join(ROOT,'data/campaign.json'));
  const ext=readJson(path.join(ROOT,'data/campaign-acts-5-6.json'));
  const before=JSON.stringify(base);const result=composeCampaign(base,ext);
  assert.equal(JSON.stringify(base),before);
  assert.deepEqual(result.acts.slice(0,4),base.acts.slice(0,4));
  assert.deepEqual(result.legacy_acts,base.acts.filter(a=>a.id==='interludes'));
  assert.deepEqual(result.acts.map(a=>a.id),['act1','act2','act3','act4','act5','act6']);
  assert.throws(()=>composeCampaign(base,{...ext,acts:[base.acts[0]]}),/Duplicate act/);
  assert.equal(matchZone('Holten').status,'unknown');
});

test('Act 5/6 local log replay follows zones without completing quests or rewards',t=>{
  const base=path.join(ROOT,'state','tests');fs.mkdirSync(base,{recursive:true});
  const dir=fs.mkdtempSync(path.join(base,'campaign-'));const store=openStore(dir);
  t.after(()=>{store.db.close();assert.ok(path.resolve(dir).startsWith(path.resolve(base)+path.sep));fs.rmSync(dir,{recursive:true,force:true});});
  const file=path.join(dir,'Client.txt');fs.writeFileSync(file,'');
  const names=['Oriath Harbour','The Cisterns','Asala’s Dream',"Doryani's Dream",'Corrupted Expanse',"Oriana's Dream",'Nexus of Nightmare','The Ziggurat Refuge'];
  for(const [i,name] of names.entries()){
    fs.appendFileSync(file,`2026/12/13 10:00:0${i} 123 abc [INFO Client 42] [SCENE] Set Source [${name}]\r\n`);
    ingest(store,file,{fromStart:true});const status=store.status();
    assert.equal(status.zone_match.status,'matched',name);
    assert.deepEqual(status.completed,[]);assert.deepEqual(status.rewards,[]);
  }
  assert.equal(store.status().zone_match.zone.id,'act6/ziggurat-refuge');
  assert.equal(matchZone('Ziggurat Encampment').status,'ambiguous');
  assert.equal(matchZone('Some future area').status,'unknown');
});
