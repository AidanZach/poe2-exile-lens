import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {ROOT} from '../app/core.mjs';
import {makeArchive,camera} from './archive-fixture.mjs';
import {blending} from './minimap-fixture.mjs';
import {createPatchEngine,createPatchJobs} from '../app/patch-engine.mjs';
import {readArchive} from '../app/archive-tool.mjs';
import {inspectIconTable} from '../app/icon-inspect.mjs';
import {revealMinimap,blueFog,atlasFog,decodeResource,targets,revealIconPixels,revealIconVertices} from '../app/patch-transforms.mjs';

const visibility='float4 main() {\n float4 res_color = 0;\n if (revealed) { res_color = float4(1.0f, 0.0f, 0.0f, 1.0f); }\n return res_color;\n}\n';
const iconPixel='float4 RenderTiles(const PS_INPUT input) : PIXEL_RETURN_SEMANTIC { return color; }\nfloat4 RenderIcons(const PS_INPUT input) : PIXEL_RETURN_SEMANTIC { if(input.subgraph_index!=subgraph_index) discard; if(dist>render_circle.z) discard; float4 texcolour = texture; float visibility = lerp(saturate(ReadVisibilitySample(poi_position).x * 2.0), 1.0, ignore_visibility); texcolour.a *= visibility * alpha_override; return OutputSDR(texcolour, sdr_scale); }';
const iconVertex='VS_OUTPUT VShad(const VS_INPUT input) { float2 pos = input.position * input.visibility; VS_OUTPUT output; output.pos = mul( float4( pos, 0.0f, 1.0f ), transform ); output.texture_uv = input.texture_uv; return output; }';
const graph='// metadata\n{"nodes":[{"text":"[ignore]","values":[1,2]}], "links":[1], "keep":42}';
const extra=['metadata/terrain/checkpoint.ot',Buffer.from('Original fixture marker, not a real icon rule.')];
const entries=[[targets.camera[0],camera],[targets.minimap[0],Buffer.from(visibility)],[targets['minimap-blue-fog'][0],Buffer.from(blending)],[targets['atlas-fog'][0],Buffer.from(graph,'utf16le')],...targets['map-icons'].map((name,i)=>[name,Buffer.from(i===0?iconPixel:iconVertex)]),extra];
const base=path.join(ROOT,'state','tests');fs.mkdirSync(base,{recursive:true});
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const engine=()=>createPatchEngine({guard:async()=>{}});
function remove(dir,parent){const real=fs.realpathSync(dir),root=fs.realpathSync(parent);assert.ok(real.startsWith(root+path.sep));fs.rmSync(real,{recursive:true,force:true});}
function fixture(t,mode='fnv'){const dir=fs.mkdtempSync(path.join(base,'patch-')),ids=[];t.after(()=>{for(const id of ids)remove(path.join(ROOT,'state','patches',id),path.join(ROOT,'state','patches'));remove(dir,base);});return {...makeArchive(dir,{entries,mode}),dir,ids};}
async function stage(f,e,enabled=['camera','minimap','minimap-blue-fog','map-icons','atlas-fog']){const r=await e.stage({index_path:f.index,zoom:1.8,enabled});f.ids.push(r.id);return r;}

