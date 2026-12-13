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
catch{throw '交接目录已有桥接助手，请先关闭旧助手。'}
try{
 $guard=Join-Path $root 'codex-worker.pid'
 if(Test-Path -LiteralPath $guard){
  $id=0
  if([int]::TryParse([IO.File]::ReadAllText($guard),[ref]$id) -and (Get-Process -Id $id -ErrorAction SilentlyContinue)){
   throw '上次的后台助手仍在运行。'
  }
  Remove-Item -LiteralPath $guard
 }
 Write-Host "Codex 后台桥接已启动：$root"
 & $node (Join-Path $PSScriptRoot 'CodexWorker.js') $root $codex
 if($LASTEXITCODE -ne 0){throw "后台助手退出，代码 $LASTEXITCODE。"}
}finally{$lock.Dispose()}

