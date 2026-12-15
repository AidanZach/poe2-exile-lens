// A journal records a past operation; current file evidence determines the badge.
export function transactionState(active,{busy=false,ready=false,gameRunning=false,same=false,hasSelection=true}={}) {
  const installed=active?.transaction?.state==='applied'&&active.integrity==='patched'&&!active.index_error&&!active.resource_error&&!active.restore_error&&!active.build_changed&&!active.current_build?.update_pending;
  const issue=active?.index_error??active?.resource_error??active?.restore_error;
  const badge=busy?'WORKING':active?.current_build?.update_pending?'UPDATE PENDING':active?.build_changed?'BUILD CHANGED':issue?'NEEDS ATTENTION':installed?'APPLIED':active?'RECOVERY NEEDED':ready?'PREPARED':'NOT APPLIED';
  return {installed,badge,issue,canSwitch:!busy&&!gameRunning&&!issue&&!active?.build_changed&&!active?.current_build?.update_pending&&!(installed&&same)&&!!(active||hasSelection),unchanged:installed&&same};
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
