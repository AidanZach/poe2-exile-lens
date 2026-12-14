import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const index = JSON.parse(fs.readFileSync(path.join(root, 'REPOSITORY_INDEX.json'), 'utf8').replace(/^\uFEFF/, ''));
const upstream = index.repositories.find(x => x.repository === 'P4wnyhof/p4wny-poe2-companion');
const source = JSON.parse(fs.readFileSync(path.join(upstream.local_path, 'data/route.json'), 'utf8'));
const clean = text => String(text ?? '').replace(/\{[^:}]+:([^}]+)\}/g, '$1');
const acts = source.map(act => ({id:act.id, name:act.label, zones:act.zones.map((zone,index) => ({
  id:`${act.id}/${zone.id}`, source_id:zone.id, name:zone.name, act:act.id,
  level_hint:zone.level, aliases:[zone.name, `The ${zone.name.replace(/^The /,'')}`],
  tasks:zone.tasks.map(task => ({id:task.id,text:clean(task.text),required:!!task.required,optional:!!task.optional,boss:!!task.boss,rewards:(task.rewards??[]).map(r=>({text:clean(r.text),kind:r.kind}))})),
  notes:(zone.notes??[]).map(note=>typeof note === 'string' ? clean(note) : clean(note.text)),
  next:index < act.zones.length-1 ? [`${act.id}/${act.zones[index+1].id}`] : [],
  edge_type:'guide_order_not_geographic_adjacency', layout:null
}))}));
fs.mkdirSync(path.join(root,'data'),{recursive:true});
fs.mkdirSync(path.join(root,'third_party'),{recursive:true});
fs.writeFileSync(path.join(root,'data/campaign.json'),JSON.stringify({schema_version:1,dataset_version:`p4wny-${upstream.commit.slice(0,12)}`,game_build_compatibility:'unverified',source:{url:upstream.url,commit:upstream.commit,path:'data/route.json',license:'MIT',derived_from:'https://github.com/andreins/ExileXP'},acts},null,2)+'\n');
for (const [src,dest] of [['LICENSE','p4wny-LICENSE.txt'],['THIRD_PARTY_NOTICES.txt','p4wny-THIRD_PARTY_NOTICES.txt']]) fs.copyFileSync(path.join(upstream.local_path,src),path.join(root,'third_party',dest));
fs.copyFileSync(path.join(root,'research/maluramichael--poe2overlay/LICENSE'),path.join(root,'third_party/poe2overlay-LICENSE.txt'));
console.log(JSON.stringify({acts:acts.length,zones:acts.flatMap(a=>a.zones).length,tasks:acts.flatMap(a=>a.zones.flatMap(z=>z.tasks)).length}));
