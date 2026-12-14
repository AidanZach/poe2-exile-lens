import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {ROOT,readJson} from './core.mjs';
import {stageZoom} from './asset-tool.mjs';

export const archiveTargets=readJson(path.join(ROOT,'data/archive-targets.json'));
const hash=b=>createHash('sha256').update(b).digest('hex');
export function readArchive(indexPath,options={},signal) {
  if(typeof indexPath!=='string'||!indexPath.trim()||indexPath.length>4096)throw Error('Choose the installed Bundles2 index .bin');
  return archiveCommand('archive',{...options,index_path:indexPath},signal).catch(error=>{
    if(/^_\.index\.(high|low)\.bin$/i.test(path.basename(indexPath)))throw Error('This quality-index layout is unsupported. Select the main Bundles2/_.index.bin. Details: '+error.message);
    throw error;
  });
}
export function archiveCommand(command,request,signal) {
  if(!['archive','archive-build'].includes(command))throw Error('Unknown archive command');
  const portable=path.join(ROOT,'bin','exile-lens-core'+(process.platform==='win32'?'.exe':''));
  const binaries=['release','debug'].map(mode=>path.join(ROOT,'target',mode,'exile-lens-core'+(process.platform==='win32'?'.exe':''))).filter(file=>fs.existsSync(file));
  const sourceTimes=fs.existsSync(path.join(ROOT,'src'))?[path.join(ROOT,'Cargo.toml'),path.join(ROOT,'Cargo.lock'),...fs.readdirSync(path.join(ROOT,'src'),{recursive:true}).filter(f=>f.endsWith('.rs')).map(f=>path.join(ROOT,'src',f))].map(f=>fs.statSync(f).mtimeMs):[];
  const release=binaries.find(f=>f.includes(path.sep+'release'+path.sep));
  const binary=fs.existsSync(portable)?portable:release&&fs.statSync(release).mtimeMs>=Math.max(...sourceTimes)?release:binaries.sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs)[0];
  if(!binary)throw Error('Build the archive core first');
  return new Promise((resolve,reject)=>{
    const child=spawn(binary,[command],{windowsHide:true,stdio:['pipe','pipe','pipe'],signal,timeout:1800000});
    let bytes=0,stderr='',overflow=false;const chunks=[];
    child.stdout.on('data',chunk=>{bytes+=chunk.length;if(bytes>96*1024*1024){overflow=true;child.kill();}else chunks.push(chunk);});
    child.stderr.on('data',chunk=>{if(stderr.length<65536)stderr+=chunk.toString();});
    child.stdin.on('error',()=>{});
    child.on('error',reject);
    child.on('close',(code,termination)=>{
      if(overflow)return reject(Error('Archive result exceeded 96 MiB output budget'));
      if(code!==0){let message=stderr.trim();try{message=JSON.parse(message).error;}catch{}return reject(Error(message||('Archive reader stopped ('+(termination??code)+'); analysis did not complete')));}
      try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch(error){reject(Error('Invalid reader response: '+error.message));}
    });
    child.stdin.end(JSON.stringify(request));
  });
}
export function analysisRoot(indexPath) {
  const sourceRoot=path.dirname(fs.realpathSync(indexPath));
  const state=path.join(ROOT,'state');
  const parent=fs.existsSync(state)?fs.realpathSync(state):path.join(fs.realpathSync(ROOT),'state');
  const roots=['analysis','staging'].map(name=>{const p=path.join(parent,name);return fs.existsSync(p)?fs.realpathSync(p):p;});
  for(const root of roots){
    const relative=path.relative(sourceRoot,root);
    if(relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative)))throw Error('Analysis/staging output must be outside the selected archive directory');
  }
  const real=roots[0];fs.mkdirSync(real,{recursive:true});
  return fs.mkdtempSync(path.join(real,'read-'));
}
export async function analyzeArchive(indexPath,{zoom,extractPaths,queries,expectedIndexSha256}={},signal) {
  if(zoom!==undefined&&(!Number.isFinite(zoom)||zoom<1||zoom>2.4||Math.abs(zoom*10-Math.round(zoom*10))>1e-8))throw Error('Zoom must be 1.0–2.4 in 0.1 steps');
  const result=await readArchive(indexPath,{
    queries:queries??archiveTargets.candidate_queries,
    extract_paths:extractPaths??archiveTargets.exact_assets.map(a=>a.path),
    limit:100,...(expectedIndexSha256?{expected_index_sha256:expectedIndexSha256}:{})
  },signal);
  const dir=analysisRoot(indexPath);
  const report={...result,analysis_id:randomUUID(),created_at:new Date().toISOString(),directory:dir,
    priority:archiveTargets.priority,requested_style:archiveTargets.requested_style,candidate_policy:archiveTargets.candidate_policy,
    camera_stage:null,visual_transforms:'use_patch_stage',writer:'staged_custom_bundle',restore:'journaled_byte_exact_index_restore'};
  report.extracted=[];
  try{
    for(const [i,asset] of result.extracted.entries()){
      const {bytes_hex,...entry}=asset;
      if(asset.status!=='extracted'){report.extracted.push(entry);continue;}
      if(typeof bytes_hex!=='string'||bytes_hex.length%2||!/^[a-f0-9]*$/.test(bytes_hex))throw Error('Invalid extracted byte encoding');
      const bytes=Buffer.from(bytes_hex,'hex');
      if(bytes.length!==asset.record.length||hash(bytes)!==asset.sha256)throw Error('Extracted resource hash/length mismatch');
      const destination=path.join(dir,'resources',String(i).padStart(3,'0'));fs.mkdirSync(destination,{recursive:true});
      const file=path.join(destination,path.posix.basename(asset.record.path));
      fs.writeFileSync(file,bytes,{flag:'wx'});entry.local_file=file;
      report.extracted.push(entry);
      if(zoom!==undefined&&asset.record.path.toLowerCase()==='metadata/characters/character.ot'){
        try{
          report.camera_stage={status:'staged',...stageZoom(file,zoom),index_path:report.index_path,index_sha256:report.index_sha256,source_record:asset.record};
          fs.writeFileSync(path.join(report.camera_stage.stage,'manifest.json'),JSON.stringify(report.camera_stage,null,2)+'\n');
        }
        catch(error){report.camera_stage={status:'unsupported_resource',reason:error.message};}
      }
    }
    if(zoom!==undefined&&!report.camera_stage)report.camera_stage={status:'not_found',reason:'Character camera asset was not resolved.'};
    try{const {analyzeCampaign}=await import('./campaign-evidence.mjs');const audit=await analyzeCampaign(indexPath,signal);report.campaign_audit={status:'inspected',zones:audit.zones.length,permanents:audit.permanents,completion:audit.completion};}catch(error){report.campaign_audit={status:'schema_requires_review',reason:error.message};}
    const reportPath=path.join(dir,'manifest.json');report.manifest=reportPath;
    fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
    return report;
  }catch(error){
    fs.writeFileSync(path.join(dir,'FAILED.txt'),String(error.message),{flag:'wx'});throw error;
  }
}
export function createArchiveJobs() {
  let job={status:'idle'},controller=null,pending=null,closed=false;
  return {
    status:()=>structuredClone(job),
    start(input){
      if(closed)throw Error('Service is closing');
      if(job.status==='running')throw Error('An archive analysis is already running');
      if(typeof input?.index_path!=='string'||!input.index_path.trim())throw Error('Select an index first');
      const id=randomUUID();controller=new AbortController();job={id,status:'running',started_at:new Date().toISOString()};
      pending=analyzeArchive(input.index_path,{zoom:input.zoom},controller.signal).then(result=>{
        job={id,status:'complete',finished_at:new Date().toISOString(),result};
      },error=>{job={id,status:'failed',finished_at:new Date().toISOString(),error:error.message};});
      return structuredClone(job);
    },
    async close(){closed=true;controller?.abort();await pending;}
  };
}
