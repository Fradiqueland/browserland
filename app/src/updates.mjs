import {createHash} from 'node:crypto';
import {createWriteStream,existsSync,readFileSync} from 'node:fs';
import {mkdtemp,rm,rmdir,statfs} from 'node:fs/promises';
import {dirname,join,posix,win32} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {newerVersion} from './performance.mjs';
import {engineCandidates} from './platform.mjs';

const repository='Fradiqueland/browserland';
const applicationPattern=/^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const chromePattern=/^\d{1,6}(?:\.\d{1,6}){3}$/;
const targets={
 windows:'Windows-Setup.exe',
 windowsPortable:'Windows-Portable.exe',
 mac:'Mac-Universal.pkg',
 macPortable:'Mac-Portable.zip'
};

export function installation({platform=process.platform,execPath=process.execPath,singleFile,exists=existsSync}={}){
 if(platform==='win32'){
  const marker=win32.join(win32.dirname(execPath),'Browserland.install.ini');
  if(exists(marker))return {kind:'windows',path:execPath};
  if(singleFile&&win32.isAbsolute(singleFile)&&/\.exe$/i.test(singleFile)&&exists(singleFile)){
   return {kind:'windowsPortable',path:singleFile};
  }
 }
 if(platform==='darwin'){
  const match=execPath.match(/^(.*\/Browserland\.app)\/Contents\/Resources\/runtimes\/(?:arm64|x64)\/Browserland\.app\/Contents\/MacOS\/Electron$/);
  if(match){
   const path=match[1];
   const meta=posix.join(path,'Contents/Resources/package-verification.json');
   const installed=JSON.parse(readFileSync(meta,'utf8')).layout==='installed-native-runtime-dispatch';
   if(installed&&path!=='/Applications/Browserland.app')return null;
   return {kind:installed?'mac':'macPortable',path};
  }
 }
 return null;
}

export function localChromium(root){
 const manifest=engineCandidates(root).find(item=>item.id==='chromium'&&existsSync(item.path))?.manifestPath;
 if(!manifest)return null;
 try{
  const {version,revision}=JSON.parse(readFileSync(manifest,'utf8').replace(/^\uFEFF/,''));
  if(chromePattern.test(version))return {version,revision:Number(revision)||0};
 }catch{}
 return null;
}

function compareChrome(next,current){
 if(!current)return 1;
 const old=current.version.split('.').map(Number);
 for(const [i,n] of next.version.split('.').map(Number).entries()){
  if(n!==old[i])return n-old[i];
 }
 return Number(next.revision)-current.revision;
}

export function planUpdate(release,current){
 const tag=release?.tag_name;
 if(typeof tag!=='string'||!tag.startsWith('v')||!applicationPattern.test(tag.slice(1))||
    release.draft!==false||release.prerelease!==false)throw Error('Invalid release');
 const version=tag.slice(1);
 if(newerVersion(current.version,version))return null;
 const appChanged=newerVersion(version,current.version);
 const match=release.body?.match(/<!-- browserland-runtimes (.{1,1500}) -->/);
 if(!match)throw Error('Missing component information');
 const components=JSON.parse(match[1]);
 const engine=components[current.target];
 if(!applicationPattern.test(components.electron)||!chromePattern.test(engine?.version)||
    !/^[1-9]\d{0,10}$/.test(engine.revision))throw Error('Invalid components');
 const chromiumChange=compareChrome(engine,current.chromium);
 if(newerVersion(current.electron,components.electron)||chromiumChange<0)throw Error('Component downgrade');
 const changes=[];
 if(newerVersion(components.electron,current.electron))changes.push('Electron '+current.electron+' → '+components.electron);
 if(chromiumChange>0){
  const describe=item=>item.version+(current.chromium?.version===engine.version?' (r'+item.revision+')':'');
  changes.push('Chromium '+(current.chromium?describe(current.chromium)+' → ':'')+describe(engine));
 }
 if(!appChanged&&!changes.length)return null;
 const suffix=targets[current.kind];
 if(!suffix)throw Error('Unknown installation');
 const name='Browserland-'+version+'-'+suffix;
 const url='https://github.com/'+repository+'/releases/download/'+tag+'/'+name;
 const assets=release.assets.filter(item=>item.name===name);
 const asset=assets[0];
 if(assets.length!==1||asset.browser_download_url!==url||asset.state!=='uploaded'||
    !Number.isSafeInteger(asset.size)||asset.size<1000000||asset.size>2147483648||
    !/^sha256:[0-9a-f]{64}$/.test(asset.digest))throw Error('Unverified package');
 return {version,changes,name,url,size:asset.size,sha256:asset.digest.slice(7)};
}

