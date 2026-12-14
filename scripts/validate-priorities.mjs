import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {ROOT,readJson} from '../app/core.mjs';
import {analysisRoot,readArchive} from '../app/archive-tool.mjs';
import {inspectCampaignTables,campaignWithEvidence} from '../app/campaign-evidence.mjs';
import {campaign} from '../app/campaign.mjs';
import {installedBuild,assertBuildStable} from '../app/game-build.mjs';

const id=process.argv[2];
if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id??''))throw Error('Pass the applied stage UUID');
const stage=readJson(path.join(ROOT,'state','patches',id,'manifest.json'));
if(stage?.id!==id||!stage.archive?.patched_index_sha256)throw Error('Invalid stage');
const features=new Set(['camera','camera-zones','minimap','minimap-blue-fog','map-style','icon-size','map-icons','atlas-fog']);
const expected=stage.assets.filter(a=>(a.features??[a.feature]).some(f=>features.has(f)));
const names=['worldareas','baseitemtypes','quest','questflags','queststaticrewards','passiveskills','stats','questitems','clientstrings','questrewardtype'];
const index=stage.profile.index_path,build=installedBuild(index);
assertBuildStable(build,build);
const read=await readArchive(index,{extract_paths:[...expected.map(a=>a.path),...names.map(n=>'data/balance/'+n+'.datc64')],expected_index_sha256:stage.archive.patched_index_sha256,include_bytes:false,extract_dir:analysisRoot(index),limit:0});
const buffers={},sources=[];
for(const asset of read.extracted){
 if(asset.status!=='extracted')throw Error('Missing priority resource: '+asset.requested);
 const bytes=fs.readFileSync(asset.local_file);
 if(createHash('sha256').update(bytes).digest('hex')!==asset.sha256)throw Error('Extracted file changed');
 const patch=expected.find(a=>a.path===asset.requested);
 if(patch&&patch.replacement_sha256!==asset.sha256)throw Error('Installed patch mismatch: '+patch.path);
 if(!patch){buffers[path.posix.basename(asset.requested).split('.')[0]]=bytes;sources.push(asset);}
}
assertBuildStable(build,installedBuild(index));
const created_at=new Date().toISOString();
const report={schema_version:2,created_at,index_path:index,index_sha256:read.index_sha256,game_build:build,...inspectCampaignTables(buffers),sources};
fs.writeFileSync(path.join(ROOT,'state','campaign-installed.json'),JSON.stringify(report,null,2)+'\n');
const enriched=campaignWithEvidence(campaign,report),acts=enriched.acts.filter(a=>['act5','act6'].includes(a.id));
const result={created_at,stage_id:id,game_files_modified:false,index_sha256:read.index_sha256,verified_priority_resources:expected.length,camera_setting:stage.profile.zoom,map_options:stage.profile.options.map,act_matches:acts.map(a=>({id:a.id,matched:a.zones.filter(z=>z.installed_area_candidates.length>0).length,unique:a.zones.filter(z=>z.installed_area_candidates.length===1).length,total:a.zones.length})),reward_routes:campaign.permanent_routes.length,gameplay_verified:false,all_encounter_icons_verified:false};
fs.writeFileSync(path.join(ROOT,'state','priority-validation.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
