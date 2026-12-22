// Use disposable fixtures. Never run these tests against the user's installation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {windowsHelper,macHelper} from '../src/update-handoff.mjs';

const windows=process.platform==='win32';
const compiler=resolve(import.meta.dirname,'../.cache/electron-installer/nsis-3.13/Bin/makensis.exe');
const kinds=windows?['windowsPortable','windows']:['macPortable'];
for(const kind of kinds)test('Native update handoff preserves workspace: '+kind,t=>{
 const root=mkdtempSync(join(tmpdir(),'browserland-handoff-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const folder=join(root,"Browserland & user's folder");
 const target=join(folder,windows?'Browserland.exe':'Browserland.app');
 const pkg=join(root,'download',windows?'update.exe':'update.zip');
 mkdirSync(join(folder,'data'),{recursive:true});
 mkdirSync(join(root,'download'));
 const marker=join(folder,'data','profile');
 writeFileSync(marker,'keep');
 if(windows)writeFileSync(target,'old');
 if(kind==='windowsPortable')writeFileSync(pkg,'new');
 if(kind==='windows'){
  writeFileSync(join(folder,'Browserland.install.ini'),'fixture');
  writeFileSync(join(root,'package.json'),'{"version":"0.25.0"}');
  const source=join(root,'test.nsi');
  writeFileSync(source,['Name "Browserland test"','OutFile "download\\update.exe"','RequestExecutionLevel user',
   'Section','SetOutPath "$INSTDIR\\resources\\app"','File "package.json"','SectionEnd'].join('\n'));
  execFileSync(compiler,['/V2',source],{cwd:root,windowsHide:true});
 }
 if(kind==='macPortable'){
  mkdirSync(target);
  const next=join(root,'Mac-Portable','Browserland.app','Contents');
  mkdirSync(join(next,'MacOS'),{recursive:true});
  writeFileSync(join(next,'MacOS','Browserland'),'new',{mode:0o755});
  writeFileSync(join(next,'Info.plist'),'<plist version="1.0"><dict><key>CFBundleShortVersionString</key><string>0.25.0</string></dict></plist>');
  execFileSync('/usr/bin/ditto',['-c','-k','--keepParent',join(root,'Mac-Portable'),pkg]);
 }
 const env={...process.env,BL_PACKAGE:pkg,BL_TARGET:target,BL_VERSION:'0.25.0',BL_PARENT:'123456789',
  BL_KIND:kind,BL_REOPEN:'0',BL_DIGEST:createHash('sha256').update(readFileSync(pkg)).digest('hex')};
 const options={env,cwd:root,timeout:60000,windowsHide:true};
 if(windows){
  const script=windowsHelper.replace('Add-Type -AssemblyName System.Windows.Forms','throw');
  execFileSync(join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],options);
 }else{
  const script=macHelper.replace(/^\s*\/usr\/bin\/osascript.*$/m,'  echo "Update failed" >&2');
  execFileSync('/bin/sh',['-c',script],options);
 }
 assert.equal(readFileSync(marker,'utf8'),'keep');
 assert.ok(!existsSync(pkg));
 if(kind==='windows')assert.equal(JSON.parse(readFileSync(join(folder,'resources/app/package.json'))).version,'0.25.0');
 else assert.equal(readFileSync(windows?target:join(target,'Contents/MacOS/Browserland'),'utf8'),'new');
});
