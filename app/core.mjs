import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function coreBinary(){
  const suffix=process.platform==='win32'?'.exe':'';
  const candidates=['bin','target/debug','target/release'].map(dir=>path.join(ROOT,dir,'exile-lens-core'+suffix));
  const found=candidates.find(file=>fs.existsSync(file));
  if(!found)throw Error('Core executable missing. Download the Windows package or run cargo build --locked.');
  return found;
}
export function readJson(file, fallback=null) {
  try {return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}
  catch(error) {if(error.code==='ENOENT') return fallback; throw error;}
}
export function core(command, input) {
  const binary = coreBinary();
  const result = spawnSync(binary,[command],{input:JSON.stringify(input),encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024,timeout:15000});
  if(result.error) throw new Error(`Rust core unavailable: ${result.error.message}. Run cargo build --locked --offline.`);
  if(result.status!==0) {let message=result.stderr.trim();try{message=JSON.parse(message).error;}catch{}throw new Error(message||'Core failed');}
  return JSON.parse(result.stdout);
}
export function assertText(value, name, max=256) {
  if(typeof value!=='string'||!value.trim()||value.length>max) throw new Error(`${name} must be 1–${max} characters`);
  return value.trim();
}
