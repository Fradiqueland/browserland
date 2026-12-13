import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,realpathSync,lstatSync,rmdirSync,symlinkSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {nativeLaunchDirectory} from '../src/native-path.mjs';
test('Caminho nativo curto e estavel conserva os dados na pasta portatil',()=>{
 const root=mkdtempSync(join(tmpdir(),'mb-native-path-')),directory=join(root,'Perfil com espaços e acentuação', 'nested'.repeat(12));mkdirSync(directory,{recursive:true});
 const launch=nativeLaunchDirectory(directory);assert.equal(nativeLaunchDirectory(directory),launch);assert.equal(realpathSync(launch),realpathSync(directory));writeFileSync(join(launch,'marker'),'portable-data');assert.equal(readFileSync(join(directory,'marker'),'utf8'),'portable-data');
 const other=join(root,'other');mkdirSync(other);assert.notEqual(nativeLaunchDirectory(other),launch);
});
test('Ligacao de perfil adulterada e recusada sem modificar o destino',{skip:process.platform!=='win32'},()=>{
 const root=mkdtempSync(join(tmpdir(),'mb-native-path-')),directory=join(root,'profile'),other=join(root,'other');mkdirSync(directory);mkdirSync(other);writeFileSync(join(other,'marker'),'preserved');const alias=nativeLaunchDirectory(directory);
 const aliasPath=join(tmpdir(),'multi-browser-paths',createHash('sha256').update(realpathSync(directory).toLowerCase()).digest('hex').slice(0,24));
 if(alias===aliasPath){
  rmdirSync(aliasPath);symlinkSync(other,aliasPath,'junction');assert.throws(()=>nativeLaunchDirectory(directory),/autorizada/);rmdirSync(aliasPath);
 }else{
  assert.equal(alias,realpathSync(directory));
  try{symlinkSync(other,aliasPath,'dir');}catch(error){
   if(error.code!=='EPERM'&&error.code!=='EACCES')throw error;
  }
  if(lstatSync(aliasPath,{throwIfNoEntry:false})){
   try{assert.throws(()=>nativeLaunchDirectory(directory),/autorizada/);}finally{unlinkSync(aliasPath);}
  }
 }
 mkdirSync(aliasPath);assert.throws(()=>nativeLaunchDirectory(directory),/autorizada/);rmdirSync(aliasPath);
 assert.equal(readFileSync(join(other,'marker'),'utf8'),'preserved');
});
