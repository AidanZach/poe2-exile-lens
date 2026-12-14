// A journal records a past operation; current file evidence determines the badge.
export function transactionState(active,{busy=false,ready=false,gameRunning=false,same=false,hasSelection=true}={}) {
  const installed=active?.transaction?.state==='applied'&&active.integrity==='patched'&&!active.index_error&&!active.resource_error&&!active.restore_error&&!active.build_changed&&!active.current_build?.update_pending;
  const issue=active?.index_error??active?.resource_error??active?.restore_error;
  const badge=busy?'WORKING':active?.current_build?.update_pending?'UPDATE PENDING':active?.build_changed?'BUILD CHANGED':issue?'NEEDS ATTENTION':installed?'APPLIED':active?'RECOVERY NEEDED':ready?'PREPARED':'NOT APPLIED';
  return {installed,badge,issue,canSwitch:!busy&&!gameRunning&&!issue&&!active?.build_changed&&!active?.current_build?.update_pending&&!(installed&&same)&&!!(active||hasSelection),unchanged:installed&&same};
}
