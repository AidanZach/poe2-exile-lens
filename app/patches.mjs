import fs from 'node:fs';
import path from 'node:path';
import {ROOT,readJson} from './core.mjs';
import {host} from './inspect.mjs';
import {targets} from './patch-transforms.mjs';
import {inspectIndex} from './asset-tool.mjs';
import {normalizeOptions} from './patch-settings.mjs';
export const patchCatalog=readJson(path.join(ROOT,'data/patches.json'));
const ids=new Set(patchCatalog.patches.map(p=>p.id));
export function validateProfile(input){
  if(!input||!Array.isArray(input.enabled)||input.enabled.some(id=>!ids.has(id)))throw new Error('Unknown patch selection');
  if(typeof input.zoom!=='number'||input.zoom<1||input.zoom>2.4||!Number.isFinite(input.zoom)||Math.abs(input.zoom*10-Math.round(input.zoom*10))>1e-8)throw new Error('Zoom must be 1.0–2.4 in 0.1 steps');
  if(typeof input.index_path!=='string'||input.index_path.length>4096)throw new Error('Invalid index path');
  return {schema_version:2,enabled:[...new Set(input.enabled)],zoom:input.zoom,index_path:input.index_path.trim(),options:normalizeOptions(input.options)};
}
export function patchState(store){
  const profile=store.setting('patch_profile',{schema_version:1,enabled:[],zoom:1.8,index_path:''});
  const detected=host().installations.map(i=>path.join(i.path,'Bundles2','_.index.bin')).find(p=>fs.existsSync(p))??null;
  return {catalog:patchCatalog,profile,detected_index:detected,engine:{status:'staged_transactions_available',supported_features:Object.keys(targets),reader_available:true,validation:'fixture_transactions_and_installed_resource_analysis',live_apply:true,can_restore:true,reason:'Stage exact installed resources first. Apply and byte-exact restore require the game closed and matching index/resource fingerprints. Gameplay behavior remains unverified.'}};
}
export function savePatchProfile(store,input){const profile=validateProfile(input);store.set('patch_profile',profile);return {saved:true,profile,applied:false};}
export function patchPresets(store){return {presets:store.setting('patch_presets',[])};}
export function savePatchPreset(store,input){
 if(typeof input.name!=='string'||!input.name.trim()||input.name.length>48)throw Error('Preset name must be 1–48 characters');
 const profile=validateProfile(input.profile),presets=patchPresets(store).presets.filter(p=>p.name!==input.name.trim());
 if(presets.length>=20)throw Error('Maximum 20 presets');
 presets.push({name:input.name.trim(),profile});store.set('patch_presets',presets);return {presets};
}
export function patchPlan(store,input){
  const profile=validateProfile(input);let index=null;const blockers=[];
  if(!profile.index_path)blockers.push('Select the game’s Bundles2/_.index.bin after installation.');
  else {try{index=inspectIndex(profile.index_path);}catch(error){blockers.push(error.message);}}
  if(!profile.enabled.length)blockers.push('No patches selected.');
  blockers.push('Use Stage & review to transform, fingerprint and round-trip the installed resources before applying.');
  for(const id of profile.enabled)if(!Object.hasOwn(targets,id))blockers.push(id+': installed resource transform is not verified.');
  const plan={schema_version:1,created_at:new Date().toISOString(),profile,index,patches:profile.enabled.map(id=>patchCatalog.patches.find(p=>p.id===id)),blockers,can_apply:false,game_files_modified:false,camera:profile.enabled.includes('camera')?{asset:'metadata/characters/character.ot',zoom:profile.zoom,effect:'camera_distance',fov_degrees:null}:null};
  store.set('patch_plan',plan);return plan;
}
