import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT,core} from './core.mjs';
import {openStore,campaign,matchZone} from './store.mjs';
import {ingest} from './ingest.mjs';
import {host,inspectConfig,assetInventory,benchmarkCsv} from './inspect.mjs';
import {serve} from './server.mjs';
import {inspectIndex,stageZoom} from './asset-tool.mjs';
import {readArchive,analyzeArchive} from './archive-tool.mjs';
import {createPatchEngine} from './patch-engine.mjs';
const [command='help',...args]=process.argv.slice(2);
const flag=(name,fallback=null)=>{const i=args.indexOf(name);return i>=0?args[i+1]:fallback;};
const jsonInput=()=>JSON.parse(fs.readFileSync(0,'utf8'));
const emit=value=>console.log(JSON.stringify(value,null,2));
let store;
try {
  if(command==='help')emit({name:'Exile Lens',commands:{serve:'[--port 4782] [--log PATH]','status':'','host':'[--refresh]','campaign':'[ZONE NAME]','ingest':'PATH [--from-start]','profile':'NAME [--character NAME]','task':'ID --done true|false','config':'[INI PATH]','item':'ITEM_TEXT_FILE','vendor-regex':'TERM ...','benchmark':'CSV_FILE','layout':'JSON on stdin','run':'JSON on stdin: zone,minutes,cost,revenue,currency','encounter':'JSON on stdin: zone,kind,notes','assets':'GAME_DIRECTORY','asset-index':'PATH_TO_.index.bin','asset-read':'INDEX [--query TEXT] [--limit N] [--offset N]','asset-analyze':'INDEX [--zoom 1.8]','asset-extract':'INDEX VIRTUAL_PATH [--index-sha256 HASH]','zoom-stage':'EXTRACTED_character.ot ZOOM_MULTIPLIER','patch-stage':'JSON stdin: index_path, enabled[], zoom','patch-apply':'STAGE_ID (game closed)','patch-restore':'STAGE_ID (game closed)','patch-status':'[INDEX_PATH]'},writes:'Analysis/staging writes only project state. Explicit patch-apply/patch-restore update the selected game index and an owned custom bundle, with journaled backup and fingerprint checks.'});
  else if(command==='host') {if(args.includes('--refresh')){const r=spawnSync('powershell.exe',['-NoProfile','-File',path.join(ROOT,'scripts/discover-host.ps1')],{encoding:'utf8',windowsHide:true});if(r.status!==0)throw new Error(r.stderr||'Discovery failed');}emit(host());}
  else if(command==='campaign')emit(args.length?matchZone(args.join(' ')):campaign);
  else if(command==='config')emit(inspectConfig(args[0]));
  else if(command==='item')emit(core('item',{text:fs.readFileSync(args[0],'utf8')}));
  else if(command==='vendor-regex')emit(core('vendor-regex',{terms:args}));
  else if(command==='benchmark')emit(benchmarkCsv(fs.readFileSync(args[0],'utf8')));
  else if(command==='layout')emit(core('layout',jsonInput()));
  else if(command==='assets')emit(assetInventory(args[0]));
  else if(command==='asset-index')emit(inspectIndex(args[0]));
  else if(command==='asset-read')emit(await readArchive(args[0],{queries:flag('--query')?[flag('--query')]:[],limit:Number(flag('--limit','100')),offset:Number(flag('--offset','0'))}));
  else if(command==='asset-analyze')emit(await analyzeArchive(args[0],{zoom:flag('--zoom')===null?undefined:Number(flag('--zoom'))}));
  else if(command==='asset-extract')emit(await analyzeArchive(args[0],{extractPaths:[args[1]],queries:[args[1]],expectedIndexSha256:flag('--index-sha256')}));
  else if(command==='zoom-stage')emit(stageZoom(args[0],Number(args[1])));
  else if(command==='patch-stage')emit(await createPatchEngine().stage(jsonInput()));
  else if(command==='patch-apply')emit(await createPatchEngine().apply(args[0]));
  else if(command==='patch-restore')emit(await createPatchEngine().restore(args[0]));
  else if(command==='patch-status')emit(await createPatchEngine().status(args[0]));
  else if(command==='patch-verify')emit(await createPatchEngine().verify(args[0]));
  else if(command==='patch-recheck')emit(await createPatchEngine().recheck(jsonInput()));
  else {
    store=openStore();
    if(command==='status')emit(store.status());
    else if(command==='profile')emit(store.selectProfile(args[0],flag('--character','')));
    else if(command==='task'){const done=flag('--done');if(!['true','false'].includes(done))throw new Error('--done must be true or false');emit(store.task(args[0],done==='true'));}
    else if(command==='run')emit(store.run(jsonInput()));
    else if(command==='encounter')emit(store.encounter(jsonInput()));
    else if(command==='ingest')emit(ingest(store,args[0],{fromStart:args.includes('--from-start')}));
    else if(command==='serve') {
      if(flag('--log')){store.set('log_path',path.resolve(flag('--log')));store.set('log_source_mode','explicit');}
      const port=Number(flag('--port','4782'));if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid port');
      const instance=await serve(store,{port,onShutdown:()=>store.db.close()});
      emit({event:'server_started',url:instance.url,pid:process.pid,at:new Date().toISOString()});
      for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await instance.close();store.db.close();process.exit(0);});
    } else throw new Error('Unknown command. Run node app/cli.mjs help');
  }
} catch(error) {console.error(JSON.stringify({event:'error',message:error.message,at:new Date().toISOString()}));process.exitCode=1;}
finally {if(store&&command!=='serve')store.db.close();}
