import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {ROOT,core} from '../app/core.mjs';
import {openStore,matchZone} from '../app/store.mjs';
import {ingest} from '../app/ingest.mjs';
import {inspectConfig,benchmarkCsv,assetInventory} from '../app/inspect.mjs';
import {serve} from '../app/server.mjs';
const base=path.join(ROOT,'state','tests');fs.mkdirSync(base,{recursive:true});
function fixture(t){const dir=fs.mkdtempSync(path.join(base,'case-'));const store=openStore(dir);t.after(()=>{store.db.close();const resolved=path.resolve(dir);assert.ok(resolved.startsWith(path.resolve(base)+path.sep));fs.rmSync(resolved,{recursive:true,force:true});});return {dir,store};}
const line=(text,time='10:00:00')=>`2026/12/13 ${time} 123 abc [INFO Client 42] ${text}\r\n`;
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('tail preserves partial UTF-8 lines, resumes after restart and deduplicates replay',t=>{
  const {dir,store}=fixture(t);const file=path.join(dir,'Client.txt');
  const value=Buffer.from(line('[SCENE] Set Source [Forêt]'));
  const split=value.indexOf(Buffer.from('ê'))+1;
  fs.writeFileSync(file,value.subarray(0,split));assert.equal(ingest(store,file,{fromStart:true}).events_inserted,0);
  fs.appendFileSync(file,value.subarray(split));assert.equal(ingest(store,file).events_inserted,1);
  assert.equal(store.status().zone_event.zone,'Forêt');
  assert.equal(ingest(store,file).events_inserted,0);
  const reopened=openStore(dir);assert.equal(ingest(reopened,file).events_inserted,0);reopened.db.close();
  fs.writeFileSync(file,line('[SCENE] Set Source [Clearfell]','10:00:01'));assert.equal(ingest(store,file).reset,'rotation_or_truncation');
  fs.appendFileSync(file,line('[SCENE] Set Source [Clearfell]','10:00:01'));assert.equal(ingest(store,file).events_inserted,0);
  assert.equal(store.status().event_count,2);
});
test('same-size rewrite and replaced file are detected',t=>{
  const {dir,store}=fixture(t);const file=path.join(dir,'Client.txt');
  fs.writeFileSync(file,line('[SCENE] Set Source [Zone AAA]'));ingest(store,file,{fromStart:true});
  fs.writeFileSync(file,line('[SCENE] Set Source [Zone BBB]'));assert.equal(ingest(store,file).reset,'rotation_or_truncation');
  fs.renameSync(file,path.join(dir,'Client.old'));fs.writeFileSync(file,line('[SCENE] Set Source [Zone CCC]'));assert.equal(ingest(store,file).events_inserted,1);
});
test('chat spoofing is ignored, character levels filtered and rewards never auto-complete',t=>{
  const {dir,store}=fixture(t);store.selectProfile('monk','Mine');const file=path.join(dir,'Client.txt');
  fs.writeFileSync(file,line('#Other: [SCENE] Set Source [Fake]')+line(': Mine (Monk) is now level 12')+line(': Party (Witch) is now level 99')+line(': You have received 2 Passive Skill Points.'));
  const before=hash(file);ingest(store,file,{fromStart:true});assert.equal(hash(file),before);
  assert.equal(store.status().level_event.level,12);assert.equal(store.status().zone_event,null);assert.deepEqual(store.status().completed,[]);
  store.task('act1-riverbank-kill-bloated-miller',true);assert.equal(store.status().completed.length,1);
  store.selectProfile('other');assert.equal(store.status().completed.length,0);assert.equal(store.status().level_event,null);
});
test('unknown campaign names stay unknown and aliases match',()=>{
  assert.equal(matchZone('The Riverbank').zone.id,'act1/riverbank');assert.equal(matchZone('Neverland').status,'unknown');
});

