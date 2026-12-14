import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const native=process.argv.includes('--native');
const manifest=native?['--manifest-path','native/Cargo.toml']:[];
const result=spawnSync('cargo',['metadata',...manifest,'--locked','--offline','--format-version','1'],{cwd:root,encoding:'utf8',windowsHide:true,maxBuffer:20*1024*1024});
if(result.status!==0)throw new Error(result.stderr);
const metadata=JSON.parse(result.stdout);
const packages=metadata.packages.filter(p=>p.source).map(p=>({name:p.name,version:p.version,license:p.license,source:p.source,dependencies:p.dependencies.map(d=>({name:d.name,requirement:d.req,kind:d.kind??'normal',optional:d.optional})),build_script:p.targets.some(t=>t.kind.includes('custom-build'))}));
const report={schema_version:1,checked_at:new Date().toISOString(),npm_dependencies:0,rust_packages:packages,advisory_provider:'https://api.osv.dev/v1/querybatch',advisory_status:'not_checked',findings:[],limitations:['Advisory matching is not a complete source-security audit.','Research repositories are not runtime dependencies and were not built.','Node and Rust toolchain binaries already existed on the host.']};
if(process.argv.includes('--online')) {
  try {
    const response=await fetch(report.advisory_provider,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({queries:packages.map(p=>({package:{name:p.name,ecosystem:'crates.io'},version:p.version}))}),signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw new Error(`OSV HTTP ${response.status}`);
    const data=await response.json();
    if(!Array.isArray(data.results)||data.results.length!==packages.length)throw new Error('Incomplete OSV response');
    report.advisory_status='checked';report.findings=data.results.flatMap((r,i)=>(r.vulns??[]).map(v=>({package:packages[i].name,version:packages[i].version,...v})));
  }catch(error){report.advisory_status='unavailable';report.advisory_error=error.message;}
}
fs.mkdirSync(path.join(root,'reports'),{recursive:true});
fs.writeFileSync(path.join(root,`reports/${native?'NATIVE_':''}DEPENDENCY_AUDIT.json`),JSON.stringify(report,null,2)+'\n');
const tree=spawnSync('cargo',['tree',...manifest,'--locked','--offline'],{cwd:root,encoding:'utf8',windowsHide:true});
fs.writeFileSync(path.join(root,`reports/${native?'NATIVE_':''}DEPENDENCY_TREE.txt`),tree.stdout.replaceAll(root,'<project>'));
console.log(JSON.stringify({packages:packages.length,advisory_status:report.advisory_status,findings:report.findings}));
