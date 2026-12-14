import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import {ROOT,assertText} from './core.mjs';
import {campaign,zones,matchZone} from './campaign.mjs';
export {campaign,zones,matchZone};
// Legacy task IDs remain accepted for existing browser profiles and stored history.
const tasks = new Map([...zones,...campaign.legacy_acts.flatMap(a=>a.zones)].flatMap(z=>z.tasks.map(t=>[t.id,t])));
export function openStore(directory=path.join(ROOT,'state')) {
  fs.mkdirSync(directory,{recursive:true});
  const db = new DatabaseSync(path.join(directory,'exile-lens.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,profile TEXT NOT NULL,source TEXT NOT NULL,logged_at TEXT NOT NULL,kind TEXT NOT NULL,payload TEXT NOT NULL,ingested_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS events_profile ON events(profile,kind,logged_at);
    CREATE TABLE IF NOT EXISTS cursors(profile TEXT NOT NULL,source TEXT NOT NULL,offset INTEGER NOT NULL,identity TEXT NOT NULL,anchor TEXT NOT NULL,prefix TEXT NOT NULL,PRIMARY KEY(profile,source));
    CREATE TABLE IF NOT EXISTS tasks(profile TEXT NOT NULL,id TEXT NOT NULL,done INTEGER NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(profile,id));
    CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY,profile TEXT NOT NULL,zone TEXT NOT NULL,minutes REAL NOT NULL,cost REAL NOT NULL,revenue REAL NOT NULL,currency TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS encounters(id INTEGER PRIMARY KEY,profile TEXT NOT NULL,zone TEXT NOT NULL,kind TEXT NOT NULL,evidence TEXT NOT NULL,notes TEXT NOT NULL,created_at TEXT NOT NULL);
    INSERT OR IGNORE INTO meta(key,value) VALUES('schema_version','1'),('profile','"default"');`);
  const setting=(key,fallback=null)=>{const row=db.prepare('SELECT value FROM meta WHERE key=?').get(key);return row?JSON.parse(row.value):fallback;};
  const set=(key,value)=>db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,JSON.stringify(value));
  const profile=()=>setting('profile','default');
  return {db,directory,setting,set,profile,
    selectProfile(name,character='') {assertText(name,'profile',60);if(!/^[a-zA-Z0-9_-]+$/.test(name)) throw new Error('Profile accepts letters, numbers, hyphens and underscores');if(typeof character!=='string'||character.length>100)throw new Error('Invalid character');set('profile',name);set(`character:${name}`,character);return {profile:name,character};},
    task(id,done) {if(!tasks.has(id))throw new Error('Unknown campaign task');if(typeof done!=='boolean')throw new Error('done must be boolean');db.prepare('INSERT INTO tasks VALUES(?,?,?,?) ON CONFLICT(profile,id) DO UPDATE SET done=excluded.done,updated_at=excluded.updated_at').run(profile(),id,Number(done),new Date().toISOString());return {id,done};},
    run(input) {
      const zone=assertText(input.zone,'zone'); const currency=assertText(input.currency,'currency',40);
      const {minutes,cost,revenue}=input;
      if(![minutes,cost,revenue].every(x=>typeof x==='number'&&Number.isFinite(x))||minutes<=0||minutes>10080||cost<0||revenue<0)throw new Error('Duration must be positive; cost and revenue must be nonnegative numbers');
      const result=db.prepare('INSERT INTO runs(profile,zone,minutes,cost,revenue,currency,created_at) VALUES(?,?,?,?,?,?,?)').run(profile(),zone,minutes,cost,revenue,currency.toLowerCase(),new Date().toISOString());
      return {id:Number(result.lastInsertRowid),net:revenue-cost};
    },
    encounter(input) {
      const kinds=['Breach','Ritual','Expedition','Delirium','Boss','Checkpoint','Exit','Strongbox'];
      if(!kinds.includes(input.kind))throw new Error('Unknown encounter kind');
      const zone=assertText(input.zone,'zone'); const notes=typeof input.notes==='string'?input.notes.slice(0,1000):'';
      const result=db.prepare('INSERT INTO encounters(profile,zone,kind,evidence,notes,created_at) VALUES(?,?,?,?,?,?)').run(profile(),zone,input.kind,'user_observed',notes,new Date().toISOString());
      return {id:Number(result.lastInsertRowid),evidence:'user_observed',position:null,recognition:'manual'};
    },
    status() {
      const currentProfile=profile(); const character=setting(`character:${currentProfile}`,'');
      const logPath=setting('log_path');
      let source=logPath?path.resolve(logPath):null;
      if(source){try{source=fs.realpathSync(source);}catch{}}
      const sourceFilter=source?' AND source=?':'';
      const sourceArgs=source?[source]:[];
      const latest=kind=>{const row=db.prepare('SELECT payload FROM events WHERE profile=? AND kind=? ORDER BY logged_at DESC,rowid DESC LIMIT 1').get(currentProfile,kind);return row?JSON.parse(row.payload):null;};
      const zoneEvent=latest('zone');
      // A newly launched/loading scene invalidates the previous area's live label.
      // Retain the historical event and all guide data for reference browsing.
      const sceneRow=db.prepare("SELECT kind,payload FROM events WHERE profile=? AND kind IN ('zone','scene_reset')"+sourceFilter+" ORDER BY logged_at DESC,rowid DESC LIMIT 1").get(currentProfile,...sourceArgs);
      const watcher=setting('watcher',{status:'not_started'});
      const currentZoneEvent=sceneRow?.kind==='zone'&&watcher.status==='watching'?JSON.parse(sceneRow.payload):null;
      const areaRow=db.prepare("SELECT payload FROM events WHERE profile=? AND kind='area'"+sourceFilter+" ORDER BY logged_at DESC,rowid DESC LIMIT 1").get(currentProfile,...sourceArgs);
      const levelRow=character?db.prepare("SELECT payload FROM events WHERE profile=? AND kind='level' AND json_extract(payload,'$.character')=? ORDER BY logged_at DESC,rowid DESC LIMIT 1").get(currentProfile,character):null;
      const completed=db.prepare('SELECT id FROM tasks WHERE profile=? AND done=1').all(currentProfile).map(x=>x.id);
      const rewards=db.prepare("SELECT payload FROM events WHERE profile=? AND kind='reward' ORDER BY logged_at DESC,rowid DESC LIMIT 20").all(currentProfile).map(x=>JSON.parse(x.payload));
      const recent=db.prepare('SELECT payload FROM events WHERE profile=? ORDER BY logged_at DESC,rowid DESC LIMIT 25').all(currentProfile).map(x=>JSON.parse(x.payload));
      const runs=db.prepare('SELECT *,revenue-cost AS net FROM runs WHERE profile=? ORDER BY id DESC LIMIT 30').all(currentProfile);
      const profitability=db.prepare('SELECT currency,COUNT(*) AS runs,SUM(revenue-cost) AS net,SUM(minutes) AS minutes,60*SUM(revenue-cost)/SUM(minutes) AS net_per_hour FROM runs WHERE profile=? GROUP BY currency').all(currentProfile);
      return {schema_version:1,profile:currentProfile,character:character||null,zone_event:zoneEvent,current_zone_event:currentZoneEvent,current_zone_match:matchZone(currentZoneEvent?.zone??''),zone_match:matchZone(zoneEvent?.zone??''),level_event:levelRow?JSON.parse(levelRow.payload):null,area_event:currentZoneEvent&&areaRow?JSON.parse(areaRow.payload):null,completed,rewards,recent,runs,profitability,encounters:db.prepare('SELECT * FROM encounters WHERE profile=? ORDER BY id DESC LIMIT 30').all(currentProfile),event_count:db.prepare('SELECT COUNT(*) AS n FROM events WHERE profile=?').get(currentProfile).n,death_count:character?db.prepare("SELECT COUNT(*) AS n FROM events WHERE profile=? AND kind='death' AND json_extract(payload,'$.character')=?").get(currentProfile,character).n:null,log_path:setting('log_path'),watcher:setting('watcher',{status:'not_started'}),dataset_version:campaign.dataset_version,game_build_compatibility:campaign.game_build_compatibility};
    }
  };
}
