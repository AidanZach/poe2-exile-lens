import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {ROOT} from '../app/core.mjs';
import {readArchive,analyzeArchive,createArchiveJobs} from '../app/archive-tool.mjs';
import {makeArchive,resources,camera,pack} from './archive-fixture.mjs';
import {openStore} from '../app/store.mjs';
import {serve} from '../app/server.mjs';
const base=path.join(ROOT,'state','tests');fs.mkdirSync(base,{recursive:true});
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function cleanup(dir,root){const resolved=path.resolve(dir);assert.ok(resolved.startsWith(path.resolve(root)+path.sep));fs.rmSync(resolved,{recursive:true,force:true});}
function fixture(t,options){
 const dir=fs.mkdtempSync(path.join(base,'archive-'));const dispose=[];
 t.after(async()=>{for(const fn of dispose)await fn();cleanup(dir,base);});return {dir,dispose,...makeArchive(dir,options)};
}
function removeReport(t,r){t.after(()=>cleanup(r.directory,path.join(ROOT,'state','analysis')));if(r.camera_stage?.stage)t.after(()=>cleanup(r.camera_stage.stage,path.join(ROOT,'state','staging')));}
test('both index hash modes resolve paths, counts and pagination without changing inputs',async t=>{
 for(const mode of ['fnv','murmur']){
  const f=fixture(t,{mode});const before=[sha(f.index),sha(f.bundle)];
  const r=await readArchive(f.index,{queries:['minimap'],limit:1});
  assert.equal(r.file_count,5);assert.equal(r.path_count,5);assert.equal(r.matched_paths,2);assert.equal(r.matches.length,1);assert.equal(r.has_more,true);
  assert.equal(r.paths_without_records,0);assert.equal(r.records_without_paths,0);
  const page=await readArchive(f.index,{queries:['minimap'],limit:1,offset:1});
  assert.notEqual(page.matches[0].path,r.matches[0].path);assert.equal(page.has_more,false);
  assert.deepEqual([sha(f.index),sha(f.bundle)],before);
 }
});
test('analysis extracts exact bytes across chunks and stages camera preview outside game directory',async t=>{
 const f=fixture(t);const before=[sha(f.index),sha(f.bundle)];const r=await analyzeArchive(f.index,{zoom:1.9});removeReport(t,r);
 assert.equal(r.extracted.length,7);assert.equal(r.extracted.filter(a=>a.status==='extracted').length,4);
 assert.equal(r.extracted.filter(a=>a.status==='not_found').length,3); // Icon shaders absent in this older fixture.
 const char=r.extracted.find(a=>a.record.path===resources[0][0]);assert.deepEqual(fs.readFileSync(char.local_file),camera);
 assert.equal(r.camera_stage.status,'staged');assert.equal(r.camera_stage.zoom,1.9);
 assert.match(fs.readFileSync(path.join(r.camera_stage.stage,'character.ot')).toString('utf16le'),/OtherAction\(\); CreateCameraZoomNode\(5000.0, 5000.0, 1.9\)/);
 assert.equal(r.live_apply,false);assert.equal(r.game_files_modified,false);
 assert.ok(r.query_counts.find(q=>q.query==='breach').samples.length);
 assert.ok(!fs.readFileSync(r.manifest,'utf8').includes('bytes_hex'));
 assert.deepEqual([sha(f.index),sha(f.bundle)],before);
});
test('missing assets are reported; stale fingerprint and missing bundles fail explicitly',async t=>{
 const f=fixture(t);const r=await readArchive(f.index,{extract_paths:['metadata/missing.ot']});
 assert.equal(r.extracted[0].status,'not_found');
 await assert.rejects(readArchive(f.index,{expected_index_sha256:'0'.repeat(64)}),/fingerprint changed/);
 fs.renameSync(f.bundle,f.bundle+'.saved');
 await assert.rejects(readArchive(f.index,{extract_paths:[resources[0][0]]}),/bundle unavailable/);
 assert.equal((await readArchive(f.index)).file_count,5);
});
test('malformed archives and path traversal fail without side effects',async t=>{
 const bad=fixture(t,{badRange:true});await assert.rejects(readArchive(bad.index),/range exceeds/);
 const escape=fixture(t,{bundleName:'../outside'});await assert.rejects(readArchive(escape.index),/Unsafe/);
 const f=fixture(t);await assert.rejects(readArchive(f.index,{extract_paths:['../secret']}),/Unsafe/);
 fs.writeFileSync(f.index,pack(f.raw.subarray(0,19)));await assert.rejects(readArchive(f.index),/Truncated|count exceeds/);
});
test('bundle junction escape is refused',async t=>{
 const f=fixture(t,{bundleName:'escape/data'}),outside=fixture(t);
 try{fs.symlinkSync(outside.dir,path.join(f.dir,'escape'),'junction');}catch(e){if(e.code==='EPERM'){t.skip('Host does not permit junction creation');return;}throw e;}
 await assert.rejects(readArchive(f.index,{extract_paths:[resources[0][0]]}),/outside index directory/);
});
test('background API is authenticated, allows only one worker and preserves service responsiveness',async t=>{
 const f=fixture(t);const store=openStore(path.join(f.dir,'db'));
 const server=await serve(store,{port:0,watch:false});f.dispose.push(async()=>{await server.close();store.db.close();});
 const post=token=>fetch(server.url+'/api/asset-analysis',{method:'POST',headers:{'Content-Type':'application/json',...(token?{'X-Exile-Token':token}:{})},body:JSON.stringify({index_path:f.index,zoom:1.8})});
 assert.equal((await post()).status,403);
 const {token}=await (await fetch(server.url+'/api/session')).json();
 assert.equal((await post(token)).status,202);assert.equal((await fetch(server.url+'/api/health')).status,200);
 let job;
 for(let i=0;i<100;i++){job=await (await fetch(server.url+'/api/asset-analysis')).json();if(job.status!=='running')break;await new Promise(resolve=>setTimeout(resolve,50));}
 assert.equal(job.status,'complete',job.error);removeReport(t,job.result);
 const jobs=createArchiveJobs();jobs.start({index_path:f.index});assert.throws(()=>jobs.start({index_path:f.index}),/already running/);await jobs.close();assert.throws(()=>jobs.start({index_path:f.index}),/closing/);
});
