import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraState} from '../native/ui/camera-state.js';
const profile={enabled:['camera'],zoom:1.8};
const active={profile,transaction:{state:'applied'},integrity:'patched'};
test('camera selection never claims live application and distinguishes installed, pending and disabled zoom',()=>{
 const live=cameraState(profile,active,true);assert.equal(live.applied,'1.8×');assert.equal(live.pending,false);assert.match(live.hint,/cannot change the running/);
 const changed=cameraState({...profile,zoom:2.2},active,true);assert.equal(changed.applied,'1.8×');assert.equal(changed.selected,'2.2×');assert.equal(changed.pending,true);
 const disabled=cameraState({...profile,enabled:[]},active,false);assert.equal(disabled.pending,true);assert.equal(disabled.selected,'Off');
 const damaged=cameraState(profile,{...active,integrity:'changed'},false);assert.equal(damaged.applied,'Unverified');assert.equal(damaged.pending,true);
 assert.equal(cameraState(profile,null,false).pending,true);
 assert.equal(cameraState({...profile,enabled:[]},null,false).applied,'Not inspected');
});
