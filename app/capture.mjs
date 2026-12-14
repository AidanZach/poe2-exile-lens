import fs from 'node:fs';
import path from 'node:path';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash,randomUUID} from 'node:crypto';
import {ROOT,core,readJson} from './core.mjs';
const run=promisify(execFile);
const executable='C:/Program Files/NVIDIA Corporation/FrameViewSDK/bin/PresentMon_x64.exe';
const approvedHash='25fcc45da599b13c434d022c57214972b9fd64608e4820c399f41d01fb1961ba';
export function captureArguments(pid,seconds,file,id){
 if(!Number.isSafeInteger(pid)||pid<1||![15,30,60].includes(seconds))throw Error('Invalid capture duration or process');
 return ['--process_id',String(pid),'--timed',String(seconds),'--terminate_after_timed','--terminate_on_proc_exit','--output_file',file,'--session_name','ExileLens-'+id,'--no_console_stats','--no_track_input','--no_track_gpu','--v1_metrics'];
}
export function captureFrames(csv,pid){
 const rows=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(Boolean).map(l=>l.match(/(?:"(?:[^"]|"")*"|[^,]*)(?:,|$)/g)?.filter(x=>x!=='').map(s=>s.replace(/,$/,'').trim().replace(/^"|"$/g,'').replaceAll('""','"'))??[]),header=rows.shift();
 if(!header)throw Error('Capture CSV is empty');
 const p=header.indexOf('ProcessID'),s=header.indexOf('SwapChainAddress'),f=header.indexOf('MsBetweenPresents');
 if(p<0||s<0||f<0)throw Error('Capture columns are not supported');
 const groups=new Map();let discarded=0;
 for(const row of rows){const n=Number(row[f]);if(Number(row[p])!==pid||!Number.isFinite(n)||n<=0){discarded++;continue;}const frames=groups.get(row[s])??[];frames.push(n);groups.set(row[s],frames);}
 const selected=[...groups].sort((a,b)=>b[1].length-a[1].length)[0];
 if(!selected||selected[1].length<30)throw Error('Not enough game frames were captured. Keep POE2 rendering during the capture.');
 return {frames:selected[1],swap_chain:selected[0],other_swap_chain_frames:[...groups].filter(([k])=>k!==selected[0]).reduce((sum,[,a])=>sum+a.length,0),discarded};
}
export async function traceAccess(){
 if(process.platform!=='win32')return {status:'unsupported',can_capture:false};
 const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$p=New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent()); $a=$p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator); $g=$p.IsInRole([Security.Principal.SecurityIdentifier]::new('S-1-5-32-559')); @{administrator=$a;performance_log_user=$g} | ConvertTo-Json -Compress"],{windowsHide:true,timeout:10000,maxBuffer:65536});
 const value=JSON.parse(stdout.replace(/^\uFEFF/,''));return {...value,status:value.administrator||value.performance_log_user?'granted':'requires_elevation',can_capture:value.administrator||value.performance_log_user};
}
export function createCaptureJobs({context=async()=>({}),accessCheck=traceAccess}={}){
 let job={status:'idle'},child=null,pending=null,closing=false;
 let access={status:'checking',can_capture:false};const accessReady=accessCheck().then(value=>{access=value;},error=>{access={status:'unknown',can_capture:false,error:error.message};});
 let approvedIdentity=null;
 const available=()=>fs.existsSync(executable)&&createHash('sha256').update(fs.readFileSync(executable)).digest('hex')===approvedHash;
 const availableCached=()=>{try{const s=fs.statSync(executable),key=s.size+':'+s.mtimeMs;if(approvedIdentity?.key===key)return approvedIdentity.ok;const ok=available();approvedIdentity={key,ok};return ok;}catch{return false;}};
 return {
  status:()=>({...job,available:availableCached(),access,validation:readJson(path.join(ROOT,'state','captures','validation.json'),null),duration_choices:[15,30,60]}),
  start(input){
   if(closing||job.status==='running')throw Error('A capture is already running or the service is closing');
   if(!available())throw Error('The inspected NVIDIA PresentMon component is missing or changed; revalidation is required.');
   const seconds=input.seconds??30;if(![15,30,60].includes(seconds))throw Error('Choose 15, 30 or 60 seconds');
   if(input.elevated!==undefined&&typeof input.elevated!=='boolean')throw Error('Elevated capture must be explicitly selected');
   const id=randomUUID();job={id,status:'running',seconds,started_at:new Date().toISOString()};
   pending=(async()=>{
    await accessReady;if(closing)throw Error('Service is closing');
    if(!access.can_capture&&input.elevated!==true)throw Error('Windows denied frame-trace access. Use the explicit Capture with Windows approval action for one bounded capture.');
    const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; ConvertTo-Json -Compress -InputObject @(Get-Process | Where-Object { $_.ProcessName -match '^PathOfExile(?:Steam)?(?:_x64)?$' } | Select-Object -ExpandProperty Id)"],{windowsHide:true,timeout:10000,maxBuffer:65536});
    const pids=JSON.parse(stdout.replace(/^\uFEFF/,''));if(!Array.isArray(pids)||pids.length!==1)throw Error('Start one POE2 client before capturing.');
    if(closing)throw Error('Service is closing');
    const root=path.join(ROOT,'state','captures');fs.mkdirSync(root,{recursive:true});if(fs.realpathSync(root).toLowerCase()!==path.resolve(root).toLowerCase())throw Error('Capture directory must not be redirected');
    const file=path.join(root,id+'.csv');const args=captureArguments(pids[0],seconds,file,id);const captureContext=await context();if(closing)throw Error('Service is closing');job={...job,pid:pids[0],file,phase:input.elevated?'waiting_for_windows_approval':'capturing'};
    if(input.elevated===true){
      let launchError=null;try{await run('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(ROOT,'scripts','Request-Capture.ps1'),'-GamePid',String(pids[0]),'-Seconds',String(seconds),'-CaptureId',id],{windowsHide:true,timeout:(seconds+150)*1000,maxBuffer:65536});}catch(error){launchError=error;}
      const receipt=readJson(path.join(root,id+'.worker.json'),null);if(receipt?.id!==id||receipt.status!=='complete')throw Error(receipt?.error||launchError?.stderr?.trim()||'Windows approval was cancelled or the elevated capture could not start.');
    }else{
    await new Promise((resolve,reject)=>{let errors='';child=spawn(executable,args,{windowsHide:true,stdio:['ignore','pipe','pipe']});const timer=setTimeout(()=>{child?.kill();reject(Error('Capture exceeded its time limit'));},(seconds+20)*1000);for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{if(errors.length<4096)errors+=b.toString();});child.once('error',e=>{clearTimeout(timer);reject(e);});child.once('close',code=>{clearTimeout(timer);child=null;if(code!==0)reject(Error('PresentMon exited '+code+': '+(errors.trim()||'No diagnostic output. ETW access or vendor compatibility requires validation.')));else resolve();});});
    }
    if(fs.statSync(file).size>32*1024*1024)throw Error('Capture exceeds 32 MiB');
    const {frames,...selection}=captureFrames(fs.readFileSync(file,'utf8'),pids[0]);
    const result={...core('benchmark',{frame_times_ms:frames}),...selection,pid:pids[0],file,seconds,elevated:input.elevated===true,context:captureContext,source:'installed_nvidia_presentmon',gameplay_comparison:'requires_matching_scene_and_settings'};
    fs.writeFileSync(path.join(root,id+'.json'),JSON.stringify(result,null,2),{flag:'wx'});job={...job,status:'complete',result};
   })().catch(e=>{job={...job,status:'failed',error:e.message};});return {...job};
  },
  async close(){closing=true;child?.kill();await pending;await accessReady;}
 };
}