test('shader transforms reject drift, ignore comments and preserve explored colors/alpha',()=>{
 const reveal=revealMinimap(visibility);assert.match(reveal,/res_color\.r = max\(res_color\.r, 0.18f\)/);assert.ok(reveal.indexOf('max(')>reveal.indexOf('1.0f); }'));
 assert.throws(()=>revealMinimap('// '+visibility.replaceAll('\n',' ')),/exactly one/);
 assert.throws(()=>revealMinimap(visibility+visibility),/exactly one/);
 assert.throws(()=>revealMinimap(reveal),/already/);
 const blue=blueFog(blending);assert.ok(blue.includes('step(0.3601f, visibility)'));assert.ok(blue.includes('walkability_map_color.rgb'));assert.ok(blue.includes('float4(0.5f, 0.5f, 1.0f, 0.5f)'));
 assert.ok(!blue.includes('pow(saturate(unexplored_edge), 25.0f)'));assert.ok(blue.includes('geometry_sample.a *= color_key_fade;'));
 assert.ok(blue.includes('walkability_map_color.a *= lerp(1.0f, walkable_to_edge_ratio, exile_lens_unexplored);'));
 assert.ok(blue.includes('geometry_sample.a *= geometry_opacity;'));assert.ok(blue.includes('walkability_map_color.a *= walkability_opacity;'));
 assert.throws(()=>blueFog(blending.replace('25.0f','24.0f')),/frontier/);
 assert.throws(()=>blueFog(blending.replace('geometry_sample.a *= color_key_fade;','')),/transparency key/);
 assert.throws(()=>blueFog(blue),/already patched/);
 assert.throws(()=>blueFog(blending.replace('float visibility','half visibility')),/definition/);
 assert.equal(atlasFog(graph),'// metadata\n{"nodes":[], "links":[], "keep":42}');
 assert.throws(()=>atlasFog('{"nodes":[],"nodes":[],"links":[]}'),/one Atlas/);
 assert.throws(()=>decodeResource(Buffer.from([0xc0,0xff]),'utf8'));
});
test('apply and restore both hash modes, retaining every unaffected record and original bundle',async t=>{
 for(const mode of ['fnv','murmur']){
  const f=fixture(t,mode),e=engine(),original=fs.readFileSync(f.index),bundle=sha(f.bundle),r=await stage(f,e);
  assert.equal(r.status,'ready_for_test',r.blockers.join('; '));assert.equal(r.assets.length,7);assert.equal(r.game_files_modified,false);
  assert.deepEqual(fs.readFileSync(f.index),original);assert.ok(r.icon_candidates.some(x=>x.path===extra[0]));
  const applied=await e.apply(r.id);assert.equal(applied.status,'applied');assert.equal(sha(f.index),r.archive.patched_index_sha256);assert.equal(sha(f.bundle),bundle);
  assert.equal(applied.verification.archive_verified,true);assert.equal(applied.verification.resources.length,7);assert.equal(applied.verification.gameplay_verified,false);
  const decoded=await readArchive(f.index,{extract_paths:entries.map(([name])=>name)});
  for(const asset of decoded.extracted){const patched=r.archive.assets.find(a=>a.path===asset.requested);if(patched)assert.equal(asset.sha256,patched.replacement_sha256);else assert.deepEqual(Buffer.from(asset.bytes_hex,'hex'),extra[1]);}
  await assert.rejects(e.apply(r.id),/active\/interrupted/);
  const restored=await e.restore(r.id);assert.equal(restored.byte_exact_restore,true);assert.deepEqual(fs.readFileSync(f.index),original);assert.equal(sha(f.bundle),bundle);
  assert.equal(fs.existsSync(path.join(f.dir,r.archive.bundle_filename)),false);assert.equal((await e.restore(r.id)).status,'restored');
 }
});

