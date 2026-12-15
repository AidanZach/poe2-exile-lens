import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {ROOT} from '../app/core.mjs';
import {createPatchEngine} from '../app/patch-engine.mjs';
import {readArchive} from '../app/archive-tool.mjs';
import {targets} from '../app/patch-transforms.mjs';
import {makeArchive,camera} from './archive-fixture.mjs';
import {blending} from './minimap-fixture.mjs';
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const utf16=text=>Buffer.concat([Buffer.from([255,254]),Buffer.from(text,'utf16le')]);
const visibility='float4 main(){float4 res_color=0; if(revealed){res_color=float4(1.0f,0.0f,0.0f,1.0f);} return res_color;}';
const environment=utf16(JSON.stringify({fog:{alpha:1},rain:{rain_intensity:5},clouds:{clouds_intensity:6},audio:{music:'original'}}));
const base=path.join(ROOT,'state','tests'),stages=path.join(ROOT,'state','patches');
const manifest=id=>JSON.parse(fs.readFileSync(path.join(stages,id,'manifest.json')));
const clean=()=>createPatchEngine({guard:async()=>{}});
function fixture(t){
 fs.mkdirSync(base,{recursive:true});const dir=fs.mkdtempSync(path.join(base,'selective-'));
 const entries=[[targets.camera[0],camera],...targets['camera-zones'].map(p=>[p,utf16('on_initial_position_set = { CreateCameraZoomNode(10, 20, 1.0); KeepAction(); }')]),[targets.minimap[0],Buffer.from(visibility)],[targets['minimap-blue-fog'][0],Buffer.from(blending)],...Array.from({length:40},(_,i)=>['metadata/environmentsettings/zone'+i+'.env',environment]),['metadata/effects/microtransactions/armour/a.pet',utf16('particles')]];
 const archive=makeArchive(dir,{entries}),original=fs.readFileSync(archive.index),profile={index_path:archive.index,zoom:2,enabled:['camera','camera-zones','minimap','minimap-blue-fog','map-style','weather','atmosphere','mtx-soft'],options:{map:{wall_brightness:1.4}}};
 t.after(async()=>{
  for(const s of (await clean().status(archive.index)).stages){const p=path.join(stages,s.id);assert.ok(fs.realpathSync(p).startsWith(fs.realpathSync(stages)+path.sep));fs.rmSync(p,{recursive:true});}
  assert.ok(fs.realpathSync(dir).startsWith(fs.realpathSync(base)+path.sep));fs.rmSync(dir,{recursive:true});
 });
 return {...archive,dir,original,profile,entries};
}
async function installed(index,paths){return (await readArchive(index,{extract_paths:paths,include_bytes:true,limit:0})).extracted;}

test('2.0 to 1.2 zoom updates only 16 camera resources and retains every map/clarity bundle byte',async t=>{
 const f=fixture(t),e=clean(),first=await e.switch(f.profile),m=manifest(first.id),oldBundle=path.join(f.dir,m.archive.bundle_filename),oldHash=sha(oldBundle);
 const untouched=['shaders/minimap_blending_pixel.hlsl','metadata/environmentsettings/zone0.env'];
 const before=await installed(f.index,untouched);
 const second=await e.switch({...f.profile,zoom:1.2}),next=manifest(second.id);
 assert.equal(second.update.mode,'selective');assert.deepEqual(second.update.changed_features,['camera','camera-zones']);
 assert.equal(second.update.recompiled_resources,16);assert.equal(second.update.changed_resources,16);assert.equal(second.verification.readback_resource_count,16);
 assert.equal(next.archive.managed_bundles.length,2);assert.equal(sha(oldBundle),oldHash);
 assert.ok(next.archive.bundle_bytes<m.archive.bundle_bytes/5);
 const after=await installed(f.index,[targets.camera[0],...untouched]);
 assert.match(Buffer.from(after[0].bytes_hex,'hex').toString('utf16le'),/5000\.0, 5000\.0, 1\.2\)/);
 for(let i=0;i<before.length;i++){assert.equal(after[i+1].sha256,before[i].sha256);assert.deepEqual(after[i+1].record,before[i].record);}
 const third=await e.switch({...f.profile,zoom:2});assert.equal(third.update.changed_resources,16);
 assert.match(Buffer.from((await installed(f.index,[targets.camera[0]]))[0].bytes_hex,'hex').toString('utf16le'),/5000\.0, 5000\.0, 2\.0\)/);
 await e.restore(third.id);assert.deepEqual(fs.readFileSync(f.index),f.original);
 assert.deepEqual(fs.readdirSync(f.dir).sort(),['_.index.bin','data.bundle.bin']);
 await e.apply(third.id);await e.restore(third.id);assert.deepEqual(fs.readFileSync(f.index),f.original);
});

