import path from 'node:path';
import {ROOT,readJson} from './core.mjs';

// Keep the pinned upstream import intact. Re-importing it cannot erase extensions.
export function composeCampaign(base,extension) {
  const active=base.acts.filter(a=>a.id!=='interludes');
  const legacy=base.acts.filter(a=>a.id==='interludes');
  const ids=new Set(active.map(a=>a.id));
  for(const act of extension.acts){if(ids.has(act.id))throw Error(`Duplicate act ${act.id}`);ids.add(act.id);}
  return {...base,schema_version:2,dataset_version:`${base.dataset_version}+${extension.dataset_version}`,
    game_build_compatibility:'unverified',target_patch:extension.target_patch,
    acts:[...active,...extension.acts],legacy_acts:legacy,
    sources:extension.sources,quests:extension.quests,unresolved:extension.unresolved,
    inspection_targets:extension.inspection_targets,automation:extension.automation,
    permanent_routes:extension.permanent_routes??[],campaign_reward_reference:extension.campaign_reward_reference??null,
    coverage:{earlier_acts:'Pinned historical import; not revalidated for 1.0.',new_acts:'Published references; local build validation pending.'}};
}
export const campaign=composeCampaign(readJson(path.join(ROOT,'data/campaign.json')),readJson(path.join(ROOT,'data/campaign-acts-5-6.json')));
export const zones=campaign.acts.flatMap(a=>a.zones);
const normalize=text=>String(text).normalize('NFKC').toLowerCase().replace(/[\u2018\u2019]/g,"'").trim().replace(/^the /,'');
export function matchZone(name) {
  const matches=zones.filter(z=>z.aliases.some(a=>normalize(a)===normalize(name)));
  return {status:matches.length===1?'matched':matches.length?'ambiguous':'unknown',confidence:matches.length===1?1:null,
    zone:matches.length===1?matches[0]:null,candidates:matches.map(z=>z.id)};
}
