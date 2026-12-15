import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {ROOT} from '../app/core.mjs';
import {openStore} from '../app/store.mjs';
import {watchLog} from '../app/log-source.mjs';
import {serve} from '../app/server.mjs';
import {transactionState,restoreMessage} from '../native/ui/patch-state.js';
import {cameraState} from '../native/ui/camera-state.js';

function fixture(t){
 const base=path.join(ROOT,'state','tests');fs.mkdirSync(base,{recursive:true});
 const dir=fs.mkdtempSync(path.join(base,'release-')),store=openStore(dir);
 t.after(()=>{store.db.close();assert.ok(fs.realpathSync(dir).startsWith(fs.realpathSync(base)+path.sep));fs.rmSync(dir,{recursive:true});});
 return {dir,store};
}
function log(file,zone){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,`2026/12/14 10:00:00 123 abc [INFO Client 42] [SCENE] Set Source [${zone}]\r\n`);}

test('a log created after discovery begins tracking without restarting or rediscovery',t=>{
 const {dir,store}=fixture(t),game=path.join(dir,'Game'),discovery={installations:[{path:game,client_log:null}]};
 watchLog(store,discovery);assert.equal(store.status().watcher.status,'waiting_for_game_log');
 log(path.join(game,'logs','Client.txt'),'Clearfell');watchLog(store,discovery);
 assert.equal(store.status().current_zone_event.zone,'Clearfell');
});

test('selecting a custom index follows that install, waits for its log and keeps old history',t=>{
 const {dir,store}=fixture(t),old=path.join(dir,'Old','logs','Client.txt'),game=path.join(dir,'Custom'),next=path.join(game,'logs','Client.txt');
 log(old,'Clearfell');watchLog(store,{installations:[{client_log:old}]});
 store.set('patch_profile',{index_path:path.join(game,'Bundles2','_.index.bin')});
 watchLog(store,{installations:[{client_log:old}]});
 assert.equal(store.status().current_zone_event,null);assert.equal(store.status().zone_event.zone,'Clearfell');
 assert.equal(store.status().watcher.status,'waiting_for_game_log');
 log(next,'The Riverbank');watchLog(store,{installations:[]});
 assert.equal(store.status().current_zone_event.zone,'The Riverbank');assert.equal(store.status().event_count,2);
});

test('an explicit log override is never silently replaced by automatic discovery',t=>{
 const {dir,store}=fixture(t),file=path.join(dir,'Explicit','Client.txt');
 store.set('log_path',file);store.set('log_source_mode','explicit');store.set('patch_profile',{index_path:path.join(dir,'Other','Bundles2','_.index.bin')});
 watchLog(store,{installations:[]});assert.equal(store.setting('log_path'),file);
 log(file,'Clearfell');watchLog(store,{installations:[]});assert.equal(store.status().current_zone_event.zone,'Clearfell');
});

test('shutdown requires the session token and finishes before invoking process cleanup',async t=>{
 const {store}=fixture(t);let stopped=false;
 const service=await serve(store,{port:0,watch:false,onShutdown:()=>{stopped=true;}});
 try{
  assert.equal((await fetch(service.url+'/api/shutdown',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,403);
  const {token}=await (await fetch(service.url+'/api/session')).json();
  const result=await fetch(service.url+'/api/shutdown',{method:'POST',headers:{'Content-Type':'application/json','X-Exile-Token':token},body:'{}'});
  assert.equal(result.status,202);await result.json();
  await service.close();await new Promise(resolve=>setImmediate(resolve));assert.equal(stopped,true);
  await assert.rejects(fetch(service.url+'/api/health'));
 }finally{await service.close();}
});

test('external changes and interrupted transactions never display APPLIED or an installed zoom',()=>{
 const profile={enabled:['camera'],zoom:1.8},active={profile,transaction:{state:'applied'},integrity:'patched'};
 assert.equal(transactionState(active,{same:true}).canSwitch,false);
 assert.equal(transactionState(null,{hasSelection:false}).canSwitch,false);
 for(const changed of [{integrity:'changed',index_error:'Changed'},{resource_error:'Missing bundle'},{build_changed:true},{current_build:{update_pending:true}}]){
  const state={...active,...changed};assert.notEqual(transactionState(state).badge,'APPLIED');assert.equal(transactionState(state).canSwitch,false);assert.equal(cameraState(profile,state,false).applied,'Unverified');
 }
 assert.equal(transactionState({...active,restore_error:'Missing backup'}).badge,'NEEDS ATTENTION');
 assert.equal(transactionState({...active,transaction:{state:'index_swapped'}}).badge,'RECOVERY NEEDED');
});

test('Restore stays actionable and explains game, backup and operation blockers',()=>{
 assert.equal(restoreMessage({can_restore:true}),null);
 assert.match(restoreMessage(null),/No active patch/);
 assert.match(restoreMessage({can_restore:true},{gameRunning:true}),/Close POE2/);
 assert.match(restoreMessage({can_restore:true},{busy:true}),/still running/);
 assert.match(restoreMessage({build_changed:true}),/Steam replaced/);
 assert.equal(restoreMessage({restore_error:'Backup changed'}),'Backup changed');
 assert.equal(transactionState(null,{ready:true}).badge,'PREPARED');
});
