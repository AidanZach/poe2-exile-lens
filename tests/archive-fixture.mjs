import fs from 'node:fs';
import path from 'node:path';
export const camera=Buffer.concat([Buffer.from([255,254]),Buffer.from('ClientAnimation\n{\n team = 1\n on_initial_position_set = { OtherAction(); CreateCameraZoomNode(5000.0, 5000.0, 1.0); }\n}\n','utf16le')]);
export const resources=[
 ['metadata/characters/character.ot',camera],
 ['shaders/minimap_visibility_pixel.hlsl',Buffer.from('// synthetic shader fixture\nfloat4 main(){return float4(1,0,0,1);}\n')],
 ['shaders/minimap_blending_pixel.hlsl',Buffer.from('// synthetic blending fixture\n')],
 ['metadata/materials/environment/worldmap/worldmap_fogofwar.fxgraph',Buffer.from('{"nodes":[],"links":[]}','utf16le')],
 ['metadata/terrain/leagues/breach/example.ot',Buffer.from('fixture-only\n')]
];
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const u64=n=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(n));return b;};
const mask=(1n<<64n)-1n;
export function hashName(name,mode='fnv'){
 const bytes=Buffer.from(name.toLowerCase());
 if(mode==='fnv'){let h=0xcbf29ce484222325n;for(const b of Buffer.concat([bytes,Buffer.from('++')]))h=((h^BigInt(b))*0x100000001b3n)&mask;return h;}
 const m=0xc6a4a7935bd1e995n;let h=0x1337b33fn^((BigInt(bytes.length)*m)&mask),i=0;
 for(;i+8<=bytes.length;i+=8){let k=(bytes.readBigUInt64LE(i)*m)&mask;k^=k>>47n;k=(k*m)&mask;h=((h^k)*m)&mask;}
 if(i<bytes.length){let tail=0n;for(let j=0;i+j<bytes.length;j++)tail|=BigInt(bytes[i+j])<<BigInt(8*j);h=((h^tail)*m)&mask;}
 h^=h>>47n;h=(h*m)&mask;return h^(h>>47n);
}
export function pack(raw,chunkSize=64){
 const chunks=[];for(let i=0;i<raw.length;i+=chunkSize)chunks.push(Buffer.concat([Buffer.from([0xcc,6]),raw.subarray(i,i+chunkSize)]));
 const compressed=chunks.reduce((n,c)=>n+c.length,0),head=Buffer.alloc(60);
 head.writeUInt32LE(raw.length,0);head.writeUInt32LE(compressed,4);head.writeUInt32LE(48+4*chunks.length,8);head.writeUInt32LE(9,12);head.writeUInt32LE(1,16);
 head.writeBigUInt64LE(BigInt(raw.length),20);head.writeBigUInt64LE(BigInt(compressed),28);head.writeUInt32LE(chunks.length,36);head.writeUInt32LE(chunkSize,40);
 return Buffer.concat([head,...chunks.map(b=>u32(b.length)),...chunks]);
}
export function makeArchive(dir,{mode='fnv',bundleName='data',entries=resources,badRange=false}={}){
 fs.mkdirSync(dir,{recursive:true});
 const data=Buffer.concat(entries.map(([,bytes])=>bytes));let offset=0;
 const records=entries.map(([name,bytes])=>{const r=Buffer.concat([u64(hashName(name,mode)),u32(0),u32(badRange?0xffffffff:offset),u32(bytes.length)]);offset+=bytes.length;return r;});
 const spec=Buffer.concat(entries.map(([name])=>Buffer.concat([u32(1),Buffer.from(name),Buffer.from([0])])));
 const raw=Buffer.concat([u32(1),u32(Buffer.byteLength(bundleName)),Buffer.from(bundleName),u32(data.length),u32(records.length),...records,u32(1),u64(mode==='fnv'?0x07e47507b4a92e53n:0xf42a94e69cff42fen),u32(0),u32(spec.length),u32(spec.length),pack(spec)]);
 const index=path.join(dir,'_.index.bin');fs.writeFileSync(index,pack(raw));
 if(bundleName==='data')fs.writeFileSync(path.join(dir,'data.bundle.bin'),pack(data));
 return {index,bundle:path.join(dir,'data.bundle.bin'),raw};
}
