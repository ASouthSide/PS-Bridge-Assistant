param([string]$App)
$ErrorActionPreference='Stop'
$src=Split-Path -Parent $PSScriptRoot
if(!$App){$App=$src}
. (Join-Path $src 'Settings-Transfer.ps1')
. (Join-Path $src 'Vault.ps1')
function Require($condition,$why){if(!$condition){throw $why}}
$test=Join-Path ([IO.Path]::GetTempPath()) ('PSBridge-Transfer-'+[guid]::NewGuid().ToString('N'))
$before=@($env:LOCALAPPDATA,$env:APPDATA)
try{
    $shared=Join-Path $test '交接 目录'
    $env:LOCALAPPDATA=Join-Path $test 'local'
    $env:APPDATA=Join-Path $test 'profile'
    $local=Join-Path $env:LOCALAPPDATA 'PS-GPT-Bridge'
    $roam=Join-Path $env:APPDATA 'PS-GPT-Bridge'
    foreach($p in $local,$roam,$shared){[void][IO.Directory]::CreateDirectory($p)}
    $vault=Join-Path $local 'api.json'
    $prefs=Join-Path $roam 'panel-settings.json'
    $cache=Join-Path $shared 'image-cache-settings.json'
    $secret=[guid]::NewGuid().ToString()
    $original='{"custom":{"key":"'+$secret+'","displayName":"测试供应商"}}'
    [IO.File]::WriteAllText($vault,(Protect-BridgeConfig $original))
    [IO.File]::WriteAllText($prefs,'{"ps-gpt-panel-draft-v2":"{\"prompt\":\"测试草稿\"}","ps-gpt-folder-v1":"A:/other"}')
    [IO.File]::WriteAllText($cache,'{"limitMb":370}')
    [IO.File]::WriteAllText((Join-Path $local 'source.js'),'excluded')
    [IO.File]::WriteAllText((Join-Path $shared 'bridge.log'),'excluded')
    [IO.File]::WriteAllBytes((Join-Path $roam 'completion-sound'),[byte[]](0,1,2,255))
    $archive=Join-Path $test '备份.psbridge'
    $password='中文密码-'+[guid]::NewGuid().ToString()
    function Run-Transfer($action,$pwdText,$preview=$null){
        $q=@{action=$action;file=$archive;password=$pwdText}
        if($preview){$q.hash=$preview.hash;$q.api=$preview.api}
        Invoke-SettingsTransfer $q $App $shared
    }
    Require ((Run-Transfer export $password).count -eq 4) 'file scope'
    $raw=[IO.File]::ReadAllBytes($archive)
    $check=[Text.Encoding]::UTF8.GetString($raw)
    Require (!$check.Contains($secret) -and !$check.Contains('测试草稿') -and !$check.Contains($password)) 'plaintext'
    $prior=(Get-FileHash $vault).Hash
    $blocked=$false
    try{Run-Transfer inspect 'not-this-password'|Out-Null}catch{$blocked=$true}
    Require $blocked 'wrong password'
    $raw[42]=$raw[42] -bxor 1
    [IO.File]::WriteAllBytes($archive,$raw)
    $blocked=$false
    try{Run-Transfer inspect $password | Out-Null}catch{$blocked=$true}
    Require ($blocked -and (Get-FileHash $vault).Hash -eq $prior) 'tamper'
    'PASS encrypted archive, scope, password, tamper protection'
    $raw[42]=$raw[42] -bxor 1
    [IO.File]::WriteAllBytes($archive,$raw)
    $preview=Run-Transfer inspect $password
    [IO.File]::WriteAllText($vault,(Protect-BridgeConfig '{"test":true}'))
    [IO.File]::WriteAllText($prefs,'{}')
    [IO.File]::WriteAllText($cache,'{}')
    $lock=[IO.File]::Open($cache,'Open','Read','None')
    try{
        $blocked=$false
        try{Run-Transfer apply $password $preview|Out-Null}catch{$blocked=$true}
        Require ($blocked -and (Read-BridgeConfig $vault) -eq '{"test":true}' -and [IO.File]::ReadAllText($prefs) -eq '{}') 'rollback'
    }finally{$lock.Dispose()}
    Require ((Run-Transfer apply $password $preview).count -eq 4) 'apply'
    Require ((Read-BridgeConfig $vault) -ceq $original -and ![IO.File]::ReadAllText($vault).Contains($secret)) 'local protection'
    $saved=[IO.File]::ReadAllText($prefs)|ConvertFrom-Json
    Require ($saved.'ps-gpt-folder-v1' -eq $shared -and $saved.'ps-gpt-panel-draft-v2'.Contains('测试草稿')) 'prefs'
    Require ([IO.File]::ReadAllText($cache).Contains('370')) 'cache'
    'PASS rollback and re-encrypted API, Chinese draft, local exchange and cache preferences'
}finally{
    $env:LOCALAPPDATA,$env:APPDATA=$before
    $path=[IO.Path]::GetFullPath($test)
    if([IO.Path]::GetDirectoryName($path) -eq [IO.Path]::GetTempPath().TrimEnd('\') -and [IO.Path]::GetFileName($path) -match '^PSBridge-Transfer-[0-9a-f]{32}$' -and !(Get-ChildItem -LiteralPath $path -Recurse -Force -Attributes ReparsePoint)){
        Remove-Item -LiteralPath $path -Recurse -Force
    }
}