test('readiness notices index updates, refuses staging over an active patch and follows restore',async t=>{
 const f=fixture(t),e=engine(),r=await stage(f,e);
 const status=async()=>(await e.status(f.index)).stages.find(x=>x.id===r.id);
 assert.equal((await status()).can_apply,true);
 const original=fs.readFileSync(f.index);fs.appendFileSync(f.index,'external update');
 assert.equal((await status()).integrity,'changed');assert.equal((await status()).can_apply,false);
 fs.writeFileSync(f.index,original);await e.apply(r.id);
 assert.equal((await status()).integrity,'patched');assert.equal((await status()).can_restore,true);
 await assert.rejects(e.stage({index_path:f.index,enabled:['camera'],zoom:1.9}),/Restore the active patch/);
 await e.restore(r.id);assert.equal((await status()).integrity,'original');assert.equal((await status()).can_restore,false);assert.equal((await status()).can_apply,true);
});
test('unsupported icons block the whole stage instead of silently applying a partial profile',async t=>{
 const f=fixture(t),r=await stage(f,engine(),['camera','checkpoint-icons','breach-icons']);
 assert.equal(r.status,'blocked');assert.equal(r.blockers.length,2);assert.equal(r.archive,undefined);await assert.rejects(engine().apply(r.id),/not ready/);
 const blue=await stage(f,engine(),['minimap-blue-fog']);assert.equal(blue.status,'blocked');assert.match(blue.blockers.join(' '),/requires minimap/);
});
test('game-running guard, changed index and changed staged artifacts cannot write',async t=>{
 const f=fixture(t),e=engine(),r=await stage(f,e),before=fs.readFileSync(f.index);
 await assert.rejects(createPatchEngine({guard:async()=>{throw Error('Game running');}}).apply(r.id),/Game running/);
 fs.appendFileSync(f.index,'update');await assert.rejects(e.apply(r.id),/Fingerprint mismatch/);fs.writeFileSync(f.index,before);
 fs.appendFileSync(path.join(ROOT,'state','patches',r.id,'patched.index.bin'),'tampered');await assert.rejects(e.apply(r.id),/Fingerprint mismatch/);
 assert.deepEqual(fs.readFileSync(f.index),before);assert.equal(fs.existsSync(path.join(f.dir,r.archive.bundle_filename)),false);
});
test('interrupted apply/restore is recovered from actual index hashes, with no delete-first window',async t=>{
 for(const point of ['prepared','payload_written','index_swapped','index_restored']){
  const f=fixture(t),clean=engine(),e=createPatchEngine({guard:async()=>{},checkpoint:async at=>{if(at===point)throw Error('Simulated interruption');}}),r=await stage(f,e),before=fs.readFileSync(f.index);
  if(point==='index_restored'){await clean.apply(r.id);await assert.rejects(e.restore(r.id),/Simulated/);}else await assert.rejects(e.apply(r.id),/Simulated/);
  assert.ok(fs.existsSync(f.index));await clean.restore(r.id);assert.deepEqual(fs.readFileSync(f.index),before);assert.equal(fs.existsSync(path.join(f.dir,r.archive.bundle_filename)),false);
 }
});
test('restore refuses an unrelated updated index or corrupted backup',async t=>{
 const f=fixture(t),e=engine(),r=await stage(f,e);await e.apply(r.id);const applied=fs.readFileSync(f.index);
 fs.appendFileSync(f.index,'new game update');await assert.rejects(e.restore(r.id),/changed outside/);assert.ok(fs.readFileSync(f.index).includes(Buffer.from('new game update')));
 fs.writeFileSync(f.index,applied);fs.appendFileSync(path.join(ROOT,'state','patches',r.id,'restore.index.bin'),'bad backup');await assert.rejects(e.restore(r.id),/Fingerprint mismatch/);assert.deepEqual(fs.readFileSync(f.index),applied);
});
test('background patch jobs reject concurrent mutations and wait for active work on close',async()=>{
 let finish;const e={apply:()=>new Promise(resolve=>{finish=resolve;})},jobs=createPatchJobs(e);
 assert.equal(jobs.start('apply',{id:'test'}).status,'running');await Promise.resolve();assert.throws(()=>jobs.start('apply',{}),/already running/);
 finish({status:'applied'});await jobs.close();assert.equal(jobs.status().status,'complete');assert.throws(()=>jobs.start('restore',{}),/closing/);
});

test('a new installation refuses to patch an index owned by a missing transaction',async t=>{
 const f=fixture(t),e=engine(),r=await stage(f,e);await e.apply(r.id);
 const journal=path.join(ROOT,'state','patches',r.id,'transaction.json'),saved=journal+'.saved',before=sha(f.index);
 fs.renameSync(journal,saved);
 try{
  await assert.rejects(e.stage({...r.profile,zoom:2}),/Restore using the original Exile Lens installation/);
  assert.equal(sha(f.index),before);
  for(const s of (await e.status(f.index)).stages)if(!f.ids.includes(s.id))f.ids.push(s.id);
 }finally{fs.renameSync(saved,journal);}
 await e.restore(r.id);
});

test('status detects a lost bundle and corrupt backup, and unchanged Apply does not restage',async t=>{
 const f=fixture(t),e=engine(),r=await stage(f,e);await e.apply(r.id);
 const status=async()=>(await e.status(f.index)).stages.find(x=>x.id===r.id);
 const before=(await e.status(f.index)).stages.length;
 assert.equal((await e.switch(r.profile)).status,'unchanged');assert.equal((await e.status(f.index)).stages.length,before);
 const payload=path.join(f.dir,r.archive.bundle_filename),bytes=fs.readFileSync(payload);fs.unlinkSync(payload);
 assert.match((await status()).resource_error,/missing or changed/);assert.equal((await status()).can_restore,true);
 fs.writeFileSync(payload,bytes);assert.equal((await status()).resource_error,null);
 fs.appendFileSync(path.join(ROOT,'state','patches',r.id,'restore.index.bin'),'corrupt');
 assert.match((await status()).restore_error,/backup/);assert.equal((await status()).can_restore,false);
 await assert.rejects(e.switch(r.profile),/Fingerprint mismatch/);
});

