import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {installation,planUpdate,UpdateService,stagePackage,discardPackage} from '../src/updates.mjs';

const chromium={version:'161.0.8217.0',revision:1771172};
const current={version:'0.24.0',electron:'44.12.2',chromium,target:'win32-x64',kind:'windows'};
const bytes=Buffer.alloc(1000001,17);
const digest=createHash('sha256').update(bytes).digest('hex');
const formats=['Windows-Setup.exe','Windows-Portable.exe','Mac-Universal.pkg','Mac-Portable.zip'];
function release(version='0.25.0',electron='44.12.3',engine=chromium){
 const metadata={electron,'win32-x64':engine,'darwin-arm64':engine,'darwin-x64':engine};
 return {tag_name:'v'+version,draft:false,prerelease:false,body:'<!-- browserland-runtimes '+JSON.stringify(metadata)+' -->',
  assets:formats.map(suffix=>{
   const name='Browserland-'+version+'-'+suffix;
   return {name,size:bytes.length,state:'uploaded',digest:'sha256:'+digest,
    browser_download_url:'https://github.com/Fradiqueland/browserland/releases/download/v'+version+'/'+name};
  })};
}
function response(data=bytes){
 return {status:200,url:'https://release-assets.githubusercontent.com/download',body:[data.subarray(0,4567),data.subarray(4567)]};
}
async function temporary(t){
 const directory=await mkdtemp(join(tmpdir(),'browserland-update-test-'));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 return directory;
}
test('An installed copy takes precedence over inherited portable environment settings',()=>{
 const opts={platform:'win32',execPath:'C:\\Apps\\Browserland.exe',singleFile:'C:\\USB\\Browserland.exe'};
 assert.equal(installation({...opts,exists:()=>true}).kind,'windows');
 assert.equal(installation({...opts,exists:path=>path===opts.singleFile}).kind,'windowsPortable');
 assert.equal(installation({...opts,exists:()=>false}),null);
});
test('Selects the exact installer or portable package for this platform',()=>{
 for(const [index,kind] of ['windows','windowsPortable','mac','macPortable'].entries()){
  const target=index<2?'win32-x64':'darwin-arm64';
  assert.ok(planUpdate(release(),{...current,target,kind}).name.endsWith(formats[index]));
 }
});
test('App-only, runtime-only, missing Chromium, equal and older versions',()=>{
 assert.equal(planUpdate(release('0.24.0',current.electron),current),null);
 assert.equal(planUpdate(release('0.23.9'),current),null);
 assert.deepEqual(planUpdate(release('0.25.0',current.electron),current).changes,[]);
 assert.match(planUpdate(release('0.24.0'),current).changes[0],/Electron 44\.12\.2/);
 const revised=release('0.24.0',current.electron,{...chromium,revision:1771179});
 assert.match(planUpdate(revised,current).changes[0],/1771179/);
 assert.match(planUpdate(release('0.24.0',current.electron),{...current,chromium:null}).changes[0],/Chromium/);
});
test('Rejects downgrade, preview, unexpected destination, duplicates and missing proofs',()=>{
 for(const value of [release('0.25.0','44.12.1'),release('0.25.0','44.12.2',{...chromium,revision:1}),
  {...release(),prerelease:true},{...release(),draft:true},{...release(),body:''},release('0.26.0-beta')]){
  assert.throws(()=>planUpdate(value,current));
 }
 for(const change of [{digest:''},{size:-1},{browser_download_url:'https://example.org/setup'}]){
  const value=release();
  Object.assign(value.assets[0],change);
  assert.throws(()=>planUpdate(value,current));
 }
 const duplicate=release();
 duplicate.assets.push(duplicate.assets[0]);
 assert.throws(()=>planUpdate(duplicate,current));
});
test('Verified streaming rejects truncated or tampered data and cleans up on cancellation',async t=>{
 const directory=await temporary(t);
 const plan=planUpdate(release(),current);
 const options={directory,onProgress:()=>{},signal:new AbortController().signal};
 for(const value of [response(bytes.subarray(1)),response(Buffer.alloc(bytes.length)),response(Buffer.alloc(bytes.length+1)),
  {...response(),url:'https://example.org/file'},{...response(),status:403}]){
  await assert.rejects(stagePackage(plan,{...options,request:async()=>value}));
  assert.deepEqual(await readdir(directory),[]);
 }
 const controller=new AbortController();
 await assert.rejects(stagePackage(plan,{...options,signal:controller.signal,request:async()=>response(),onProgress:()=>controller.abort()}));
 assert.deepEqual(await readdir(directory),[]);
});
test('Concurrent checks share a request and busy workspaces install once without re-downloading',async t=>{
 const directory=await temporary(t);
 let busy=true,checks=0,downloads=0,installed=0;
 const states=[];
 const service=new UpdateService({current,directory,busy:()=>busy,notify:s=>states.push(s.phase),
  request:async url=>{
   if(url.includes('api.github.com')){checks++;return {ok:true,json:async()=>release()};}
   downloads++;return response();
  },
  install:async(plan,file)=>{
   assert.equal(plan.version,'0.25.0');
   assert.deepEqual(await readFile(file),bytes);
   await discardPackage(file);
   installed++;
  }
 });
 await Promise.all([service.check(),service.check()]);
 assert.equal(checks,1);
 await Promise.all([service.apply(),service.apply()]);
 assert.equal(installed,0);
 assert.equal(service.status.phase,'waiting');
 busy=false;
 await service.apply();
 assert.equal(installed,1);
 assert.equal(downloads,1);
 assert.ok(states.includes('downloading'));
 assert.deepEqual(await readdir(directory),[]);
});
test('Network failure, failed handoff and retries do not lose the current installation',async t=>{
 const directory=await temporary(t);
 let offline=true;
 const service=new UpdateService({current,directory,busy:()=>false,notify:()=>{},
  request:async url=>{
   if(offline)throw Error('offline');
   return url.includes('api.github.com')?{ok:true,json:async()=>release()}:response();
  },install:async()=>{throw Error('helper unavailable');}});
 assert.equal((await service.check()).phase,'offline');
 offline=false;
 assert.equal((await service.check()).phase,'available');
 await service.apply();
 assert.equal(service.status.phase,'failed');
 assert.deepEqual(await readdir(directory),[]);
});
