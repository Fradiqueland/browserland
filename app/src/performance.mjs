import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join} from 'node:path';
import {readdirSync,readFileSync,renameSync,unlinkSync,writeFileSync,lstatSync,mkdirSync,existsSync} from 'node:fs';
import {configurationBundle} from './core.mjs';
import {groupRecords} from './groups.mjs';

export const modes={
 eco:{idleMinutes:5,progressMs:1000},
 balanced:{idleMinutes:20,progressMs:500},
 fast:{idleMinutes:Infinity,progressMs:250}
};
export function keepDownloads(list,active){
 return list.filter((item,index)=>index<500||active.has(item.id));
}

export function reorder(profiles,from,to){
 const source=profiles.find(p=>p.id===from),target=profiles.find(p=>p.id===to);
 if(!source||!target||source===target||!!source.pinned!==!!target.pinned)return false;
 const index=profiles.indexOf(target);
 profiles.splice(profiles.indexOf(source),1);
 profiles.splice(index,0,source);
 return true;
}

export function maintainWorkspace(store,now=new Date()){
 const dir=join(store.directory,'backups');
 mkdirSync(dir,{recursive:true,mode:0o700});
 if(lstatSync(dir).isSymbolicLink())throw Error('Invalid backup directory');
 const file=join(dir,'profiles-'+now.toISOString().slice(0,10)+'.json');
 if(store.state.profiles.length&&!existsSync(file)){
  const temporary=file+'.'+process.pid+'.tmp';
  const data=configurationBundle(store.state.profiles,groupRecords(store.state));
  const content=JSON.stringify(data);
  if(Buffer.byteLength(content)>30*1024*1024)throw Error('Backup exceeds import limit');
  writeFileSync(temporary,content,{mode:0o600,flag:'wx'});
  renameSync(temporary,file);
 }
 const entries=readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile());
 const backups=entries.map(e=>e.name).filter(n=>/^profiles-\d{4}-\d\d-\d\d\.json$/.test(n)).sort();
 for(const n of backups.slice(0,-7))unlinkSync(join(dir,n));
 for(const e of entries){
  if(/^profiles-\d{4}-\d\d-\d\d\.json\.\d+\.tmp$/.test(e.name)&&now-lstatSync(join(dir,e.name)).mtime>86400000)unlinkSync(join(dir,e.name));
 }
 return dir;
}

export function recoveryJournal(directory,valid){
 const path=join(directory,'open-profiles.json');
 let ids=new Set();
 if(existsSync(path)){
  const parsed=JSON.parse(readFileSync(path,'utf8'));
  if(!Array.isArray(parsed))throw Error('Invalid session record');
  ids=new Set(parsed.filter(id=>valid.has(id)));
 }
 const pending=new Set(ids);
 function set(id,open){
  pending.delete(id);
  if(open===ids.has(id))return;
  if(open)ids.add(id);else ids.delete(id);
  writeFileSync(path+'.tmp',JSON.stringify([...ids]),{mode:0o600});
  renameSync(path+'.tmp',path);
 }
 return {pending,set};
}

export function newerVersion(candidate,current){
 if(!/^\d+\.\d+\.\d+$/.test(candidate))return false;
 const old=current.split('.').map(Number);
 for(const [i,n] of candidate.split('.').map(Number).entries()){
  if(n!==old[i])return n>old[i];
 }
 return false;
}

export function progressEvent(item){
 const {id,state,received,total}=item;
 return {type:'progress',id,state,received,total};
}

export async function regulateTabs(record,idleMinutes,busy,now=Date.now()){
 for(const tab of record.tabs){
  const wc=tab.view.webContents;
  if(wc.isDestroyed()||!wc.debugger.isAttached())continue;
  const eligible=()=>record.activeId!==tab.id&&!busy()&&now-tab.hiddenAt>=idleMinutes*60000
   &&!wc.isDestroyed()&&!wc.isLoading()&&!wc.isCurrentlyAudible()&&!tab.playing&&!tab.hasMediaPermission;
  if(!eligible()){
   if(tab.frozen)await thaw(tab);
   continue;
  }
  if(tab.frozen||tab.checking)continue;
  tab.checking=true;
  try{
   const version=tab.documentVersion;
   const safe=await wc.executeJavaScriptInIsolatedWorld(998,[{code:
    "document.hidden && !document.querySelector('iframe,form,textarea,[contenteditable],input:not([type=hidden])') && ![...document.querySelectorAll('audio,video')].some(m=>!m.paused||m.srcObject)"
   }]);
   if(!safe||!eligible()||version!==tab.documentVersion)continue;
   tab.frozen=true;
   await wc.debugger.sendCommand('Page.setWebLifecycleState',{state:'frozen'});
   if(!eligible())await thaw(tab);
  }catch(error){
   if(tab.frozen)await thaw(tab);
   if(!wc.isDestroyed())throw error;
  }finally{tab.checking=false;}
 }
}
export async function thaw(tab){
 if(!tab.frozen)return;
 await tab.view.webContents.debugger.sendCommand('Page.setWebLifecycleState',{state:'active'});
 tab.frozen=false;
}

export function memoryByProfile(roots,rows){
 const children=new Map(),rss=new Map();
 for(const [pid,parent,kb] of rows){
  if(!children.has(parent))children.set(parent,[]);
  children.get(parent).push(pid);
  rss.set(pid,kb);
 }
 return roots.map(({id,pids})=>{
  const seen=new Set(),pending=[...pids];
  let total=0;
  while(pending.length){
   const pid=pending.pop();
   if(seen.has(pid)||!rss.has(pid))continue;
   seen.add(pid);total+=rss.get(pid);
   pending.push(...(children.get(pid)||[]));
  }
  return {id,mb:seen.size?Math.round(total/1024):null};
 });
}
export async function profileMemory(roots){
 if(!roots.length)return [];
 const win=process.platform==='win32';
 const program=win?join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'):'/bin/ps';
 const args=win?['-NoProfile','-NonInteractive','-Command',
  "try { Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,WorkingSetSize -ErrorAction Stop | ForEach-Object { '{0} {1} {2}' -f $_.ProcessId,$_.ParentProcessId,[math]::Floor($_.WorkingSetSize/1024) } } catch { Get-Process | ForEach-Object { '{0} 0 {1}' -f $_.Id,[math]::Floor($_.WorkingSet64/1024) } }"]:
  ['-axo','pid=,ppid=,rss='];
 const {stdout}=await promisify(execFile)(program,args,{windowsHide:true,timeout:10000});
 const rows=stdout.trim().split(/\r?\n/).map(line=>line.trim().split(/\s+/).map(Number));
 return memoryByProfile(roots,rows.filter(row=>row.length===3&&row.every(Number.isFinite)));
}
