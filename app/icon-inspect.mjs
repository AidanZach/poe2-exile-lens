// Read-only 64-bit MinimapIcons table inspection. Unknown flags are deliberately
// not assigned speculative meanings. Schema: third_party/MinimapIcons.gql (MIT).
export const iconTablePath='data/balance/minimapicons.datc64';
export const iconObjectPaths=[
 'metadata/miscellaneousobjects/checkpointbase.ot',
 'metadata/miscellaneousobjects/checkpoints/checkpoint_endgame.ot',
 'metadata/miscellaneousobjects/checkpoints/checkpoint_endgame_boss.ot',
 'metadata/miscellaneousobjects/breach/endgamebreach.ot',
 'metadata/miscellaneousobjects/breach/breachobject.ot'
];
export function inspectIconTable(bytes){
 if(bytes.length<12||bytes.length>8*1024*1024)throw Error('Unsupported MinimapIcons size');
 const rows=bytes.readUInt32LE(0),width=42,start=4+rows*width;
 if(rows<1||rows>100000||start+8>bytes.length||!bytes.subarray(start,start+8).equals(Buffer.alloc(8,0xbb)))throw Error('MinimapIcons schema mismatch: expected 42-byte rows and data marker');
 function string(at){const n=bytes.readBigUInt64LE(at);if(n>BigInt(bytes.length-start-2)||n<8n||n%2n)throw Error('Invalid MinimapIcons string pointer');const p=start+Number(n);let end=p;for(;end+1<bytes.length&&end-p<=8192;end+=2)if(bytes.readUInt16LE(end)===0)return new TextDecoder('utf-16le',{fatal:true}).decode(bytes.subarray(p,end));throw Error('Invalid MinimapIcons string');}
 const ids=new Set(),selected=[];
 for(let i=0;i<rows;i++){
  const at=4+i*width,id=string(at),name=string(at+26);
  if(ids.has(id))throw Error('Duplicate MinimapIcons Id');ids.add(id);
  if(bytes[at+16]>1||bytes[at+17]>1)throw Error('Invalid icon boolean fields');
  if(/^(Checkpoint|CheckpointNotActive|BossCheckpointActive|Breach|BreachBoss|WildBreachBossActive|WildBreachBossInactive|Waypoint)$/.test(id))selected.push({row:i,id,name,minimap_icon_radius:bytes.readInt32LE(at+8),largemap_icon_radius:bytes.readInt32LE(at+12),unknown_flags:[bytes[at+16],bytes[at+17]],minimap_icon_pointer_max_distance:bytes.readInt32LE(at+18),unknown_fields:[bytes.readInt32LE(at+22),bytes.readInt32LE(at+34),bytes.readInt32LE(at+38)]});
 }
 return {row_count:rows,row_bytes:width,selected,visibility_rule:'unresolved',note:'Icon radii and pointer distance are not proven full-map visibility switches. Unknown flags are unchanged.'};
}
