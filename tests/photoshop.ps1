param([switch]$Trace,[string]$Panel=(Join-Path $PSScriptRoot '..\panel'))
$ErrorActionPreference='Stop'
$dir=Join-Path ([IO.Path]::GetTempPath()) ('ps-bridge-test-'+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($dir)
$jsx=ConvertTo-Json -InputObject (Resolve-Path -LiteralPath (Join-Path $Panel 'photoshop.jsx')).Path -Compress
$fixture=ConvertTo-Json -InputObject $dir -Compress
$spec=if($Trace){'trace-photoshop.jsx'}else{'photoshop.jsx'}
$test=[IO.File]::ReadAllText((Join-Path $PSScriptRoot $spec))
$code='(function(){var before=$.global.PSGPT;var f=new File('+$jsx+');f.encoding="UTF-8";if(!f.open("r"))throw Error("no JSX");var src=f.read();f.close();try{eval(src);return ('+$test+')($.global.PSGPT,'+$fixture+');}finally{$.global.PSGPT=before;}}())'
$app=New-Object -ComObject Photoshop.Application
try{
    $report=$app.DoJavaScript($code)
    Write-Output $report
    if($report -match 'FAIL' -or $report -notmatch 'END TEST'){throw 'Photoshop test failed'}
}finally{
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app)
    foreach($name in 'subject-test.png','target.png','placement-color-preview.png','reference.png','result.png','selection.png','mask.png','placement-original.png','element-1.png','element-1-mask.png','element-2.png','test.psd','lock.png','original.png'){
        $item=Join-Path $dir $name
        if([IO.File]::Exists($item)){[IO.File]::Delete($item)}
    }
    if(![IO.Directory]::GetFileSystemEntries($dir).Length){[IO.Directory]::Delete($dir)}
}
