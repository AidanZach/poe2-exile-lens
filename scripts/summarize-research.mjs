import fs from 'node:fs';
import path from 'node:path';
import {ROOT,readJson} from '../app/core.mjs';
const index=readJson(path.join(ROOT,'REPOSITORY_INDEX.json'));
const findings={
 'kengzzzz/tiny-poe2smoother':{architecture:'Rust eframe desktop and CLI; bundle/GGPK storage; vendored C++ codec',entry_points:['src/main.rs','src/lib.rs','src/bundle/mod.rs','src/backup.rs'],reuse:'Selected first-party MIT modules only after per-file review. Do not import vendor/ooz: GPL-3.0-or-later decoder and educational-only compressor headers conflict with blanket MIT reuse.',runtime_status:'Not built; upstream requires Rust 1.99, host has 1.93.'},
 'PanCrucian/PoeSmoother':{architecture:'C# .NET 9 WPF; LibGGPK3.LibBundledGGPK3 2.7.4; oo2core.dll',entry_points:['PoeSmoother/App.xaml.cs','PoeSmoother/MainWindow.xaml.cs','PoeSmoother/PoeSmoother.csproj'],reuse:'No project license identified. Reference only. Shares Gineticus/PoeRedux parent with shuzukuto.'},
 'shuzukuto/PoeSmoother':{architecture:'C# WPF; fork of Gineticus/PoeRedux',entry_points:['PoeSmoother/MainWindow.xaml.cs','PoeSmoother/PoeSmoother.csproj'],reuse:'No project license identified. Reference only; not an independent implementation of the other fork.'},
 'trappuss/POE2AssetBrowser':{architecture:'C++17 Qt6 OpenGL; bundle index, Oodle wrapper, DDS and model decoders',entry_points:['CMakeLists.txt','src/main.cpp','src/bundle/Oodle.cpp','docs/FORMATS.md'],reuse:'No top-level project license identified. Reference only; third_party README licensing claims need verification against source headers.'},
 'juddisjudd/ggpk-explorer':{architecture:'Rust egui; GGPK and Bundles2; graphics/audio decoders and updates',entry_points:['src/main.rs','Cargo.toml'],reuse:'GPL-3.0: no code copied into the MIT MVP; evaluate a separately licensed reader adapter later.'},
 'viktorfaubl/poe2-config-doctor':{architecture:'C# CLI; INI inspection; log rules; backup and shader-cache maintenance',entry_points:['src/Poe2ConfigDoctor/Program.cs','src/Poe2ConfigDoctor/Config/BackupManager.cs','src/Poe2ConfigDoctor/Config/Baseline.cs'],reuse:'No license identified; reference only. No source copied. Exile Lens independently inspects allowlisted settings present in local INI.'},
 'Lailloken/Exile-UI':{architecture:'AutoHotkey UI and modules; client-log reader; layout templates and screen context',entry_points:['modules/client log.ahk','README.md'],reuse:'MIT code candidate; assets and template provenance require separate review. No code or images copied.'},
 'maluramichael/poe2overlay':{architecture:'Rust Tauri 2; Client.txt parsing; local UI; Windows APIs',entry_points:['src/log.rs','src/main.rs','Cargo.toml','tauri.conf.json'],reuse:'MIT log signatures adapted into src/parser.rs with retained license. Tail implementation replaced with transactional SQLite cursors.'},
 'P4wnyhof/p4wny-poe2-companion':{architecture:'Electron JavaScript; route JSON; price and regex modules',entry_points:['main.js','preload.js','pricecheck.js','data/route.json'],reuse:'MIT route data reused: 81 zones, 273 tasks. ExileXP upstream notice retained. Wiki pictures and separately sourced levels.json not copied.'},
 'kidans/PoE2-Reliquary':{architecture:'Tauri Rust and JavaScript frontend; campaign and run tracking',entry_points:['src-tauri/Cargo.toml','package.json'],reuse:'LICENSE contains MIT text plus NON-AI TRAINING ADDITIONAL TERMS. Treat as nonstandard; no code/data reused.'},
 'MoonFlowen/PoE2Smoother':{architecture:'Release/documentation repository; implementation absent',entry_points:['README.md'],reuse:'No reusable implementation. Advertised capabilities only; licensing/activation not bypassed.'},
 'poelite/POELite-App':{architecture:'Closed-source release/documentation repository',entry_points:['README.md'],reuse:'No reusable implementation. Marker claims do not verify hidden encounter discovery.'}
};
fs.mkdirSync(path.join(ROOT,'reports/repositories'),{recursive:true});
for(const repo of index.repositories){
 Object.assign(repo,findings[repo.repository],{audit_level:'targeted_source_and_manifest_review',application_executed:false,game_build_compatibility:'unverified'});
 if(repo.status==='source-indexed'&&repo.source_file_count===0)repo.status='documentation-only';
 const manifests=[];const graphs=[];
 for(const rel of repo.dependency_manifests??[]){
   const full=path.join(repo.local_path,rel);if(!fs.existsSync(full))continue;
   const raw=fs.readFileSync(full,'utf8');
   if(rel.endsWith('Cargo.lock')){const packages=raw.split('[[package]]').slice(1).map(block=>({name:block.match(/^name = "([^"]+)"/m)?.[1],version:block.match(/^version = "([^"]+)"/m)?.[1],dependencies:[...(block.match(/dependencies = \[([\s\S]*?)\]/)?.[1]??'').matchAll(/"([^"]+)"/g)].map(m=>m[1])}));graphs.push({file:rel,type:'cargo-lock',packages});}
   else if(rel.endsWith('package-lock.json')){const data=JSON.parse(raw);graphs.push({file:rel,type:'npm-lock',packages:Object.entries(data.packages??{}).map(([name,p])=>({name,version:p.version,dependencies:p.dependencies??{}}))});}
   else if(rel.endsWith('package.json')){const data=JSON.parse(raw);manifests.push({file:rel,type:'npm',dependencies:data.dependencies??{},devDependencies:data.devDependencies??{},scripts:data.scripts??{}});}
   else if(rel.endsWith('.csproj')){manifests.push({file:rel,type:'nuget-direct',packages:[...raw.matchAll(/PackageReference Include="([^"]+)" Version="([^"]+)"/g)].map(m=>({name:m[1],version:m[2]}))});}
   else if(rel.endsWith('Cargo.toml')){manifests.push({file:rel,type:'cargo-direct',declarations:raw.split(/\r?\n/).filter(line=>/^\[.*dependencies\]|^[a-zA-Z][\w-]*\s*=/.test(line))});}
 }
 repo.dependency_report=`reports/repositories/${repo.repository.replace('/','--')}.json`;
 fs.writeFileSync(path.join(ROOT,repo.dependency_report),JSON.stringify({repository:repo.repository,commit:repo.commit,manifest_review_only:true,manifests,lockfile_graphs:graphs,limitations:'Lockfile metadata is not execution, vulnerability scanning or game-build validation. C#/AHK transitive dependencies are not resolved.'},null,2)+'\n');
}
fs.writeFileSync(path.join(ROOT,'REPOSITORY_INDEX.json'),JSON.stringify(index,null,2)+'\n');
fs.writeFileSync(path.join(ROOT,'reports/REPOSITORY_SUMMARY.json'),JSON.stringify({schema_version:1,checked_at:new Date().toISOString(),repositories:index.repositories.map(({files,local_path,...r})=>r)},null,2)+'\n');
console.log(JSON.stringify({indexed:index.repositories.length,source_repositories:index.repositories.filter(r=>r.source_file_count>0).length,documentation_only:index.repositories.filter(r=>r.source_file_count===0).length}));
