$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '..\Vault.ps1')
$dir=Join-Path ([IO.Path]::GetTempPath()) ('vault-test-'+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($dir)
$file=Join-Path $dir 'test.json'
try{
    $json='{"apiKey":"synthetic-only","label":"测试配置"}'
    [IO.File]::WriteAllText($file,$json)
    if((Read-BridgeConfig $file) -cne $json){throw 'migration mismatch'}
    $cipher=[IO.File]::ReadAllText($file)
    if($cipher.Contains('synthetic-only') -or !($cipher|ConvertFrom-Json).dpapiV1){throw 'not protected'}
    if((Read-BridgeConfig $file) -cne $json){throw 'round trip mismatch'}
    Write-Output 'PASS DPAPI migration and second read'
}finally{
    if([IO.File]::Exists($file)){[IO.File]::Delete($file)}
    [IO.Directory]::Delete($dir)
}
