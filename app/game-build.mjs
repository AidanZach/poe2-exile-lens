import fs from 'node:fs';
import path from 'node:path';

export function installedBuild(indexPath){
 if(!indexPath)return {store:'unknown',build_id:null};
 const gameRoot=path.dirname(path.dirname(path.resolve(indexPath)));
 const manifest=path.join(path.dirname(path.dirname(gameRoot)),'appmanifest_2694490.acf');
 try{
  const info=fs.statSync(manifest);if(!info.isFile()||info.size>1024*1024)throw Error('Invalid Steam manifest');
  const text=fs.readFileSync(manifest,'utf8'),field=name=>text.match(new RegExp('"'+name+'"\\s+"([^"\\r\\n]*)"','i'))?.[1]??null;
  if(field('appid')!=='2694490'||field('installdir')?.toLowerCase()!==path.basename(gameRoot).toLowerCase())return {store:'unknown',build_id:null};
  const build=field('buildid'),target=field('TargetBuildID');if(!/^\d+$/.test(build??''))throw Error('Invalid Steam build ID');
  return {store:'steam',app_id:'2694490',build_id:build,target_build_id:target,update_pending:!!target&&target!==build,manifest};
 }catch(error){return {store:'unknown',build_id:null,...(error.code==='ENOENT'?{}:{error:error.message})};}
}
export const buildChanged=(before,after)=>!!before?.build_id&&!!after?.build_id&&before.build_id!==after.build_id;
export function assertBuildStable(before,after){if(buildChanged(before,after)||after.update_pending)throw Error('Steam build changed or an update is pending. Wait for Steam and recheck the installed build.');}
