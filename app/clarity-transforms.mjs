// Based on inspected first-party MIT mechanisms in tiny-poe2smoother
// 1115d94d4e246ec6ad78bf6457ed572c8062ad9b; see third_party license.
import {masked} from './asset-tool.mjs';
export function protectedScene(name){return /characterselect|charactercreate|char_selection|login|microtransactionequipscene|boss|cinematic|timestop|(?:^|\/)test[^/]*\./i.test(name);}
export function environment(text,feature,options){
 if(/metadata[\\/]effects[\\/]spells[\\/]monsters_effects/i.test(text))return text;
 const value=JSON.parse(text);if(!value||Array.isArray(value)||typeof value!=='object')throw Error('Expected environment object');
 const stack=[];for(const match of text.matchAll(/"(?:\\.|[^"\\])*"|[{}\[\]]/g)){const token=match[0];if(token==='{')stack.push(new Set());else if(token==='[')stack.push(null);else if(token==='}'||token===']')stack.pop();else if(/^\s*:/.test(text.slice(match.index+token.length))){const keys=stack.at(-1),key=JSON.parse(token);if(keys?.has(key))throw Error('Duplicate environment key: '+key);keys?.add(key);}}
 let changed=false;
 if(feature==='atmosphere')for(const [key,on] of [['fog',options.ambient_fog],['screenspace_fog',options.screenspace_fog]])if(on&&Object.hasOwn(value,key)){delete value[key];changed=true;}
 if(feature==='weather'){
  const visit=obj=>{if(!obj||typeof obj!=='object')return;for(const [key,v] of Object.entries(obj)){if((key==='rain_intensity'&&options.rain)||(key==='clouds_intensity'&&options.clouds)){if(typeof v!=='number'||!Number.isFinite(v))throw Error('Unknown weather intensity schema');if(v!==0){obj[key]=0;changed=true;}}else if(typeof v==='object')visit(v);}};visit(value);
 }
 return changed?JSON.stringify(value,null,2).replaceAll('\n',text.includes('\r\n')?'\r\n':'\n'):text;
}
export function emptyVisualBlocks(text,names){
 const code=masked(text),changes=[];
 for(const name of names){const re=new RegExp('\\b'+name+'\\s*\\{','g');for(const match of code.matchAll(re)){const start=code.indexOf('{',match.index);let depth=1,end=start+1;for(;end<code.length&&depth;end++){if(code[end]==='{')depth++;if(code[end]==='}')depth--;}if(depth)throw Error('Unbalanced visual block');changes.push({start:start+1,end:end-1});}}
 changes.sort((a,b)=>b.start-a.start);let out=text,last=text.length;
 for(const c of changes){if(c.end>last)throw Error('Nested visual blocks require inspection');out=out.slice(0,c.start)+out.slice(c.end);last=c.start;}
 return out;
}
export function postProcess(text,options){
 let out=text;
 for(const [option,flag] of [['vignette','vignette_enable'],['depth_of_field','dof_enable']])if(options[option]){
  const re=new RegExp('\\bif\\s*\\(\\s*'+flag+'\\s*\\)','g'),matches=[...masked(out).matchAll(re)];if(matches.length!==1)throw Error('Expected one '+flag+' branch');const m=matches[0];out=out.slice(0,m.index)+'if( false )'+out.slice(m.index+m[0].length);
 }
 if(options.bloom){const m=[...masked(out).matchAll(/\bfloat3\s+bloom\s*=\s*SAMPLE_TEX2DLOD\s*\(\s*bloom_sampler\b[^;]*;/g)];if(m.length!==1)throw Error('Expected one bloom sample');out=out.slice(0,m[0].index)+'float3 bloom = (float3)0;'+out.slice(m[0].index+m[0][0].length);}
 return out;
}
export const modGroups={
 damage:{color:[255,100,90],ids:['map_monsters_damage_+%','map_monsters_%_physical_damage_to_gain_as_fire','map_monsters_%_physical_damage_to_gain_as_cold','map_monsters_%_physical_damage_to_gain_as_lightning','map_monsters_%_physical_damage_to_gain_as_chaos','map_monster_attack_cast_and_movement_speed_+%','map_monsters_critical_strike_chance_+%','map_monsters_critical_strike_multiplier_+','map_monsters_additional_number_of_projecitles']},
 defence:{color:[255,200,90],ids:['map_additional_player_maximum_resistances_%','map_player_life_and_es_recovery_speed_+%_final','map_players_cannot_gain_flask_charges','map_player_cooldown_speed_+%_final','map_monsters_penetrate_elemental_resistances_%']},
 rewards:{color:[100,205,255],ids:['map_item_drop_rarity_+%','map_pack_size_+%','map_map_item_drop_chance_+%','map_item_drop_quantity_+%','map_item_drop_rarity_+%_final_from_map']}
};
export function colorModifiers(text,groups){
 const colors=new Map(groups.flatMap(g=>modGroups[g].ids.map(id=>[id,modGroups[g].color])));
 let header=false,color=null,remaining=0,changed=0;const ids=new Set();
 const lines=text.split(/(\r?\n)/);
 for(let i=0;i<lines.length;i+=2){const line=lines[i];if(/^description\b/.test(line)){if(remaining)throw Error('Truncated modifier variants');header=true;color=null;continue;}
  if(header){header=false;const tokens=line.trim().split(/\s+/);if(!/^\d+$/.test(tokens[0])||Number(tokens[0])!==tokens.length-1)throw Error('Unknown modifier header');const id=tokens.slice(1).find(x=>colors.has(x));if(id){color=colors.get(id);ids.add(id);}continue;}
  if(!color)continue;
  if(remaining){const quoted=line.match(/"((?:\\.|[^"\\])*)"/);if(!quoted)throw Error('Unknown modifier text variant');if(!quoted[1].includes('<')){const start=quoted.index;lines[i]=line.slice(0,start)+'"<rgb('+color.join(',')+')>{{'+quoted[1]+'}}"'+line.slice(start+quoted[0].length);changed++;}remaining--;}
  else if(/^\s*\d+\s*$/.test(line))remaining=Number(line.trim());
 }
 if(remaining)throw Error('Truncated modifier variants');return {text:lines.join(''),details:{colored_variants:changed,stat_ids:[...ids]}};
}
