import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {core} from './core.mjs';
const WINDOW=256*1024;
function readAt(fd,start,count) {const bytes=Buffer.alloc(count);return bytes.subarray(0,fs.readSync(fd,bytes,0,count,start));}
function anchorAt(fd,offset) {return readAt(fd,Math.max(0,offset-128),Math.min(offset,128)).toString('base64');}
export function ingest(store,filename,{fromStart=false}={}) {
  const source=fs.realpathSync(path.resolve(filename));
  const fd=fs.openSync(source,'r');
  try {
    const stat=fs.fstatSync(fd);if(!stat.isFile())throw new Error('Log must be a regular file');
    const profile=store.profile();
    const identity=`${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
    const versionKey='log_parser_version:'+profile+':'+source;
    const cursor=store.db.prepare('SELECT * FROM cursors WHERE profile=? AND source=?').get(profile,source);
    // One bounded replay discovers the new scene-reset signature; event IDs deduplicate it.
    const previous=store.setting(versionKey)===2?cursor:null;
    let offset=previous?.offset??(fromStart?0:Math.max(0,stat.size-WINDOW));
    let reset=null;
    if(previous&&(previous.identity!==identity||stat.size<offset||anchorAt(fd,offset)!==previous.anchor||readAt(fd,0,Math.min(offset,128)).toString('base64')!==previous.prefix)) {offset=0;reset='rotation_or_truncation';}
    let bytes=readAt(fd,offset,Math.min(WINDOW,Math.max(0,stat.size-offset)));
    if(!previous&&offset>0) {const nl=bytes.indexOf(10);if(nl>=0){offset+=nl+1;bytes=bytes.subarray(nl+1);}}
    const last=bytes.lastIndexOf(10);
    if(last<0&&bytes.length===WINDOW)throw new Error('Log line exceeds 256 KiB; refusing to discard data');
    const complete=last<0?Buffer.alloc(0):bytes.subarray(0,last+1);
    const lines=complete.toString('utf8').split('\n').map(x=>x.replace(/\r$/,''));
    const result=complete.length?core('parse-log',{lines}):{events:[]};
    const nextOffset=offset+complete.length;
    let inserted=0;
    store.db.exec('BEGIN IMMEDIATE');
    try {
      const insert=store.db.prepare('INSERT OR IGNORE INTO events(id,profile,source,logged_at,kind,payload,ingested_at) VALUES(?,?,?,?,?,?,?)');
      for(const {line_index,event} of result.events) {
        const id=createHash('sha256').update(profile+'\0'+lines[line_index]).digest('hex');
        inserted+=Number(insert.run(id,profile,source,event.logged_at,event.kind,JSON.stringify(event),new Date().toISOString()).changes);
      }
      store.db.prepare('INSERT INTO cursors VALUES(?,?,?,?,?,?) ON CONFLICT(profile,source) DO UPDATE SET offset=excluded.offset,identity=excluded.identity,anchor=excluded.anchor,prefix=excluded.prefix').run(profile,source,nextOffset,identity,anchorAt(fd,nextOffset),readAt(fd,0,Math.min(nextOffset,128)).toString('base64'));
      store.db.exec('COMMIT');
    } catch(error) {store.db.exec('ROLLBACK');throw error;}
    const info={status:'watching',source,offset:nextOffset,bytes_remaining:Math.max(0,stat.size-nextOffset),events_inserted:inserted,reset,log_modified_at:stat.mtime.toISOString(),checked_at:new Date().toISOString()};
    store.set(versionKey,2);store.set('watcher',info);return info;
  } finally {fs.closeSync(fd);}
}
