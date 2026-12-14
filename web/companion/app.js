const $=s=>document.querySelector(s);
const escape=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
let token,status,campaign,zones,selected,configLoaded=false,researchLoaded=false;
let completionSignature='';
const api=async(url,body)=>{const response=await fetch(url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Exile-Token':token},body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw new Error(data.error??'Request failed');return data;};
let noticeTimer;
function notice(text,error=false){const box=$('#notice');box.textContent=text;box.classList.toggle('error',error);box.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>box.hidden=true,6500);}
const handle=fn=>async event=>{event?.preventDefault();try{await fn(event);}catch(error){notice(error.message,true);}};
function table(headers,rows){return `<table><thead><tr>${headers.map(x=>`<th>${escape(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(x=>`<td>${escape(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;}
function chooseZone(id){selected=zones.find(z=>z.id===id);renderCampaign();}
function renderCampaign(){
  const done=new Set(status.completed);const query=$('#zone-filter').value.toLowerCase();const act=$('#act-filter').value;const permanent=$('#permanent-only').checked;
  const visible=zones.filter(z=>(!act||z.act===act)&&z.name.toLowerCase().includes(query)&&(!permanent||z.tasks.some(t=>t.rewards.some(r=>r.kind==='perm'))));
  $('#zone-list').innerHTML=visible.map(z=>`<button data-zone="${escape(z.id)}" class="${selected?.id===z.id?'selected':''}">${escape(z.name)} <small>${z.tasks.filter(t=>done.has(t.id)).length}/${z.tasks.length}</small></button>`).join('')||'<p class="empty">No matching zones.</p>';
  $('#zone-list').querySelectorAll('button').forEach(b=>b.onclick=()=>chooseZone(b.dataset.zone));
  if(!selected){$('#zone-detail').innerHTML='<h3>Select a zone</h3><p>Choose a route on the left. An unknown logged zone will not be guessed.</p>';return;}
  const taskList=selected.tasks.filter(t=>!permanent||t.rewards.some(r=>r.kind==='perm'));
  $('#zone-detail').innerHTML=`<span class="tag">${escape(campaign.acts.find(a=>a.id===selected.act).name)}</span><span class="tag">Guide level ${escape(selected.level_hint)}</span><h2>${escape(selected.name)}</h2><p>Community route · compatibility with your current build is unverified.</p>${taskList.map(t=>`<label class="task ${done.has(t.id)?'done':''}"><input type="checkbox" data-task="${escape(t.id)}" ${done.has(t.id)?'checked':''}><span><span class="task-text">${escape(t.text)}</span>${t.optional?' <small class="muted">optional</small>':''}${t.rewards.map(r=>`<span class="reward">${r.kind==='perm'?'Permanent · ':''}${escape(r.text)}</span>`).join('')}</span></label>`).join('')||'<p class="empty">No permanent rewards listed in this zone.</p>'}${selected.notes.length?`<p>${selected.notes.map(escape).join('<br>')}</p>`:''}<p class="muted">Layout orientation: unknown. Route order is guidance; it is not an extracted map.</p>${selected.next.length?'<button id="next-zone">Next zone in guide →</button>':''}`;
  $('#zone-detail').querySelectorAll('[data-task]').forEach(input=>input.onchange=handle(async()=>{try{await api('/api/task',{id:input.dataset.task,done:input.checked});await refresh();}catch(error){input.checked=!input.checked;throw error;}}));
  if($('#next-zone'))$('#next-zone').onclick=()=>chooseZone(selected.next[0]);
}
async function refresh(){
  status=await api('/api/status');
  $('#zone-name').textContent=status.zone_event?.zone??'Unknown';
  $('#level').textContent=status.level_event?`${status.level_event.level} · ${status.character}`:status.character?'No matching level event':'Select character';
  $('#progress').textContent=`${status.completed.length} / ${zones.reduce((n,z)=>n+z.tasks.length,0)}`;
  const modified=status.watcher.log_modified_at;const stale=modified&&Date.now()-Date.parse(modified)>120000;
  $('#log-age').textContent=modified?`${stale?'Saved log · ':''}${new Date(modified).toLocaleString()}`:status.watcher.status;
  $('#connection').textContent=status.watcher.status==='error'?'Log needs attention':stale?'Local · log inactive':'Local · '+status.watcher.status.replaceAll('_',' ');
  if(status.watcher.status==='error')$('#connection').title=status.watcher.message;
  $('#reward-events').innerHTML=status.rewards.length?table(['Logged time','Character','Message'],status.rewards.map(r=>[r.logged_at,r.character??'Unattributed',r.text])):'<p>No reward messages in the imported log window.</p>';
  $('#farm-totals').innerHTML=status.profitability.map(p=>`<div class="card"><h3>${escape(p.currency)}</h3><strong>${p.net.toFixed(2)} net · ${p.net_per_hour.toFixed(2)} / hour</strong><p>${p.runs} runs · ${p.minutes.toFixed(1)} minutes</p></div>`).join('');
  $('#run-list').innerHTML=status.runs.length?table(['Zone','Minutes','Cost','Revenue','Net','Currency'],status.runs.map(r=>[r.zone,r.minutes,r.cost,r.revenue,r.net,r.currency])):'<p class="empty">Your run history will appear here.</p>';
  $('#encounter-list').innerHTML=status.encounters.length?table(['Zone','Mechanic','Evidence','Notes'],status.encounters.map(e=>[e.zone,e.kind,'You observed it',e.notes])):'<p class="empty">No encounters recorded. Positions are unknown until observed.</p>';
  const signature=status.profile+JSON.stringify(status.completed);
  if(signature!==completionSignature){completionSignature=signature;renderCampaign();}
}
async function loadConfig(){
  const data=await api('/api/config');
  $('#config-summary').innerHTML=`<h3>${escape(data.status==='missing'?'Settings not found':`Renderer: ${data.renderer_comparison.current??'Unknown'}`)}</h3><p>${escape(data.message)}</p>${data.path?`<small class="muted">${escape(data.path)}</small>`:''}`;
  $('#config-proposals').innerHTML=data.proposals.map(p=>`<div class="card"><span class="tag">${escape(p.profile)}</span><h3>${escape(p.key)}</h3><p>${escape(p.current)} → ${escape(p.proposed)}</p><p>${escape(p.reason)}</p><small class="muted">${escape(p.validation)}</small></div>`).join('');
  $('#config-settings').innerHTML=table(['Section','Setting','Current value'],data.settings.map(s=>[s.section,s.key,s.value]));configLoaded=true;
}
async function loadResearch(){
  const [host,research]=await Promise.all([api('/api/host'),api('/api/research')]);
  $('#host-info').innerHTML=`<h3>Detected workstation</h3><p>${(host.hardware.cpus??[]).map(x=>escape(x.Name)).join('<br>')}<br>${(host.hardware.gpus??[]).map(x=>escape(x.Name)).join('<br>')}</p><h3>Installation</h3>${host.installations.map(i=>`<p>${escape(i.path)}<br><strong>${i.executables.length?'Executable detected':'No game executable detected'}</strong><br>${i.bundle_file_count} bundle files</p>`).join('')||'<p>No installation found.</p>'}<p>Configuration files: ${host.config_files.length}<br>Discovered ${escape(new Date(host.discovered_at).toLocaleString())}</p>`;
  $('#repository-list').innerHTML='<h3>Pinned research repositories</h3>'+table(['Repository','License metadata','Source files','Commit'],research.repositories.map(r=>[r.repository,r.license??'No license identified',r.source_file_count,r.commit?.slice(0,12)]));researchLoaded=true;
}
document.querySelectorAll('[data-tab]').forEach(button=>button.onclick=handle(async()=>{document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b===button));document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id===button.dataset.tab));if(button.dataset.tab==='performance'&&!configLoaded)await loadConfig();if(button.dataset.tab==='research'&&!researchLoaded)await loadResearch();}));
$('#profile-form').onsubmit=handle(async()=>{await api('/api/profile',{name:$('#profile-name').value,character:$('#character-name').value});await refresh();notice(`Using profile ${status.profile}`);});
$('#act-filter').onchange=renderCampaign;$('#zone-filter').oninput=renderCampaign;$('#permanent-only').onchange=renderCampaign;
$('#follow-zone').onclick=()=>{const match=status.zone_match;if(match.status==='matched'){selected=match.zone;$('#act-filter').value=selected.act;$('#zone-filter').value='';renderCampaign();}else notice(`No unique campaign route for “${status.zone_event?.zone??'unknown'}”. Choose a zone manually.`);};
$('#item-form').onsubmit=handle(async()=>{$('#item-result').textContent=JSON.stringify(await api('/api/item',{text:$('#item-text').value}),null,2);});
$('#regex-form').onsubmit=handle(async()=>{$('#regex-result').textContent=(await api('/api/vendor-regex',{terms:$('#regex-terms').value.split(',')})).pattern;});
$('#benchmark-form').onsubmit=handle(async()=>{const file=$('#benchmark-file').files[0];if(file.size>2*1024*1024)throw new Error('Use the CLI for captures larger than 2 MiB');$('#benchmark-result').textContent=JSON.stringify(await api('/api/benchmark',{csv:await file.text()}),null,2);});
$('#run-form').onsubmit=handle(async event=>{const data=Object.fromEntries(new FormData(event.target));for(const key of ['minutes','cost','revenue'])data[key]=Number(data[key]);await api('/api/run',data);await refresh();notice('Run saved');});
$('#encounter-form').onsubmit=handle(async event=>{await api('/api/encounter',Object.fromEntries(new FormData(event.target)));await refresh();notice('Observation saved');});
try {
  ({token}=await api('/api/session'));campaign=await api('/api/campaign');zones=campaign.acts.flatMap(a=>a.zones);
  $('#act-filter').innerHTML='<option value="">All acts</option>'+campaign.acts.map(a=>`<option value="${escape(a.id)}">${escape(a.name)}</option>`).join('');
  $('#dataset').textContent=campaign.dataset_version;await refresh();
  $('#profile-name').value=status.profile;$('#character-name').value=status.character??'';
  selected=status.zone_match.zone??zones[0];renderCampaign();
  setInterval(()=>refresh().catch(error=>{$('#connection').textContent='Connection lost';console.error(error);}),4000);
}catch(error){notice(error.message,true);$('#connection').textContent='Connection failed';}
