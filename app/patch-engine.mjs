import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ROOT} from './core.mjs';
import {readArchive,archiveCommand,analysisRoot} from './archive-tool.mjs';
import {resolveTargets,featuresForPath} from './patch-targets.mjs';
import {changedFeatures} from './patch-diff.mjs';
import {validateProfile} from './patches.mjs';
import {targets,pendingIcons,mapStyle,transformResource,transformRevision} from './patch-transforms.mjs';
import {iconTablePath,iconObjectPaths,inspectIconTable} from './icon-inspect.mjs';
import {installedBuild,buildChanged,assertBuildStable} from './game-build.mjs';

const run=promisify(execFile),base=path.join(ROOT,'state','patches');
const digest=b=>createHash('sha256').update(b).digest('hex');
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const hashPattern=/^[a-f0-9]{64}$/;
const inactiveStates=['restored','cancelled','superseded_by_update','superseded_by_switch'];
function publicReport(r){
  if(!r)return r;const out={...r};
  if(r.assets){out.assets=r.assets.slice(0,60);out.asset_count=r.assets.length;}
  if(r.verification){out.verification={...r.verification,resource_count:r.verification.resources?.length??0,resources:r.verification.resources?.slice(0,60)};}
  if(r.archive)out.archive={...r.archive,assets:undefined,asset_count:r.archive.assets?.length??0,delta_assets:undefined,changed_asset_count:r.archive.delta_assets?.length??0};
  if(r.transaction)out.transaction=publicReport(r.transaction);
  return out;
}
// Hash once per stable file identity. Mutations always bypass this display cache.
const indexFingerprints=new Map();
async function observedIndex(file){
  try{
    const s=await fsp.stat(file,{bigint:true}),key=[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':');
    const prior=indexFingerprints.get(file);if(prior?.key===key)return prior.result;
    const sha256=await hashFile(file),after=await fsp.stat(file,{bigint:true});
    if([after.dev,after.ino,after.size,after.mtimeNs,after.ctimeNs].join(':')!==key)return {error:'Index is changing; wait for Steam to finish.'};
    const result={sha256};if(indexFingerprints.size>=32)indexFingerprints.clear();indexFingerprints.set(file,{key,result});return result;
  }catch(error){return {missing:error.code==='ENOENT',error:error.code==='ENOENT'?'File no longer exists: '+path.basename(file):error.message};}
}
const normalizedPath=p=>process.platform==='win32'?path.resolve(p).replace(/^\\\\\?\\/,'').toLowerCase():path.resolve(p);
const equalPath=(a,b)=>normalizedPath(a)===normalizedPath(b);
const sameProfile=(a,b)=>equalPath(a.index_path,b.index_path)&&a.zoom===b.zoom&&JSON.stringify([...a.enabled].sort())===JSON.stringify([...b.enabled].sort())&&JSON.stringify(a.options)===JSON.stringify(b.options);
const inside=(parent,child)=>{const r=path.relative(parent,child);return r===''||(!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r));};
async function regular(file){const stat=await fsp.lstat(file);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Expected a regular file without links: '+file);return stat;}
async function hashFile(file){const stat=await regular(file);if(stat.size>520*1024*1024)throw Error('Patch file exceeds 520 MiB');const h=createHash('sha256');for await(const chunk of fs.createReadStream(file))h.update(chunk);return h.digest('hex');}
async function verify(file,hash){if(!hashPattern.test(hash)||await hashFile(file)!==hash)throw Error('Fingerprint mismatch: '+path.basename(file));}
async function durable(file,bytes,exclusive=true){const f=await fsp.open(file,exclusive?'wx':'w');try{await f.writeFile(bytes);await f.sync();}finally{await f.close();}}
async function jsonWrite(file,value){const temp=file+'.'+randomUUID()+'.tmp';await durable(temp,JSON.stringify(value,null,2)+'\n');await fsp.rename(temp,file);}
async function jsonRead(file){const s=await regular(file);if(s.size>96*1024*1024)throw Error('Oversized patch manifest');return JSON.parse(await fsp.readFile(file,'utf8'));}
async function publishNew(source,destination,hash){
  const temp=destination+'.'+randomUUID()+'.tmp';
  await fsp.copyFile(source,temp,fs.constants.COPYFILE_EXCL);
  const file=await fsp.open(temp,'r+');try{await file.sync();}finally{await file.close();}
  await verify(temp,hash);
  // Hard-link publication is atomic and refuses an existing destination, including on NTFS.
  // A crash can leave a disposable temp link, but never a partially copied final bundle.
  await fsp.link(temp,destination);await fsp.unlink(temp);
}
async function ensureBase(){
  if(!equalPath(await fsp.realpath(ROOT),ROOT))throw Error('Project root must not resolve through a junction');
  for(const directory of [path.join(ROOT,'state'),base]){
    try{const s=await fsp.lstat(directory);if(!s.isDirectory()||s.isSymbolicLink())throw Error('Patch state must not resolve through a junction');}
    catch(e){if(e.code!=='ENOENT')throw e;await fsp.mkdir(directory);}
    if(!equalPath(await fsp.realpath(directory),directory))throw Error('Patch state must not resolve through a junction');
  }
  return base;
}
async function stageDir(id){if(typeof id!=='string'||!uuid.test(id))throw Error('Invalid stage ID');await ensureBase();const dir=path.join(base,id);if(!equalPath(await fsp.realpath(dir),dir))throw Error('Stage directory resolves through a junction');return dir;}
async function loadStage(id){
  const dir=await stageDir(id),m=await jsonRead(path.join(dir,'manifest.json'));
  try{m.game_build??=(await jsonRead(path.join(dir,'build-evidence.json'))).game_build;}catch(e){if(e.code!=='ENOENT')throw e;}
  if(m.id!==id||m.status!=='ready_for_test'||m.blockers?.length||!m.archive?.round_trip_verified)throw Error('Stage is not ready to apply');
  if(m.archive.bundle_filename!=='exilelens_'+id+'.bundle.bin')throw Error('Invalid owned bundle name');
  const index=await fsp.realpath(m.profile.index_path);
  if(!equalPath(index,m.profile.index_path)||!/^_\.index(?:\.high)?\.bin$/i.test(path.basename(index)))throw Error('Index path changed or is not supported');
  if(inside(path.dirname(index),base)||inside(base,index))throw Error('Game and patch state directories must be separate');
  return {dir,m,index};
}
export async function assertGameClosed(){
  if(process.platform!=='win32')throw Error('Live apply/restore currently requires Windows process checks');
  const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; $p=@(Get-Process | Where-Object { $_.ProcessName -like 'PathOfExile*' }); ConvertTo-Json -Compress -InputObject @($p | Select-Object -ExpandProperty ProcessName)"],{windowsHide:true,timeout:15000,maxBuffer:65536});
  const names=JSON.parse(stdout.replace(/^\uFEFF/,''));
  if(!Array.isArray(names))throw Error('Could not verify the game is closed');
  if(names.length)throw Error('Close POE2 and its launcher before applying/restoring: '+names.join(', '));
}
// Exclusive local-process lock. A stale lock from an exited process is reclaimed;
// journals remain authoritative and recovery always compares actual file hashes.
async function locked(work){
  await ensureBase();const file=path.join(base,'operation.lock');let handle;
  for(let attempt=0;attempt<2;attempt++){
    try{handle=await fsp.open(file,'wx');break;}catch(error){
      if(error.code!=='EEXIST'||attempt)throw Error('Another patch operation holds the lock');
      const lock=await jsonRead(file);if(!Number.isSafeInteger(lock.pid)||lock.pid<1)throw Error('Invalid patch lock; inspect state/patches/operation.lock');
      try{process.kill(lock.pid,0);throw Error('Another patch process is running');}catch(e){if(e.code!=='ESRCH')throw e;}
      await fsp.unlink(file);
    }
  }
  try{await handle.writeFile(JSON.stringify({pid:process.pid,created_at:new Date().toISOString()}));await handle.sync();return await work();}
  finally{await handle.close();await fsp.unlink(file);}
}
async function currentTransactions(index){
  const all=[];
  for(const name of await fsp.readdir(base)){
    if(!uuid.test(name))continue;
    const dir=await stageDir(name),file=path.join(dir,'transaction.json');
    try{const t=await jsonRead(file);if(equalPath(t.index_path,index)&&!inactiveStates.includes(t.state))all.push(t);}catch(e){if(e.code!=='ENOENT')throw e;}
  }
  // A prepared child owns recovery once its journal is durable. Its parent
  // remains available for rollback but must not appear as a second operation.
  const parents=new Set();
  for(const child of all){
    if(!child.parent_id)continue;
    const parent=all.find(t=>t.id===child.parent_id);
    if(parent){
      if(child.original_index_sha256!==parent.original_index_sha256||child.apply_from_index_sha256!==parent.patched_index_sha256)throw Error('Invalid patch update lineage; retain backups for recovery');
      parents.add(parent.id);
    }
  }
  return all.filter(t=>!parents.has(t.id));
}
function managedBundles(m){
  const bundles=m.archive.managed_bundles??[{filename:m.archive.bundle_filename,sha256:m.archive.bundle_sha256,stage_id:m.id}];
  const seen=new Set();
  for(const b of bundles){
    if(!uuid.test(b.stage_id)||b.filename!=='exilelens_'+b.stage_id+'.bundle.bin'||!hashPattern.test(b.sha256)||seen.has(b.filename))throw Error('Invalid managed bundle manifest');
    seen.add(b.filename);
  }
  if(!seen.has(m.archive.bundle_filename))throw Error('Own bundle missing from manifest');
  return bundles;
}
async function cachedAsset(file,hash){
  const parent=path.dirname(file),id=path.basename(parent);
  if(!uuid.test(id)||!equalPath(parent,await stageDir(id))||!/^resource-\d{5}\.(original|replacement)$/.test(path.basename(file)))throw Error('Invalid cached resource path');
  await verify(file,hash);return fsp.readFile(file);
}
async function retireParents(c){
  let parentId=c.m.parent_id;const seen=new Set();
  while(parentId){
    if(seen.has(parentId))throw Error('Cyclic update lineage');seen.add(parentId);
    const parent=await loadStage(parentId);
    if(!equalPath(parent.index,c.index)||parent.m.archive.original_index_sha256!==c.m.archive.original_index_sha256)throw Error('Parent backup mismatch');
    const t=await jsonRead(path.join(parent.dir,'transaction.json'));
    if(!inactiveStates.includes(t.state))await jsonWrite(path.join(parent.dir,'transaction.json'),journal(parent,'superseded_by_switch',{next_id:c.m.id}));
    parentId=parent.m.parent_id;
  }
}
function journal(context,state,extra={}){
  const {m,index}=context;
  return {schema_version:1,id:m.id,index_path:index,state,updated_at:new Date().toISOString(),original_index_sha256:m.archive.original_index_sha256,patched_index_sha256:m.archive.patched_index_sha256,bundle_filename:m.archive.bundle_filename,bundle_sha256:m.archive.bundle_sha256,...(m.parent_id?{parent_id:m.parent_id,apply_from_index_sha256:m.archive.apply_from_index_sha256}:{}),...extra};
}
async function indexSwap(context,source,expected,desired,guard){
  const {m,index}=context,temp=path.join(path.dirname(index),'.exilelens-'+m.id+'.index.tmp');
  // A previous interrupted swap may have left a fully-written temp file.
  try{await verify(temp,desired);await fsp.unlink(temp);}catch(e){if(e.code!=='ENOENT')throw e;}
  await fsp.copyFile(source,temp,fs.constants.COPYFILE_EXCL);
  const f=await fsp.open(temp,'r+');try{await f.sync();}finally{await f.close();}
  await verify(temp,desired);await guard();await verify(index,expected);
  // Same-directory rename replaces only the selected index. There is no delete-first window.
  await fsp.rename(temp,index);await verify(index,desired);
}
export function createPatchEngine({guard=assertGameClosed,checkpoint=async()=>{}}={}){
  const operations={
    async stage(input,signal){
      const profile=validateProfile(input);
      if(!profile.enabled.length)throw Error('Select at least one patch');
      if(!profile.index_path)throw Error('Select Bundles2/_.index.bin after installation');
      if(!/^_\.index\.bin$/i.test(path.basename(profile.index_path)))throw Error('Select the main _.index.bin; quality indices are unsupported');
      profile.index_path=await fsp.realpath(profile.index_path);
      await ensureBase();
      if((await currentTransactions(profile.index_path)).length)throw Error('Restore the active patch before preparing different selections');
      if(inside(path.dirname(profile.index_path),base)||inside(base,profile.index_path))throw Error('Patch staging must be outside the archive directory');
      const id=randomUUID(),dir=path.join(base,id);await fsp.mkdir(dir);
      const report={schema_version:1,transform_revision:transformRevision,id,created_at:new Date().toISOString(),profile,status:'analyzing',blockers:[],assets:[],icon_candidates:[],style:mapStyle,game_files_modified:false,installed_build_verified:false};
      report.game_build=installedBuild(profile.index_path);assertBuildStable(report.game_build,report.game_build);
      try{
        for(const feature of profile.enabled)if(!targets[feature])report.blockers.push(feature+': exact resource fields/transform are not verified; selection cannot be applied');
        if(profile.enabled.includes('minimap-blue-fog')&&!profile.enabled.includes('minimap'))report.blockers.push('Light blue fog requires minimap reveal in the same stage');
        if(profile.enabled.includes('camera-zones')&&!profile.enabled.includes('camera'))report.blockers.push('Zone zoom consistency requires the main Camera distance patch');
        const baseline=await readArchive(profile.index_path,{limit:0},signal);
        if(!Array.isArray(baseline.custom_bundles))throw Error('Reader did not establish the custom-bundle baseline');
        if(baseline.custom_bundles.length)throw Error('This index already references Exile Lens bundles from another or missing transaction. Restore using the original Exile Lens installation and its backup before preparing new patches.');
        const byPath=await resolveTargets(profile,signal);
        const exact=[...new Set([...byPath.keys(),iconTablePath,...iconObjectPaths])];
        const extractDir=analysisRoot(profile.index_path);
        const analysis=await readArchive(profile.index_path,{extract_paths:exact,include_bytes:false,extract_dir:extractDir,queries:['checkpoint','breach','minimapicon'],path_suffixes:['.ot','.otc'],limit:1000},signal);
        report.index_sha256=analysis.index_sha256;
        report.icon_candidates=analysis.matches.filter(r=>/\.(?:ot|otc)$/i.test(r.path)).map(r=>({path:r.path,sha256:null,status:'candidate_name_only'}));
        report.icon_candidate_scan={matched_paths:analysis.matched_paths,has_more:analysis.has_more};
        const iconTable=analysis.extracted.find(a=>a.requested===iconTablePath);
        if(iconTable?.status==='extracted'){
          try{report.icon_table={...inspectIconTable(await fsp.readFile(iconTable.local_file)),sha256:iconTable.sha256};}catch(e){report.icon_table={status:'schema_unrecognized',reason:e.message};}
        }
        report.icon_objects=analysis.extracted.filter(a=>iconObjectPaths.includes(a.requested)).map(a=>({path:a.requested,status:a.status,sha256:a.sha256,record:a.record}));
        const replacements=[];
        const extracted=new Map(analysis.extracted.map(a=>[a.requested,a]));
        report.coverage=Object.fromEntries(profile.enabled.map(f=>[f,{matched:0,changed:0}]));
        for(const [assetPath,features] of byPath){
            for(const feature of features)report.coverage[feature].matched++;
            const asset=extracted.get(assetPath);
            if(asset?.status!=='extracted'){report.blockers.push(features.join('+')+': resource not found: '+assetPath);continue;}
            try{
              const original=await fsp.readFile(asset.local_file);if(digest(original)!==asset.sha256)throw Error('Extracted bytes failed fingerprint verification');
              let bytes=original;const details=[];
              for(const feature of features){const result=transformResource(feature,bytes,profile,assetPath);if(result.details.changed)report.coverage[feature].changed++;bytes=result.bytes;details.push({feature,...result.details});}
              if(bytes.equals(original))continue;
              const stem='resource-'+String(replacements.length).padStart(5,'0');
              // Disposable inputs are rehashed by the writer. The three final archive
              // artifacts, journal and restore backup are flushed before publication.
              const replacementFile=path.join(dir,stem+'.replacement');await fsp.writeFile(replacementFile,bytes,{flag:'wx'});await fsp.writeFile(path.join(dir,stem+'.original'),original,{flag:'wx'});
              const entry={feature:features.join('+'),features,path:assetPath,source_record:asset.record,original_sha256:asset.sha256,replacement_sha256:digest(bytes),original_file:path.join(dir,stem+'.original'),replacement_file:replacementFile,details};
              replacements.push(entry);report.assets.push(entry);
            }catch(e){report.blockers.push(features.join('+')+': '+assetPath+': '+e.message);}
        }
        // Only delete files created by this extraction; never recursively clean a computed path.
        for(const asset of analysis.extracted)if(asset.local_file&&equalPath(path.dirname(asset.local_file),extractDir)&&/^\d{5}\.bin$/.test(path.basename(asset.local_file)))await fsp.unlink(asset.local_file);
        await fsp.rmdir(extractDir);
        if(!replacements.length)report.blockers.push('These selections produce no changes with the current values.');
        for(const [feature,count] of Object.entries(report.coverage))if(!count.matched&&targets[feature])report.blockers.push(feature+': no matching installed resources');
        if(!report.blockers.length){
          report.archive=await archiveCommand('archive-build',{index_path:profile.index_path,stage_dir:dir,expected_index_sha256:analysis.index_sha256,replacements},signal);
          assertBuildStable(report.game_build,installedBuild(profile.index_path));
          report.status='ready_for_test';
        }else report.status='blocked';
        report.manifest=path.join(dir,'manifest.json');await jsonWrite(report.manifest,report);return report;
      }catch(e){report.status='failed';report.blockers.push(e.message);await jsonWrite(path.join(dir,'manifest.json'),report);throw e;}
    },
    async revise(profile,prior){
      const c=await loadStage(prior.id),{m,index}=c;
      assertBuildStable(m.game_build,installedBuild(index));
      await verify(index,m.archive.patched_index_sha256);
      await verify(path.join(c.dir,'restore.index.bin'),m.archive.original_index_sha256);
      for(const b of managedBundles(m))await verify(path.join(path.dirname(index),b.filename),b.sha256);
      const features=changedFeatures(m.profile,profile);
      if(!features.length){
        await jsonWrite(path.join(c.dir,'manifest.json'),{...m,profile});
        return {id:m.id,status:'unchanged',game_files_modified:false};
      }
      for(const f of profile.enabled)if(!targets[f])throw Error('Unsupported patch: '+f);
      if(profile.enabled.includes('minimap-blue-fog')&&!profile.enabled.includes('minimap'))throw Error('Light blue fog requires minimap reveal');
      if(profile.enabled.includes('camera-zones')&&!profile.enabled.includes('camera'))throw Error('Zone zoom consistency requires the main Camera distance patch');
      const receiptFile=path.join(c.dir,'installed-verification.json'),receipt=await jsonRead(receiptFile);
      const inherited=new Map(receipt.resources.map(a=>[a.path,a.sha256]));
      for(const a of m.archive.assets)if(inherited.get(a.path)!==a.replacement_sha256)throw Error('Previous installed verification is incomplete');
      const affected=await resolveTargets({...profile,enabled:features});
      // Retain previously targeted paths if a feature's selection is removed.
      for(const a of m.assets)if(a.features.some(f=>features.includes(f)))affected.set(a.path,a.features);
      const previous=new Map(m.assets.map(a=>[a.path,a]));
      const missing=[...affected.keys()].filter(p=>!previous.has(p));
      let extraction=null,extracted=new Map();
      if(missing.length){
        extraction=analysisRoot(index);
        const r=await readArchive(index,{expected_index_sha256:m.archive.patched_index_sha256,extract_paths:missing,include_bytes:false,extract_dir:extraction,limit:0});
        extracted=new Map(r.extracted.map(a=>[a.requested,a]));
      }
      const id=randomUUID(),dir=path.join(base,id);await fsp.mkdir(dir);
      const report={schema_version:2,id,parent_id:m.id,transform_revision:transformRevision,created_at:new Date().toISOString(),profile,game_build:m.game_build,status:'analyzing',blockers:[],assets:[],coverage:{},game_files_modified:false,installed_build_verified:false};
      report.update={mode:'selective',changed_features:features,recompiled_resources:affected.size,changed_resources:0,reused_resources:0,parent_verification_sha256:await hashFile(receiptFile)};
      try{
        const aggregate=new Map(previous),replacements=[];
        for(const assetPath of affected.keys()){
          const old=previous.get(assetPath),source=extracted.get(assetPath);
          if(!old&&source?.status!=='extracted')throw Error('Resource not found: '+assetPath);
          const original=old?await cachedAsset(old.original_file??old.replacement_file.replace(/\.replacement$/,'.original'),old.original_sha256):await fsp.readFile(source.local_file);
          if(!old&&digest(original)!==source.sha256)throw Error('Extracted resource fingerprint mismatch');
          const current=old?await cachedAsset(old.replacement_file,old.replacement_sha256):original;
          const selected=featuresForPath(profile,assetPath),details=[];let bytes=original;
          for(const f of selected){const r=transformResource(f,bytes,profile,assetPath);bytes=r.bytes;details.push({feature:f,...r.details});}
          if(bytes.equals(current))continue;
          const stem='resource-'+String(replacements.length).padStart(5,'0'),replacement_file=path.join(dir,stem+'.replacement'),original_file=path.join(dir,stem+'.original');
          await fsp.writeFile(replacement_file,bytes,{flag:'wx'});await fsp.writeFile(original_file,original,{flag:'wx'});
          replacements.push({path:assetPath,original_sha256:digest(current),replacement_sha256:digest(bytes),replacement_file});
          if(bytes.equals(original))aggregate.delete(assetPath);
          else aggregate.set(assetPath,{feature:selected.join('+'),features:selected,path:assetPath,source_record:old?.source_record??source.record,original_sha256:digest(original),replacement_sha256:digest(bytes),original_file,replacement_file,details});
        }
        if(!replacements.length){
          report.status='unchanged';await jsonWrite(path.join(dir,'manifest.json'),report);
          await jsonWrite(path.join(c.dir,'manifest.json'),{...m,profile});
          return {id:m.id,status:'unchanged',game_files_modified:false};
        }
        const delta=await archiveCommand('archive-build',{index_path:index,stage_dir:dir,expected_index_sha256:m.archive.patched_index_sha256,replacements});
        await fsp.rename(path.join(dir,'original.index.bin'),path.join(dir,'previous.index.bin'));
        await fsp.copyFile(path.join(c.dir,'restore.index.bin'),path.join(dir,'original.index.bin'),fs.constants.COPYFILE_EXCL);
        await verify(path.join(dir,'original.index.bin'),m.archive.original_index_sha256);
        report.assets=[...aggregate.values()];
        report.update.changed_resources=replacements.length;
        report.update.reused_resources=report.assets.filter(a=>!affected.has(a.path)).length;
        report.archive={...delta,apply_from_index_sha256:delta.original_index_sha256,original_index_sha256:m.archive.original_index_sha256,original_index_bytes:m.archive.original_index_bytes,
          managed_bundles:[...managedBundles(m),{filename:delta.bundle_filename,sha256:delta.bundle_sha256,stage_id:id}],delta_assets:delta.assets,
          assets:report.assets.map(a=>({path:a.path,original_sha256:a.original_sha256,replacement_sha256:a.replacement_sha256}))};
        for(const f of profile.enabled)report.coverage[f]={matched:features.includes(f)?[...affected.keys()].filter(p=>featuresForPath(profile,p).includes(f)).length:m.coverage?.[f]?.matched??0,changed:report.assets.filter(a=>a.details.some(d=>d.feature===f&&d.changed)).length};
        assertBuildStable(report.game_build,installedBuild(index));await verify(index,m.archive.patched_index_sha256);
        report.status='ready_for_test';report.manifest=path.join(dir,'manifest.json');await jsonWrite(report.manifest,report);return report;
      }catch(error){report.status='failed';report.blockers.push(error.message);await jsonWrite(path.join(dir,'manifest.json'),report);throw error;}
      finally{
        if(extraction){for(const a of extracted.values())if(a.local_file&&equalPath(path.dirname(a.local_file),extraction)&&/^\d{5}\.bin$/.test(path.basename(a.local_file)))await fsp.unlink(a.local_file);await fsp.rmdir(extraction);}
      }
    },
    async apply(id){
      const c=await loadStage(id),{dir,m,index}=c;await guard();
      assertBuildStable(m.game_build,installedBuild(index));
      const active=await currentTransactions(index);
      const incremental=active.length===1&&active[0].id===m.parent_id&&active[0].state==='applied';
      if(active.length&&!incremental)throw Error('An active/interrupted transaction exists; restore it before applying another stage: '+active.map(t=>t.id).join(', '));
      const expected=incremental?m.archive.apply_from_index_sha256:m.archive.original_index_sha256;
      await verify(index,expected);
      for(const [file,hash] of [['original.index.bin',m.archive.original_index_sha256],['patched.index.bin',m.archive.patched_index_sha256],[m.archive.bundle_filename,m.archive.bundle_sha256]])await verify(path.join(dir,file),hash);
      const bundles=managedBundles(m);
      for(const b of bundles)await verify(path.join(await stageDir(b.stage_id),b.filename),b.sha256);
      if(incremental){
        const parent=await loadStage(m.parent_id);
        await verify(path.join(parent.dir,'installed-verification.json'),m.update.parent_verification_sha256);
        await verify(path.join(dir,'previous.index.bin'),expected);
        for(const b of managedBundles(parent.m))await verify(path.join(path.dirname(index),b.filename),b.sha256);
      }
      // Check original associated resources immediately before any mutation too.
      const checked=incremental?m.archive.delta_assets:m.archive.assets;
      const fresh=await readArchive(index,{extract_paths:checked.map(a=>a.path),include_bytes:false,expected_index_sha256:expected,limit:0});
      const originalHashes=new Map(fresh.extracted.map(e=>[e.requested,e.sha256]));
      for(const a of checked)if(originalHashes.get(a.path)!==a.original_sha256)throw Error('Original resource changed: '+a.path);
      const backup=path.join(dir,'restore.index.bin');
      try{await verify(backup,m.archive.original_index_sha256);}catch(e){if(e.code!=='ENOENT')throw e;await publishNew(path.join(dir,'original.index.bin'),backup,m.archive.original_index_sha256);}
      const transaction=path.join(dir,'transaction.json');await jsonWrite(transaction,journal(c,'prepared'));
      await checkpoint('prepared');
      await guard();assertBuildStable(m.game_build,installedBuild(index));await verify(index,expected);
      for(const b of bundles){
        const payload=path.join(path.dirname(index),b.filename);
        if(incremental&&b.stage_id!==m.id){await verify(payload,b.sha256);continue;}
        await publishNew(path.join(await stageDir(b.stage_id),b.filename),payload,b.sha256);
      }
      await jsonWrite(transaction,journal(c,'payload_written'));await checkpoint('payload_written');
      await indexSwap(c,path.join(dir,'patched.index.bin'),expected,m.archive.patched_index_sha256,async()=>{await guard();assertBuildStable(m.game_build,installedBuild(index));});
      await checkpoint('index_swapped');
      let verification;
      try{
        const installed=await readArchive(index,{extract_paths:checked.map(a=>a.path),include_bytes:false,expected_index_sha256:m.archive.patched_index_sha256,limit:0});
        const installedHashes=new Map(installed.extracted.map(e=>[e.requested,e.sha256]));
        for(const a of checked)if(installedHashes.get(a.path)!==a.replacement_sha256)throw Error('Installed replacement mismatch: '+a.path);
        verification={verified_at:new Date().toISOString(),index_sha256:installed.index_sha256,resources:m.archive.assets.map(a=>({path:a.path,sha256:a.replacement_sha256})),readback_resource_count:installed.extracted.length,inherited_resource_count:incremental?m.archive.assets.filter(a=>!installedHashes.has(a.path)).length:0,archive_verified:true,gameplay_verified:false};
        await jsonWrite(path.join(dir,'installed-verification.json'),verification);
      }catch(error){
        await jsonWrite(transaction,journal(c,'verification_failed',{error:error.message}));
        throw Error('Installed archive verification failed. Restore this transaction: '+id+'. '+error.message);
      }
      await jsonWrite(transaction,journal(c,'applied',{verification}));
      await retireParents(c);
      return {id,status:'applied',backup,verification,update:m.update??null,game_files_modified:true,installed_build_verified:false};
    },
    async rollbackUpdate(id){
      const c=await loadStage(id),{m,dir,index}=c;await guard();
      const parent=await loadStage(m.parent_id);assertBuildStable(parent.m.game_build,installedBuild(index));
      const before=parent.m.archive.patched_index_sha256,current=await hashFile(index);
      if(![before,m.archive.patched_index_sha256].includes(current))throw Error('Index changed outside this update; automatic rollback refused');
      for(const b of managedBundles(parent.m))await verify(path.join(path.dirname(index),b.filename),b.sha256);
      await verify(path.join(dir,'previous.index.bin'),before);
      const payload=path.join(path.dirname(index),m.archive.bundle_filename);let exists=true;
      try{await verify(payload,m.archive.bundle_sha256);}catch(e){if(e.code!=='ENOENT')throw e;exists=false;}
      if(current!==before)await indexSwap(c,path.join(dir,'previous.index.bin'),current,before,async()=>{await guard();assertBuildStable(parent.m.game_build,installedBuild(index));});
      await guard();await verify(index,before);
      if(exists)await fsp.unlink(payload);
      const temp=path.join(path.dirname(index),'.exilelens-'+id+'.index.tmp');
      try{const hash=await hashFile(temp);if([before,m.archive.patched_index_sha256].includes(hash))await fsp.unlink(temp);}catch(e){if(e.code!=='ENOENT')throw e;}
      await jsonWrite(path.join(dir,'transaction.json'),journal(c,'cancelled',{previous_profile_retained:true}));
      const verification=await jsonRead(path.join(parent.dir,'installed-verification.json'));
      await jsonWrite(path.join(parent.dir,'transaction.json'),journal(parent,'applied',{verification}));
    },
    async revalidateBuild(c,after){
      const {m,dir,index}=c,backup=path.join(dir,'restore.index.bin');
      await verify(index,m.archive.patched_index_sha256);
      await verify(backup,m.archive.original_index_sha256);
      for(const b of managedBundles(m))await verify(path.join(path.dirname(index),b.filename),b.sha256);
      // Include paths restored by a later toggle too: their records may still
      // point at an owned bundle even though they no longer count as modified.
      const baseline=new Map();
      for(const b of managedBundles(m)){
        const stage=await loadStage(b.stage_id);
        if(!equalPath(stage.index,index)||stage.m.archive.original_index_sha256!==m.archive.original_index_sha256)throw Error('Retained bundle belongs to a different baseline');
        for(const a of stage.m.archive.assets){
          if(baseline.has(a.path)&&baseline.get(a.path)!==a.original_sha256)throw Error('Conflicting original resource baseline');
          baseline.set(a.path,a.original_sha256);
        }
      }
      const currentHashes=new Map(m.archive.assets.map(a=>[a.path,a.replacement_sha256]));
      const names=[...baseline.keys()];
      const installed=await readArchive(index,{extract_paths:names,include_bytes:false,expected_index_sha256:m.archive.patched_index_sha256,limit:0});
      const patchedHashes=new Map(installed.extracted.map(a=>[a.requested,a.sha256]));
      for(const name of names)if(patchedHashes.get(name)!==(currentHashes.get(name)??baseline.get(name)))throw Error('Installed replacement changed: '+name);
      // Reading the original index against current game bundles detects an
      // update hidden beneath our replacement records. It never swaps the index.
      const original=await readArchive(backup,{bundle_directory:path.dirname(index),extract_paths:names,include_bytes:false,expected_index_sha256:m.archive.original_index_sha256,limit:0});
      if(!equalPath(original.bundle_directory??'',path.dirname(index)))throw Error('Archive reader lacks original-bundle validation; update the complete app');
      const originalHashes=new Map(original.extracted.map(a=>[a.requested,a.sha256]));
      for(const name of names)if(originalHashes.get(name)!==baseline.get(name))throw Error('Original resource changed under the patch: '+name+'. Restore, then prepare this build again.');
      await guard();assertBuildStable(after,installedBuild(index));await verify(index,m.archive.patched_index_sha256);await verify(backup,m.archive.original_index_sha256);
      for(const b of managedBundles(m))await verify(path.join(path.dirname(index),b.filename),b.sha256);
      const verified_at=new Date().toISOString();
      const verification={verified_at,index_sha256:installed.index_sha256,resources:m.archive.assets.map(a=>({path:a.path,sha256:a.replacement_sha256})),readback_resource_count:names.length,original_resource_count:names.length,archive_verified:true,gameplay_verified:false};
      const revalidation={verified_at,previous_build:m.game_build,current_build:after,resources:names.length,original_resources:names.length,game_files_modified:false};
      await jsonWrite(path.join(dir,'installed-verification.json'),verification);
      const updated={...m,game_build:after,build_revalidations:[...(m.build_revalidations??[]),revalidation]};
      await jsonWrite(path.join(dir,'manifest.json'),updated);
      await jsonWrite(path.join(dir,'build-evidence.json'),{...revalidation,game_build:after});
      await jsonWrite(path.join(dir,'transaction.json'),journal({...c,m:updated},'applied',{verification}));
      return {id:m.id,status:'revalidated',update_recheck:true,game_build:after,resource_count:names.length,original_resource_count:names.length,game_files_modified:false,gameplay_verified:false};
    },
    async restore(id){
      const c=await loadStage(id),{dir,m,index}=c,transaction=path.join(dir,'transaction.json');await guard();
      const restoreBuild=installedBuild(index);assertBuildStable(null,restoreBuild);
      const previous=await jsonRead(transaction);
      if(previous.state==='superseded_by_update')throw Error('This backup belongs to a superseded build. It will not be restored over the current game.');
      const active=await currentTransactions(index);
      if(active.some(t=>t.id!==id))throw Error('Use Restore on the latest active transaction; earlier backups are retained.');
      if(previous.id!==id||!equalPath(previous.index_path,index))throw Error('Transaction identity mismatch');
      const current=await hashFile(index),original=m.archive.original_index_sha256,patched=m.archive.patched_index_sha256;
      if(![original,patched,m.archive.apply_from_index_sha256].filter(Boolean).includes(current))throw Error('Index changed outside this transaction (possibly a game update). Restore refused; backup retained at '+dir);
      const backup=path.join(dir,'restore.index.bin');await verify(backup,original);
      // Refuse cleanup of a custom bundle changed by any other program.
      const payloads=[];
      for(const b of managedBundles(m)){
        const payload=path.join(path.dirname(index),b.filename);
        try{await verify(payload,b.sha256);payloads.push({path:payload,sha256:b.sha256});}catch(e){if(e.code!=='ENOENT')throw e;}
      }
      await jsonWrite(transaction,journal(c,'restoring'));
      if(current!==original)await indexSwap(c,backup,current,original,async()=>{await guard();assertBuildStable(restoreBuild,installedBuild(index));});
      await checkpoint('index_restored');
      await guard();assertBuildStable(restoreBuild,installedBuild(index));await verify(index,original);
      for(const payload of payloads){await verify(payload.path,payload.sha256);await fsp.unlink(payload.path);}
      const temp=path.join(path.dirname(index),'.exilelens-'+id+'.index.tmp'),retained=[];
      try{const hash=await hashFile(temp);if([original,patched,m.archive.apply_from_index_sha256].includes(hash))await fsp.unlink(temp);else retained.push(temp);}catch(e){if(e.code!=='ENOENT')throw e;}
      await retireParents(c);
      await jsonWrite(transaction,journal(c,'restored',{retained_temp_files:retained}));
      return {id,status:'restored',original_index_sha256:original,byte_exact_restore:true,retained_temp_files:retained,game_files_modified:current!==original||payloads.length>0};
    },
    async status(indexPath){
      await ensureBase();const stages=[];
      for(const id of await fsp.readdir(base)){
        if(!uuid.test(id))continue;
        const dir=await stageDir(id);
        try{
          const m=await jsonRead(path.join(dir,'manifest.json'));
          if(indexPath&&!equalPath(m.profile.index_path,indexPath))continue;
          let t=null;try{t=await jsonRead(path.join(dir,'transaction.json'));}catch(e){if(e.code!=='ENOENT')throw e;}
          const current=m.archive?await observedIndex(m.profile.index_path):null;
          const matchesOriginal=current?.sha256===m.archive?.original_index_sha256;
          const matchesPatched=current?.sha256===m.archive?.patched_index_sha256;
          const matchesPrevious=!!m.archive?.apply_from_index_sha256&&current?.sha256===m.archive.apply_from_index_sha256;
          const integrity=!m.archive?'not_prepared':current.error?'unavailable':matchesOriginal?'original':matchesPatched?'patched':'changed';
          let preparedBuild=m.game_build;try{preparedBuild??=(await jsonRead(path.join(dir,'build-evidence.json'))).game_build;}catch(e){if(e.code!=='ENOENT')throw e;}
          const currentBuild=installedBuild(m.profile.index_path),build_changed=buildChanged(preparedBuild,currentBuild);
          const isActive=!!t&&!inactiveStates.includes(t.state);
          let payload=null,backup=null,resource_error=null,restore_error=null;
          if(isActive&&m.archive){
            payload=await observedIndex(path.join(path.dirname(m.profile.index_path),m.archive.bundle_filename));
            backup=await observedIndex(path.join(dir,'restore.index.bin'));
            for(const b of managedBundles(m)){
              const p=await observedIndex(path.join(path.dirname(m.profile.index_path),b.filename));
              if(matchesPatched&&p.sha256!==b.sha256)resource_error='Installed patch bundle is missing or changed. Restore the original before launching POE2.';
              if(!p.missing&&p.sha256!==b.sha256)restore_error='Installed patch bundle changed outside this transaction. Automatic cleanup is refused.';
            }
            if(backup.sha256!==m.archive.original_index_sha256)restore_error='Restore backup is missing or changed. Retain this folder and inspect the transaction before recovery.';
          }
          const can_recheck=isActive&&build_changed&&!currentBuild.update_pending&&(integrity==='changed'||matchesOriginal||(matchesPatched&&t.state==='applied'&&!resource_error&&!restore_error));
          stages.push(publicReport({id,transform_revision:m.transform_revision??null,transform_outdated:m.transform_revision!==transformRevision,status:m.status,created_at:m.created_at,profile:m.profile,update:m.update??null,blockers:m.blockers,assets:m.assets,coverage:m.coverage,game_build:preparedBuild,current_build:currentBuild,build_changed,manifest:path.join(dir,'manifest.json'),transaction:t,integrity,resource_error,restore_error,index_error:current?.error??(integrity==='changed'&&!matchesPrevious?'Index changed after preparation. Restore will not overwrite unrelated changes.':null),can_apply:m.transform_revision===transformRevision&&m.status==='ready_for_test'&&(!t||t.state==='restored')&&matchesOriginal&&!build_changed&&!currentBuild.update_pending,can_restore:isActive&&(matchesOriginal||matchesPatched||matchesPrevious)&&!restore_error&&!currentBuild.update_pending,can_recheck}));
        }catch(e){if(e.code!=='ENOENT')throw e;}
      }
      stages.sort((a,b)=>b.created_at.localeCompare(a.created_at));
      return {stages,installed_build_verified:false,pending:pendingIcons};
    }
  };
  return {
    stage:(...args)=>locked(()=>operations.stage(...args)),
    apply:id=>locked(async()=>{
      const {m}=await loadStage(id);
      if(m.transform_revision!==transformRevision)throw Error('Patch logic has changed. Prepare these selections again before applying.');
      return operations.apply(id);
    }),restore:id=>locked(()=>operations.restore(id)),status:operations.status,
    verify:id=>locked(async()=>{
      await guard();
      const {dir,m,index}=await loadStage(id);const currentBuild=installedBuild(index);assertBuildStable(m.game_build,currentBuild);
      await verify(index,m.archive.patched_index_sha256);for(const b of managedBundles(m))await verify(path.join(path.dirname(index),b.filename),b.sha256);await verify(path.join(dir,'restore.index.bin'),m.archive.original_index_sha256);
      const result=await readArchive(index,{extract_paths:m.archive.assets.map(a=>a.path),include_bytes:false,expected_index_sha256:m.archive.patched_index_sha256,limit:0});
      const hashes=new Map(result.extracted.map(a=>[a.requested,a.sha256]));for(const a of m.archive.assets)if(hashes.get(a.path)!==a.replacement_sha256)throw Error('Installed resource mismatch: '+a.path);
      const report={id,status:'verified',verified_at:new Date().toISOString(),resource_count:m.archive.assets.length,index_sha256:result.index_sha256,game_build:currentBuild,archive_verified:true,gameplay_verified:false,game_files_modified:false};
      await jsonWrite(path.join(dir,'build-evidence.json'),report);return report;
    }),
    recheck:input=>locked(async()=>{
      const profile=validateProfile(input);await guard();profile.index_path=await fsp.realpath(profile.index_path);
      const active=await currentTransactions(profile.index_path);if(active.length>1)throw Error('Recover multiple active transactions before rechecking');
      if(active.length){
        const c=await loadStage(active[0].id),{m,dir,index}=c,current=await hashFile(index);
        let before=m.game_build;try{before??=(await jsonRead(path.join(dir,'build-evidence.json'))).game_build;}catch(e){if(e.code!=='ENOENT')throw e;}
        const after=installedBuild(index);if(!buildChanged(before,after)||after.update_pending)throw Error('A completed Steam build change is not established; unrelated index changes cannot be accepted.');
        if(current===m.archive.patched_index_sha256){
          if(active[0].state!=='applied')throw Error('Recover the interrupted transaction before validating this update');
          return operations.revalidateBuild(c,after);
        }
        const scan=await readArchive(index,{expected_index_sha256:current,limit:0});
        if(!Array.isArray(scan.custom_bundles)||scan.custom_bundles.length)throw Error('The new index still references custom bundles; automatic update recovery is refused.');
        await guard();assertBuildStable(after,installedBuild(index));await verify(index,current);
        await retireParents(c);
        await jsonWrite(path.join(dir,'transaction.json'),journal(c,'superseded_by_update',{new_build:after,new_index_sha256:current,backup_retained:true,custom_bundle_retained:true}));
      }
      const report=await operations.stage(profile);return {...report,update_recheck:true};
    }),
    switch:input=>locked(async()=>{
      const profile=validateProfile(input);await guard();
      const active=await currentTransactions(profile.index_path);
      if(active.length>1)throw Error('Multiple transactions need recovery before switching');
      if(active[0]?.state==='applied'){
        const {dir,m,index}=await loadStage(active[0].id),previous=validateProfile(m.profile);
        if(m.transform_revision===transformRevision&&sameProfile(profile,previous)){
          assertBuildStable(m.game_build,installedBuild(index));
          await verify(index,m.archive.patched_index_sha256);
          for(const b of managedBundles(m))await verify(path.join(path.dirname(index),b.filename),b.sha256);
          await verify(path.join(dir,'restore.index.bin'),m.archive.original_index_sha256);
          return {id:m.id,status:'unchanged',game_files_modified:false};
        }
        if(m.transform_revision===transformRevision&&profile.enabled.length&&managedBundles(m).length<16){
          let next;
          try{
            next=await operations.revise(profile,active[0]);
            if(next.status==='unchanged')return next;
            return await operations.apply(next.id);
          }catch(error){
            let recovery='previous_profile_retained';
            if(next?.id){
              try{await operations.rollbackUpdate(next.id);}catch(e){recovery='recovery_required: '+e.message;}
            }else{
              try{await verify(index,m.archive.patched_index_sha256);for(const b of managedBundles(m))await verify(path.join(path.dirname(index),b.filename),b.sha256);await verify(path.join(dir,'restore.index.bin'),m.archive.original_index_sha256);}
              catch(e){recovery='recovery_required: '+e.message;}
            }
            throw Error(error.message+' · '+recovery);
          }
        }
      }
      const prior=active[0],journalFile=path.join(base,'switch-'+randomUUID()+'.json');
      const progress={profile,prior_id:prior?.id??null,state:'starting',next_id:null};
      await jsonWrite(journalFile,progress);
      try{
        if(prior)await operations.restore(prior.id);
        progress.state='original_restored';await jsonWrite(journalFile,progress);
        if(!profile.enabled.length){progress.state='complete';await jsonWrite(journalFile,progress);return {status:'restored',journal:journalFile};}
        await guard();
        // A friend may already have used Prepare. Reuse only a matching,
        // current-build stage; apply rechecks every archive fingerprint.
        const prepared=(await operations.status(profile.index_path)).stages.find(s=>s.can_apply&&sameProfile(validateProfile(s.profile),profile));
        const stage=prepared??await operations.stage(profile);progress.next_id=stage.id;
        if(stage.status!=='ready_for_test')throw Error(stage.blockers.join('; '));
        progress.state='prepared';await jsonWrite(journalFile,progress);
        const result=await operations.apply(stage.id);progress.state='complete';await jsonWrite(journalFile,progress);return {...result,journal:journalFile};
      }catch(error){
        progress.error=error.message;progress.state='recovery_required';
        try{await guard();if(progress.next_id){const unfinished=await currentTransactions(profile.index_path);if(unfinished.some(t=>t.id===progress.next_id))await operations.restore(progress.next_id);}if(prior)await operations.apply(prior.id);progress.state=prior?'previous_profile_restored':'original_retained';}catch(recovery){progress.recovery_error=recovery.message;}
        await jsonWrite(journalFile,progress);throw Error(error.message+' · '+progress.state+(progress.recovery_error?': '+progress.recovery_error:''));
      }
    })
  };
}
export function createPatchJobs(engine=createPatchEngine(),{load=()=>null,save=()=>{}}={}){
  let job=load()??{status:'idle'},pending=null,closing=false;
  if(job.status==='running')job={...job,status:'failed',error:'The previous service stopped before reporting completion. Check the transaction and Restore status before retrying.'};
  const persist=()=>{try{save(job);}catch(error){console.error('Could not retain patch result:',error.message);}};
  return {
    status:()=>structuredClone(job),
    start(action,input){
      if(closing||job.status==='running')throw Error('A patch operation is already running or service is closing');
      if(!['stage','apply','restore','switch','verify','recheck'].includes(action))throw Error('Unknown patch action');
      const id=randomUUID(),context={id,action,index_path:input.index_path??null,started_at:new Date().toISOString()};job={...context,status:'running'};persist();
      // No abort during mutation: shutdown waits for completion/journal preservation.
      pending=Promise.resolve().then(()=>engine[action](['stage','switch','recheck'].includes(action)?input:input.id)).then(result=>{job={...context,status:'complete',finished_at:new Date().toISOString(),result:publicReport(result)};persist();},error=>{job={...context,status:'failed',finished_at:new Date().toISOString(),error:error.message};persist();});
      return structuredClone(job);
    },
    async close(){closing=true;await pending;}
  };
}
