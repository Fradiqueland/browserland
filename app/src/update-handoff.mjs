import {spawn} from 'node:child_process';
import {dirname,join} from 'node:path';
import {once} from 'node:events';

// All commands are constant. Paths, including user-selected portable folders,
// are data, never fragments of PowerShell or shell syntax.
export const windowsHelper=String.raw`
$ErrorActionPreference='Stop'
$package=$env:BL_PACKAGE
$target=$env:BL_TARGET
$parent=Get-Process -Id ([int]$env:BL_PARENT) -ErrorAction SilentlyContinue
$folder=[IO.Path]::GetDirectoryName($target)
$stage=$null
try {
 if ($parent -and !$parent.WaitForExit(90000)) { throw 'Application still running' }
 $sha=[Security.Cryptography.SHA256]::Create()
 $stream=[IO.File]::OpenRead($package)
 try { $digest=[BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','') }
 finally { $stream.Dispose(); $sha.Dispose() }
 if ($digest -ne $env:BL_DIGEST) { throw 'Invalid checksum' }
 if ($env:BL_KIND -eq 'windowsPortable') {
  $stage=[IO.Path]::Combine($folder,[IO.Path]::GetRandomFileName())
  [IO.File]::Copy($package,$stage,$false)
  for ($attempt=0; $attempt -lt 50; $attempt++) {
   try {
    [IO.File]::Replace($stage,$target,($stage+'.previous'))
    break
   } catch [IO.IOException] {
    if ($attempt -eq 49) { throw }
    Start-Sleep -Milliseconds 200
   }
  }
 } else {
  $marker=[IO.Path]::Combine($folder,'Browserland.install.ini')
  if (!(Test-Path -LiteralPath $marker -PathType Leaf)) { throw 'Missing setup marker' }
  # NSIS consumes the entire final /D argument, including any spaces.
  $info=New-Object Diagnostics.ProcessStartInfo
  $info.FileName=$package
  $info.Arguments='/S /D='+$folder
  $info.WorkingDirectory=$env:TEMP
  $info.UseShellExecute=$false
  $info.CreateNoWindow=$true
  $setup=[Diagnostics.Process]::Start($info)
  $setup.WaitForExit()
  if ($setup.ExitCode -ne 0) { throw 'Setup failed' }
  $config=[IO.Path]::Combine($folder,'resources\app\package.json')
  if ((Get-Content -LiteralPath $config -Raw | ConvertFrom-Json).version -ne $env:BL_VERSION) { throw 'Version mismatch' }
 }
 if ($env:BL_REOPEN -eq '1') { Start-Process -FilePath $target -WorkingDirectory $folder }
} catch {
 Add-Type -AssemblyName System.Windows.Forms
 [void][Windows.Forms.MessageBox]::Show($env:BL_FAILURE,'Browserland')
 exit 1
} finally {
 if ($stage) {
  [IO.File]::Delete($stage)
  if ([IO.File]::Exists($target)) { [IO.File]::Delete($stage+'.previous') }
 }
 [IO.File]::Delete($package)
 [IO.Directory]::Delete([IO.Path]::GetDirectoryName($package))
}
`;

export const macHelper=String.raw`
set -eu
stage=''
cleanup() {
 result=$?
 /bin/rm -f "$BL_PACKAGE"
 /bin/rmdir "$(/usr/bin/dirname "$BL_PACKAGE")" || true
 if [ -n "$stage" ] && [ -d "$stage/previous.app" ] && [ ! -e "$BL_TARGET" ]; then
  /bin/mv "$stage/previous.app" "$BL_TARGET" || true
 fi
 if [ -n "$stage" ] && [ -d "$stage" ] && [ ! -e "$stage/previous.app" ]; then
  /bin/rm -rf "$stage"
 fi
 if [ "$result" != 0 ]; then
  /usr/bin/osascript -e 'display alert "Browserland" message (system attribute "BL_FAILURE")' || true
 fi
}
trap cleanup EXIT
count=0
while kill -0 "$BL_PARENT" 2>/dev/null; do
 count=$((count+1))
 [ "$count" -lt 90 ] || exit 1
 /bin/sleep 1
done
digest=$(/usr/bin/shasum -a 256 < "$BL_PACKAGE" | /usr/bin/cut -d ' ' -f 1)
[ "$digest" = "$BL_DIGEST" ] || exit 1
if [ "$BL_KIND" = macPortable ]; then
 folder=$(/usr/bin/dirname "$BL_TARGET")
 stage=$(/usr/bin/mktemp -d "$folder/.browserland-stage-XXXXXXXX")
 /usr/bin/ditto -x -k "$BL_PACKAGE" "$stage"
 next="$stage/Mac-Portable/Browserland.app"
 [ -x "$next/Contents/MacOS/Browserland" ] || exit 1
 [ "$(/usr/bin/plutil -extract CFBundleShortVersionString raw "$next/Contents/Info.plist")" = "$BL_VERSION" ] || exit 1
 /bin/mv "$BL_TARGET" "$stage/previous.app"
 /bin/mv "$next" "$BL_TARGET"
else
 /usr/bin/open -W -n -b com.apple.installer "$BL_PACKAGE"
fi
[ "$(/usr/bin/plutil -extract CFBundleShortVersionString raw "$BL_TARGET/Contents/Info.plist")" = "$BL_VERSION" ] || exit 1
if [ "$BL_REOPEN" = 1 ]; then /usr/bin/open "$BL_TARGET"; fi
if [ -n "$stage" ]; then /bin/rm -rf "$stage/previous.app"; fi
`;

export async function handoff({file,plan,installation,reopen,failure}){
 const windows=process.platform==='win32';
 const program=windows?join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'):'/bin/sh';
 const args=windows?['-NoProfile','-NonInteractive','-Command',windowsHelper]:['-c',macHelper];
 const env={...process.env,BL_PACKAGE:file,BL_KIND:installation.kind,BL_TARGET:installation.path,
  BL_VERSION:plan.version,BL_PARENT:String(process.pid),BL_DIGEST:plan.sha256,BL_FAILURE:failure,BL_REOPEN:reopen?'1':'0'};
 const child=spawn(program,args,{env,cwd:dirname(dirname(file)),detached:true,windowsHide:true,stdio:'ignore'});
 await once(child,'spawn');
 child.unref();
}
