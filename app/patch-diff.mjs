import {normalizeOptions} from './patch-settings.mjs';
import {targets} from './patch-transforms.mjs';

function settings(profile,feature){
 if(!profile.enabled.includes(feature))return null;
 const {map:m,clarity:c,color_groups}=normalizeOptions(profile.options);
 switch(feature){
  case 'camera':case 'camera-zones':return profile.zoom;
  case 'minimap':return m.reveal;
  case 'minimap-blue-fog':return [m.reveal,m.unexplored_rgb];
  case 'map-style':return [m.wall_brightness,m.floor_opacity];
  case 'icon-size':return m.icon_scale;
  case 'weather':return [c.rain,c.clouds];
  case 'atmosphere':return [c.ambient_fog,c.screenspace_fog];
  case 'post-process':return [c.bloom,c.vignette,c.depth_of_field];
  case 'color-mods':return [...color_groups].sort();
  default:return true;
 }
}
export function changedFeatures(before,after){
 return [...new Set([...Object.keys(targets),...before.enabled,...after.enabled])]
  .filter(feature=>JSON.stringify(settings(before,feature))!==JSON.stringify(settings(after,feature)));
}
