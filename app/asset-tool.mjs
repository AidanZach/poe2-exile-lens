import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {ROOT} from './core.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
// These are source-inspected mechanisms, not copied from the unlicensed C# fork.
// Primary reference: tiny-poe2smoother (MIT), pinned in REPOSITORY_INDEX.json.
export function inspectIndex(filename) {
  if(typeof filename!=='string'||!/^_\.index(?:\.high)?\.bin$/i.test(path.basename(filename)))throw new Error('Select _.index.bin or _.index.high.bin inside Bundles2');
  const resolved=fs.realpathSync(filename);const stat=fs.statSync(resolved);
  if(!stat.isFile())throw new Error('Index path is not a regular file');
  const fd=fs.openSync(resolved,'r');const header=Buffer.alloc(60);
  try{if(fs.readSync(fd,header,0,60,0)!==60)throw new Error('Index is smaller than the supported bundle header');}finally{fs.closeSync(fd);}
  const u32=offset=>header.readUInt32LE(offset);const rawSize=header.readBigUInt64LE(20);const compressedSize=header.readBigUInt64LE(28);
  const headerSize=u32(8),chunkCount=u32(36),chunkSize=u32(40);
  if(headerSize<48||headerSize>16*1024*1024||headerSize<48+chunkCount*4||12+headerSize>stat.size)throw new Error('Unsupported or corrupt index header/chunk table');
  if(rawSize>1024n*1024n*1024n||compressedSize>BigInt(stat.size)||chunkSize===0||chunkSize>16*1024*1024)throw new Error('Unsupported index sizes');
  if(BigInt(chunkCount)!==(rawSize+BigInt(chunkSize)-1n)/BigInt(chunkSize))throw new Error('Inconsistent index chunk count');
  return {schema_version:1,path:resolved,size_bytes:stat.size,modified_at:stat.mtime.toISOString(),header:{uncompressed_bytes:Number(rawSize),compressed_bytes:Number(compressedSize),encoding:u32(12),chunk_count:chunkCount,chunk_size:chunkSize,header_size:headerSize},status:'header_validated',decoded:false,camera_asset_resolved:false,high_quality_variant:/\.high\.bin$/i.test(resolved),note:'Container header inspected. Codec, path records, asset spans and game compatibility have not been validated.'};
}

