import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {ROOT,core,coreBinary} from '../app/core.mjs';
import {host} from '../app/inspect.mjs';
const result={platform:process.platform,architecture:process.arch,node:process.versions.node,root:ROOT,checks:{},issues:[]};
if(process.platform==='win32'){
 try{
  const probe="$ErrorActionPreference='Stop'; $keys=@('HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}','HKCU:\\Software\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'); foreach($key in $keys){$v=(Get-ItemProperty -LiteralPath $key -Name pv -ErrorAction SilentlyContinue).pv; if($v -and $v -ne '0.0.0.0'){Write-Output $v; exit 0}}; exit 1";
  result.checks.webview2=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',probe],{encoding:'utf8',windowsHide:true,timeout:10000}).trim();
 }catch{result.checks.webview2=false;result.issues.push('Install Microsoft WebView2 Runtime, then launch again.');}
}
const probeFile=path.join(ROOT,'.exilelens-write-check-'+randomUUID());
try{fs.writeFileSync(probeFile,'',{flag:'wx'});fs.unlinkSync(probeFile);result.checks.writable_folder=true;}catch{result.checks.writable_folder=false;result.issues.push('Extract the full ZIP to a writable local folder.');}
try{result.checks.core=fs.existsSync(coreBinary());core('vendor-regex',{terms:['maximum life']});result.checks.core_exec=true;}catch(e){result.issues.push(e.message);}
try{await import('node:sqlite');result.checks.sqlite=true;}catch{result.issues.push('Node.js 22.13+ with node:sqlite is required');}
result.checks.overlay=['bin/exile-lens-overlay.exe','native/target/debug/exile-lens-overlay.exe','native/target/release/exile-lens-overlay.exe'].some(p=>fs.existsSync(path.join(ROOT,p)));
result.checks.host_discovery=fs.existsSync(path.join(ROOT,'HOST_MANIFEST.json'));
result.checks.game_index=host().installations.some(i=>fs.existsSync(path.join(i.path,'Bundles2','_.index.bin')));
result.checks.game_log=host().installations.some(i=>[i.client_log,path.join(i.path,'logs','Client.txt')].filter(Boolean).some(p=>fs.existsSync(p)));
result.ready=!!result.checks.core_exec&&!!result.checks.sqlite&&result.checks.overlay&&!!result.checks.webview2&&result.checks.writable_folder&&process.platform==='win32'&&process.arch==='x64';
console.log(JSON.stringify(result,null,2));
if(!result.ready)process.exitCode=1;
