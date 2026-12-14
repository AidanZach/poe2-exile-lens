// Archive state is not evidence that a running client has reloaded its camera.
export function cameraState(profile, active, gameRunning) {
  const enabled=profile.enabled.includes('camera');
  const installed=active?.transaction?.state==='applied'&&active.integrity==='patched'&&!active.index_error&&!active.resource_error&&!active.build_changed&&!active.current_build?.update_pending;
  const knownOriginal=false;
  const installedZoom=installed&&active.profile.enabled.includes('camera')?active.profile.zoom:null;
  const same=(installed||knownOriginal)&&(enabled?installedZoom===profile.zoom:installedZoom===null);
  const selected=enabled?profile.zoom.toFixed(1)+'×':'Off';
  const applied=installedZoom!==null?installedZoom.toFixed(1)+'×':installed?'Original':!active?'Not inspected':'Unverified';
  return {selected,applied,pending:!same,
    label:!active?'No patch recorded in this installation':same?'Matches installed files':'Selected — not applied',
    hint:gameRunning?'Close POE2 → Apply selections → relaunch. The slider cannot change the running camera.':same?'Installed file setting. In-game camera behavior still needs checking.':'Click Apply selections, then launch POE2 to use this camera distance.'};
}