export function masked(text) {
  const out=text.split('');let i=0;
  const hide=(from,to)=>{for(let j=from;j<to;j++)if(out[j]!=='\n'&&out[j]!=='\r')out[j]=' ';};
  while(i<text.length){
    if(text[i]==='"'||text[i]==="'"){const quote=text[i];const start=i++;let closed=false;while(i<text.length){if(text[i]==='\\'){i+=2;continue;}if(text[i++]===quote){closed=true;break;}}if(!closed)throw new Error('Unterminated string in camera resource');hide(start,i);}
    else if(text.slice(i,i+2)==='//'){const end=text.indexOf('\n',i);const to=end<0?text.length:end;hide(i,to);i=to;}
    else if(text.slice(i,i+2)==='/*'){const end=text.indexOf('*/',i+2);if(end<0)throw new Error('Unterminated comment in camera resource');hide(i,end+2);i=end+2;}
    else i++;
  }
  return out.join('');
}
function closeDelimiter(code,start,open,close){let depth=0;for(let i=start;i<code.length;i++){if(code[i]===open)depth++;else if(code[i]===close&&--depth===0)return i;}throw new Error(`Unbalanced ${open}${close} in camera resource`);}
export function transformZoom(text,zoom) {
  if(typeof zoom!=='number'||!Number.isFinite(zoom)||zoom<1||zoom>2.4||Math.abs(zoom*10-Math.round(zoom*10))>1e-8)throw new Error('Zoom must be 1.0–2.4 in 0.1 steps');
  const code=masked(text);const calls=[...code.matchAll(/\bCreateCameraZoomNode\s*\(/g)];
  const value=zoom.toFixed(1);let output,mode;
  if(calls.length>1)throw new Error('Multiple camera zoom calls require build-specific review');
  if(calls.length===1){
    const start=code.indexOf('(',calls[0].index);const end=closeDelimiter(code,start,'(',')');let depth=0;const commas=[];
    for(let i=start+1;i<end;i++){if(code[i]==='(')depth++;else if(code[i]===')')depth--;else if(code[i]===','&&depth===0)commas.push(i);}
    if(commas.length!==2)throw new Error('Unknown camera call signature');
    const arg=text.slice(commas[1]+1,end);if(!/^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)\s*$/.test(arg))throw new Error('Zoom argument is not a numeric literal');
    const leading=arg.match(/^\s*/)[0],trailing=arg.match(/\s*$/)[0];
    output=text.slice(0,commas[1]+1)+leading+value+trailing+text.slice(end);mode='replace_numeric_argument';
  } else {
    const handlers=[...code.matchAll(/\bon_initial_position_set\s*=\s*\{/g)];
    if(handlers.length>1)throw new Error('Multiple initial-position handlers require review');
    const call=`CreateCameraZoomNode(5000.0, 5000.0, ${value});`;
    if(handlers.length===1){const open=code.indexOf('{',handlers[0].index);const close=closeDelimiter(code,open,'{','}');output=text.slice(0,close)+` ${call} `+text.slice(close);mode='append_to_existing_handler';}
    else {
      const anchors=[...code.matchAll(/^[ \t]*team[ \t]*=[ \t]*1[ \t]*;?[ \t]*\r?$/gm)];
      if(anchors.length!==1)throw new Error('Expected one team = 1 anchor in character.ot');
      const anchor=anchors[0];let balance=0;for(const c of code.slice(0,anchor.index)){if(c==='{')balance++;if(c==='}')balance--;if(balance<0)throw new Error('Unbalanced resource blocks');}if(balance<1)throw new Error('Team anchor is outside a resource block');
      const end=text.indexOf('\n',anchor.index);if(end<0)throw new Error('Missing newline after team anchor');
      const newline=text.includes('\r\n')?'\r\n':'\n';const indent=anchor[0].match(/^[ \t]*/)[0];output=text.slice(0,end+1)+`${indent}on_initial_position_set = { ${call} }${newline}`+text.slice(end+1);mode='insert_handler';
    }
  }
  return {text:output,changed:output!==text,mode,zoom,effect:'camera_distance',fov_degrees:null,scripted_zone_overrides:'not_modified'};
}
export function stageZoom(filename,zoom) {
  if(path.basename(filename).toLowerCase()!=='character.ot')throw new Error('Input must be an extracted character.ot resource');
  const original=fs.readFileSync(filename);if(original.length>4*1024*1024||original.length%2)throw new Error('Expected UTF-16LE resource under 4 MiB');
  if(original[0]===0xfe&&original[1]===0xff)throw new Error('UTF-16BE is not supported');
  const bom=original[0]===0xff&&original[1]===0xfe;
  const text=new TextDecoder('utf-16le',{fatal:true}).decode(original);
  const result=transformZoom(text,zoom);const replacement=Buffer.concat([bom?Buffer.from([0xff,0xfe]):Buffer.alloc(0),Buffer.from(result.text,'utf16le')]);
  const dir=path.join(ROOT,'state','staging',randomUUID());fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'character.ot.original'),original,{flag:'wx'});fs.writeFileSync(path.join(dir,'character.ot'),replacement,{flag:'wx'});
  const report={schema_version:1,created_at:new Date().toISOString(),asset:'metadata/characters/character.ot',source:path.resolve(filename),stage:dir,original_sha256:digest(original),replacement_sha256:digest(replacement),original_bytes:original.length,replacement_bytes:replacement.length,...result,text:undefined,game_files_modified:false,live_application_supported:false};
  fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(report,null,2));return report;
}
