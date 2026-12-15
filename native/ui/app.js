import {cameraState} from './camera-state.js';
import {transactionState,restoreMessage,patchFailure,patchDiagnostics} from './patch-state.js';
const mapControls={'map-reveal':'reveal','wall-brightness':'wall_brightness','floor-opacity':'floor_opacity','icon-scale':'icon_scale'};
const $=selector=>document.querySelector(selector);
const esc=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const invoke=window.__TAURI__.core.invoke;
const api=(route,body)=>invoke('api',{route,body:body??null});
const native=(action,value=null)=>invoke('native_action',{action,value});
let view={},status,campaign,zones=[],selected,following=true,signature='',loaded=false,polling=false;
let stagedId=null,restoreId=null,selectIndexOnStart=false,activeTransaction=null;
let appVersion='unknown',patchDiagnosticText='';
let zoneAct=0,campaignAuditJob=null;
let messageTimer,configLoaded=false,patchLoaded=false,historySignature='';
function message(text,error=false){const el=$('#message');el.textContent=text;el.hidden=false;el.classList.toggle('error',error);clearTimeout(messageTimer);messageTimer=setTimeout(()=>el.hidden=true,error?12000:4500);}
function handle(fn){return async event=>{event?.preventDefault();const button=event?.submitter;try{if(button)button.disabled=true;await fn(event);}catch(error){message(String(error?.message??error),true);}finally{if(button)button.disabled=false;}};}
function renderView(next){
  const previousError=view.shutdown_error;
  view=next;document.body.classList.toggle('compact',view.compact);document.body.classList.toggle('guide-mode',view.guide!==false);document.body.classList.toggle('passthrough',view.click_through);
  $('#quit').disabled=!!view.closing;
  document.querySelector('main').inert=!!view.closing;
  document.querySelector('nav').inert=!!view.closing;
  if(view.closing){message('Closing Exile Lens… Waiting for active file operations to finish safely.');clearTimeout(messageTimer);}
  else if(view.shutdown_error&&view.shutdown_error!==previousError)message(view.shutdown_error,true);
  document.documentElement.style.setProperty('--panel-opacity',view.opacity);
  $('#compact').textContent=view.compact?'+':'−';$('#compact').title=view.compact?'Expand':'Collapse';
  $('#mode').textContent=view.click_through?'MOUSE PASS-THROUGH · CTRL SHIFT X':view.game_detected?'GAME OVERLAY':'DESKTOP PREVIEW · GAME NOT RUNNING';
  $('#pass-through').textContent=view.click_through?'Disable mouse pass-through':'Enable mouse pass-through';
  if(document.activeElement!==$('#opacity'))$('#opacity').value=view.opacity;
  $('#native-errors').textContent=(view.hotkey_errors??[]).length?'Hotkey unavailable. Use the tray menu to recover: '+view.hotkey_errors.join('; '):'';
  $('#preview-mode').checked=view.desktop_preview;
  $('#browse-index').disabled=!!view.game_detected;
  document.querySelectorAll('textarea,input[type=text],#index-path,#profile,#character,#terms,input[type=file]').forEach(el=>el.disabled=!!view.game_detected);
}
function renderCampaign(){
  if(!selected||!status)return;
  $('#zone').textContent=selected.name;
  const act=campaign.acts.find(a=>a.zones.some(z=>z.id===selected.id));
  $('#guide-act').textContent=(act?.name??'Campaign').toUpperCase();
  const live=following&&view.game_detected&&status.current_zone_match?.status==='matched';
  $('#guide-origin').textContent=live?'● CURRENT AREA':following?'SAVED AREA':'REFERENCE';
  const area=(live?selected.installed_area_candidates?.find(a=>a.area_id===status.area_event?.area_id):null)??(selected.installed_area_candidates?.length===1?selected.installed_area_candidates[0]:null);
  $('#guide-level').textContent=live&&status.area_event?.area_level?'AREA '+status.area_event.area_level:area?'AREA '+area.level:'';
  const routes=campaign.permanent_routes??[],nearby=routes.filter(r=>r.zone_id===selected.id||r.related_zone_ids.includes(selected.id));
  $('#guide-rewards').innerHTML=nearby.map(r=>`<details class="reward-route"><summary><span>◆ ${esc(r.reward)}</span><small>${esc(r.title)}</small></summary><ol>${r.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol><div class="reward-claim">Consume: ${esc(r.item)}</div><small>Reward route · collection not detected</small></details>`).join('');
  const actRoutes=routes.filter(r=>r.act===act?.id);
  $('#act-rewards').hidden=!actRoutes.length;
  $('#act-reward-list').innerHTML=actRoutes.map(r=>`<button class="quiet" data-reward-zone="${esc(r.zone_id)}"><span>${esc(r.title)}</span><b>${esc(r.reward)}</b></button>`).join('');
  for(const button of $('#act-reward-list').querySelectorAll('button'))button.onclick=()=>{following=false;selected=zones.find(z=>z.id===button.dataset.rewardZone);renderCampaign();};
  const matched=status.current_zone_match?.status==='matched'&&view.game_detected;
  $('#tasks').title=following&&matched?'Current area from local log. Quest completion is not recorded by the log.':'Reference preview. Quest completion is unknown.';
  $('#tasks').innerHTML=selected.tasks.map(t=>`<div class="task ${t.rewards.some(r=>r.kind==='perm')?'permanent-task':''}"><i class="cue-dot"></i><span><span class="task-text">${esc(t.text)}</span>${t.optional?' <small class="optional">optional</small>':''}${t.rewards.map(r=>`<span class="reward ${r.kind==='perm'?'permanent-reward':''}">${r.kind==='perm'?'◆ ':''}${esc(r.text)}</span>`).join('')}</span></div>`).join('')+
    (selected.bosses?.length?`<p>Bosses: ${selected.bosses.map(esc).join(' · ')}</p>`:'')+
    `<div class="actions guide-choices">${selected.next.map(id=>zones.find(z=>z.id===id)).filter(Boolean).map(z=>`<button class="quiet" data-guide-zone="${esc(z.id)}">${esc(z.name)} →</button>`).join('')}</div>`;
  $('#tasks').querySelectorAll('[data-guide-zone]').forEach(button=>button.onclick=()=>{following=false;selected=zones.find(z=>z.id===button.dataset.guideZone);renderCampaign();});
  $('#guide-note').textContent=[`${area?'Area level '+area.level+' · installed table audit':(Object.hasOwn(selected,'area_level')?'Area level ':'Guide level ')+selected.level_hint+' · build unverified'}.`,...selected.notes].join('\n');
  const refs=new Set([...(selected.source_refs??[]),...selected.tasks.flatMap(t=>[...(t.source_refs??[]),...t.rewards.flatMap(r=>r.source_refs??[])])]);
  $('#guide-sources').textContent=(campaign.sources??[]).filter(s=>refs.has(s.id)).map(s=>`${s.title} · checked ${s.checked_at}\n${s.url}`).join('\n\n')||'Pinned P4wny / ExileXP route. Current build not revalidated.';
  $('#follow').textContent=following?(matched?'Following':'Waiting'):'Follow';
  $('#follow').classList.toggle('following',following&&matched);
}
function renderHistory(){
  $('#reward-events').innerHTML=status.rewards.slice(0,8).map(r=>`<div class="record">${esc(r.text)}<br><small>${esc(r.character??'Unattributed')} · ${esc(r.logged_at)}</small></div>`).join('')||'<p>No reward messages in the imported log.</p>';
}
async function refresh(){
  if(polling)return;polling=true;
  try{
    status=await api('/api/status');
    if($('#tools').classList.contains('active'))await refreshCapture();
    if(patchLoaded&&$('#patches').classList.contains('active')){await refreshAnalysis();await refreshTransactions();}
    const modified=status.watcher.log_modified_at;const stale=modified&&Date.now()-Date.parse(modified)>120000;
    $('#mini-zone').textContent=status.current_zone_event?.zone??'Waiting for an area';
    $('#log-status').textContent=status.watcher.status==='error'?'LOG NEEDS ATTENTION':view.game_detected&&status.watcher.status==='watching'?'FOLLOWING CLIENT LOG':stale?'SAVED AREA · GAME CLOSED':status.watcher.status.replaceAll('_',' ').toUpperCase();
    $('#log-status').title=status.watcher.message??(modified?new Date(modified).toLocaleString():'');
    $('#counter').textContent=`${campaign.acts.length} ACTS · ${status.profile}`;
    $('#save-state').textContent='LOCAL';
    if(following){const match=status.current_zone_match?.status==='matched'?status.current_zone_match:status.zone_match;if(match?.status==='matched')selected=zones.find(z=>z.id===match.zone.id)??selected;}
    const nextSignature=JSON.stringify([status.profile,status.current_zone_match?.status,status.area_event?.area_level,view.game_detected,selected?.id]);
    if(nextSignature!==signature){signature=nextSignature;renderCampaign();}
    const nextHistory=JSON.stringify(status.rewards);
    if(nextHistory!==historySignature){historySignature=nextHistory;renderHistory();}
  }finally{polling=false;}
}
async function loadConfig(){
  const data=await api('/api/config');
  $('#config').innerHTML=`<p>${esc(data.message)}</p><p>Renderer: <b>${esc(data.renderer_comparison?.current??'Unknown')}</b></p>`+data.proposals.map(p=>`<div class="record"><b>${esc(p.key)}</b><br>${esc(p.current)} → ${esc(p.proposed)}<br>${esc(p.reason)}<br><small>Preview only · ${esc(p.validation)}</small></div>`).join('');
  configLoaded=true;
}
async function loadPatches(){
  const data=await api('/api/patches');selectIndexOnStart=!data.profile.index_path;$('#index-path').value=data.profile.index_path||data.detected_index||'';$('#zoom').value=data.profile.zoom;$('#zoom-value').textContent=`${data.profile.zoom.toFixed(1)}×`;
  const enabled=new Set(data.profile.enabled);
  const preferred=['minimap','minimap-blue-fog','map-style','map-icons','icon-size','atlas-fog','camera','camera-zones'];
  const label=p=>{const supported=data.engine.supported_features.includes(p.id);return `<label class="patch" title="${esc(p.description)}"><input type="checkbox" data-patch="${esc(p.id)}" ${enabled.has(p.id)?'checked':''} ${supported?'':'disabled'}><span><strong>${esc(p.title)}</strong><small>${supported?(p.id==='map-icons'?'Checkpoints · Breaches · native icons':'File patch available'):preferred.includes(p.id)?'Visibility rule unresolved':'Not implemented'}</small></span></label>`;};
  $('#patch-list').innerHTML='<div class="priority-patches">'+preferred.map(id=>label(data.catalog.patches.find(p=>p.id===id))).join('')+'</div><details><summary>Combat clarity &amp; other controls</summary>'+data.catalog.patches.filter(p=>!preferred.includes(p.id)).map(label).join('')+'</details>';
  fillPatchOptions(data.profile.options);await loadPresets();
  patchLoaded=true;
  $('#index-path').title=$('#index-path').value;
  $('#browse-index').disabled=!!view.game_detected;
  await refreshAnalysis();await refreshTransactions();
}
async function refreshAnalysis(){
  const job=await api('/api/asset-analysis');$('#analyze-index').disabled=job.status==='running';
  const output=$('#analysis-result');
  if(job.status==='idle'){output.textContent='Analyze the installed index to locate and extract camera, Tab-map and Atlas resources.';return;}
  if(job.status==='running'){output.textContent='Reading archive in the background… Game files remain unchanged.';return;}
  if(job.status==='failed'){output.textContent='Analysis failed: '+job.error;return;}
  const r=job.result;
  if(r.campaign_audit?.status==='inspected'&&campaignAuditJob!==job.id){campaignAuditJob=job.id;campaign=await api('/api/campaign');zones=campaign.acts.flatMap(a=>a.zones);selected=zones.find(z=>z.id===selected?.id)??selected;renderCampaign();}
  output.textContent=[`${r.file_count.toLocaleString()} indexed resources · ${r.bundle_count.toLocaleString()} bundles`,
    ...r.extracted.map(x=>`${x.status==='extracted'?'Extracted':'Missing'} · ${x.record?.path??x.requested}`),
    ...r.query_counts.filter(x=>/checkpoint|breach|mapicon/.test(x.query)).map(x=>`${x.matches} name candidates · ${x.query} (rules unverified)`),
    r.camera_stage?`Camera preview: ${r.camera_stage.status}`:'Camera preview not requested.',
    r.campaign_audit?`Campaign audit: ${r.campaign_audit.status}${r.campaign_audit.reason?' · '+r.campaign_audit.reason:''}`:'',
    'Use Stage & review to build replacements and a restore snapshot.',`Report: ${r.manifest}`].join('\n');
}
const patchProfile=()=>({index_path:$('#index-path').value,zoom:Number($('#zoom').value),enabled:[...document.querySelectorAll('[data-patch]:checked')].map(i=>i.dataset.patch),options:patchOptions()});
document.querySelectorAll('[data-tab]').forEach(button=>button.onclick=handle(async()=>{
  await native(button.dataset.tab==='campaign'?'guide':'controls');
  document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b===button));document.querySelectorAll('main>section').forEach(s=>s.classList.toggle('active',s.id===button.dataset.tab));$('main').scrollTop=0;
  if(button.dataset.tab==='patches'&&!patchLoaded)await loadPatches();
  if(button.dataset.tab==='tools'&&!configLoaded)await loadConfig();
}));
// Pointer capture moves only our window; native caption dragging can activate it.
let dragPointer=null,dragReady=Promise.resolve(),dragMoving=false;
$('#drag').addEventListener('pointerdown',event=>{
 if(event.button!==0||event.target.closest('button'))return;
 event.preventDefault();dragPointer=event.pointerId;$('#drag').setPointerCapture(event.pointerId);
 dragReady=invoke('drag_overlay',{phase:'start'}).catch(error=>message(String(error),true));
});
$('#drag').addEventListener('pointermove',async()=>{if(dragPointer===null||dragMoving)return;dragMoving=true;try{await dragReady;await invoke('drag_overlay',{phase:'move'});}finally{dragMoving=false;}});
for(const type of ['pointerup','pointercancel','lostpointercapture'])$('#drag').addEventListener(type,()=>{if(dragPointer===null)return;dragPointer=null;dragReady.then(()=>invoke('drag_overlay',{phase:'end'})).catch(()=>{});});
$('#open-controls').onclick=handle(async()=>document.querySelector('[data-tab="patches"]').click());
$('#compact').onclick=handle(()=>native('compact'));$('#quit').onclick=handle(()=>native('quit'));
$('#pass-through').onclick=handle(()=>native('click-through'));
$('#opacity').oninput=()=>document.documentElement.style.setProperty('--panel-opacity',$('#opacity').value);
$('#opacity').onchange=handle(()=>native('opacity',Number($('#opacity').value)));
$('#preview-mode').onchange=handle(()=>native('preview'));
function renderZonePicker(){
 const acts=campaign.acts;
 $('#zone-acts').innerHTML=acts.map((a,i)=>`<button class="quiet ${i===zoneAct?'selected':''}" data-act="${i}">${i+1}</button>`).join('');
 $('#zones').innerHTML=acts[zoneAct].zones.map(z=>`<button class="quiet" data-zone="${esc(z.id)}">${esc(z.name)}</button>`).join('');
 $('#zone-acts').querySelectorAll('button').forEach(b=>b.onclick=()=>{zoneAct=Number(b.dataset.act);renderZonePicker();});
 $('#zones').querySelectorAll('button').forEach(b=>b.onclick=()=>{following=false;selected=zones.find(z=>z.id===b.dataset.zone);$('#zone-picker').open=false;renderCampaign();});
}
$('#zone-picker').addEventListener('toggle',()=>{if($('#zone-picker').open&&campaign){zoneAct=Math.max(0,campaign.acts.findIndex(a=>a.zones.some(z=>z.id===selected?.id)));renderZonePicker();}});
$('#follow').onclick=()=>{following=true;if(status?.zone_match?.status==='matched'){selected=zones.find(z=>z.id===status.zone_match.zone.id);renderCampaign();}else{renderCampaign();message('Waiting for a uniquely recognized zone in the local log.');}};
$('#item-form').onsubmit=handle(async()=>{const item=await api('/api/item',{text:$('#item-text').value});$('#item-result').innerHTML=`<h3>${esc(item.name)}</h3><p>${esc(item.rarity)} · ${esc(item.base_type)} · level ${esc(item.item_level??'?')}</p>${item.notable_lines.map(line=>`<div class="record">${esc(line)}</div>`).join('')}<p>Price unknown — market comparison is not connected.</p>`;});
$('#search-form').onsubmit=handle(async()=>{$('#expression').textContent=(await api('/api/vendor-regex',{terms:$('#terms').value.split(',')})).pattern;});
function renderCamera(){
 const c=cameraState(patchProfile(),activeTransaction,!!view.game_detected);
 $('#zoom-value').textContent=c.selected;
 $('#zoom-installed').textContent='Installed: '+c.applied;
 $('#zoom-pending').textContent=c.label;
 $('#zoom-pending').classList.toggle('pending',c.pending);
 $('#zoom-hint').textContent=c.hint;
}
$('#zoom').oninput=renderCamera;
$('#save-patches').onclick=handle(async()=>{await api('/api/patch-profile',patchProfile());message('Selections saved. No game files changed.');});
$('#analyze-index').onclick=handle(async()=>{const p=patchProfile();await api('/api/asset-analysis',{index_path:p.index_path,...(p.enabled.includes('camera')?{zoom:p.zoom}:{})});await refreshAnalysis();});
$('#preview-patches').onclick=handle(async()=>{await api('/api/patch-profile',patchProfile());await api('/api/patch-stage',patchProfile());await refreshTransactions();});
$('#profile-form').onsubmit=handle(async()=>{await api('/api/profile',{name:$('#profile').value,character:$('#character').value});await refresh();message(`Using ${status.profile}.`);});
$('#benchmark-form').onsubmit=handle(async()=>{const file=$('#benchmark-file').files[0];if(!file||file.size>2*1024*1024)throw Error('Choose a frame-time CSV under 2 MiB.');const r=await api('/api/benchmark',{csv:await file.text()});$('#benchmark-result').innerHTML=`<span class="metric"><b>${r.average_fps.toFixed(1)}</b><small>Average FPS</small></span><span class="metric"><b>${r.one_percent_low_fps.toFixed(1)}</b><small>1% low FPS</small></span><p>${r.samples} frames · p99 ${r.p99_frame_ms.toFixed(2)} ms</p>`;});
$('#layout-form').onsubmit=handle(async()=>{const points=$('#layout-points').value.trim().split('\n').map(line=>{const [x,y,...label]=line.split(',');return {x:Number(x),y:Number(y),label:label.join(',').trim()};});const result=await api('/api/layout',{points,rotation:Number($('#rotation').value),mirror:$('#mirror').checked});$('#layout-result').textContent=result.points.map(p=>`${p.x.toFixed(3)}, ${p.y.toFixed(3)} · ${p.label??''}`).join('\n')+'\nTemplate only; no map match established.';});
$('#research-load').onclick=handle(async()=>{const data=await api('/api/research');$('#research-list').innerHTML=data.repositories.map(r=>`<div class="record"><b>${esc(r.repository)}</b><br>${esc(r.license??'No license identified')} · ${r.source_file_count} source files<br><small>${esc(r.commit?.slice(0,12))}</small></div>`).join('');});
async function initialize(){
  appVersion=(await api('/api/health')).version;$('#app-version').textContent='Exile Lens '+appVersion;
  campaign=await api('/api/campaign');zones=campaign.acts.flatMap(a=>a.zones);selected=zones[0];
  renderZonePicker();
  await loadPatches();
  await native('guide');
  await refresh();$('#profile').value=status.profile;$('#character').value=status.character??'';loaded=true;
}
await window.__TAURI__.event.listen('overlay-state',event=>{const wasVisible=view.visible;renderView(event.payload);if(view.visible&&!wasVisible&&loaded)refresh().catch(error=>message(String(error),true));});
renderView(await invoke('native_state'));
try{await initialize();}catch(error){message(String(error),true);}
// One request at a time; no UI polling while hidden or compact.
setInterval(async()=>{if(view.closing||view.visible===false||view.compact||polling)return;try{if(!loaded)await initialize();else await refresh();}catch{$('#save-state').textContent='OFFLINE';$('#log-status').textContent='LOCAL SERVICE UNAVAILABLE';}},2500);

