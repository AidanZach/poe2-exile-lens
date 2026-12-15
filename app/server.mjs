import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {ROOT,readJson,core} from './core.mjs';
import {campaign} from './store.mjs';
import {watchLog} from './log-source.mjs';
import {host,inspectConfig,benchmarkCsv} from './inspect.mjs';
import {patchState,savePatchProfile,patchPlan,patchPresets,savePatchPreset} from './patches.mjs';
import {createArchiveJobs} from './archive-tool.mjs';
import {createPatchEngine,createPatchJobs} from './patch-engine.mjs';
import {createCaptureJobs} from './capture.mjs';
import {campaignWithEvidence} from './campaign-evidence.mjs';
import {installedBuild} from './game-build.mjs';

export async function serve(store,{port=4782,watch=true,onShutdown=()=>{},patchEngine=createPatchEngine()}={}) {
  const version=readJson(path.join(ROOT,'package.json')).version;
  const archiveJobs=createArchiveJobs();
  const patchJobs=createPatchJobs(patchEngine,{load:()=>store.setting('last_patch_job',null),save:job=>store.set('last_patch_job',job)});
  const captureJobs=createCaptureJobs({context:async()=>{
    const profile=store.setting('patch_profile'),stages=profile?.index_path?(await patchEngine.status(profile.index_path)).stages:[];
    const active=stages.find(s=>s.transaction&&!['restored','cancelled','superseded_by_update','superseded_by_switch'].includes(s.transaction.state));
    const config=inspectConfig(),status=store.status();
    return {stage_id:active?.id??null,patch_profile:active?.profile??null,archive_integrity:active?.integrity??'no_active_patch',game_build:active?.current_build??null,renderer:config.renderer_comparison?.current??null,graphics_settings:config.settings,zone:status.current_zone_event?.zone??null,zone_source:'local_log'};
  }});
  const token=randomBytes(32).toString('hex');
  const staticFiles=new Map([['/',['index.html','text/html']],['/app.js',['app.js','text/javascript']],['/style.css',['style.css','text/css']]]);
  for(const [url,file,type] of [['/companion/','companion/index.html','text/html'],['/companion/app.js','companion/app.js','text/javascript'],['/companion/style.css','companion/style.css','text/css']])staticFiles.set(url,[file,type]);
  let address,closing=false,closePromise;
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const send=(status,value,type='application/json')=>{const payload=type==='application/json'?JSON.stringify(value):value;res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Content-Length':Buffer.byteLength(payload)});res.end(payload);};
    try {
      if(req.headers.host!==`127.0.0.1:${address}`)return send(403,{error:'Invalid host'});
      if(req.headers.origin&&req.headers.origin!==`http://127.0.0.1:${address}`)return send(403,{error:'Cross-origin requests are blocked'});
      if(req.headers['sec-fetch-site']&& !['same-origin','none'].includes(req.headers['sec-fetch-site']))return send(403,{error:'Cross-site requests are blocked'});
      const url=new URL(req.url,`http://127.0.0.1:${address}`);
      if(req.method==='GET') {
        if(staticFiles.has(url.pathname)) {const [file,type]=staticFiles.get(url.pathname);return send(200,fs.readFileSync(path.join(ROOT,'web',file),'utf8'),type);}
        if(url.pathname==='/api/session')return send(200,{token});
        if(url.pathname==='/api/status')return send(200,store.status());
        if(url.pathname==='/api/campaign')return send(200,campaignWithEvidence(campaign));
        if(url.pathname==='/api/host')return send(200,host());
        if(url.pathname==='/api/config')return send(200,inspectConfig());
        if(url.pathname==='/api/patches')return send(200,patchState(store));
        if(url.pathname==='/api/patch-presets')return send(200,patchPresets(store));
        if(url.pathname==='/api/capture')return send(200,captureJobs.status());
        if(url.pathname==='/api/asset-analysis')return send(200,archiveJobs.status());
        if(url.pathname==='/api/patch-job')return send(200,patchJobs.status());
        if(url.pathname==='/api/patch-stages'){const selected_index=store.setting('patch_profile')?.index_path??null;return send(200,{...await patchEngine.status(),selected_index,current_build:installedBuild(selected_index)});}
        if(url.pathname==='/api/research') {const index=readJson(path.join(ROOT,'REPOSITORY_INDEX.json'),{repositories:[]});return send(200,{repositories:index.repositories.map(({repository,url,commit,license,fork,parent,source_file_count,status})=>({repository,url,commit,license,fork,parent,source_file_count,status}))});}
        if(url.pathname==='/api/health')return send(200,{name:'exile-lens',version:version,root:ROOT,game_file_writes:'explicit_staged_apply_and_restore_only'});
        return send(404,{error:'Not found'});
      }
      if(req.method!=='POST')return send(405,{error:'Method not allowed'});
      const supplied=Buffer.from(req.headers['x-exile-token']??'');const expected=Buffer.from(token);
      if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return send(403,{error:'Invalid session token'});
      if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{error:'Use application/json'});
      let size=0;const chunks=[];
      for await(const chunk of req) {size+=chunk.length;if(size>2*1024*1024)return send(413,{error:'Request exceeds 2 MiB'});chunks.push(chunk);}
      const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(closing)return send(503,{error:'Service is shutting down; active work is finishing.'});
      if(url.pathname==='/api/shutdown'){
        closing=true;
        send(202,{status:'shutting_down',message:'Waiting for active operations before exiting.'});
        setImmediate(()=>close().then(onShutdown).catch(error=>console.error('Shutdown failed:',error.message)));
        return;
      }
      if(url.pathname==='/api/asset-analysis')return send(202,archiveJobs.start(body));
      if(url.pathname==='/api/patch-stage')return send(202,patchJobs.start('stage',body));
      if(url.pathname==='/api/patch-verify')return send(202,patchJobs.start('verify',body));
      if(url.pathname==='/api/patch-recheck')return send(202,patchJobs.start('recheck',body));
      if(url.pathname==='/api/patch-switch')return send(202,patchJobs.start('switch',body));
      if(url.pathname==='/api/patch-presets')return send(200,savePatchPreset(store,body));
      if(url.pathname==='/api/capture')return send(202,captureJobs.start(body));
      if(url.pathname==='/api/patch-apply')return send(202,patchJobs.start('apply',body));
      if(url.pathname==='/api/patch-restore')return send(202,patchJobs.start('restore',body));
      if(url.pathname==='/api/task')return send(200,store.task(body.id,body.done));
      if(url.pathname==='/api/profile')return send(200,store.selectProfile(body.name,body.character));
      if(url.pathname==='/api/run')return send(200,store.run(body));
      if(url.pathname==='/api/encounter')return send(200,store.encounter(body));
      if(url.pathname==='/api/item')return send(200,core('item',body));
      if(url.pathname==='/api/vendor-regex')return send(200,core('vendor-regex',body));
      if(url.pathname==='/api/benchmark')return send(200,typeof body.csv==='string'?benchmarkCsv(body.csv):core('benchmark',body));
      if(url.pathname==='/api/layout')return send(200,core('layout',body));
      if(url.pathname==='/api/patch-profile')return send(200,savePatchProfile(store,body));
      if(url.pathname==='/api/patch-plan')return send(200,patchPlan(store,body));
      return send(404,{error:'Not found'});
    } catch(error) {if(!res.headersSent)send(400,{error:error.message});else res.end();}
  });
  server.requestTimeout=10000;server.headersTimeout=10000;server.timeout=10000;
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  address=server.address().port;
  const tick=()=>watchLog(store);
  if(watch)tick();
  const timer=watch?setInterval(tick,2000):null;
  const close=()=>closePromise??=(async()=>{closing=true;if(timer)clearInterval(timer);await Promise.all([archiveJobs.close(),patchJobs.close(),captureJobs.close()]);await new Promise(resolve=>server.close(resolve));})();
  return {server,port:address,url:`http://127.0.0.1:${address}`,close};
}
