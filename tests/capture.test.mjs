import test from 'node:test';
import assert from 'node:assert/strict';
import {captureArguments,captureFrames} from '../app/capture.mjs';
test('capture is bounded, process-specific, hidden-compatible and never restarts as admin',()=>{
 const args=captureArguments(123,30,'capture.csv','abc');assert.ok(args.includes('--terminate_after_timed'));assert.ok(args.includes('--terminate_on_proc_exit'));assert.ok(args.includes('--no_track_input'));assert.ok(args.includes('--process_id'));assert.ok(!args.includes('--restart_as_admin'));assert.ok(!args.includes('--stop_existing_session'));assert.throws(()=>captureArguments(123,900,'x','x'));
});
test('quoted fields, BOM and empty captures do not misalign frame columns',()=>{
 const csv='\uFEFF"Application","ProcessID","SwapChainAddress","MsBetweenPresents"\r\n'+Array.from({length:35},()=> '"Game, test",123,"0xa",20').join('\r\n');
 assert.equal(captureFrames(csv,123).frames.length,35);assert.equal(captureFrames(csv,123).frames[0],20);assert.throws(()=>captureFrames('',123),/empty/);
});
test('capture analyzes the dominant game swap chain and discards unrelated or initial zero frames',()=>{
 const csv='Application,ProcessID,SwapChainAddress,MsBetweenPresents\n'+Array.from({length:40},()=> 'PathOfExileSteam.exe,123,0xa,16.6').join('\n')+'\nother.exe,456,0xb,999\nPathOfExileSteam.exe,123,0xc,100\nPathOfExileSteam.exe,123,0xa,0';
 const result=captureFrames(csv,123);assert.equal(result.frames.length,40);assert.equal(result.other_swap_chain_frames,1);assert.equal(result.discarded,2);assert.throws(()=>captureFrames('ProcessID,SwapChainAddress,MsBetweenPresents\n123,a,0',123),/Not enough/);
});
