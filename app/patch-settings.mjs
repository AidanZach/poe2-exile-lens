export const defaultMapStyle=Object.freeze({reveal:0.36,unexplored_rgb:[0.35,0.65,1],wall_brightness:1,floor_opacity:1,icon_scale:1});
export function normalizeOptions(input={}){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid patch options');
 const numeric=(v,fallback,min,max,name)=>{v=v??fallback;if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error(`${name} must be ${min}–${max}`);return v;};
 const boolean=(v,fallback,name)=>{v=v??fallback;if(typeof v!=='boolean')throw Error('Invalid '+name);return v;};
 const m=input.map??{},c=input.clarity??{};
 const rgb=m.unexplored_rgb??defaultMapStyle.unexplored_rgb;if(!Array.isArray(rgb)||rgb.length!==3)throw Error('Map tint requires three channels');
 const map={reveal:numeric(m.reveal,0.36,0.05,0.95,'Unexplored brightness'),unexplored_rgb:rgb.map(v=>numeric(v,0,0,1,'Tint channel')),wall_brightness:numeric(m.wall_brightness,1,0,3,'Wall brightness'),floor_opacity:numeric(m.floor_opacity,1,0,5,'Floor opacity'),icon_scale:numeric(m.icon_scale,1,0.5,2,'Icon scale')};
 const clarity={rain:boolean(c.rain,true,'rain'),clouds:boolean(c.clouds,true,'clouds'),ambient_fog:boolean(c.ambient_fog,true,'ambient fog'),screenspace_fog:boolean(c.screenspace_fog,true,'screen fog'),bloom:boolean(c.bloom,true,'bloom'),vignette:boolean(c.vignette,true,'vignette'),depth_of_field:boolean(c.depth_of_field,false,'depth of field')};
 const color_groups=input.color_groups??['damage','defence','rewards'];if(!Array.isArray(color_groups)||color_groups.some(x=>!['damage','defence','rewards'].includes(x)))throw Error('Invalid modifier color group');
 return {map,clarity,color_groups:[...new Set(color_groups)]};
}
export const shaderFloat=n=>{const text=n.toFixed(4).replace(/0+$/,'');return text.endsWith('.')?text+'0':text;};
