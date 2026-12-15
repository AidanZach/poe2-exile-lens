import {masked,transformZoom} from './asset-tool.mjs';
import {normalizeOptions,shaderFloat} from './patch-settings.mjs';
import {environment,emptyVisualBlocks,postProcess,colorModifiers} from './clarity-transforms.mjs';
import {inspectIconTable,iconTablePath} from './icon-inspect.mjs';

// Mechanisms adapted from tiny-poe2smoother's MIT first-party minimap/transform modules.
// Revision 1115d94d4e246ec6ad78bf6457ed572c8062ad9b; notice in third_party/.
export const targets={
  camera:['metadata/characters/character.ot'],
  'camera-zones':[
    'metadata/terrain/gallows/act5/5_5/objects/camerazoom.ot',
    'metadata/terrain/gallows/act4/4_5_1/objects/camerazoom.ot',
    ...['sanctumpedestal','estatesgate','g3_4zoomout','act5statue','delvehub','titanvalleyexitzoom','titanvalleyzoom','treeofsouls','kingsmarchdock','majorpullback','minorzoomin','minorpullback','minorpullback_largeradius'].map(n=>'metadata/miscellaneousobjects/camerazoom/'+n+'.ot')
  ],
  minimap:['shaders/minimap_visibility_pixel.hlsl'],
  'minimap-blue-fog':['shaders/minimap_blending_pixel.hlsl'],
  'map-icons':['shaders/minimap_pixel.hlsl','shaders/minimap_vertex.hlsl','shaders/minimap_projected_vertex.hlsl'],
  'atlas-fog':['metadata/materials/environment/worldmap/worldmap_fogofwar.fxgraph'],
  'map-style':['shaders/minimap_blending_pixel.hlsl'],
  'icon-size':[iconTablePath],
  atmosphere:[],weather:[], 'mtx-soft':[],
  'post-process':['shaders/postprocessuber.hlsl'],
  delirium:['metadata/effects/environment/league_affliction/fogattachment.ao','metadata/effects/environment/league_affliction/ashes.ao'],
  'color-mods':['data/statdescriptions/map_stat_descriptions.csd','data/statdescriptions/tablet_stat_descriptions.csd','data/statdescriptions/stat_descriptions.csd']
};
export const pendingIcons=['checkpoint-icons','breach-icons'];
export const transformRevision=3;
export const mapStyle={reveal:0.36,unexplored_rgb:[0.35,0.65,1.0],status:'experimental_until_game_render_test'};
function one(code,regex,label){const matches=[...code.matchAll(regex)];if(matches.length!==1)throw Error('Expected exactly one '+label+'; found '+matches.length);return matches[0];}
export function decodeResource(bytes,encoding){
  if(bytes.length>64*1024*1024)throw Error('Text resource exceeds 64 MiB');
  if(bytes[0]===0xfe&&bytes[1]===0xff)throw Error('UTF-16BE is unsupported');
  if(encoding==='utf16le'&&bytes.length%2)throw Error('Odd UTF-16LE byte length');
  const bom=encoding==='utf16le'?(bytes[0]===255&&bytes[1]===254?Buffer.from([255,254]):Buffer.alloc(0)):(bytes.subarray(0,3).equals(Buffer.from([239,187,191]))?Buffer.from([239,187,191]):Buffer.alloc(0));
  const text=new TextDecoder(encoding==='utf16le'?'utf-16le':'utf-8',{fatal:true}).decode(bytes);
  if(text.includes('\0'))throw Error('NUL in text resource; encoding/build requires inspection');
  return {text,encode:next=>Buffer.concat([bom,Buffer.from(next,encoding)])};
}
export function revealMinimap(text,style=mapStyle){
  const code=masked(text);
  if(/\bres_color(?:\.r)?\s*=\s*max\s*\(/.test(code))throw Error('Visibility shader already has a reveal floor; restore/review before staging');
  const anchor=one(code,/\bres_color\s*=\s*float4\(\s*1\.0f\s*,\s*0\.0f\s*,\s*0\.0f\s*,\s*1\.0f\s*\)\s*;/g,'visibility assignment');
  // Apply the floor at the function return, outside conditional explored-tile branches.
  const end=one(code,/\breturn\s+res_color\s*;/g,'res_color return');
  if(end.index<anchor.index)throw Error('Unexpected visibility shader order');
  const floor=`res_color.r = max(res_color.r, ${shaderFloat(style.reveal/2)}f);`;
  return text.slice(0,end.index)+floor+(text.includes('\r\n')?'\r\n':'\n')+'    '+text.slice(end.index);
}
export function blueFog(text,style=mapStyle){
  const code=masked(text);
  if(text.includes('EXILE_LENS_BLUE_FOG'))throw Error('Blue fog is already patched');
  const definition=one(code,/\bfloat\s+visibility\s*=[^;]+;/g,'visibility definition');
  const color=one(code,/\bfloat4\s+walkability_map_color\s*=\s*lerp\(\s*walkable_color\s*,\s*float4\([^;]*?\)\s*,\s*walkable_to_edge_ratio\s*\)\s*;/g,'walkability color expression');
  one(code,/\bfloat4\s+walkable_color\s*=\s*float4\([^;]*\)\s*;/g,'walkable color definition');
  const edge=one(code,/\bfloat\s+unexplored_edge\s*=\s*saturate\(visibility \* \(1\.0f - visibility\) \* 4\.0f \* saturate\(2\.0f - 2\.0f \* walkable_dist\)\)\s*;/g,'unexplored edge expression');
  const key=one(code,/\bgeometry_sample\.a\s*\*=\s*color_key_fade\s*;/g,'geometry transparency key');
  const frontier=one(code,/\bwalkability_map_color\s*=\s*lerp\(\s*walkability_map_color\s*\*\s*float4\(\s*1\.0f\s*,\s*1\.0f\s*,\s*1\.0f\s*,\s*visibility\s*\)\s*,\s*float4\(\s*0\.0f\s*,\s*0\.5f\s*,\s*1\.0f\s*,\s*0\.5f\s*\)\s*,\s*pow\(\s*saturate\(unexplored_edge\)\s*,\s*25\.0f\s*\)\s*\)\s*;/g,'opaque unexplored frontier blend');
  if(!(color.index<definition.index&&definition.index<edge.index&&edge.index<key.index&&key.index<frontier.index))throw Error('Unknown blending shader order');
  const tint=`float3(${style.unexplored_rgb.map(v=>shaderFloat(v)+'f').join(', ')})`;
  // The native frontier blend adds up to 50% alpha. Remove that fill rather
  // than recolouring it. Unexplored floors have zero alpha; wall/geometry
  // outlines retain their original alpha and the game's opacity controls.
  const insertion=`\n    // EXILE_LENS_BLUE_FOG: transparent unexplored floor, light-blue outlines\n    float exile_lens_unexplored = 1.0f - step(${shaderFloat(style.reveal+0.0001)}f, visibility);\n    walkability_map_color.rgb = lerp(walkability_map_color.rgb, ${tint}, exile_lens_unexplored);\n    walkability_map_color.a *= lerp(1.0f, walkable_to_edge_ratio, exile_lens_unexplored);`;
  const changes=[
    {at:definition.index+definition[0].length,length:0,text:insertion},
    {at:key.index+key[0].length,length:0,text:`\n    geometry_sample.rgb = lerp(geometry_sample.rgb, ${tint}, exile_lens_unexplored);`},
    {at:frontier.index,length:frontier[0].length,text:'walkability_map_color *= float4(1.0f, 1.0f, 1.0f, visibility);'}
  ];
  let output=text;
  for(const c of changes.sort((a,b)=>b.at-a.at))output=output.slice(0,c.at)+c.text.replaceAll('\n',text.includes('\r\n')?'\r\n':'\n')+output.slice(c.at+c.length);
  return output;
}
export function atlasFog(text){
  const code=masked(text),changes=[];
  for(const key of ['nodes','links']){
    // Match quoted keys only when the following colon is active code, not a comment/string.
    const found=[...text.matchAll(new RegExp('"'+key+'"\\s*:\\s*\\[','g'))].filter(m=>code[m.index+m[0].lastIndexOf(':')]===':');
    if(found.length!==1)throw Error('Expected one Atlas '+key+' array');
    const start=found[0].index+found[0][0].lastIndexOf('[');let depth=1,end=start+1;
    for(;end<code.length&&depth;end++){if(code[end]==='[')depth++;else if(code[end]===']')depth--;}
    if(depth)throw Error('Unbalanced Atlas '+key+' array');
    changes.push({start,end});
  }
  changes.sort((a,b)=>b.start-a.start);
  if(changes[1].end>changes[0].start)throw Error('Nested Atlas arrays require review');
  let output=text;for(const {start,end} of changes)output=output.slice(0,start)+'[]'+output.slice(end);
  return output;
}
export function revealIconPixels(text){
  const code=masked(text);
  const fn=one(code,/\bfloat4\s+RenderIcons\s*\([^)]*\)\s*:\s*PIXEL_RETURN_SEMANTIC\s*\{/g,'native icon shader entry point');
  const start=fn.index+fn[0].length;let depth=1,end=start;
  for(;end<code.length&&depth;end++){if(code[end]==='{')depth++;else if(code[end]==='}')depth--;}
  if(depth)throw Error('Unbalanced native icon shader');
  const body=code.slice(start,end-1);
  const visibility=one(body,/\bfloat\s+visibility\s*=\s*lerp\(\s*saturate\(\s*ReadVisibilitySample\(poi_position\)\.x\s*\*\s*2\.0\s*\)\s*,\s*1\.0\s*,\s*ignore_visibility\s*\)\s*;/g,'native icon visibility calculation');
  const opacity=one(body,/\btexcolour\.a\s*\*=\s*visibility\s*\*\s*alpha_override\s*;/g,'native icon alpha override');
  one(body,/\breturn\s+OutputSDR\(texcolour,\s*sdr_scale\)\s*;/g,'native icon output');
  // The previous revision retained alpha_override. Its producer is not known
  // from these assets, and it can still make a submitted icon fully transparent.
  // Remove both opacity gates, retaining the icon texture's transparent outline,
  // map clipping and every other entry point. This cannot create missing draws.
  if(opacity.index<visibility.index)throw Error('Unknown native icon opacity order');
  const changes=[
    {at:start+opacity.index,length:opacity[0].length,text:'texcolour.a *= visibility;'},
    {at:start+visibility.index,length:visibility[0].length,text:'float visibility = 1.0;'}
  ];
  let output=text;for(const change of changes)output=output.slice(0,change.at)+change.text+output.slice(change.at+change.length);
  return output;
}
export function revealIconVertices(text){
  const code=masked(text);
  const assignment=one(code,/\bfloat2\s+pos\s*=\s*input\.position\s*\*\s*input\.visibility\s*;/g,'minimap visibility-scaled vertex');
  one(code,/\boutput\.pos\s*=\s*mul\(\s*float4\(\s*pos\s*,\s*0\.0f\s*,\s*1\.0f\s*\)\s*,\s*transform\s*\)\s*;/g,'minimap position transform');
  return text.slice(0,assignment.index)+'float2 pos = input.position;'+text.slice(assignment.index+assignment[0].length);
}
export function styleMap(text,style){
  if(style.wall_brightness===1&&style.floor_opacity===1)return text;
  const code=masked(text),floor=one(code,/\bfloat4\s+walkable_color\s*=\s*float4\([^;]*\)\s*;/g,'walkable color');
  one(code,/\bfloat4\s+walkability_map_color\s*=\s*lerp\([^;]+;/g,'wall color');
  const edge=one(code,/\bfloat\s+unexplored_edge\s*=/g,'unexplored edge');
  const changes=[{at:floor.index+floor[0].length,text:`\n    walkable_color.a = saturate(walkable_color.a * ${shaderFloat(style.floor_opacity)}f);`},{at:edge.index,text:`walkability_map_color.rgb *= lerp(1.0f, ${shaderFloat(style.wall_brightness)}f, walkable_to_edge_ratio);\n    `}];
  let result=text;for(const c of changes.sort((a,b)=>b.at-a.at))result=result.slice(0,c.at)+c.text.replaceAll('\n',text.includes('\r\n')?'\r\n':'\n')+result.slice(c.at);return result;
}
export function scaleIcons(bytes,scale){
  const table=inspectIconTable(bytes),out=Buffer.from(bytes);let count=0;
  for(let i=0;i<table.row_count;i++)for(const field of [8,12]){const at=4+i*42+field,n=bytes.readInt32LE(at);if(n>0){if(n>1024)throw Error('Unexpected icon radius');const next=Math.max(1,Math.round(n*scale));out.writeInt32LE(next,at);if(next!==n)count++;}}
  return {bytes:out,details:{changed:!out.equals(bytes),scaled_fields:count,row_count:table.row_count}};
}
export function transformResource(feature,bytes,profile,assetPath){
  const options=normalizeOptions(profile.options);
  if(feature==='icon-size')return scaleIcons(bytes,options.map.icon_scale);
  const decoded=decodeResource(bytes,bytes[0]===255&&bytes[1]===254||['camera','camera-zones','atlas-fog','color-mods','delirium','atmosphere','weather','mtx-soft'].includes(feature)?'utf16le':'utf8');
  let text,details={};
  if(feature==='camera'){const result=transformZoom(decoded.text,profile.zoom);text=result.text;const {text:_,...rest}=result;details=rest;}
  else if(feature==='camera-zones'){
    if(!targets['camera-zones'].includes(assetPath))throw Error('Camera override is outside the inspected allowlist');
    if(!/\bon_initial_position_set\s*=/.test(masked(decoded.text)))throw Error('Unknown zone zoom handler');
    const result=transformZoom(decoded.text,profile.zoom);if(result.mode!=='replace_numeric_argument')throw Error('Zone must contain one numeric camera call');text=result.text;details={mode:result.mode,scope:'15_inspected_proximity_zoom_assets',cinematic_controls:'preserved',fov_degrees:null};
  }
  else if(feature==='minimap')text=revealMinimap(decoded.text,options.map);
  else if(feature==='minimap-blue-fog')text=blueFog(decoded.text,options.map);
  else if(feature==='map-style')text=styleMap(decoded.text,options.map);
  else if(['atmosphere','weather'].includes(feature))text=environment(decoded.text,feature,options.clarity);
  else if(feature==='post-process')text=postProcess(decoded.text,options.clarity);
  else if(feature==='delirium')text=emptyVisualBlocks(decoded.text,['AnimatedRender','FixedMesh','SkinMesh','ParticleEffects']);
  else if(feature==='mtx-soft')text=assetPath.endsWith('.epk')?'':'0';
  else if(feature==='color-mods'){const result=colorModifiers(decoded.text,options.color_groups);text=result.text;details=result.details;}
  else if(feature==='atlas-fog')text=atlasFog(decoded.text);
  else if(feature==='map-icons'){
    if(!targets['map-icons'].includes(assetPath))throw Error('Unknown native icon shader');
    text=assetPath.endsWith('/minimap_pixel.hlsl')?revealIconPixels(decoded.text):revealIconVertices(decoded.text);
    details={scope:'all_submitted_native_map_icons',transform_revision:2,preserves:'texture_alpha_render_circle_subgraph',opacity_mode:'texture_alpha_only',limitations:['client_alpha_override_removed_may_expose_state_hidden_icons','does_not_create_missing_draw_calls_or_load_distant_encounters'],entity_availability:'not_established_by_shader_patch'};
  }
  else throw Error('No verified transform for '+feature);
  return {bytes:decoded.encode(text),details:{feature,changed:text!==decoded.text,...details,installed_build_verified:false}};
}
