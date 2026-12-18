$ErrorActionPreference='Stop'
$dir=Join-Path ([IO.Path]::GetTempPath()) ('bridge-pid-'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($dir)
$guard=Join-Path $dir 'codex-worker.pid'
$gui=[IO.File]::ReadAllText((Resolve-Path (Join-Path $PSScriptRoot '..\Bridge-GUI.ps1')))
$start=$gui.IndexOf('function Test-BridgeLock {')
$end=$gui.IndexOf('function Read-BridgeState {',$start)
$probeGui=[scriptblock]::Create('param($root) $lockPath=Join-Path $root "bridge.lock"'+[Environment]::NewLine+$gui.Substring($start,$end-$start)+'Test-BridgeLock')
$scriptFile=Join-Path $PSScriptRoot '..\Start-Background.ps1'
$src=[IO.File]::ReadAllText((Resolve-Path $scriptFile))
$a=$src.IndexOf('$lockPath=');$b=$src.IndexOf(' Write-Host "Codex',$a)
if($a -lt 0 -or $b -lt $a){throw 'guard code not found'}
$check=[scriptblock]::Create('param($root)'+[Environment]::NewLine+$src.Substring($a,$b-$a)+' return "start"}finally{$lock.Dispose()}')
try{
 foreach($share in 'ReadWrite','None'){
  [IO.File]::WriteAllText($guard,"$PID")
  $writer=[IO.File]::Open($guard,'Open','ReadWrite',$share)
  try{if(!(& $probeGui $dir)){throw "orphan missed $share"};if((& $check $dir) -eq 'start'){throw "started twice $share"}}finally{$writer.Dispose()}
  if([IO.File]::ReadAllText($guard) -ne "$PID"){throw 'lost live PID'}
 }
 [IO.File]::WriteAllText($guard,'2147483647')
 if(& $probeGui $dir){throw 'stale PID flagged active'}
 if((& $check $dir) -ne 'start' -or [IO.File]::Exists($guard)){throw 'stale PID'}
 $owner=[IO.File]::Open((Join-Path $dir 'bridge.lock'),'OpenOrCreate','ReadWrite','None')
 try{if(!(& $probeGui $dir)){throw 'GUI missed launcher'};if((& $check $dir) -eq 'start'){throw 'bridge.lock ignored'}}finally{$owner.Dispose()}
 if((& $check $dir) -ne 'start'){throw 'clean launch'}
 Write-Output 'PASS shared writer, exclusive PID, stale PID, duplicate launcher and clean start'
}finally{
 [IO.File]::Delete($guard)
 [IO.File]::Delete((Join-Path $dir 'bridge.lock'))
 [IO.Directory]::Delete($dir)
}
