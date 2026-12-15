// A journal records a past operation; current file evidence determines the badge.
export function transactionState(active,{busy=false,ready=false,gameRunning=false,same=false,hasSelection=true,currentBuild=active?.current_build,failure=null}={}) {
  const installed=active?.transaction?.state==='applied'&&active.integrity==='patched'&&!active.index_error&&!active.resource_error&&!active.restore_error&&!active.build_changed&&!currentBuild?.update_pending;
  const issue=active?.index_error??active?.resource_error??active?.restore_error;
  const badge=busy?'WORKING':currentBuild?.update_pending?'UPDATE PENDING':active?.build_changed?'BUILD CHANGED':issue?'NEEDS ATTENTION':failure?failure.badge:installed?'APPLIED':active?'RECOVERY NEEDED':ready?'PREPARED':'NOT APPLIED';
  return {installed,badge,issue,canSwitch:!busy&&!gameRunning&&!issue&&!active?.build_changed&&!currentBuild?.update_pending&&!(installed&&same)&&!!(active||hasSelection),unchanged:installed&&same};
}

export function patchFailure(job){
 if(job?.status!=='failed')return null;
 const label={switch:'Apply',apply:'Apply',stage:'Preparation',restore:'Restore',recheck:'Recheck',verify:'Verification'}[job.action]??'Patch operation';
 return {badge:label.toUpperCase()+' FAILED',message:label+' failed: '+(job.error??'No error details were returned.')};
}

export function patchDiagnostics({version,job,build,active,profile}){
 return ['Exile Lens '+version,'Operation: '+(job.action??'none'),'Result: '+job.status,'Steam build: '+(build?.build_id??'unknown'),'Steam target: '+(build?.target_build_id??'unknown'),'Steam update pending: '+!!build?.update_pending,'Installed state: '+(active?.transaction?.state??'no active transaction'),'Index integrity: '+(active?.integrity??'not inspected'),'Selected controls: '+profile.enabled.join(', '),'Selected zoom: '+profile.zoom,'Error: '+(job.error??'none')].join('\n').replace(/\b[A-Z]:[\\/]Users[\\/][^\\/\r\n]+/gi,'%USERPROFILE%');
}

export function restoreMessage(active,{busy=false,gameRunning=false}={}) {
 if(busy)return 'A patch operation is still running. Let it finish, then click Restore. The original backup is retained.';
 if(gameRunning)return 'Close POE2, then click Restore to put back the original files.';
 if(!active)return 'No active patch is recorded for this index in this installation. If another copy applied it, restore using that copy and its backup.';
 if(active.can_restore)return null;
 if(active.current_build?.update_pending)return 'Wait for Steam to finish updating. Restore will not overwrite an update in progress.';
 if(active.build_changed)return 'Steam replaced this build. Keep the old backup and use Recheck after update; restoring it would overwrite the newer index.';
 return active.restore_error??active.index_error??'This transaction needs recovery before its original files can be restored. Keep the backup folder.';
}