function sameSelection(a,b){return a.index_path.replaceAll('\\','/').toLowerCase()===b.index_path.replaceAll('\\','/').toLowerCase()&&a.zoom===b.zoom&&JSON.stringify([...a.enabled].sort())===JSON.stringify([...b.enabled].sort())&&JSON.stringify(normalOptions(a.options))===JSON.stringify(normalOptions(b.options));}
async function refreshTransactions(){
 const [job,data]=await Promise.all([api('/api/patch-job'),api('/api/patch-stages')]);
 const current=patchProfile(),stages=data.stages.filter(s=>s.profile.index_path.replaceAll('\\','/').toLowerCase()===current.index_path.replaceAll('\\','/').toLowerCase());
 const active=stages.find(s=>s.transaction&&!['restored','cancelled','superseded_by_update','superseded_by_switch'].includes(s.transaction.state));
 activeTransaction=active;renderCamera();
 const ready=stages.find(s=>s.can_apply&&sameSelection(s.profile,current));
 stagedId=ready?.id??null;restoreId=active?.id??null;
 const busy=job.status==='running';
 const samePath=(a,b)=>a?.replaceAll('\\','/').toLowerCase()===b?.replaceAll('\\','/').toLowerCase();
 const currentBuild=samePath(data.selected_index,current.index_path)?data.current_build:active?.current_build;
 const failure=!job.index_path||samePath(job.index_path,current.index_path)?patchFailure(job):null;
 const state=transactionState(active,{busy,ready:!!ready,gameRunning:!!view.game_detected,same:!!active&&!active.transform_outdated&&sameSelection(active.profile,current),hasSelection:current.enabled.length>0,currentBuild,failure});
 $('#switch-patches').disabled=!state.canSwitch;
 $('#switch-patches').textContent=state.unchanged?'Selections already applied':'Apply selections';
 $('#preview-patches').disabled=busy||!!active;$('#apply-patches').disabled=busy||!stagedId||!!restoreId||!!view.game_detected;
 $('#restore-patches').disabled=false;
 $('#restore-patches').title=restoreMessage(active,{busy,gameRunning:!!view.game_detected})??'Restore all original game files, including every selective update.';
 $('#verify-patches').disabled=busy||!active||active.integrity!=='patched'||!!state.issue||!!active?.build_changed||!!view.game_detected;
 $('#recheck-patches').disabled=busy||!active?.can_recheck||!!view.game_detected;
 $('#save-next').disabled=busy;
 $('#patch-badge').textContent=state.badge;
 $('#patch-summary').classList.toggle('working',busy);
 $('#patch-summary').classList.toggle('error',!!failure);
 $('#copy-patch-error').hidden=!failure;
 if(!failure)$('#patch-diagnostics').hidden=true;
 patchDiagnosticText=patchDiagnostics({version:appVersion,job,build:currentBuild,active,profile:current});
 const installedMap=state.installed?normalOptions(active.profile.options).map:null;
 $('#map-installed').textContent=installedMap?`Installed · reveal ${active.profile.enabled.includes('minimap')?'on':'off'} · unexplored brightness ${installedMap.reveal.toFixed(2)} · walls ${installedMap.wall_brightness.toFixed(1)}× · icons ${installedMap.icon_scale.toFixed(1)}×`:'No verified installed map profile.';
 $('#patch-summary').textContent=busy?job.action+' in progress…':active?.build_changed?'Steam build changed. Close POE2 and use Recheck after update.':active?'Patches '+active.transaction.state:ready?'NOT APPLIED · '+(ready.asset_count??ready.assets.length)+' prepared patches. Close POE2 → Apply selections → relaunch.':view.game_detected?'Selected settings are not applied. Close POE2 to apply.':'Select changes, then Apply selections.';
 const installedFeatures=new Set(state.installed?active.profile.enabled:[]);
 for(const box of document.querySelectorAll('[data-patch]')){
  if(box.disabled)continue;
  const text=box.closest('label').querySelector('small');
  text.textContent=installedFeatures.has(box.dataset.patch)?(box.checked?'Enabled in installed profile':'Installed — selected to remove'):(box.checked?'Selected — not applied':'File patch available');
 }
 if(busy){$('#patch-summary').textContent=(job.action==='switch'?'Preparing and applying selections':job.action)+'… '+Math.max(0,Math.floor((Date.now()-Date.parse(job.started_at))/1000))+'s';$('#patch-result').textContent=$('#patch-summary').textContent;return;}
 const latest=stages.find(s=>sameSelection(s.profile,current));
 const issue=active?state.issue:latest?.index_error;
 if(issue)$('#patch-summary').textContent=issue;
 else if(active&&!sameSelection(active.profile,current))$('#patch-summary').textContent='Patches '+active.transaction.state+' · use Apply selections to switch.';
 if(currentBuild?.update_pending)$('#patch-summary').textContent='Steam update pending ('+currentBuild.build_id+' → '+currentBuild.target_build_id+'). Let Steam finish before applying.';
 if(failure)$('#patch-summary').textContent=failure.message+(currentBuild?.update_pending?' Let Steam finish updating before retrying.':'');
 const lines=[view.game_detected?'Game is running. Apply and Restore require it to be closed.':'Game must stay closed during Apply and Restore.'];
 if(job.status==='failed')lines.push('Last operation: '+job.error);
 if(job.status==='complete'&&job.action==='verify')lines.push('Verification passed: '+job.result.resource_count+' resources read back. Gameplay appearance remains unverified.');
 if(active?.resource_error)lines.push(active.resource_error);
 if(active?.restore_error)lines.push(active.restore_error);
 if(active?.transform_outdated)lines.push('New patch logic is available. Apply selections with POE2 closed to rebuild this profile.');
 if(active?.update?.mode==='selective')lines.push('Last update: '+active.update.changed_resources+' changed resources · '+active.update.reused_resources+' retained. Unchanged bundles were preserved.');
 if(active)lines.push('Transaction: '+active.transaction.state,'Restore/recover ID: '+active.id,...(active.index_error?[active.index_error]:[]));
 if(active?.current_build?.build_id)lines.push('Steam build: '+active.current_build.build_id,'Prepared for: '+(active.game_build?.build_id??'baseline verification pending'));
 const shown=active??latest;
 if(shown){lines.push('Stage: '+shown.status,'Index: '+shown.integrity,...(shown.index_error?[shown.index_error]:[]),...(Object.entries(shown.coverage??{}).map(([f,c])=>f+': '+c.changed+' changed / '+c.matched+' matched')),...shown.assets.map(a=>a.feature+' · '+a.path),...shown.blockers,'Report: '+shown.manifest);}
 else lines.push('Select changes, then Stage & review. Staging leaves game files unchanged.');
 lines.push('In-game appearance and camera behavior still need a gameplay test.');
 $('#patch-result').textContent=lines.join('\n');
}
$('#browse-index').onclick=handle(async()=>{const selected=await invoke('select_index',{initial:$('#index-path').value||null});if(!selected)return;$('#index-path').value=selected;await api('/api/patch-profile',patchProfile());await api('/api/asset-analysis',{index_path:selected});await refreshAnalysis();await refreshTransactions();});
$('#apply-patches').onclick=handle(async()=>{await refreshTransactions();if(!stagedId||restoreId)throw Error('Stage the current selections first');await api('/api/patch-apply',{id:stagedId});await refreshTransactions();});
$('#restore-patches').onclick=handle(async()=>{await refreshTransactions();const job=await api('/api/patch-job');const reason=restoreMessage(activeTransaction,{busy:job.status==='running',gameRunning:!!view.game_detected});if(reason){message(reason,true);return;}await api('/api/patch-restore',{id:restoreId});await refreshTransactions();});
$('#copy-patch-error').onclick=handle(async()=>{try{await navigator.clipboard.writeText(patchDiagnosticText);message('Error details copied.');}catch{const text=$('#patch-diagnostics');text.hidden=false;text.value=patchDiagnosticText;text.focus();text.select();message('Select and copy the details below.');}});
$('#verify-patches').onclick=handle(async()=>{await refreshTransactions();if(!restoreId)throw Error('No active patch to verify');await api('/api/patch-verify',{id:restoreId});await refreshTransactions();});
$('#recheck-patches').onclick=handle(async()=>{await api('/api/patch-recheck',patchProfile());await refreshTransactions();});
$('#save-next').onclick=handle(async()=>{await api('/api/patch-profile',patchProfile());message('Selections saved. Close POE2, Apply selections, then relaunch.');});
$('#index-path').onchange=handle(refreshTransactions);
$('#patch-list').onchange=handle(refreshTransactions);
$('#zoom').onchange=handle(refreshTransactions);