test('new transform revision rebuilds an otherwise identical applied profile',async t=>{
 const f=fixture(t),e=engine(),r=await stage(f,e);await e.apply(r.id);
 const file=path.join(ROOT,'state','patches',r.id,'manifest.json'),old=JSON.parse(fs.readFileSync(file));delete old.transform_revision;fs.writeFileSync(file,JSON.stringify(old));
 assert.equal((await e.status(f.index)).stages.find(s=>s.id===r.id).transform_outdated,true);
 const next=await e.switch(r.profile);f.ids.push(next.id);assert.equal(next.status,'applied');assert.notEqual(next.id,r.id);
 assert.equal((await e.status(f.index)).stages.find(s=>s.id===next.id).transform_outdated,false);
 await e.restore(next.id);
});

test('outdated prepared patches cannot be applied through the public operation',async t=>{
 const f=fixture(t),e=engine(),r=await stage(f,e),before=fs.readFileSync(f.index);
 const file=path.join(ROOT,'state','patches',r.id,'manifest.json'),old=JSON.parse(fs.readFileSync(file));delete old.transform_revision;fs.writeFileSync(file,JSON.stringify(old));
 assert.equal((await e.status(f.index)).stages.find(s=>s.id===r.id).can_apply,false);
 await assert.rejects(e.apply(r.id),/Prepare these selections again/);
 assert.deepEqual(fs.readFileSync(f.index),before);assert.equal(fs.existsSync(path.join(f.dir,r.archive.bundle_filename)),false);
});

test('icon schema checks exact row width, marker, booleans and string bounds without guessing visibility',()=>{
 const row=Buffer.alloc(42),id=Buffer.from('Checkpoint\0','utf16le'),label=Buffer.from('Checkpoint\0','utf16le');
 row.writeBigUInt64LE(8n,0);row.writeInt32LE(2,8);row.writeInt32LE(2,12);row.writeInt32LE(250,18);row.writeBigUInt64LE(BigInt(8+id.length),26);
 const count=Buffer.alloc(4);count.writeUInt32LE(1);const data=Buffer.concat([count,row,Buffer.alloc(8,0xbb),id,label]);
 const result=inspectIconTable(data);assert.equal(result.visibility_rule,'unresolved');assert.equal(result.selected[0].id,'Checkpoint');assert.equal(result.selected[0].minimap_icon_pointer_max_distance,250);
 const bad=Buffer.from(data);bad[46]=0;assert.throws(()=>inspectIconTable(bad),/schema mismatch/);
 const pointer=Buffer.from(data);pointer.writeBigUInt64LE(0xffffffffffffffffn,4);assert.throws(()=>inspectIconTable(pointer),/pointer/);
 const flag=Buffer.from(data);flag[20]=2;assert.throws(()=>inspectIconTable(flag),/boolean/);
});

test('native icon transforms remove both opacity gates while preserving clipping, UVs and other entry points',()=>{
 const pixel=revealIconPixels(iconPixel);
 assert.equal(pixel,iconPixel.replace('float visibility = lerp(saturate(ReadVisibilitySample(poi_position).x * 2.0), 1.0, ignore_visibility);','float visibility = 1.0;').replace('texcolour.a *= visibility * alpha_override;','texcolour.a *= visibility;'));
 assert.ok(pixel.startsWith(iconPixel.split('\n')[0]));assert.ok(pixel.includes('if(dist>render_circle.z) discard;'));assert.ok(pixel.includes('input.subgraph_index!=subgraph_index'));
 // Only genuine code anchors count, even when strings/comments mimic them.
 const decoys='// texcolour.a *= visibility * alpha_override;\n';
 assert.equal(revealIconPixels(decoys+iconPixel),decoys+pixel);
 assert.throws(()=>revealIconPixels(iconPixel.replace('return OutputSDR','texcolour.a *= visibility * alpha_override; return OutputSDR')),/alpha override/);
 assert.throws(()=>revealIconPixels(iconPixel.replace('texcolour.a *= visibility * alpha_override;','texcolour.a = 0;')),/alpha override/);
 assert.throws(()=>revealIconPixels(iconPixel.replace('alpha_override','unknown_override')),/alpha override/);
 assert.throws(()=>revealIconPixels(pixel),/visibility calculation/);
 assert.throws(()=>revealIconPixels(iconPixel+iconPixel),/entry point/);
 const vertex=revealIconVertices(iconVertex);assert.equal(vertex,iconVertex.replace('input.position * input.visibility','input.position'));
 assert.throws(()=>revealIconVertices('// '+iconVertex),/visibility-scaled vertex/);
 assert.throws(()=>revealIconVertices(iconVertex.replace('input.visibility','input.unknown')),/visibility-scaled vertex/);
});
