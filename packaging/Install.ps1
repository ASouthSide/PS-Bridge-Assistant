param([switch]$TestOnly)
$ErrorActionPreference='Stop'
if($TestOnly){throw 'Use Setup.exe --verify for package validation.'}
$profileDir=Join-Path $env:APPDATA 'PS-GPT-Bridge'
$settings=Join-Path $profileDir 'panel-settings.json'
$shared=Join-Path $profileDir 'exchange.txt'
$root=Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'PS Bridge Exchange'
if(Test-Path -LiteralPath $shared){$root=[IO.File]::ReadAllText($shared).Trim()}
if(Test-Path -LiteralPath $settings){
    $old=([IO.File]::ReadAllText($settings)|ConvertFrom-Json).'ps-gpt-folder-v1'
    if($old){$root=$old}
}
if(![IO.Path]::IsPathRooted($root) -or $root -eq [IO.Path]::GetPathRoot($root)){throw '请选择有效的专用交接目录。'}
[void][IO.Directory]::CreateDirectory($root)
[void][IO.Directory]::CreateDirectory($profileDir)
& (Join-Path $PSScriptRoot 'Install-CEP.ps1')
[IO.File]::WriteAllText($shared,$root,[Text.UTF8Encoding]::new($false))
$w=New-Object -ComObject WScript.Shell
$desk=[Environment]::GetFolderPath('DesktopDirectory')
foreach($folder in @($desk,[Environment]::GetFolderPath('Programs'))){
    $file=Join-Path $folder '启动 PS 桥接助手.lnk'
    $shortcut=$w.CreateShortcut($file)
    $shortcut.TargetPath=Join-Path $PSScriptRoot 'PS-Bridge.exe'
    $shortcut.WorkingDirectory=$PSScriptRoot
    $shortcut.Arguments=''
    $shortcut.IconLocation=(Join-Path $PSScriptRoot 'bridge.ico')+',0'
    $shortcut.Description='PS 桥接助手 · 南城pp'
    $shortcut.Save()
}