test('shared shaders and environment toggles rebuild from originals without undoing other features',async t=>{
 const f=fixture(t),e=clean();await e.switch(f.profile);
 const tinted={...f.profile,options:{map:{wall_brightness:1.4,reveal:0.5}}};
 const tint=await e.switch(tinted);assert.deepEqual(tint.update.changed_features,['minimap','minimap-blue-fog']);assert.equal(tint.update.changed_resources,2);
 const shader=Buffer.from((await installed(f.index,[targets['minimap-blue-fog'][0]]))[0].bytes_hex,'hex').toString();
 assert.ok(shader.includes('step(0.5001f, visibility)'));assert.ok(shader.includes('1.4f, walkable_to_edge_ratio'));assert.equal(shader.split('EXILE_LENS_BLUE_FOG').length,2);
 const noWeather={...tinted,enabled:tinted.enabled.filter(f=>f!=='weather')};
 const changed=await e.switch(noWeather);assert.equal(changed.update.changed_resources,40);assert.deepEqual(changed.update.changed_features,['weather']);
 const env=Buffer.from((await installed(f.index,['metadata/environmentsettings/zone0.env']))[0].bytes_hex,'hex').toString('utf16le').replace(/^\uFEFF/,'');
 assert.equal(JSON.parse(env).rain.rain_intensity,5);assert.equal(JSON.parse(env).fog,undefined);
 const noAtmosphere={...noWeather,enabled:noWeather.enabled.filter(f=>f!=='atmosphere')};
 const restored=await e.switch(noAtmosphere);assert.equal(restored.update.changed_resources,40);
 assert.deepEqual(Buffer.from((await installed(f.index,['metadata/environmentsettings/zone0.env']))[0].bytes_hex,'hex'),environment);
 const weatherAgain=await e.switch({...noAtmosphere,enabled:[...noAtmosphere.enabled,'weather']});assert.equal(weatherAgain.update.changed_resources,40);
 await e.restore(weatherAgain.id);assert.deepEqual(fs.readFileSync(f.index),f.original);
});

test('changing inactive options is a metadata-only update',async t=>{
 const f=fixture(t),e=clean(),p={...f.profile,enabled:['camera']},first=await e.switch(p),before=sha(f.index);
 const next=await e.switch({...p,options:{map:{icon_scale:1.8}}});assert.equal(next.status,'unchanged');assert.equal(next.id,first.id);assert.equal(sha(f.index),before);
 await e.restore(first.id);
});

test('Apply selections reuses a matching prepared stage, but never stale selections',async t=>{
 const f=fixture(t),e=clean(),prepared=await e.stage(f.profile);
 const applied=await e.switch(f.profile);assert.equal(applied.id,prepared.id);
 await e.restore(applied.id);
 const different=await e.switch({...f.profile,zoom:1.2});assert.notEqual(different.id,prepared.id);
 await e.restore(different.id);assert.deepEqual(fs.readFileSync(f.index),f.original);
});

test('a full rebuild failure restores the previous multi-bundle profile',async t=>{
 const f=fixture(t),e=clean();await e.switch(f.profile);
 const second=await e.switch({...f.profile,zoom:1.2}),before=sha(f.index);
 // A transform revision change requires a full rebuild instead of a delta.
 const file=path.join(stages,second.id,'manifest.json'),m=manifest(second.id);
 fs.writeFileSync(file,JSON.stringify({...m,transform_revision:0}));
 await assert.rejects(e.switch({...f.profile,enabled:['camera','checkpoint-icons']}),/previous_profile_restored/);
 assert.equal(sha(f.index),before);assert.equal((await e.status(f.index)).stages.find(s=>s.id===second.id).integrity,'patched');
 await e.restore(second.id);assert.deepEqual(fs.readFileSync(f.index),f.original);
});

