import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Store,configurationInputs} from '../src/core.mjs';
import {profilePage} from '../src/query.mjs';
import {keepDownloads,progressEvent,reorder,modes,newerVersion,maintainWorkspace,recoveryJournal,memoryByProfile,regulateTabs,thaw} from '../src/performance.mjs';

function workspace(t){
 const path=mkdtempSync(join(tmpdir(),'browserland-unit-'));
 t.after(()=>rmSync(path,{recursive:true,force:true}));
 return new Store(path);
}
test('Balanced is the default and performance settings survive restarting',t=>{
 const store=workspace(t);
 assert.equal(store.state.settings.performance,'balanced');
 for(const mode of Object.keys(modes)){
  store.state.settings.performance=mode;
  store.save();
  assert.equal(new Store(store.directory).state.settings.performance,mode);
 }
});
test('Daily backups retain seven importable states, without proxy secrets, browsing history or cookies',t=>{
 const store=workspace(t);
 const p=store.upsert({name:'Demo',engine:'embedded',group:'Client'});
 p.proxySecret='private';p.lastTabs=['https://private.example/'];
 for(let day=1;day<=9;day++)maintainWorkspace(store,new Date(Date.UTC(2026,1,day)));
 const dir=maintainWorkspace(store,new Date(Date.UTC(2026,1,9)));
 const names=readdirSync(dir).sort();
 assert.equal(names.length,7);
 assert.equal(names[0],'profiles-2026-02-03.json');
 const bytes=readFileSync(join(dir,names[0]),'utf8');
 assert.equal(bytes.includes('private'),false);
 assert.equal(configurationInputs(JSON.parse(bytes))[0].name,'Demo');
});
test('Recovery records only interrupted sessions for existing profiles',t=>{
 const s=workspace(t),ids=new Set(['a','b']);
 const first=recoveryJournal(s.directory,ids);
 first.set('a',true);first.set('b',true);first.set('b',false);
 const next=recoveryJournal(s.directory,ids);
 assert.deepEqual([...next.pending],['a']);
 next.set('a',false);
 assert.equal(recoveryJournal(s.directory,ids).pending.size,0);
});
test('Progress messages carry byte counts, never history, URLs or local paths',()=>{
 const d={id:'a',profileId:'b',received:150,total:200,state:'progressing',url:'secret',path:'private'};
 assert.deepEqual(progressEvent(d),{id:'a',received:150,total:200,state:'progressing',type:'progress'});
 const entries=[...Array.from({length:501},(_,n)=>({id:String(n)})),d];
 assert.ok(keepDownloads(entries,new Set(['a'])).includes(d));
 assert.equal(keepDownloads(entries,new Set()).length,500);
});
test('Dragging items respects pinning and manual order across saved profiles',()=>{
 const list=['a','b','c'].map(id=>({id,name:id}));
 assert.equal(reorder(list,'c','a'),true);
 assert.deepEqual(profilePage(list,{sort:'manual'}).ids,['c','a','b']);
 list[0].pinned=true;
 assert.equal(reorder(list,'c','a'),false);
 assert.equal(reorder(list,'unknown','a'),false);
});
test('Numeric version comparison rejects preview tags and downgrades',()=>{
 assert.ok(newerVersion('0.23.10','0.23.9'));
 for(const version of ['0.23.9','0.22.10','1.0.0-beta.1','v1','/path'])assert.equal(newerVersion(version,'0.23.9'),false);
});
test('Process tree accounting deduplicates shared PIDs and marks unavailable measurements',()=>{
 assert.deepEqual(memoryByProfile([{id:'p',pids:[8,9]},{id:'missing',pids:[22]}],[[8,1,1024],[9,8,1024],[10,9,2048],[12,1,1]]),[{id:'p',mb:4},{id:'missing',mb:null}]);
});
test('Only eligible idle tabs freeze, and user focus, a download or fast mode resumes them',async()=>{
 const events=[];
 const wc={isDestroyed:()=>false,isLoading:()=>false,isCurrentlyAudible:()=>false,executeJavaScriptInIsolatedWorld:async()=>true,
  debugger:{isAttached:()=>true,sendCommand:async(_,params)=>events.push(params.state)}};
 const tab={id:'a',view:{webContents:wc},hiddenAt:0};
 const record={activeId:'b',tabs:[tab]};
 const check=(busy=false,mode='eco')=>regulateTabs(record,modes[mode].idleMinutes,()=>busy,360000);
 await check(false,'balanced');await check(true);
 tab.playing=true;await check();tab.playing=false;
 assert.deepEqual(events,[]);
 await check();await check();await thaw(tab);
 await check();await check(true);await check();await check(false,'fast');
 assert.deepEqual(events,['frozen','active','frozen','active','frozen','active']);
 wc.executeJavaScriptInIsolatedWorld=async()=>{record.activeId=tab.id;return true;};
 await check();assert.equal(events.length,6);
});
