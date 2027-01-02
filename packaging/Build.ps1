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
$appFiles=@('Vault.ps1','Settings-Transfer.ps1','Settings-Archive.js','API-Settings.ps1','Bridge-API.js','Bridge-Exchange.ps1','Bridge-Gallery.ps1','Bridge-GUI.ps1','CodexWorker.js','Desktop-Order.ps1','Find-Codex.ps1','Gemini-App.ps1','Gemini-Usage.js','Glass.cs','Home-Settings.ps1','Image-Cache.js','Install-CEP.ps1','Jimeng-API.js','Jimeng-Web.js','Open-Bridge-GUI.vbs','Quota.js','Read-CodexUsage.js','Service-Usage.js','Start-Background.ps1','Support.ps1','bridge.ico','README.md','README.en.md','docs/promo-cover.jpg','docs/independent-development.md','docs/photo-effects.md','操作指南.md','默认预设-53条.json','panel/CSXS/manifest.xml','panel/panel-icon.png','panel/panel-small.png','panel/panel-small_x2.png','panel/panel-small@2X.png','panel/index.html','panel/tokens.css','panel/themes.css','panel/gradient.js','panel/shader-native.png','panel/shader-atlas.png','panel/main.js','panel/photoshop.jsx','panel/content-align.jsx','panel/elements.js','panel/studio.js','panel/pixels.js','panel/Hide-ResizeGripper.ps1')
$repo=[IO.Directory]::CreateDirectory((Join-Path $work 'source')).FullName
function Copy-ReleaseFile($name,$dest){
    $from=Join-Path $src $name
    $file=Join-Path $dest $name
    [void][IO.Directory]::CreateDirectory((Split-Path $file -Parent))
    if((Get-Item -LiteralPath $from -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw $name}
    [IO.File]::Copy($from,$file)
}
foreach($f in $appFiles){
    if($f -notmatch '\.(vbs|cs|ps1)$' -or $f -eq 'Gemini-App.ps1'){Copy-ReleaseFile $f $payload}
    Copy-ReleaseFile $f $repo
}
foreach($f in '.gitignore','package.json','package-lock.json','packaging/background.jsx','packaging/background.cjs','DESIGN.md','docs/DESIGN-Native.md','tests/themes.cjs','tests/panel-layout.cjs','tests/motion.cjs','packaging/Build.ps1','packaging/Install.ps1','packaging/Setup.cs','packaging/Launcher.cs','packaging/Deployment.cs','packaging/Exchange.cs','packaging/Uninstall.cs','packaging/Panel.cs','tests/Deployment.cs','tests/correction.cjs','tests/accuracy.cjs','tests/subject.cjs','tests/preferences.cjs','tests/Appearance.cs','tests/DesktopLayout.ps1','packaging/Icons.cs','tests/usage.js','tests/optimization.cjs','tests/launcher.ps1','tests/studio.cjs','tests/lights.cjs','tests/trace.cjs','tests/trace-ui.cjs','tests/studio-ui.cjs','tests/vault.ps1','tests/SettingsTransfer.ps1','tests/VaultDesktop.cs','tests/photoshop.ps1','tests/photoshop.jsx','tests/trace-photoshop.jsx','tests/image-cache.cjs','tests/panel-dialogs.cjs','tests/sources.cjs','tests/upscale-runninghub.cjs','tests/workflow-upgrade.cjs','tests/object-separation.cjs','tests/object-separation-ui.cjs','tests/photo-effects.cjs','tests/photo-effects-ui.cjs','Bridge.ps1'){Copy-ReleaseFile $f $repo}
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

$csc=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$icon=Join-Path $payload 'bridge.ico'
$launcher=Join-Path $payload 'PS Bridge.exe'
$common=@('/nologo','/target:winexe','/platform:x64','/optimize+','/r:System.Drawing.dll','/r:System.Windows.Forms.dll','/r:System.Security.dll',"/win32icon:$icon")
$common+=@('/r:System.Web.Extensions.dll','/r:Microsoft.CSharp.dll')
$automation=(Get-ChildItem -Path "$env:WINDIR\Microsoft.NET\assembly\GAC_MSIL\System.Management.Automation\*\System.Management.Automation.dll" | Select-Object -First 1).FullName
if(!$automation){throw 'Windows automation library not found'}
$utf8=[Text.UTF8Encoding]::new($true)
function Read-Source([string]$name){[IO.File]::ReadAllText((Join-Path $src $name)).Replace("`r`n","`n")}
# Reuse the existing form controls as an in-process view. Only embed the native startup branch.
$view=Read-Source 'Bridge-GUI.ps1'
foreach($module in 'API-Settings','Find-Codex','Bridge-Gallery','Bridge-Exchange','Home-Settings','Support','Desktop-Order','Settings-Transfer','Vault'){
    $source=Read-Source "$module.ps1"
    if($module -eq 'Vault'){
        # Keep all initialization, including System.Security. Only strip the
        # external script parameter and the worker-only entry point.
        $startVault=$source.IndexOf("`n")+1
        $endVault=$source.IndexOf('if($ReadForWorker)')
        if(!$source.StartsWith('param([switch]$ReadForWorker)') -or $endVault -le $startVault){throw 'Unexpected vault layout'}
        $source=$source.Substring($startVault,$endVault-$startVault)
    }
    $view=$view.Replace(". (Join-Path `$PSScriptRoot '$module.ps1')",$source)
}
$view=$view.Replace('$PSScriptRoot','$BridgeHome')
$first=$view.IndexOf("if (!('BridgeGlass'")
$view=$view.Remove($first,$view.IndexOf('$root = (Resolve-Path',$first)-$first)
$view=$view.Substring(0,$view.IndexOf('} elseif($script:restartBridge){'))+'}'
$start=$view.IndexOf('        } else {'+"`n"+'        $exe = Join-Path $PSHOME')
if($start -lt 0){throw 'Unexpected launcher'}
$view=$view.Remove($start,$view.IndexOf('        Update-BridgeStatus',$start)-$start).Insert($start,"        }`n")
$view=$view.Replace("`$launcher = Join-Path `$BridgeHome 'Start-Background.ps1'","")
if($view -match 'powershell\.exe|\.ps1'){throw 'External desktop script reference'}
$viewPath=Join-Path $work 'winforms.txt'
[IO.File]::WriteAllText($viewPath,$view,$utf8)
$exchangeSource=Join-Path $PSScriptRoot 'Exchange.cs'
& $csc @common /r:System.Security.dll "/r:$automation" "/resource:$viewPath,winforms" "/out:$launcher" (Join-Path $PSScriptRoot 'Launcher.cs') (Join-Path $src 'Glass.cs') $exchangeSource
if($LASTEXITCODE){throw 'Desktop build failed'}
# Test the packaged runspace in a separate process, before assembling the installer.
$vaultTest=Join-Path $work 'VaultDesktop.exe'
& $csc /nologo /target:exe /platform:x64 /r:System.Windows.Forms.dll "/r:$automation" "/out:$vaultTest" (Join-Path $src 'tests\VaultDesktop.cs')
if($LASTEXITCODE){throw 'Settings test compile failed'}
$probeInfo=New-Object Diagnostics.ProcessStartInfo
$probeInfo.FileName=$vaultTest
$probeInfo.Arguments='"'+$launcher+'"'
$probeInfo.UseShellExecute=$false
$probeInfo.CreateNoWindow=$true
$probeInfo.RedirectStandardOutput=$true
$probeInfo.RedirectStandardError=$true
$probe=[Diagnostics.Process]::Start($probeInfo)
try{
    $probeOut=$probe.StandardOutput.ReadToEndAsync()
    $probeErr=$probe.StandardError.ReadToEndAsync()
    if(!$probe.WaitForExit(30000)){ $probe.Kill(); throw 'Embedded settings test timed out' }
    [IO.File]::WriteAllText((Join-Path $work 'settings.log'),$probeOut.Result)
    [IO.File]::WriteAllText((Join-Path $work 'settings.err'),$probeErr.Result)
    if($probe.ExitCode -ne 0){throw "Embedded settings test failed. See $work\settings.err"}
}finally{$probe.Dispose()}
$grip=Read-Source 'panel/Hide-ResizeGripper.ps1'
$grip=$grip.Substring($grip.IndexOf('using System;'))
$grip=$grip.Substring(0,$grip.IndexOf("'@"))
$gripSource=Join-Path $work 'Gripper.cs'
[IO.File]::WriteAllText($gripSource,$grip,$utf8)
& $csc @common /r:System.Management.dll "/out:$payload\panel\PS Bridge Panel.exe" (Join-Path $PSScriptRoot 'Panel.cs') $gripSource
if($LASTEXITCODE){throw 'Panel build failed'}
$deploy=Join-Path $PSScriptRoot 'Deployment.cs'
& $csc @common "/out:$payload\Uninstall.exe" (Join-Path $PSScriptRoot 'Uninstall.cs') $deploy $exchangeSource
if($LASTEXITCODE){throw 'Uninstaller build failed'}
$package=Join-Path $work 'payload.zip'
$zip=[IO.Compression.ZipFile]::Open($package,[IO.Compression.ZipArchiveMode]::Create)
try{
    $payloadPrefix=$payload.TrimEnd('\','/')+'\'
    foreach($item in (Get-ChildItem $payload -File -Recurse -Force)){
        $entryName=$item.FullName.Substring($payloadPrefix.Length).Replace('\','/')
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$item.FullName,$entryName,[IO.Compression.CompressionLevel]::Optimal)
    }
}finally{$zip.Dispose()}
$setup=Join-Path $out 'PS-Bridge-1.0.0.8-win-x64.exe'
& $csc @common /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/resource:$package,payload" "/out:$setup" (Join-Path $PSScriptRoot 'Setup.cs') $deploy $exchangeSource
if($LASTEXITCODE){throw 'Setup failed'}
$test=Start-Process -FilePath $setup -ArgumentList '--verify' -Wait -WindowStyle Hidden -PassThru
if($test.ExitCode -ne 0){throw 'Payload validation failed'}
$hash=(Get-FileHash $setup).Hash.ToLowerInvariant()
[IO.File]::WriteAllText(($setup+'.sha256'),$hash+'  '+[IO.Path]::GetFileName($setup)+[Environment]::NewLine)
[pscustomobject]@{Repo=$repo;Payload=$payload;Setup=$setup;Hash=$hash}
