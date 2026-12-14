import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {ROOT} from '../app/core.mjs';
import {normalizeOptions} from '../app/patch-settings.mjs';
import {environment,emptyVisualBlocks,colorModifiers,protectedScene,postProcess} from '../app/clarity-transforms.mjs';
import {createPatchEngine} from '../app/patch-engine.mjs';
import {readArchive,analysisRoot} from '../app/archive-tool.mjs';
import {makeArchive,camera} from './archive-fixture.mjs';
import {transformResource,targets,scaleIcons,styleMap,blueFog} from '../app/patch-transforms.mjs';
const utf16=t=>Buffer.concat([Buffer.from([255,254]),Buffer.from(t,'utf16le')]);
test('zone overrides change only the zoom literal and reject unknown call shapes',()=>{
 const text='on_initial_position_set = { CreateCameraZoomNode(10, 20, 1.25); ShowTitleCard(Plaza); }';
 const result=transformResource('camera-zones',utf16(text),{zoom:1.8},targets['camera-zones'][0]);assert.equal(result.bytes.toString('utf16le'),'\uFEFF'+text.replace('1.25','1.8'));
 assert.throws(()=>transformResource('camera-zones',utf16(text.replace('1.25','1.25, custom')),{zoom:1.8},targets['camera-zones'][0]),/signature/);
 assert.throws(()=>transformResource('camera-zones',utf16(text),{zoom:1.8},'metadata/cinematic.ot'),/allowlist/);
});
test('map contrast composes with blue fog without changing geometry and alpha gates',()=>{
 const shader='float4 walkable_color = float4(1.0f, 1.0f, 1.0f, 0.01f);\nfloat4 walkability_map_color = lerp(walkable_color, float4(0.5f, 0.5f, 1.0f, 0.5f), walkable_to_edge_ratio);\nfloat visibility = mask.r * 2.0f;\nfloat unexplored_edge = saturate(visibility * (1.0f - visibility) * 4.0f * saturate(2.0f - 2.0f * walkable_dist));\n';
 const options=normalizeOptions({map:{wall_brightness:1.4,floor_opacity:2}}).map;
 const a=styleMap(blueFog(shader,options),options),b=blueFog(styleMap(shader,options),options);assert.equal(a,b);assert.ok(a.indexOf('walkability_map_color.rgb *=')>a.indexOf('EXILE_LENS_BLUE_FOG'));assert.ok(a.includes('walkable_color.a * 2.0f'));assert.ok(a.includes('walkable_to_edge_ratio'));assert.equal(styleMap(shader,normalizeOptions().map),shader);
});
test('icon sizing changes only the two known radius columns',()=>{
 const count=Buffer.alloc(4);count.writeUInt32LE(1);const row=Buffer.alloc(42),id=Buffer.from('Checkpoint\0','utf16le');row.writeBigUInt64LE(8n);row.writeInt32LE(2,8);row.writeInt32LE(3,12);row.writeInt32LE(250,18);row.writeBigUInt64LE(BigInt(8+id.length),26);const bytes=Buffer.concat([count,row,Buffer.alloc(8,187),id,id]);const scaled=scaleIcons(bytes,1.3).bytes,expected=Buffer.from(bytes);expected.writeInt32LE(3,12);expected.writeInt32LE(4,16);assert.deepEqual(scaled,expected);
});
test('selective clarity preserves unrelated settings, sound, scripts and encounter effects',()=>{
 const opts=normalizeOptions().clarity,source={fog:{color:[1,2,3]},screenspace_fog:{thickness:9},rain:{rain_intensity:4},clouds:{clouds_intensity:7},audio:{music:'battle'},area:{player_environment_ao:'weather.ao'},camera:{far_plane:6500}};
 const weather=JSON.parse(environment(JSON.stringify(source),'weather',opts));assert.equal(weather.rain.rain_intensity,0);assert.equal(weather.clouds.clouds_intensity,0);assert.deepEqual(weather.fog,source.fog);assert.deepEqual(weather.audio,source.audio);
 const fog=JSON.parse(environment(JSON.stringify(source),'atmosphere',opts));assert.equal(fog.fog,undefined);assert.equal(fog.screenspace_fog,undefined);assert.deepEqual(fog.area,source.area);assert.deepEqual(fog.camera,source.camera);
 const hazard='{"area":{"player_environment_ao":"Metadata/Effects/Spells/monsters_effects/Telegraph.ao"},"fog":{}}';assert.equal(environment(hazard,'atmosphere',opts),hazard);
 assert.throws(()=>environment('{"fog":{},"fog":{}}','atmosphere',opts),/Duplicate/);
 assert.ok(protectedScene('metadata/environmentsettings/boss_blizzard.env'));
 const ao='SoundEvents { sound = "ParticleEffects { }" }\nParticleEffects { a = "ashes.pet" nested { x = 2 } }\nAnimationController { rig = "weather.amd" }';
 assert.equal(emptyVisualBlocks(ao,['ParticleEffects']),ao.replace(' a = "ashes.pet" nested { x = 2 } ',''));
 const shader='if(vignette_enable){vignette();} if(dof_enable){depth();} float3 bloom = SAMPLE_TEX2DLOD(bloom_sampler,uv);';
 const changed=postProcess(shader,opts);assert.ok(changed.includes('if(dof_enable)'));assert.ok(changed.includes('if( false )'));assert.ok(changed.includes('float3 bloom = (float3)0;'));
});
test('modifier colors preserve placeholders, variant rules and unselected descriptions',()=>{
 const source='description\r\n 1 map_monsters_damage_+%\r\n 2\r\n 1|# "{0}% more Damage" negate 1\r\n #|-1 "{0}% less Damage"\r\n lang "French"\r\n 1\r\n # "{0}% dégâts"\r\ndescription\r\n 1 other\r\n 1\r\n # "keep"\r\n';
 const r=colorModifiers(source,['damage']);assert.equal(r.details.colored_variants,3);assert.ok(r.text.includes('"<rgb(255,100,90)>{{{0}% more Damage}}" negate 1'));assert.ok(r.text.endsWith('# "keep"\r\n'));assert.equal(colorModifiers(r.text,['damage']).text,r.text);
 assert.throws(()=>normalizeOptions({map:{icon_scale:3}}),/Icon scale/);assert.throws(()=>normalizeOptions({clarity:{rain:'true'}}),/Invalid/);
});
test('large batch extraction, composed environment patches and preset switching restore every original byte',async t=>{
 const root=path.join(ROOT,'state','tests');fs.mkdirSync(root,{recursive:true});const dir=fs.mkdtempSync(path.join(root,'clarity-'));
 const env=utf16(JSON.stringify({fog:{alpha:1},rain:{rain_intensity:5},audio:{music:'original'}}));
 const entries=[['metadata/characters/character.ot',camera],...Array.from({length:40},(_,i)=>['metadata/environmentsettings/zone'+i+'.env',env]),['metadata/environmentsettings/boss.env',env],['metadata/effects/microtransactions/armour/a.pet',utf16('particles')],['metadata/effects/microtransactions/portal/a.pet',utf16('portal')]];
 const f=makeArchive(dir,{entries}),original=fs.readFileSync(f.index),bundle=fs.readFileSync(f.bundle),e=createPatchEngine({guard:async()=>{}});let extraction;
 t.after(async()=>{const ids=(await e.status(f.index)).stages.map(s=>s.id);for(const id of ids){const target=path.join(ROOT,'state','patches',id);assert.ok(fs.realpathSync(target).startsWith(fs.realpathSync(path.join(ROOT,'state','patches'))+path.sep));fs.rmSync(target,{recursive:true});}assert.ok(fs.realpathSync(dir).startsWith(fs.realpathSync(root)+path.sep));fs.rmSync(dir,{recursive:true});if(extraction){for(const file of fs.readdirSync(extraction))fs.unlinkSync(path.join(extraction,file));fs.rmdirSync(extraction);}});
 await assert.rejects(readArchive(f.index,{extract_paths:entries.map(x=>x[0])}),/16/);
 extraction=analysisRoot(f.index);const read=await readArchive(f.index,{extract_paths:entries.map(x=>x[0]).reverse(),include_bytes:false,extract_dir:extraction});assert.equal(read.extracted.length,entries.length);assert.equal(read.extracted[0].requested,entries.at(-1)[0]);assert.equal(read.extracted[0].bytes_hex,undefined);assert.deepEqual(fs.readFileSync(read.extracted[0].local_file),entries.at(-1)[1]);
 await assert.rejects(readArchive(f.index,{extract_paths:[entries[0][0]],include_bytes:false,extract_dir:extraction}),/exist/i);
 const profile={index_path:f.index,zoom:1.8,enabled:['camera','weather','atmosphere','mtx-soft']},stage=await e.stage(profile);assert.equal(stage.status,'ready_for_test',stage.blockers.join(';'));assert.equal(stage.assets.length,42);assert.equal(stage.coverage.weather.changed,40);assert.equal(stage.coverage.atmosphere.changed,40);
 await e.apply(stage.id);const installed=await readArchive(f.index,{extract_paths:entries.map(x=>x[0]),include_bytes:false});assert.equal(installed.extracted.length,44);
 const switched=await e.switch({...profile,zoom:2,enabled:['camera']});assert.equal(switched.status,'applied');await e.restore(switched.id);assert.deepEqual(fs.readFileSync(f.index),original);assert.deepEqual(fs.readFileSync(f.bundle),bundle);
 await e.apply(stage.id);await assert.rejects(e.switch({...profile,enabled:['camera','checkpoint-icons']}),/previous_profile_restored/);assert.equal((await e.status(f.index)).stages.find(s=>s.id===stage.id).integrity,'patched');await e.restore(stage.id);assert.deepEqual(fs.readFileSync(f.index),original);
});
