param([string]$NodeZip, [string]$Output)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$src=Split-Path -Parent $PSScriptRoot
if(!$Output){$Output=Join-Path $src 'dist'}
$out=[IO.Directory]::CreateDirectory($Output).FullName
$work=[IO.Directory]::CreateDirectory((Join-Path $out ('build-'+[guid]::NewGuid().ToString('N')))).FullName
$payload=[IO.Directory]::CreateDirectory((Join-Path $work 'app')).FullName
$runtime=[IO.Directory]::CreateDirectory((Join-Path $payload 'runtime')).FullName
$ver='node-v24.24.0-win-x64'
if(!$NodeZip){
    $NodeZip=Join-Path $work ($ver+'.zip')
    Invoke-WebRequest ('https://nodejs.org/dist/v24.24.0/'+$ver+'.zip') -OutFile $NodeZip
}
if((Get-FileHash $NodeZip).Hash -ne '97CDE0E6F2BFC44422CDB37EA507CA06F257B8BD70852EE532D44684E46561FC'){throw 'Unexpected Node.js checksum'}
$archive=[IO.Compression.ZipFile]::OpenRead((Resolve-Path $NodeZip))
try{foreach($f in 'node.exe','LICENSE'){[IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry($ver+'/'+$f),(Join-Path $runtime $f))}}finally{$archive.Dispose()}
$appFiles=@('Vault.ps1','API-Settings.ps1','Bridge-API.js','Bridge-Exchange.ps1','Bridge-Gallery.ps1','Bridge-GUI.ps1','CodexWorker.js','Desktop-Order.ps1','Find-Codex.ps1','Gemini-App.ps1','Gemini-Usage.js','Glass.cs','Home-Settings.ps1','Image-Cache.js','Install-CEP.ps1','Jimeng-API.js','Jimeng-Web.js','Open-Bridge-GUI.vbs','Quota.js','Read-CodexUsage.js','Service-Usage.js','Start-Background.ps1','Support.ps1','bridge.ico','README.md','docs/promo-cover.jpg','操作指南.md','默认预设-51条.json','panel/CSXS/manifest.xml','panel/panel-icon.png','panel/panel-small.png','panel/index.html','panel/main.js','panel/photoshop.jsx','panel/content-align.jsx','panel/elements.js','panel/studio.js','panel/pixels.js','panel/Hide-ResizeGripper.ps1')
$repo=[IO.Directory]::CreateDirectory((Join-Path $work 'source')).FullName
function Copy-ReleaseFile($name,$dest){
    $from=Join-Path $src $name
    $file=Join-Path $dest $name
    [void][IO.Directory]::CreateDirectory((Split-Path $file -Parent))
    if((Get-Item -LiteralPath $from -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw $name}
    [IO.File]::Copy($from,$file)
}
foreach($f in $appFiles){Copy-ReleaseFile $f $payload;Copy-ReleaseFile $f $repo}
foreach($f in '.gitignore','packaging/Build.ps1','packaging/Install.ps1','packaging/Setup.cs','packaging/Launcher.cs','packaging/Icons.cs','tests/usage.js','tests/studio.cjs','tests/studio-ui.cjs','tests/vault.ps1','tests/photoshop.ps1','tests/photoshop.jsx','tests/image-cache.cjs','tests/panel-dialogs.cjs','tests/sources.cjs','tests/upscale-runninghub.cjs','Bridge.ps1'){Copy-ReleaseFile $f $repo}
$vendor=Join-Path $src 'vendor/playwright-core'
$srcPrefix=$src.TrimEnd('\','/')+'\'
foreach($file in (Get-ChildItem $vendor -File -Recurse -Force)){
    $name=$file.FullName.Substring($srcPrefix.Length)
    Copy-ReleaseFile $name $repo
    Copy-ReleaseFile $name $payload
}
foreach($file in (Get-ChildItem $repo -File -Recurse -Force)){
    if($file.Name -match '^(api\.json|.*\.log|\.env.*|panel-settings.json|bridge\.json|.*\.jsonl|.*\.pem|.*\.lnk|Cookies)$'){throw "Private file: $($file.Name)"}
    if($file.Extension -notin '.png','.jpg','.ico','.ttf'){
        $body=[IO.File]::ReadAllText($file.FullName)
        if($body -match '(?i)(?:[a-z]:[/\\]+(?:users|offload)[/\\]|gh[pousr]_[A-Za-z0-9]{28,}|github_pat_[A-Za-z0-9_]{35,}|sk-[a-zA-Z0-9_-]{24,}|AIza[\w-]{34,}|AQ\.[\w-]{25,}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|https?://[^/\s"<>]+:[^/\s"<>]+@)'){throw "Review required: $($file.Name)"}
    }
}
Copy-Item (Join-Path $PSScriptRoot 'Install.ps1') $payload
$csc=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$icon=Join-Path $payload 'bridge.ico'
$launcher=Join-Path $payload 'PS-Bridge.exe'
$common=@('/nologo','/target:winexe','/platform:x64','/optimize+','/r:System.Drawing.dll','/r:System.Windows.Forms.dll',"/win32icon:$icon")
& $csc @common "/out:$launcher" (Join-Path $PSScriptRoot 'Launcher.cs')
if($LASTEXITCODE){throw 'Launcher failed'}
$package=Join-Path $work 'payload.zip'
$zip=[IO.Compression.ZipFile]::Open($package,[IO.Compression.ZipArchiveMode]::Create)
try{
    $payloadPrefix=$payload.TrimEnd('\','/')+'\'
    foreach($item in (Get-ChildItem $payload -File -Recurse -Force)){
        $entryName=$item.FullName.Substring($payloadPrefix.Length).Replace('\','/')
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$item.FullName,$entryName,[IO.Compression.CompressionLevel]::Optimal)
    }
}finally{$zip.Dispose()}
$setup=Join-Path $out 'PS-Bridge-Assistant-1.0.0.4-win-x64.exe'
& $csc @common /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/resource:$package,payload" "/out:$setup" (Join-Path $PSScriptRoot 'Setup.cs')
if($LASTEXITCODE){throw 'Setup failed'}
$test=Start-Process -FilePath $setup -ArgumentList '--verify' -Wait -WindowStyle Hidden -PassThru
if($test.ExitCode){throw 'Payload validation failed'}
$hash=(Get-FileHash $setup).Hash.ToLowerInvariant()
[IO.File]::WriteAllText(($setup+'.sha256'),$hash+'  '+[IO.Path]::GetFileName($setup)+[Environment]::NewLine)
[pscustomobject]@{Repo=$repo;Payload=$payload;Setup=$setup;Hash=$hash}