test('disabling all selections restores the original after selective updates',async t=>{
 const f=fixture(t),e=clean();await e.switch(f.profile);await e.switch({...f.profile,zoom:1.2});
 const result=await e.switch({...f.profile,enabled:[]});assert.equal(result.status,'restored');
 assert.deepEqual(fs.readFileSync(f.index),f.original);assert.deepEqual(fs.readdirSync(f.dir).sort(),['_.index.bin','data.bundle.bin']);
});

test('bundle accumulation compacts through the full rebuild path at 16 bundles',async t=>{
 const f=fixture(t),e=clean(),p={...f.profile,enabled:['camera']};let last;
 for(let i=0;i<17;i++)last=await e.switch({...p,zoom:i%2?1.2:2});
 const m=manifest(last.id);assert.equal(m.parent_id,undefined);assert.equal(m.archive.managed_bundles,undefined);
 assert.equal(fs.readdirSync(f.dir).filter(n=>n.startsWith('exilelens_')).length,1);
 await e.restore(last.id);assert.deepEqual(fs.readFileSync(f.index),f.original);
});

test('an externally damaged retained bundle is not reported as a healthy previous profile',async t=>{
 const f=fixture(t),e=clean(),first=await e.switch(f.profile),m=manifest(first.id),file=path.join(f.dir,m.archive.bundle_filename),bytes=fs.readFileSync(file),before=sha(f.index);
 fs.appendFileSync(file,'external change');
 await assert.rejects(e.switch({...f.profile,zoom:1.2}),/recovery_required/);assert.equal(sha(f.index),before);
 fs.writeFileSync(file,bytes);await e.restore(first.id);
});

test('corrupt cached originals refuse a selective update before any game file changes',async t=>{
 const f=fixture(t),e=clean(),first=await e.switch(f.profile),m=manifest(first.id),before=sha(f.index);
 const asset=m.assets.find(a=>a.path===targets.camera[0]);fs.appendFileSync(asset.original_file,'corrupt');
 await assert.rejects(e.switch({...f.profile,zoom:1.2}),/Fingerprint mismatch.*previous_profile_retained/);
 assert.equal(sha(f.index),before);await e.restore(first.id);assert.deepEqual(fs.readFileSync(f.index),f.original);
});

test('interrupted selective updates retain the previous profile and its full restore backup',async t=>{
 for(const point of ['prepared','payload_written','index_swapped']){
  const f=fixture(t),e=clean(),first=await e.switch(f.profile),before=sha(f.index);
  const interrupted=createPatchEngine({guard:async()=>{},checkpoint:async at=>{if(at===point)throw Error('Simulated update interruption');}});
  await assert.rejects(interrupted.switch({...f.profile,zoom:1.2}),/previous_profile_retained/);
  assert.equal(sha(f.index),before);assert.equal((await e.status(f.index)).stages.find(s=>s.id===first.id).transaction.state,'applied');
  await e.restore(first.id);assert.deepEqual(fs.readFileSync(f.index),f.original);
 }
});

test('Restore recovers a crashed selective update before or after the atomic index swap',async t=>{
 for(const point of ['prepared','payload_written','index_swapped']){
  const f=fixture(t),e=clean();await e.switch(f.profile);let crashed=false;
  const interrupted=createPatchEngine({guard:async()=>{if(crashed)throw Error('Simulated unavailable process');},checkpoint:async at=>{if(at===point){crashed=true;throw Error('Simulated crash');}}});
  await assert.rejects(interrupted.switch({...f.profile,zoom:1.2}),/recovery_required/);
  const pending=(await e.status(f.index)).stages.find(s=>['prepared','payload_written'].includes(s.transaction?.state));
  assert.ok(pending);assert.equal(pending.can_restore,true);
  await e.restore(pending.id);assert.deepEqual(fs.readFileSync(f.index),f.original);
  assert.deepEqual(fs.readdirSync(f.dir).sort(),['_.index.bin','data.bundle.bin']);
 }
});
