import fs from 'node:fs';
import path from 'node:path';
import {ingest} from './ingest.mjs';
import {host} from './inspect.mjs';

const exists=file=>{try{return fs.statSync(file).isFile();}catch{return false;}};
export function resolveLogSource(store,discovery=host()) {
  const saved=store.setting('log_path');
  // Older versions persisted auto-discovery in log_path too. Keep a working
  // legacy source until it disappears, but an explicit --log always wins.
  if(store.setting('log_source_mode')==='explicit')return saved;
  const index=store.setting('patch_profile')?.index_path;
  if(index&&/^_\.index\.bin$/i.test(path.basename(index))&&path.basename(path.dirname(index)).toLowerCase()==='bundles2'){
    return path.join(path.dirname(path.dirname(index)),'logs','Client.txt');
  }
  if(saved&&exists(saved))return saved;
  const candidates=(discovery.installations??[]).flatMap(i=>[i.client_log,i.path?path.join(i.path,'logs','Client.txt'):null]).filter(Boolean);
  return candidates.find(exists)??null;
}

export function watchLog(store,discovery) {
  const log=resolveLogSource(store,discovery);
  if(log!==store.setting('log_path'))store.set('log_path',log);
  if(!log||!exists(log)){
    store.set('watcher',{status:'waiting_for_game_log',source:log,message:log?'Launch POE2 to generate logs/Client.txt in the selected installation.':'Choose your game index in Visuals, or refresh discovery after installing POE2.',checked_at:new Date().toISOString()});
    return;
  }
  try{ingest(store,log);}catch(error){store.set('watcher',{status:'error',source:log,message:error.message,checked_at:new Date().toISOString()});}
}