test('a new loading scene invalidates the live zone without deleting saved campaign history',t=>{
 const {dir,store}=fixture(t),file=path.join(dir,'Client.txt');
 fs.writeFileSync(file,line('[SCENE] Set Source [Clearfell]'));
 ingest(store,file,{fromStart:true});assert.equal(store.status().current_zone_event.zone,'Clearfell');
 fs.appendFileSync(file,line('[SCENE] Set Source [(unknown)]','10:00:01'));
 ingest(store,file);assert.equal(store.status().current_zone_event,null);assert.equal(store.status().zone_event.zone,'Clearfell');
 fs.appendFileSync(file,line('[SCENE] Set Source [The Riverbank]','10:00:01'));
 ingest(store,file);assert.equal(store.status().current_zone_event.zone,'The Riverbank');
 // Migrating a cursor replays a bounded tail without duplicating events.
 store.set('log_parser_version:'+store.profile()+':'+fs.realpathSync(file),1);
 const count=store.status().event_count;ingest(store,file);assert.equal(store.status().event_count,count);
});
test('config is read-only, hides private sections, and does not invent keys',t=>{
  const {dir}=fixture(t);const file=path.join(dir,'config.ini');fs.writeFileSync(file,'[DISPLAY]\nrenderer_type=Vulkan\nuse_dynamic_particle_culling2=false\n[LOGIN]\naccount_name=private\n');
  const before=hash(file);const report=inspectConfig(file);assert.equal(hash(file),before);assert.equal(report.proposals.length,1);assert.ok(!JSON.stringify(report).includes('private'));
});
test('farm totals never combine currencies and reject negative duration',t=>{
  const {store}=fixture(t);store.run({zone:'A',minutes:30,cost:2,revenue:12,currency:'exalted'});store.run({zone:'B',minutes:60,cost:0,revenue:1,currency:'divine'});
  const totals=store.status().profitability;assert.equal(totals.length,2);assert.equal(totals.find(x=>x.currency==='exalted').net_per_hour,20);
  assert.throws(()=>store.run({zone:'X',minutes:0,cost:1,revenue:2,currency:'exalted'}));
});
test('CSV units and metrics are deterministic, malformed input fails',()=>{
  const result=benchmarkCsv('frame_time_ms\n10\n10\n10\n50');assert.equal(result.average_fps,50);assert.equal(result.one_percent_low_fps,20);
  assert.throws(()=>benchmarkCsv('fps\n60\n59'));assert.throws(()=>benchmarkCsv('frame_time_ms\n10\nnope'));
  assert.equal(core('vendor-regex',{terms:['a+b','life']}).pattern,'a\\+b|life');
});
test('archive inventory reads only metadata and leaves bytes intact',t=>{
  const {dir}=fixture(t);const file=path.join(dir,'Content.ggpk');fs.writeFileSync(file,Buffer.from('0000GGPK12345678'));const before=hash(file);
  const inventory=assetInventory(dir);assert.equal(inventory.entries.length,1);assert.equal(inventory.decoded_assets,0);assert.equal(hash(file),before);
});
test('HTTP is loopback-only with origin, host and mutation token checks',async t=>{
  const {store}=fixture(t);const server=await serve(store,{port:0,watch:false});
  try {
    assert.equal((await fetch(server.url+'/api/health')).status,200);
    assert.equal((await fetch(server.url+'/api/status',{headers:{Origin:'https://evil.invalid'}})).status,403);
    const badHost=await new Promise(resolve=>{const request=http.get(server.url+'/api/status',{headers:{Host:'evil.invalid'}},response=>{response.resume();resolve(response.statusCode);});request.on('error',()=>resolve(500));});assert.equal(badHost,403);
    assert.equal((await fetch(server.url+'/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'changed'})})).status,403);
    const {token}=await (await fetch(server.url+'/api/session')).json();
    const response=await fetch(server.url+'/api/profile',{method:'POST',headers:{'Content-Type':'application/json','X-Exile-Token':token},body:JSON.stringify({name:'checked',character:'Mine'})});assert.equal(response.status,200);
    assert.equal(store.profile(),'checked');
    assert.equal((await fetch(server.url+'/api/arbitrary-file?path=C:/Windows/win.ini')).status,404);
    assert.match(await (await fetch(server.url)).text(),/Exile Lens/);
    assert.match(await (await fetch(server.url+'/companion/')).text(),/Exile Lens/);
    const catalog=await fetch(server.url+'/api/patches');
    assert.ok(Number(catalog.headers.get('content-length'))>0);
    assert.equal(catalog.headers.get('transfer-encoding'),null);
    assert.equal((await catalog.json()).engine.status,'staged_transactions_available');
    for(const route of ['patch-stage','patch-apply','patch-restore','patch-switch','patch-presets','capture']){
      const rejected=await fetch(server.url+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      assert.equal(rejected.status,403);
    }
    const profile={enabled:['camera'],zoom:1.8,index_path:''};
    const post=route=>fetch(server.url+route,{method:'POST',headers:{'Content-Type':'application/json','X-Exile-Token':token},body:JSON.stringify(profile)});
    assert.equal((await (await post('/api/patch-profile')).json()).applied,false);
    assert.equal((await (await post('/api/patch-plan')).json()).can_apply,false);
    assert.deepEqual(store.setting('patch_profile').enabled,['camera']);
    const preset=await fetch(server.url+'/api/patch-presets',{method:'POST',headers:{'Content-Type':'application/json','X-Exile-Token':token},body:JSON.stringify({name:'Clear map',profile:{...profile,options:{map:{icon_scale:1.3}}}})});
    assert.equal(preset.status,200);const saved=await (await fetch(server.url+'/api/patch-presets')).json();assert.equal(saved.presets[0].profile.options.map.icon_scale,1.3);
  } finally {await server.close();}
});
