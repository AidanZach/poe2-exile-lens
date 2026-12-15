import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {ROOT} from '../app/core.mjs';
import {createPatchEngine} from '../app/patch-engine.mjs';
import {readArchive} from '../app/archive-tool.mjs';
import {makeArchive,camera} from './archive-fixture.mjs';
const cameraPath='metadata/characters/character.ot';
function fixture(t){
 const base=path.join(ROOT,'state','tests');fs.mkdirSync(base,{recursive:true});const dir=fs.mkdtempSync(path.join(base,'build-revalidation-'));
 const steam=path.join(dir,'steamapps'),game=path.join(steam,'common','POE2','Bundles2');fs.mkdirSync(game,{recursive:true});
 const manifest=path.join(steam,'appmanifest_2694490.acf'),build=(n,target=n)=>fs.writeFileSync(manifest,`"AppState" { "appid" "2694490" "installdir" "POE2" "buildid" "${n}" "TargetBuildID" "${target}" }`);build('1');
 const visibility=Buffer.from('float4 main(){float4 res_color=0; if(revealed){res_color=float4(1.0f,0.0f,0.0f,1.0f);} return res_color;}');
 const entries=[[cameraPath,camera],['shaders/minimap_visibility_pixel.hlsl',visibility]];
 const f=makeArchive(game,{entries}),engine=createPatchEngine({guard:async()=>{}}),profile={index_path:f.index,zoom:1.8,enabled:['camera','minimap']},original=fs.readFileSync(f.index);
 t.after(async()=>{for(const s of (await engine.status(f.index)).stages){const p=path.join(ROOT,'state','patches',s.id);assert.ok(fs.realpathSync(p).startsWith(fs.realpathSync(path.join(ROOT,'state','patches'))+path.sep));fs.rmSync(p,{recursive:true});}assert.ok(fs.realpathSync(dir).startsWith(fs.realpathSync(base)+path.sep));fs.rmSync(dir,{recursive:true});});
 return {...f,dir,game,engine,profile,build,original,entries};
}
test('unchanged index hotfix revalidates actual originals and replacements without rewriting game files',async t=>{
 const f=fixture(t),e=f.engine,first=await e.switch(f.profile),before=fs.readFileSync(f.index);f.build('2');
 assert.equal((await e.status(f.index)).stages.find(s=>s.id===first.id).can_recheck,true);
 const checked=await e.recheck(f.profile);assert.equal(checked.status,'revalidated');assert.equal(checked.game_files_modified,false);assert.equal(checked.original_resource_count,2);
 assert.deepEqual(fs.readFileSync(f.index),before);
 const state=(await e.status(f.index)).stages.find(s=>s.id===first.id);assert.equal(state.game_build.build_id,'2');assert.equal(state.build_changed,false);assert.equal(state.can_restore,true);
 const updated=await e.switch({...f.profile,zoom:1.2});assert.equal(updated.update.changed_resources,1);
 f.build('3');await e.recheck(f.profile);await e.restore(updated.id);assert.deepEqual(fs.readFileSync(f.index),f.original);
});
test('revalidation detects changed source bytes hidden by an installed replacement or a removed toggle',async t=>{
 for(const disableCamera of [false,true]){
  const f=fixture(t),e=f.engine;let applied=await e.switch(f.profile);
  if(disableCamera)applied=await e.switch({...f.profile,enabled:['minimap']});
  const before=fs.readFileSync(f.index),data=fs.readFileSync(f.bundle);
  const updated=Buffer.from(camera.toString('utf16le').replace('OtherAction','AlterAction'),'utf16le');
  const other=makeArchive(path.join(f.dir,'new-data'),{entries:[[cameraPath,updated],f.entries[1]]});
  assert.deepEqual(fs.readFileSync(other.index),f.original);fs.copyFileSync(other.bundle,f.bundle);f.build('2');
  await assert.rejects(e.recheck(f.profile),/Original resource changed under the patch/);
  const state=(await e.status(f.index)).stages.find(s=>s.id===applied.id);assert.equal(state.game_build.build_id,'1');assert.equal(state.build_changed,true);assert.deepEqual(fs.readFileSync(f.index),before);
  fs.writeFileSync(f.bundle,data);await e.restore(applied.id);
 }
});
test('revalidation refuses pending updates and corrupted restore backups',async t=>{
 const f=fixture(t),e=f.engine,applied=await e.switch(f.profile);f.build('1','2');
 await assert.rejects(e.recheck(f.profile),/completed Steam build change/);f.build('2');
 const file=path.join(ROOT,'state','patches',applied.id,'restore.index.bin'),bytes=fs.readFileSync(file);fs.appendFileSync(file,'corrupt');
 await assert.rejects(e.recheck(f.profile),/Fingerprint mismatch/);fs.writeFileSync(file,bytes);
 await e.restore(applied.id);assert.deepEqual(fs.readFileSync(f.index),f.original);
});
test('a Steam update restoring the exact original index can prepare again without overwriting it',async t=>{
 const f=fixture(t),e=f.engine,applied=await e.switch(f.profile);fs.writeFileSync(f.index,f.original);f.build('2');
 const prepared=await e.recheck(f.profile);assert.equal(prepared.status,'ready_for_test');assert.equal(prepared.game_build.build_id,'2');assert.deepEqual(fs.readFileSync(f.index),f.original);
 assert.equal((await e.status(f.index)).stages.find(s=>s.id===applied.id).transaction.state,'superseded_by_update');
 await e.apply(prepared.id);await e.restore(prepared.id);
});
test('saved-index reads use only the explicit bundle directory and retain fingerprint checks',async t=>{
 const f=fixture(t),saved=path.join(f.dir,'backup.bin');fs.copyFileSync(f.index,saved);
 await assert.rejects(readArchive(saved,{extract_paths:[cameraPath],limit:0}),/Associated bundle unavailable/);
 const r=await readArchive(saved,{bundle_directory:f.game,extract_paths:[cameraPath],limit:0});assert.equal(r.extracted[0].status,'extracted');assert.deepEqual(Buffer.from(r.extracted[0].bytes_hex,'hex'),camera);
 await assert.rejects(readArchive(saved,{bundle_directory:f.bundle,limit:0}),/must be a directory/);
 await assert.rejects(readArchive(saved,{bundle_directory:f.game,expected_index_sha256:'0'.repeat(64),limit:0}),/fingerprint changed/);
});