if(selectIndexOnStart&&!view.game_detected){document.querySelector('[data-tab=patches]').click();$('#browse-index').click();}


function normalOptions(o={}){return {map:{reveal:.36,unexplored_rgb:[.35,.65,1],wall_brightness:1,floor_opacity:1,icon_scale:1,...o.map},clarity:{rain:true,clouds:true,ambient_fog:true,screenspace_fog:true,bloom:true,vignette:true,depth_of_field:false,...o.clarity},color_groups:o.color_groups??['damage','defence','rewards']};}
function patchOptions(){const o=normalOptions();for(const [id,key] of Object.entries(mapControls))o.map[key]=Number($('#'+id).value);o.map.unexplored_rgb=['red','green','blue'].map(c=>Number($('#tint-'+c).value));for(const el of document.querySelectorAll('[data-clarity]'))o.clarity[el.dataset.clarity]=el.checked;o.color_groups=[...document.querySelectorAll('[data-color-group]:checked')].map(el=>el.dataset.colorGroup);return o;}
function fillPatchOptions(input){const o=normalOptions(input);for(const [id,key] of Object.entries(mapControls))$('#'+id).value=o.map[key];['red','green','blue'].forEach((c,i)=>$('#tint-'+c).value=o.map.unexplored_rgb[i]);for(const el of document.querySelectorAll('[data-clarity]'))el.checked=o.clarity[el.dataset.clarity];for(const el of document.querySelectorAll('[data-color-group]'))el.checked=o.color_groups.includes(el.dataset.colorGroup);updateOptionLabels();}
function updateOptionLabels(){for(const el of document.querySelectorAll('.patch-options input[type=range]'))$('#'+el.id+'-value').textContent=Number(el.value).toFixed(2);}
for(const el of document.querySelectorAll('.patch-options input')){el.oninput=updateOptionLabels;el.onchange=handle(refreshTransactions);}
for(const button of document.querySelectorAll('[data-tint]'))button.onclick=handle(async()=>{button.dataset.tint.split(',').forEach((v,i)=>$('#tint-'+['red','green','blue'][i]).value=v);updateOptionLabels();await refreshTransactions();});
async function loadPresets(){const {presets}=await api('/api/patch-presets');$('#patch-presets').innerHTML=presets.map((p,i)=>'<button class="quiet" data-preset="'+i+'">'+esc(p.name)+'</button>').join('')||'<p class="note">No saved presets.</p>';for(const b of $('#patch-presets').querySelectorAll('button'))b.onclick=handle(async()=>{const p=presets[Number(b.dataset.preset)].profile;$('#zoom').value=p.zoom;$('#zoom-value').textContent=p.zoom.toFixed(1)+'×';for(const c of document.querySelectorAll('[data-patch]'))c.checked=p.enabled.includes(c.dataset.patch);fillPatchOptions(p.options);await refreshTransactions();message('Preset loaded. Apply selections to use it.');});}
$('#save-preset').onclick=handle(async()=>{await api('/api/patch-presets',{name:$('#preset-name').value,profile:patchProfile()});await loadPresets();message('Preset saved.');});
$('#switch-patches').onclick=handle(async()=>{const p=patchProfile();await api('/api/patch-profile',p);await api('/api/patch-switch',p);await refreshTransactions();});

async function refreshCapture(){const j=await api('/api/capture');$('#capture-start').disabled=j.status==='running'||!j.available||!j.access?.can_capture||j.validation?.status==='failed'||!view.game_detected;$('#capture-status').textContent=j.status==='running'?'Capturing '+j.seconds+' seconds…':j.status==='failed'?j.error:j.status==='complete'?j.result.average_fps.toFixed(1)+' average FPS · '+j.result.one_percent_low_fps.toFixed(1)+' FPS 1% low · '+j.result.p99_frame_ms.toFixed(2)+' ms p99\n'+j.result.samples+' frames · '+j.result.file:j.validation?.status==='failed'?'FPS capture unavailable: the installed NVIDIA component exited without frame data, including with admin access.':!j.available?'Inspected PresentMon component unavailable.':!j.access?.can_capture?'Windows frame-trace access requires a separately approved capture helper.':view.game_detected?'Capture component detected; measurement requires a successful sample.':'Start POE2 to capture.';}
$('#capture-start').onclick=handle(async()=>{await api('/api/capture',{seconds:30});await refreshCapture();});
