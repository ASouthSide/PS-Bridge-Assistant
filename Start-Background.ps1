param([string]$Directory)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
. (Join-Path $PSScriptRoot 'Find-Codex.ps1')
if(!$Directory){
 Add-Type -AssemblyName System.Windows.Forms
 if([Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA'){throw '请用 PowerShell -STA 启动或传入 -Directory。'}
 $dialog=New-Object Windows.Forms.FolderBrowserDialog
 try{
  $dialog.Description='请选择 Photoshop 面板使用的交接目录'
  $dialog.ShowNewFolderButton=$false
  if($dialog.ShowDialog() -ne [Windows.Forms.DialogResult]::OK){return}
  $Directory=$dialog.SelectedPath
 }finally{$dialog.Dispose()}
}
$root=(Resolve-Path -LiteralPath $Directory).ProviderPath
$node=Join-Path $PSScriptRoot 'runtime\node.exe'
if(!(Test-Path -LiteralPath $node)){$node=(Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source}
try { $codex=Find-CodexExecutable } catch { $codex='codex.exe'; Write-Host '未找到 Codex，已配置的 API 仍可使用。' }
$lockPath=Join-Path $root 'bridge.lock'
try{$lock=[IO.File]::Open($lockPath,'OpenOrCreate','ReadWrite','None')}
catch [IO.IOException] {
 if(($_.Exception.HResult -band 65535) -notin 32,33){throw}
 Write-Host '此交接目录的 PS Bridge 已启动。'
 return
}
try{
 $guard=Join-Path $root 'codex-worker.pid'
 # The worker holds its writer open until exit. Allow sharing and never replace a live guard.
 for($attempt=0;$attempt -lt 12;$attempt++){
  if(![IO.File]::Exists($guard)){break}
  try{
   $stream=[IO.File]::Open($guard,'Open','Read',[IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete)
   try{
    $reader=[IO.StreamReader]::new($stream)
    try{$pidText=$reader.ReadToEnd().Trim()}finally{$reader.Dispose()}
   }finally{$stream.Dispose()}
   $workerId=0
   if([int]::TryParse($pidText,[ref]$workerId) -and $workerId -gt 0){
    if(Get-Process -Id $workerId -ErrorAction SilentlyContinue){
     Write-Host '已有后台助手运行，跳过重复启动。'
     return
    }
   }elseif($attempt -lt 11){
    Start-Sleep -Milliseconds 150
    continue
   }
   # Only a stale record with no open handle may be removed.
   $exclusive=[IO.File]::Open($guard,'Open','Read','None')
   $exclusive.Dispose()
   [IO.File]::Delete($guard)
   break
  }catch [IO.FileNotFoundException]{break}
  catch [IO.IOException]{
   if(($_.Exception.HResult -band 65535) -notin 32,33){throw}
   if($attempt -eq 11){Write-Host '后台助手正在切换，暂缓重复启动。';return}
   Start-Sleep -Milliseconds 150
  }
 }
 Write-Host "Codex 后台桥接已启动：$root"
 & $node (Join-Path $PSScriptRoot 'CodexWorker.js') $root $codex
 if($LASTEXITCODE -ne 0){throw "后台助手退出，代码 $LASTEXITCODE。"}
}finally{$lock.Dispose()}