export async function checkRelease(request,current){
 const response=await request('https://api.github.com/repos/'+repository+'/releases/latest',{
  credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)
 });
 if(!response.ok)throw Error('Release check failed');
 return planUpdate(await response.json(),current);
}

export async function stagePackage(plan,{request,directory,signal,onProgress}){
 const disk=await statfs(directory);
 if(disk.bavail*disk.bsize<plan.size)throw Error('Insufficient storage');
 const work=await mkdtemp(join(directory,'.browserland-update-'));
 const file=join(work,plan.name);
 try{
  const timeout=AbortSignal.timeout(60*60*1000);
  const cancel=AbortSignal.any([signal,timeout]);
  const response=await request(plan.url,{credentials:'omit',cache:'no-store',signal:cancel});
  const final=new URL(response.url);
  if(response.status!==200||final.protocol!=='https:'||final.port||
     !['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(final.hostname)){
   throw Error('Unexpected package source');
  }
  const hash=createHash('sha256');
  let received=0,last=-1;
  async function* verifiedBytes(){
   for await(const bytes of response.body){
    received+=bytes.length;
    if(received>plan.size)throw Error('Package too large');
    hash.update(bytes);
    const percent=Math.floor(received*100/plan.size);
    if(last!==percent){last=percent;onProgress(percent);}
    yield bytes;
   }
  }
  await pipeline(verifiedBytes(),createWriteStream(file,{flags:'wx',mode:0o600}),{signal:cancel});
  if(received!==plan.size||hash.digest('hex')!==plan.sha256)throw Error('Package checksum mismatch');
  return file;
 }catch(error){
  await rm(work,{recursive:true,force:true,maxRetries:3});
  throw error;
 }
}

export async function discardPackage(file){
 await rm(file,{force:true,maxRetries:3});
 await rmdir(dirname(file));
}

export class UpdateService {
 constructor({request,current,directory,notify,install,busy}){
  this.request=request;
  this.current=current;
  this.directory=directory;
  this.notify=notify;
  this.install=install;
  this.busy=busy;
  this.status={phase:'idle'};
 }

 publish(phase,percent){
  const {version,changes,size}=this.plan||{};
  this.status={phase,version,changes,size,percent};
  this.notify(this.status);
 }

 check(){
  if(this.operation||this.file)return Promise.resolve(this.status);
  if(this.checking)return this.checking;
  this.publish('checking');
  this.checking=checkRelease(this.request,this.current).then(plan=>{
   this.plan=plan;
   this.publish(plan?'available':'current');
   return this.status;
  }).catch(()=>{
   this.publish('offline');
   return this.status;
  }).finally(()=>{this.checking=null;});
  return this.checking;
 }

 apply(){
  if(!this.plan||this.checking||this.operation||this.status.phase==='installing')return;
  this.controller=new AbortController();
  this.operation=this.run(this.controller.signal).finally(()=>{
   this.operation=null;
   this.controller=null;
  });
  return this.operation;
 }

 async run(signal){
  try{
   if(!this.file){
    this.publish('downloading',0);
    this.file=await stagePackage(this.plan,{
     request:this.request,directory:this.directory,signal,
     onProgress:percent=>this.publish('downloading',percent)
    });
   }
   signal.throwIfAborted();
   if(this.busy()){
    this.publish('waiting');
    return;
   }
   this.publish('installing');
   await this.install(this.plan,this.file);
   this.file=null; // The helper now owns the verified package.
  }catch{
   await this.cleanup();
   this.publish(signal.aborted?'available':'failed');
  }
 }

 async cleanup(){
  if(!this.file)return;
  const file=this.file;
  this.file=null;
  await discardPackage(file).catch(()=>{});
 }

 async cancel(){
  if(this.status.phase==='installing')return;
  this.controller?.abort();
  await this.operation;
  if(this.file){
   await this.cleanup();
   this.publish('available');
  }
 }
}
