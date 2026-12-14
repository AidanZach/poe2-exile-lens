import test from 'node:test';
import assert from 'node:assert/strict';
import {table,inspectQuestItems,campaignWithEvidence} from '../app/campaign-evidence.mjs';
test('campaign table reader rejects row drift, escaped pointers, invalid references and oversized lists',()=>{
 const b=Buffer.alloc(4+52+8+8);b.writeUInt32LE(1);b.fill(187,56,64);b.writeBigUInt64LE(8n,4);Buffer.from('ok\0','utf16le').copy(b,64);const t=table(b,52);assert.equal(t.string(4),'ok');assert.throws(()=>table(b,51),/schema/);assert.throws(()=>t.record(1),/range/);b.writeBigUInt64LE(999n,4);assert.throws(()=>t.string(4),/pointer/);b.writeBigUInt64LE(1n,4);assert.throws(()=>t.ref(4,1),/Foreign/);b.writeBigUInt64LE(10001n,4);assert.throws(()=>t.list(4,4,p=>p),/list/);
});
function fixture(width,rows){
 const fixed=Buffer.alloc(4+width*rows);fixed.writeUInt32LE(rows);const variable=[Buffer.alloc(8,187)];let offset=8;
 const put=(at,b)=>{fixed.writeBigUInt64LE(BigInt(offset),at);variable.push(b);offset+=b.length;};
 return {fixed,at:i=>4+i*width,string:(at,s)=>put(at,Buffer.from(s+'\0','utf16le')),ref:(at,n)=>{fixed.writeBigUInt64LE(BigInt(n),at);},refs:(at,ids)=>{fixed.writeBigUInt64LE(BigInt(ids.length),at);const b=Buffer.alloc(ids.length*16);ids.forEach((id,i)=>b.writeBigUInt64LE(BigInt(id),i*16));put(at+8,b);},done:()=>Buffer.concat([fixed,...variable])};
}
test('reward audit links the correct quest item without counting unrelated alternative books or claiming consumption',()=>{
 const items=fixture(365,2);items.string(items.at(0),'BeastBook');items.string(items.at(0)+32,'Book of Specialisation');items.string(items.at(1),'OtherBook');items.string(items.at(1)+32,'Other book');
 const qi=fixture(198,1);qi.ref(qi.at(0),0);qi.ref(qi.at(0)+86,0);qi.ref(qi.at(0)+162,0);qi.string(qi.at(0)+102,'skill_book');
 const strings=fixture(52,1);strings.string(strings.at(0)+8,'Grants two [WeaponSetPassiveSkillPoints|Weapon Set Passive Skill Points]');
 const flags=fixture(12,1);flags.string(flags.at(0),'BeastKilledSkillBookUsed');
 const quests=fixture(119,1);quests.string(quests.at(0),'A6Beast');quests.fixed.writeInt32LE(6,quests.at(0)+8);quests.string(quests.at(0)+12,'The Edge of Oblivion');quests.refs(quests.at(0)+87,[0,1]);
 const types=fixture(64,2);types.string(types.at(0),'BookOfSpecialisation8');types.ref(types.at(0)+32,0);types.string(types.at(1),'OtherType');types.ref(types.at(1)+32,1);
 const buffers={baseitemtypes:items.done(),questitems:qi.done(),clientstrings:strings.done(),questflags:flags.done(),quest:quests.done(),questrewardtype:types.done()};
 const result=inspectQuestItems(buffers,[{path:'BeastBook'}]);assert.equal(result.length,1);assert.equal(result[0].weapon_set_passive_points,2);assert.equal(result[0].quests.length,1);assert.equal(result[0].quests[0].quest_id,'A6Beast');assert.equal(result[0].completion,null);
 const changed=Buffer.from(buffers.questitems);changed.writeBigUInt64LE(999n,4+86);assert.throws(()=>inspectQuestItems({...buffers,questitems:changed},[{path:'BeastBook'}]),/Foreign/);
});
test('endgame handoff matches the guide without relabeling the installed act or implying completion',()=>{
 const campaign={acts:[{id:'act6',zones:[{id:'act6/ziggurat-refuge',name:'The Ziggurat Refuge'}]}]};
 const area={name:'The Ziggurat Refuge',act:10,area_id:'G_Endgame_Town',guide_zone_id:'act6/ziggurat-refuge'};
 const result=campaignWithEvidence(campaign,{zones:[area],completion:'unknown'});assert.equal(result.acts[0].zones[0].installed_area_candidates[0].act,10);assert.equal(result.installed_evidence.completion,'unknown');assert.equal(campaign.acts[0].zones[0].installed_area_candidates,undefined);
});
