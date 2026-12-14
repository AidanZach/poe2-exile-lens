import fs from 'node:fs';
import {deflateSync,crc32} from 'node:zlib';
import {ROOT} from '../app/core.mjs';
import path from 'node:path';
// Original geometric icon. Deterministic RGBA PNG inside the Windows ICO container.
const width=32,pixels=Buffer.alloc(width*(1+width*4));
for(let y=0;y<width;y++)for(let x=0;x<width;x++){
  const distance=Math.abs(x-15.5)+Math.abs(y-15.5);
  const color=distance>8&&distance<14?[221,194,138,255]:distance<14?[16,20,25,255]:[0,0,0,0];
  pixels.set(color,y*(1+width*4)+1+x*4);
}
function chunk(type,data){const result=Buffer.alloc(data.length+12);result.writeUInt32BE(data.length);result.write(type,4,4,'ascii');data.copy(result,8);result.writeUInt32BE(crc32(result.subarray(4,-4)),result.length-4);return result;}
const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width);ihdr.writeUInt32BE(width,4);ihdr[8]=8;ihdr[9]=6;
const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
const ico=Buffer.alloc(22);ico.writeUInt16LE(1,2);ico.writeUInt16LE(1,4);ico[6]=width;ico[7]=width;ico.writeUInt16LE(1,10);ico.writeUInt16LE(32,12);ico.writeUInt32LE(png.length,14);ico.writeUInt32LE(22,18);
const directory=path.join(ROOT,'native/icons');fs.mkdirSync(directory,{recursive:true});
fs.writeFileSync(path.join(directory,'icon.png'),png);fs.writeFileSync(path.join(directory,'icon.ico'),Buffer.concat([ico,png]));
