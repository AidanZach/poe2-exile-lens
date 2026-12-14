import fs from 'node:fs';
import path from 'node:path';
import {ROOT,readJson,core} from './core.mjs';
export function host() {return readJson(path.join(ROOT,'HOST_MANIFEST.json'),{installations:[],config_files:[],hardware:{},issues:['Run scripts/discover-host.ps1']});}
export function inspectConfig(filename=host().config_files[0]) {
  if(!filename)return {status:'missing',settings:[],proposals:[],message:'Launch the game once, then rerun discovery.'};
  const text=fs.readFileSync(filename,'utf8');
  const sections={};let section='';
  for(const raw of text.split(/\r?\n/)) {const line=raw.trim();if(!line||/^[;#]/.test(line))continue;if(line.startsWith('[')&&line.endsWith(']')) {section=line.slice(1,-1);sections[section]??={};}else {const pos=line.indexOf('=');if(pos>0)(sections[section]??={})[line.slice(0,pos).trim()]=line.slice(pos+1).trim();}}
  // Only return an allowlist. Login, bindings, chat and build-planner data stay private.
  const keys={DISPLAY:['renderer_type','adapter_name','resolution_width','resolution_height','fullscreen','vsync','framerate_limit_enabled','framerate_limit','background_framerate_limit_enabled','background_framerate_limit','use_dynamic_resolution','dynamic_resolution_fps','use_dynamic_particle_culling2','texture_quality','shadow_type','global_illumination_detail','upscale','upscale_resolution','upscale_quality','screen_shake_v2','light_quality','hdr'],GENERAL:['engine_multithreading_mode'],UI:['show_enemy_mini_life_bars','minimap_geometry_alpha','minimap_walkability_alpha','show_poi_names_on_map']};
  const settings=Object.entries(keys).flatMap(([s,names])=>names.filter(key=>sections[s]?.[key]!==undefined).map(key=>({section:s,key,value:sections[s][key]})));
  const proposals=[];
  const suggest=(s,key,value,reason,profile)=>{if(sections[s]?.[key]!==undefined&&sections[s][key]!==value)proposals.push({section:s,key,current:sections[s][key],proposed:value,reason,profile,validation:'Present in local INI; confirm in game options and benchmark.'});};
  suggest('DISPLAY','use_dynamic_particle_culling2','true','Test the built-in dynamic culling option during dense encounters.','performance');
  suggest('DISPLAY','background_framerate_limit_enabled','true','Limit background rendering while working in the companion.','performance');
  suggest('DISPLAY','screen_shake_v2','false','Reduce camera motion during combat.','clarity');
  suggest('UI','show_enemy_mini_life_bars','true','Expose the supported enemy health-bar setting.','clarity');
  return {status:'inspected',path:filename,mode:'preview_only',settings,proposals,renderer_comparison:{current:sections.DISPLAY?.renderer_type??null,candidates:['DirectX12','Vulkan'],winner:'unknown_until_benchmarked'},message:'No settings have been changed. Apply selected options in the game UI; return to the recorded baseline to undo.'};
}
export function benchmarkCsv(text) {
  const rows=text.trim().split(/\r?\n/).filter(Boolean).map(x=>x.split(',').map(c=>c.trim().replace(/^"|"$/g,'')));
  const column=rows[0]?.findIndex(x=>['MsBetweenPresents','FrameTime','frame_time_ms'].includes(x))??-1;
  if(column<0)throw new Error('CSV requires MsBetweenPresents, FrameTime, or frame_time_ms header; values must be milliseconds');
  const values=rows.slice(1).map((r,i)=>{if(r[column]===undefined||r[column]==='')throw new Error(`Missing frame time on row ${i+2}`);return Number(r[column]);});
  return core('benchmark',{frame_times_ms:values});
}
export function assetInventory(root,limit=10000) {
  const base=fs.realpathSync(root); const entries=[];const pending=[base];let truncated=false;
  while(pending.length) {
    const dir=pending.pop();
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      if(entry.isSymbolicLink())continue;
      const full=path.join(dir,entry.name);
      if(entry.isDirectory()) {if(!['logs','.git','ShaderCacheD3D12','ShaderCacheVulkan'].includes(entry.name))pending.push(full);continue;}
      if(!/\.(ggpk|bundle\.bin|index\.bin)$/i.test(entry.name))continue;
      const stat=fs.statSync(full);const fd=fs.openSync(full,'r');let signature;
      try {const buf=Buffer.alloc(16);const n=fs.readSync(fd,buf,0,16,0);signature=buf.subarray(0,n).toString('hex');}finally{fs.closeSync(fd);}
      entries.push({path:path.relative(base,full),bytes:stat.size,modified_at:stat.mtime.toISOString(),header_hex:signature,format:entry.name.endsWith('.ggpk')?'GGPK':entry.name==='_.index.bin'?'bundle_index':'bundle',inspection:'container_metadata_only'});
      if(entries.length>=limit){truncated=true;break;}
    }
    if(truncated)break;
  }
  return {schema_version:1,root:base,generated_at:new Date().toISOString(),read_only:true,entries,truncated,decoded_assets:0,dependency_graph:{nodes:entries.map(e=>e.path),edges:[],status:'not_decoded'},status:entries.length?'containers_found':'no_archives_found'};
}
