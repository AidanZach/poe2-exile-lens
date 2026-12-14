import fs from 'node:fs';
import path from 'node:path';
import {ROOT,core,coreBinary} from '../app/core.mjs';
import {host} from '../app/inspect.mjs';
const result={platform:process.platform,architecture:process.arch,node:process.versions.node,root:ROOT,checks:{},issues:[]};
try{result.checks.core=fs.existsSync(coreBinary());core('vendor-regex',{terms:['maximum life']});result.checks.core_exec=true;}catch(e){result.issues.push(e.message);}
try{await import('node:sqlite');result.checks.sqlite=true;}catch{result.issues.push('Node.js 22.13+ with node:sqlite is required');}
result.checks.overlay=['bin/exile-lens-overlay.exe','native/target/debug/exile-lens-overlay.exe','native/target/release/exile-lens-overlay.exe'].some(p=>fs.existsSync(path.join(ROOT,p)));
result.checks.host_discovery=fs.existsSync(path.join(ROOT,'HOST_MANIFEST.json'));
result.checks.game_index=host().installations.some(i=>fs.existsSync(path.join(i.path,'Bundles2','_.index.bin')));
result.checks.game_log=host().installations.some(i=>i.client_log&&fs.existsSync(i.client_log));
result.ready=!!result.checks.core_exec&&!!result.checks.sqlite&&result.checks.overlay&&process.platform==='win32'&&process.arch==='x64';
console.log(JSON.stringify(result,null,2));
if(!result.ready)process.exitCode=1;
