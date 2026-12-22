param([switch]$Uninstall)
$ErrorActionPreference='Stop'
$target=Join-Path $env:APPDATA 'Adobe\CEP\extensions\local.ps.gpt.bridge.cep'
$record=Join-Path $target 'psgpt-install-state.json'
$keys=@('HKCU:\Software\Adobe\CSXS.11','HKCU:\Software\Adobe\CSXS.12')
$assets=@('index.html','tokens.css','themes.css','gradient.js','shader-native.png','shader-atlas.png','main.js','photoshop.jsx','content-align.jsx','elements.js','studio.js','pixels.js','Hide-ResizeGripper.ps1','panel-small.png','panel-small_x2.png','panel-small@2X.png','panel-icon.png')
function Read-OriginalMode($key) {
    $old=Get-Item -LiteralPath $key -ErrorAction SilentlyContinue
    $info=@{hadValue=$false;value=$null;kind=$null}
    if($old -and $old.GetValueNames() -contains 'PlayerDebugMode'){
        $info.hadValue=$true
        $info.value=$old.GetValue('PlayerDebugMode')
        $info.kind=$old.GetValueKind('PlayerDebugMode').ToString()
    }
    return $info
}
if(Test-Path -LiteralPath $target){
    foreach($p in $target,(Join-Path $target 'CSXS'),$record) {
        if((Test-Path -LiteralPath $p) -and ((Get-Item -LiteralPath $p).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw '插件目录或安装记录不能是链接。'}
    }
}
$extensionId='local.ps.gpt.bridge.cep'
if($Uninstall) {
    if(!(Test-Path -LiteralPath $record)){throw '未找到本安装器的记录。'}
    $state=Get-Content -LiteralPath $record -Raw | ConvertFrom-Json
    if($state.extensionId -ne $extensionId){throw '安装记录不匹配。'}
    foreach($key in $keys){
        $saved=if($key -eq $keys[1]){$state}else{$state.cep11}
        if(!$saved){continue}
        $current=Get-ItemProperty -LiteralPath $key -Name PlayerDebugMode -ErrorAction SilentlyContinue
        if($current -and $current.PlayerDebugMode -eq '1'){
            if($saved.hadValue){
                New-ItemProperty -LiteralPath $key -Name PlayerDebugMode -Value $saved.value -PropertyType $saved.kind -Force | Out-Null
            }else{
                Remove-ItemProperty -LiteralPath $key -Name PlayerDebugMode
            }
        }
    }
    foreach($name in ($assets+'psgpt-install-state.json')){
        $file=Join-Path $target $name
        if(Test-Path -LiteralPath $file -PathType Leaf){Remove-Item -LiteralPath $file}
    }
    $manifest=Join-Path $target 'CSXS\manifest.xml'
    if(Test-Path -LiteralPath $manifest -PathType Leaf){Remove-Item -LiteralPath $manifest}
    foreach($folder in (Join-Path $target 'CSXS'),$target){
        if((Test-Path -LiteralPath $folder -PathType Container) -and !(Get-ChildItem -LiteralPath $folder -Force)){
            [IO.Directory]::Delete($folder)
        }
    }
    Write-Host '已卸载面板。重启 Photoshop 使菜单更新。'
    exit
}
$package=Join-Path $PSScriptRoot 'panel'
if(!(Test-Path -LiteralPath (Join-Path $package 'CSXS\manifest.xml'))){throw '请先解压完整 ZIP。'}
if((Test-Path -LiteralPath $target) -and !(Test-Path -LiteralPath $record)){throw '目标位置已有同名扩展，请先移走旧目录。'}
if(!(Test-Path -LiteralPath $target)){New-Item -ItemType Directory -Path $target -Force | Out-Null}
if(((Get-Item -LiteralPath $target).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw '扩展目录不能是链接。'}
$manifestHome=Join-Path $target 'CSXS'
if(!(Test-Path -LiteralPath $manifestHome)){New-Item -ItemType Directory -Path $manifestHome | Out-Null}
if(((Get-Item -LiteralPath $manifestHome).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw '清单目录不能是链接。'}
if(Test-Path -LiteralPath $record){
    $state=Get-Content -LiteralPath $record -Raw -Encoding UTF8|ConvertFrom-Json
    if($state.extensionId -ne $extensionId){throw '安装记录不匹配。'}
}else{
    $state=[pscustomobject](Read-OriginalMode $keys[1])
    $state|Add-Member -NotePropertyName extensionId -NotePropertyValue $extensionId
}
if(!$state.cep11){$state|Add-Member -NotePropertyName cep11 -NotePropertyValue (Read-OriginalMode $keys[0]) -Force}
$state | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $record -Encoding UTF8
foreach($name in $assets){
    $dest=Join-Path $target $name
    if((Test-Path -LiteralPath $dest) -and ((Get-Item -LiteralPath $dest).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw '插件文件不能是链接。'}
    Copy-Item -LiteralPath (Join-Path $package $name) -Destination (Join-Path $target $name) -Force
}
Copy-Item -LiteralPath (Join-Path $package 'CSXS\manifest.xml') -Destination (Join-Path $manifestHome 'manifest.xml') -Force
foreach($key in $keys){
if(!(Test-Path -LiteralPath $key)){New-Item -Path $key -Force | Out-Null}
New-ItemProperty -LiteralPath $key -Name PlayerDebugMode -Value '1' -PropertyType String -Force | Out-Null
}
Write-Host "面板已安装：$target"
Write-Host '请重启 Photoshop，在 窗口 → 扩展功能（旧版） 中打开 PS Bridge。'
