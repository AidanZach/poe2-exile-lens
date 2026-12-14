import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {ROOT,readJson} from './core.mjs';
import {readArchive,analysisRoot} from './archive-tool.mjs';
// Pinned source definitions: third_party/campaign-table-schemas.json (MIT).
// Unchanged leading fields are validated against explicit installed row widths;
// unrecognized trailing fields are never assigned speculative meanings.
export function table(bytes,width){
 const rows=bytes.readUInt32LE(0),start=4+rows*width;
 if(!rows||rows>100000||start+8>bytes.length||!bytes.subarray(start,start+8).equals(Buffer.alloc(8,187)))throw Error('Installed campaign table schema changed');
 const record=i=>{if(!Number.isSafeInteger(i)||i<0||i>=rows)throw Error('Table row out of range');return 4+i*width;};
 const pointer=(at,size=2)=>{const value=bytes.readBigUInt64LE(at);if(value<8n||value>BigInt(bytes.length-start-size))throw Error('Table pointer out of range');return start+Number(value);};
 const string=at=>{const p=pointer(at);let end=p;for(;end+1<bytes.length&&end-p<32768;end+=2)if(bytes.readUInt16LE(end)===0)return new TextDecoder('utf-16le',{fatal:true}).decode(bytes.subarray(p,end));throw Error('Unterminated table string');};
 const ref=(at,count)=>{const n=bytes.readBigUInt64LE(at),high=bytes.readBigUInt64LE(at+8);if(n===0xfefefefefefefefen&&high===n)return null;if(high!==0n||n>=BigInt(count))throw Error('Foreign row is invalid');return Number(n);};
 const list=(at,size,decode)=>{const count=Number(bytes.readBigUInt64LE(at));if(!Number.isSafeInteger(count)||count<0||count>10000)throw Error('Invalid table list');if(!count)return [];const p=pointer(at+8,count*size);return Array.from({length:count},(_,i)=>decode(p+i*size));};
 return {bytes,rows,start,record,string,ref,list};
}
export function inspectCampaignTables(buffers){
 const areas=table(buffers.worldareas,736),items=table(buffers.baseitemtypes,365),quests=table(buffers.quest,119),flags=table(buffers.questflags,12),rewards=table(buffers.queststaticrewards,109),passives=table(buffers.passiveskills,500),stats=table(buffers.stats,106);
 const statName=i=>stats.string(stats.record(i));
 const zones=[];for(let i=0;i<areas.rows;i++){const at=areas.record(i),act=areas.bytes.readInt32LE(at+16),level=areas.bytes.readInt32LE(at+38),area_id=areas.string(at);if((act<1||act>6)&&area_id!=='G_Endgame_Town')continue;if(level<1||level>100||areas.bytes[at+20]>1||areas.bytes[at+21]>1)throw Error('Unrecognized campaign area prefix');const name=areas.string(at+8);if(name.startsWith('[DNT-'))continue;zones.push({area_id,name,act,level,town:!!areas.bytes[at+20],waypoint:!!areas.bytes[at+21],...(area_id==='G_Endgame_Town'?{guide_zone_id:'act6/ziggurat-refuge',role:'endgame_handoff'}:{})});}
 const reference=readJson(path.join(ROOT,'data/campaign-acts-5-6.json')),targets=reference.inspection_targets;
 const itemRows=new Map();for(let i=0;i<items.rows;i++){const at=items.record(i);itemRows.set(items.string(at),i);}
 const permanents=targets.map(t=>({label:t.label,item_id:t.path,item_present:itemRows.has(t.path),published_passive_hash:t.published_passive_hash??null,completion:null,stats:[],evidence:'item_identifier_only'}));
 for(let i=0;i<passives.rows;i++){const at=passives.record(i),hash=passives.bytes.readUInt16LE(at+48);const wanted=permanents.find(p=>p.published_passive_hash===hash);if(!wanted)continue;const ids=passives.list(at+16,16,p=>passives.ref(p,stats.rows));if(ids.length>4)throw Error('Reward passive has more values than inspected prefix');wanted.passive_id=passives.string(at);wanted.passive_name=passives.string(at+50);wanted.stats=ids.map((id,j)=>({id:statName(id),value:passives.bytes.readInt32LE(at+32+j*4)}));wanted.evidence='published_passive_hash_matches_installed_stats';}
 const staticRewards=[];for(let i=0;i<rewards.rows;i++){const at=rewards.record(i),q=rewards.ref(at+52,quests.rows);if(q===null)continue;const questAt=quests.record(q),act=quests.bytes.readInt32LE(questAt+8);if(act!==5&&act!==6)continue;const ids=rewards.list(at+20,16,p=>rewards.ref(p,stats.rows)),values=rewards.list(at+36,4,p=>rewards.bytes.readInt32LE(p));if(ids.length!==values.length)throw Error('Reward stat/value counts differ');const flag=rewards.ref(at,flags.rows);staticRewards.push({quest_id:quests.string(questAt),quest_name:quests.string(questAt+12),act,flag:flag===null?null:flags.string(flags.record(flag)),stats:ids.map((id,j)=>({id:statName(id),value:values[j]})),completion:null});}
 const itemEvidence=inspectQuestItems(buffers,targets);
 for(const permanent of permanents){const item=itemEvidence.find(i=>i.item_id===permanent.item_id);if(item){Object.assign(permanent,{item_definition:item});if(item.weapon_set_passive_points!==null){permanent.stats=[{id:'weapon_set_passive_points',value:item.weapon_set_passive_points}];permanent.evidence='installed_item_description_and_use_flag';}}}
 return {zones,permanents,static_rewards:staticRewards,completion:'unknown_no_local_character_state_source',schema_scope:'verified_leading_fields_only'};
}
export function inspectQuestItems(buffers,targets){
 const items=table(buffers.baseitemtypes,365),qi=table(buffers.questitems,198),strings=table(buffers.clientstrings,52),flags=table(buffers.questflags,12),quests=table(buffers.quest,119),types=table(buffers.questrewardtype,64);
 const wanted=new Set(targets.map(t=>t.path)),output=[];
 const itemId=i=>items.string(items.record(i));
 const links=new Map();
 for(let i=0;i<quests.rows;i++){
   const at=quests.record(i),act=quests.bytes.readInt32LE(at+8);if(act!==5&&act!==6)continue;
   for(const r of quests.list(at+87,16,p=>quests.ref(p,types.rows))){if(r===null)continue;const typeAt=types.record(r),item=types.ref(typeAt+32,items.rows);if(item===null)continue;const id=itemId(item);if(!wanted.has(id))continue;const list=links.get(id)??[];list.push({quest_id:quests.string(at),quest_name:quests.string(at+12),reward_type:types.string(typeAt)});links.set(id,list);}
 }
 for(let i=0;i<qi.rows;i++){
   const at=qi.record(i),item=qi.ref(at,items.rows);if(item===null)continue;const id=itemId(item);if(!wanted.has(id))continue;
   const desc=qi.ref(at+86,strings.rows),flag=qi.ref(at+162,flags.rows),description=desc===null?null:strings.string(strings.record(desc)+8);
   const points=description?.match(/^Grants two \[WeaponSetPassiveSkillPoints\|Weapon Set Passive Skill Points\]$/)?2:null;
   output.push({item_id:id,name:items.string(items.record(item)+32),description,script:qi.string(at+102),used_flag:flag===null?null:flags.string(flags.record(flag)),weapon_set_passive_points:points,quests:links.get(id)??[],completion:null});
 }
 return output;
}
export async function analyzeCampaign(index,signal){
 const names=['worldareas','baseitemtypes','quest','questflags','queststaticrewards','passiveskills','stats','questitems','clientstrings','questrewardtype'];
 const data=await readArchive(index,{extract_paths:names.map(n=>'data/balance/'+n+'.datc64'),include_bytes:false,extract_dir:analysisRoot(index),limit:0},signal);
 const buffers={};for(const name of names){const a=data.extracted.find(a=>a.requested.endsWith('/'+name+'.datc64'));if(a?.status!=='extracted')throw Error('Missing campaign table: '+name);buffers[name]=fs.readFileSync(a.local_file);if(createHash('sha256').update(buffers[name]).digest('hex')!==a.sha256)throw Error('Campaign table fingerprint mismatch');}
 const report={schema_version:1,created_at:new Date().toISOString(),index_path:data.index_path,index_sha256:data.index_sha256,...inspectCampaignTables(buffers),sources:data.extracted.map(({bytes_hex,...a})=>a)};
 fs.writeFileSync(path.join(ROOT,'state','campaign-installed.json'),JSON.stringify(report,null,2));return report;
}
export function campaignWithEvidence(campaign,report=readJson(path.join(ROOT,'state','campaign-installed.json'),null)){
 if(!report)return campaign;
 // The API labels this as a dated installed-data audit, never live quest completion.
 const result=structuredClone(campaign);result.installed_evidence={created_at:report.created_at,index_sha256:report.index_sha256,permanents:report.permanents,static_rewards:report.static_rewards,completion:report.completion};
 for(const act of result.acts)for(const zone of act.zones){const candidates=report.zones.filter(z=>z.guide_zone_id===zone.id||(z.name.toLowerCase()===zone.name.toLowerCase()&&z.act===Number(act.id.replace('act',''))));zone.installed_area_candidates=candidates;}
 return result;
}
