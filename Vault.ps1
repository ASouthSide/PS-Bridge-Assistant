param([switch]$ReadForWorker)
Add-Type -AssemblyName System.Security
function Protect-BridgeConfig([string]$json) {
    $bytes=[Text.Encoding]::UTF8.GetBytes($json)
    $scope=[Security.Cryptography.DataProtectionScope]::CurrentUser
    $sealed=[Security.Cryptography.ProtectedData]::Protect($bytes,$null,$scope)
    $verify=[Security.Cryptography.ProtectedData]::Unprotect($sealed,$null,$scope)
    if([Text.Encoding]::UTF8.GetString($verify) -cne $json){throw '密钥加密校验失败。'}
    return (@{dpapiV1=[Convert]::ToBase64String($sealed)} | ConvertTo-Json -Compress)
}
function Read-BridgeConfig([string]$file) {
    $stream=[IO.File]::Open($file,'Open','Read','Read,Delete')
    try {
        $reader=[IO.StreamReader]::new($stream,[Text.Encoding]::UTF8)
        $raw=$reader.ReadToEnd()
        $data=$raw | ConvertFrom-Json
        if($data.dpapiV1){
            $bytes=[Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($data.dpapiV1),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
            return [Text.Encoding]::UTF8.GetString($bytes)
        }
        if(!$data -or $raw.Trim()[0] -ne '{'){throw '配置格式无效'}
        $temp=$file+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
        try {
            [IO.File]::WriteAllText($temp,(Protect-BridgeConfig $raw))
            if([IO.File]::ReadAllText($file) -ceq $raw){[IO.File]::Replace($temp,$file,[NullString]::Value)}
        }finally{if([IO.File]::Exists($temp)){[IO.File]::Delete($temp)}}
        return $raw
    }finally{$stream.Dispose()}
}
if($ReadForWorker){
    $ErrorActionPreference='Stop'
    try{
        [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
        [Console]::Write((Read-BridgeConfig (Join-Path $env:LOCALAPPDATA 'PS-GPT-Bridge\api.json')))
    }catch{exit 1}
}
