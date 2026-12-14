import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {ROOT} from '../app/core.mjs';
const tag=process.argv[2]??'v0.1.0-preview.2';
if(process.platform!=='win32'||process.arch!=='x64'||process.versions.node!=='26.15.0')throw Error('This release recipe pins Windows x64 Node 26.15.0 and its accompanying license. Review both before changing the runtime.');
if(!/^v\d+\.\d+\.\d+(?:-[a-z0-9.]+)?$/.test(tag))throw Error('Invalid release tag');
const out=path.join(ROOT,'dist',`Exile-Lens-${tag}-windows-x64`);
if(fs.existsSync(out))throw Error('Package directory already exists. Use a fresh tag or remove only the reviewed package directory.');
fs.mkdirSync(out,{recursive:true});
const copy=(from,to=from)=>{const destination=path.join(out,to);fs.mkdirSync(path.dirname(destination),{recursive:true});fs.cpSync(path.join(ROOT,from),destination,{recursive:true,errorOnExist:true,force:false});};
for(const entry of ['app','data','web','third_party','package.json','README.md','LICENSE','AGENTS.md','Start-Overlay.ps1','Start-ExileLens.ps1','Stop-ExileLens.ps1','CAMPAIGN_ACTS_5_6.md','PATCH_WORKFLOW.md','RELEASE_NOTES.md','PUBLIC_READINESS.md'])copy(entry);
for(const file of ['discover-host.ps1','doctor.mjs','Capture-Frames.ps1','Request-Capture.ps1'])copy('scripts/'+file);
copy('target/release/exile-lens.exe','Exile-Lens.exe');
copy('target/release/exile-lens-core.exe','bin/exile-lens-core.exe');
copy('native/target/release/exile-lens-overlay.exe','bin/exile-lens-overlay.exe');
// Reuse the inspected, already-installed Node runtime; do not fetch or run a vendor installer.
fs.mkdirSync(path.join(out,'runtime'));fs.copyFileSync(process.execPath,path.join(out,'runtime','node.exe'),fs.constants.COPYFILE_EXCL);
const packages=new Map();
for(const manifest of ['Cargo.toml','native/Cargo.toml']){
 const meta=JSON.parse(execFileSync('cargo',['metadata','--manifest-path',manifest,'--locked','--offline','--format-version','1'],{cwd:ROOT,encoding:'utf8',windowsHide:true,maxBuffer:24*1024*1024}));
 for(const pkg of meta.packages)if(pkg.source)packages.set(pkg.name+'-'+pkg.version,pkg);
}
const licenseIndex=[];
for(const [id,pkg] of packages){
 const dir=path.dirname(pkg.manifest_path),destination=path.join(out,'third_party','rust',id);
 fs.mkdirSync(destination,{recursive:true});
 const names=fs.readdirSync(dir).filter(n=>/^(licen[sc]e|copying|notice)([-._]|$)/i.test(n));
 if(pkg.license_file&&!names.includes(pkg.license_file))names.push(pkg.license_file);
 const copied=[];
 for(const name of names){const file=path.resolve(dir,name);if(fs.existsSync(file)&&fs.statSync(file).isFile()){fs.copyFileSync(file,path.join(destination,path.basename(name)));copied.push(path.basename(name));}}
 licenseIndex.push({name:pkg.name,version:pkg.version,license:pkg.license,repository:pkg.repository,notices:copied});
}
fs.writeFileSync(path.join(out,'third_party','rust','index.json'),JSON.stringify(licenseIndex,null,2)+'\n');
const inventory=[];
function visit(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isSymbolicLink())throw Error('Package contains redirected file');if(e.isDirectory())visit(f);else{const name=path.relative(out,f).replaceAll('\\','/');if(/(^|\/)(state|logs|research|\.git|HOST_MANIFEST\.json)(\/|$)|\.(sqlite|db|bundle\.bin|ggpk|pdb)$/i.test(name))throw Error('Private/runtime data in package: '+name);const b=fs.readFileSync(f);inventory.push({path:name,bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')});}}}
visit(out);
fs.writeFileSync(path.join(out,'RELEASE-MANIFEST.json'),JSON.stringify({tag,platform:'windows-x64',node_version:process.versions.node,created_at:new Date().toISOString(),files:inventory},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({directory:out,files:inventory.length,bytes:inventory.reduce((n,f)=>n+f.bytes,0),rust_dependency_notices:licenseIndex.length}));
