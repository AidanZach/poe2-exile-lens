import {targets} from './patch-transforms.mjs';
import {protectedScene} from './clarity-transforms.mjs';
import {readArchive} from './archive-tool.mjs';
export const dynamicFeatures=['atmosphere','weather','mtx-soft'];
export function featuresForPath(profile,assetPath){
 const p=assetPath.toLowerCase();
 return Object.keys(targets).filter(f=>profile.enabled.includes(f)&&(targets[f].includes(p)||
  (!protectedScene(p)&&((['weather','atmosphere'].includes(f)&&p.endsWith('.env'))||
  (f==='mtx-soft'&&p.includes('/microtransactions/')&&!/portal|characterselect|charactercreate/.test(p)&&/\.(pet|trl|epk)$/.test(p))))));
}
export async function resolveTargets(profile,signal){
 const wanted=new Set(profile.enabled),byPath=new Map();
 const add=(p,f)=>{const features=byPath.get(p)??[];if(!features.includes(f))features.push(f);byPath.set(p,features);};
 for(const f of profile.enabled)for(const p of targets[f]??[])add(p,f);
 if(dynamicFeatures.some(f=>wanted.has(f))){
  const suffixes=[...(wanted.has('weather')||wanted.has('atmosphere')?['.env']:[]),...(wanted.has('mtx-soft')?['.pet','.trl','.epk']:[])];
  // Query filtering is OR. An empty query selects all paths with these suffixes;
  // the predicates below are the actual audited feature boundaries.
  const scan=await readArchive(profile.index_path,{queries:['.env','metadata/effects/microtransactions/'],path_suffixes:suffixes,limit:32768},signal);
  if(scan.has_more)throw Error('Target catalogue exceeds the complete-scan limit; no partial profile will be applied');
  for(const r of scan.matches){const p=r.path.toLowerCase();if(protectedScene(p))continue;
   if(p.endsWith('.env'))for(const f of ['atmosphere','weather'])if(wanted.has(f))add(p,f);
   if(wanted.has('mtx-soft')&&p.includes('/microtransactions/')&&!/portal|characterselect|charactercreate/.test(p)&&/\.(pet|trl|epk)$/.test(p))add(p,'mtx-soft');
  }
 }
 return byPath;
}
