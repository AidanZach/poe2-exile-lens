import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {ROOT} from '../app/core.mjs';
import {transformZoom,inspectIndex,stageZoom} from '../app/asset-tool.mjs';
import {validateProfile,patchCatalog} from '../app/patches.mjs';

test('camera transform changes only the numeric argument, ignoring comments and strings',()=>{
 const text='Actor\r\n{\r\n team = 1\r\n // CreateCameraZoomNode(1,2,9);\r\n on_initial_position_set = { Foo("CreateCameraZoomNode(1,2,3)"); CreateCameraZoomNode(5000.0, 5000.0, 1.2); Bar(); }\r\n}';
 const result=transformZoom(text,1.8);assert.equal(result.text,text.replace('5000.0, 1.2','5000.0, 1.8'));assert.equal(transformZoom(result.text,1.8).changed,false);
});
test('camera transform preserves existing handler actions and adds a missing handler',()=>{
 const original='Actor\n{\n team = 1\n on_initial_position_set = { KeepThis(); }\n}';const result=transformZoom(original,2.4);assert.ok(result.text.includes('KeepThis();'));assert.equal((result.text.match(/on_initial_position_set/g)||[]).length,1);
 const inserted=transformZoom('Actor\n{\n team = 1\n}\n',1.5);assert.equal(inserted.mode,'insert_handler');assert.ok(inserted.text.includes('1.5'));
});
test('camera transform rejects unsupported and ambiguous input',()=>{
 assert.throws(()=>transformZoom('team = 1',1.8));assert.throws(()=>transformZoom('CreateCameraZoomNode(1,2,1); CreateCameraZoomNode(1,2,2);',1.8));assert.throws(()=>transformZoom('CreateCameraZoomNode(1,2,other);',1.8));assert.throws(()=>transformZoom('',99));assert.throws(()=>transformZoom('"unfinished',1.8));
});
test('index header validates shape and rejects corrupt size fields',t=>{
 const base=path.join(ROOT,'state','tests');fs.mkdirSync(base,{recursive:true});const dir=fs.mkdtempSync(path.join(base,'index-'));t.after(()=>{assert.ok(path.resolve(dir).startsWith(path.resolve(base)+path.sep));fs.rmSync(dir,{recursive:true,force:true});});
 const file=path.join(dir,'_.index.bin');const bytes=Buffer.alloc(68);bytes.writeUInt32LE(52,8);bytes.writeUInt32LE(9,12);bytes.writeBigUInt64LE(4n,20);bytes.writeBigUInt64LE(4n,28);bytes.writeUInt32LE(1,36);bytes.writeUInt32LE(262144,40);fs.writeFileSync(file,bytes);assert.equal(inspectIndex(file).decoded,false);
 bytes.writeUInt32LE(0xffffffff,8);fs.writeFileSync(file,bytes);assert.throws(()=>inspectIndex(file));
});
test('zoom staging preserves source bytes and UTF-16LE BOM',t=>{
 const base=path.join(ROOT,'state','tests');fs.mkdirSync(base,{recursive:true});const dir=fs.mkdtempSync(path.join(base,'zoom-'));let staged;
 t.after(()=>{for(const [target,parent] of [[dir,base],[staged,path.join(ROOT,'state','staging')]])if(target){assert.ok(path.resolve(target).startsWith(path.resolve(parent)+path.sep));fs.rmSync(target,{recursive:true,force:true});}});
 const file=path.join(dir,'character.ot');const original=Buffer.concat([Buffer.from([255,254]),Buffer.from('Actor\r\n{\r\n team = 1\r\n}\r\n','utf16le')]);fs.writeFileSync(file,original);const result=stageZoom(file,1.8);staged=result.stage;assert.deepEqual(fs.readFileSync(file),original);assert.equal(result.game_files_modified,false);assert.deepEqual(fs.readFileSync(path.join(staged,'character.ot')).subarray(0,2),Buffer.from([255,254]));
});
test('patch profiles contain only source-backed controls and distinguish unsupported features',()=>{
 assert.equal(patchCatalog.patches.length,26);assert.ok(patchCatalog.patches.every(p=>!p.live_apply));assert.throws(()=>validateProfile({enabled:['made-up'],zoom:1.8,index_path:''}));assert.equal(validateProfile({enabled:['camera','camera'],zoom:1.8,index_path:''}).enabled.length,1);
});
