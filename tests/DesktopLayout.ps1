# Run with Windows PowerShell 5.1. Exercise real forms without starting the tray or worker.
$ErrorActionPreference='Stop'
$src=Split-Path -Parent $PSScriptRoot
$tmp=[IO.Directory]::CreateDirectory((Join-Path ([IO.Path]::GetTempPath()) ('PSBridge-Layout-'+[guid]::NewGuid().ToString('N')))).FullName
$utf8=[Text.UTF8Encoding]::new($true)
function Read-Source($name){[IO.File]::ReadAllText((Join-Path $src $name))}
try {
    [void][IO.Directory]::CreateDirectory((Join-Path $tmp 'panel'))
    foreach($file in 'Glass.cs','bridge.ico','panel/tokens.css','panel/shader-native.png','panel/shader-atlas.png','panel/panel-icon.png','Find-Codex.ps1','Vault.ps1'){
        Copy-Item -LiteralPath (Join-Path $src $file) -Destination (Join-Path $tmp $file)
    }
    foreach($file in 'Settings-Transfer.ps1','Home-Settings.ps1','Desktop-Order.ps1','Bridge-Gallery.ps1','Bridge-Exchange.ps1','Support.ps1','API-Settings.ps1'){
        $text=Read-Source $file
        $text=$text.Replace('if($box.ShowDialog($owner) -eq ''OK'' -and $loading)','Inspect-Dialog $box; if($false)')
        $text=$text.Replace('[void]$win.ShowDialog($form)','Inspect-Dialog $win')
        $text=$text.Replace('[void]$layoutWindow.ShowDialog($owner)','Inspect-Dialog $layoutWindow')
        $text=$text.Replace('[void]$dialog.ShowDialog($owner)','Inspect-Dialog $dialog')
        $text=$text.Replace('if ($popup.ShowDialog($dialog) -eq ''OK'') {','Inspect-Dialog $popup; if ($false) {')
        [IO.File]::WriteAllText((Join-Path $tmp $file),$text,$utf8)
    }
    $gui=Read-Source 'Bridge-GUI.ps1'
    $gui=$gui.Substring(0,$gui.IndexOf('$apiButton.Add_Click({'))
    if($env:PSBRIDGE_TEST_NATIVE){
        $bootstrap=@'
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class NativeTest { [DllImport("user32.dll")]public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context); }'
[void][NativeTest]::SetThreadDpiAwarenessContext([IntPtr](-2))
'@
        $gui=$gui.Replace('$runtime=Join-Path',$bootstrap+[Environment]::NewLine+'$runtime=Join-Path')
    }
    $gui=$gui.Replace('$runtime=Join-Path','$env:APPDATA=$env:LOCALAPPDATA=$env:CODEX_HOME=$Directory; $runtime=Join-Path')
    $test=[IO.File]::ReadAllText($PSCommandPath).Split([string[]]@('# START'+' CHECKS'),[StringSplitOptions]::None)[1]
    [IO.File]::WriteAllText((Join-Path $tmp 'Inspect.ps1'),($gui+[Environment]::NewLine+$test),$utf8)
    & "$PSHOME\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $tmp 'Inspect.ps1') -Directory $tmp -Check
    if($LASTEXITCODE){throw 'Desktop layout tests failed'}
} finally {
    $path=(Resolve-Path -LiteralPath $tmp).Path
    if((Split-Path -Parent $path) -eq [IO.Path]::GetTempPath().TrimEnd('\') -and
        (Split-Path -Leaf $path) -match '^PSBridge-Layout-[a-f0-9]{32}$' -and
        !(Get-ChildItem -LiteralPath $path -Force -Recurse -Attributes ReparsePoint)){
        Remove-Item -LiteralPath $path -Recurse -Force
    }
}
return
# START CHECKS
$script:errorsFound=[Collections.Generic.HashSet[string]]::new()
function Save-Probe($control,$id){
    if(!$env:PSBRIDGE_TEST_SHOTS){return}
    $img=[Drawing.Bitmap]::new($control.Width,$control.Height)
    try{
        $control.DrawToBitmap($img,[Drawing.Rectangle]::new(0,0,$control.Width,$control.Height))
        $img.Save((Join-Path $env:PSBRIDGE_TEST_SHOTS ("uniform-"+$id+".png")),[Drawing.Imaging.ImageFormat]::Png)
    }finally{$img.Dispose()}
}
function Test-Bounds($owner,$tag){
 $peers=@()
 foreach($child in $owner.Controls){
    if(!$child.Visible -or $child -is [BridgeLeaf] -or $child -eq $selectionBar -or $child -is [BridgeDrag]){continue}
    $id=$child.GetType().Name+"["+($child.Text -replace '\s','').Substring(0,[Math]::Min(7,($child.Text -replace '\s','').Length))+"]"
    if($child -is [Windows.Forms.Button] -and (!$child.Region -or $child.Region.IsVisible(0,0))){[void]$script:errorsFound.Add("$tag $id square")}
    foreach($peer in $peers){
        $overlap=[Drawing.Rectangle]::Intersect($child.Bounds,$peer.Bounds)
        if($overlap.Height -gt 0 -and $overlap.Width -gt 0){
            [void]$script:errorsFound.Add("$tag $id overlaps $($peer.GetType().Name)[$(($peer.Text -replace '\s','') -replace '^(.{7}).*','$1')] $($overlap.Width)x$($overlap.Height)")
        }
    }
    $peers+=$child
    if(!$owner.AutoScroll -and ($child.Left -lt -1 -or $child.Top -lt -1 -or $child.Right -gt $owner.ClientSize.Width+1 -or $child.Bottom -gt $owner.ClientSize.Height+1)){
         [void]$script:errorsFound.Add("$tag $id outside $($child.Bounds) in $($owner.ClientSize)")
    }
    if($child -is [Windows.Forms.Panel] -or $child -is [Windows.Forms.PictureBox]){Test-Bounds $child "$tag/$id"}
 }
}
function Audit-View($w,$tag){
 [Windows.Forms.Application]::DoEvents()
 Test-Bounds $w $tag
}
Write-Output "UI scale $([BridgeGlass]::Density)"
function Assert-ApiNavigation {
    $previousBottom=0
    foreach($index in (Get-LayoutOrder 'navigation')){
        $entry=$navItems[$index]
        if($entry.Top -lt $previousBottom -or $entry.Bottom -gt $navigation.ClientSize.Height){
            throw "Sidebar entry clipped or overlapping: $($entry.Text) $($entry.Bounds) in $($navigation.ClientSize)"
        }
        $previousBottom=$entry.Bottom
    }
}
Assert-ApiNavigation
$script:dialogsSeen=[Collections.Generic.HashSet[string]]::new()
function Inspect-Dialog($win){
 $win.ShowInTaskbar=$false;$win.Opacity=0;$win.Show()
 $id=$win.Text.Split('·')[-1].Trim()
 [void]$script:dialogsSeen.Add($id)
 Audit-View $win $id
 if($id -eq '主页设置'){
   if(@($win.Controls|Where-Object {$_.Text -eq '自定义排序'}).Count){throw 'Old sort entry button still present'}
   if(!$choices.MoveRow -or !$heading.ContextMenuStrip -or !$tooltip.GetToolTip($homeHelp)){throw 'Drag order or contextual help missing'}
   $exportConfig.PerformClick();$importConfig.PerformClick()
 }
 if($id -eq '使用教程'){
    foreach($i in 1..5){$next.PerformClick();Audit-View $win $id}
 }
 if($id -eq 'API 设置'){
    if($key -isnot [BridgeKeyField] -or $secret -isnot [BridgeKeyField]){throw 'Unprotected secret input'}
    Save-Probe $win 'api'
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class BenchInput {
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h,int msg,IntPtr w,IntPtr l);
    public static void Send(IntPtr h,int msg,int x,int y){SendMessage(h,msg,new IntPtr(msg==514?0:1),new IntPtr((y<<16)|x));}
}
"@
    $samples=@()
    $clicks=0;$immediate=0;$overlays=0
    $providerList.TopIndex=0
    $benchClock=[Diagnostics.Stopwatch]::new()
    foreach($i in 0..65){
        $n=($i+1)%6
        $p=$providerList.GetItemRectangle($n)
        $y=$p.Y+[int]($p.Height/2)
        $benchClock.Restart()
        [BenchInput]::Send($providerList.Handle,513,54,$y)
        if($providerList.SelectedIndex -eq $n -and $state.provider -eq @($channels.Keys)[$n]){$immediate++}
        $pressed=[Windows.Forms.Control]::FromHandle($providerList.Handle)
        foreach($element in $providerList.Parent.Controls){if($element -is [BridgeDrag]){$pressed=$element;$overlays++;break}}
        [BenchInput]::Send($pressed.Handle,514,54,$y)
        $win.Update()
        $benchClock.Stop()
        if($providerList.SelectedIndex -ne $n -or $state.provider -ne @($channels.Keys)[$n]){throw "missed $i"}
        if($i -ge 6){$samples+=$benchClock.Elapsed.TotalMilliseconds}
        $clicks++
        [Windows.Forms.Application]::DoEvents()
    }
    $sorted=@($samples|Sort-Object)
    "COST clicks=$clicks down=$immediate overlays=$overlays median=$([math]::Round($sorted[30],2))ms p95=$([math]::Round($sorted[56],2))ms" |Write-Host
    if($clicks){
       if($immediate -ne $clicks -or $overlays -gt 0){throw 'selection delayed by drag layer'}
       $providerList.SelectedIndex=1
       $key.Text='test-typed';$chat.Text='test-model';$limitBox.Value=123
       $providerList.SelectedIndex=0;$providerList.SelectedIndex=1
       if($key.Text -ne 'test-typed' -or $chat.Text -ne 'test-model' -or $limitBox.Value -ne 123){throw 'provider edit lost'}
       $providerList.SelectedIndex=0
       $list=$providerList
       $list.TopIndex=0
       $gesture=@{from=-1;to=-1}
       $priorMove=$list.MoveRow
       $list.MoveRow=[Action[int,int]]{param($a,$b) $gesture.from=$a;$gesture.to=$b}
       $h=$list.ItemHeight
       [BenchInput]::Send($list.Handle,513,40,($h+10))
       [BenchInput]::Send($list.Handle,512,41,($h+12))
       if(@($sidebar.Controls|Where-Object {$_ -is [BridgeDrag]}).Count){throw 'jitter triggered drag'}
       [BenchInput]::Send($list.Handle,512,41,(3*$h+12))
       $drag=@($sidebar.Controls|Where-Object {$_ -is [BridgeDrag]})[0]
       if(!$drag){throw 'no drag'}
       [BenchInput]::Send($drag.Handle,514,41,(3*$h+12))
       if($gesture.from -ne 1 -or $gesture.to -ne 3){throw 'incorrect drag'}
       $list.MoveRow=$priorMove
       'PASS provider switching, unsaved edits and drag' |Write-Host
    }
    $budget.Text='23.75'
    foreach($n in 0..($providerList.Items.Count-1)){
        $providerList.SelectedIndex=$n
        $expected=$state.provider -eq 'gemini'
        if($budget.Visible -ne $expected -or $budget.Parent.Visible -ne $expected -or $fieldLabels['Gemini 月预算（美元，可选）'].Visible -ne $expected){throw "budget visibility $n"}
        if($budget.Text -ne '23.75' -or !$proxy.Visible){throw 'lost budget or proxy'}
        if(!$expected -and $proxy.Parent.Right -ne $budget.Parent.Right){throw 'partial proxy frame'}
        $showUsage.Checked=!$showUsage.Checked
        Audit-View $win $id
    }
    $detectProgress.Begin()
    Audit-View $win 'model detection'
    $detectProgress.Visible=$false
    Show-ServiceQuota
 }
 if($id -eq '主页设置'){
    foreach($i in 1..10){$animate.Checked=!$animate.Checked;$win.Refresh()}
 }
 if($id -eq '额度与用量'){
    foreach($box in @($table.Controls|Where-Object {$_ -is [BridgeChip]})){
        $box.Checked=!$box.Checked
        $box.Checked=!$box.Checked
    }
    $table.AutoScrollPosition=[Drawing.Point]::new(0,300)
    Audit-View $win "$id scroll"
    $table.AutoScrollPosition=[Drawing.Point]::Empty
 }
 if($id -eq '自定义排序'){
    foreach($n in 0..($scopeBox.Items.Count-1)){
        $scopeBox.SelectedIndex=$n
        Audit-View $win "$id group"
    }
 }
 if($id){
    foreach($factor in 1.25,1.2){
        $win.Scale([Drawing.SizeF]::new($factor,$factor))
        Audit-View $win "scaled $id"
    }
 }
 "PASS dialog $id"
 $win.Close()
}

[void][IO.Directory]::CreateDirectory($results)
foreach($i in 1..7){
    $fixture=[Drawing.Bitmap]::new(160,90)
    $graphics=[Drawing.Graphics]::FromImage($fixture)
    $graphics.Clear([Drawing.Color]::FromArgb(20,($i*25),175))
    $graphics.Dispose()
    $fixture.Save((Join-Path $results "sample-$i.png"),[Drawing.Imaging.ImageFormat]::Png)
    $fixture.Dispose()
}
$form.ShowInTaskbar=$false
$form.Opacity=0
$form.Show()
# Validate actual shortcut shape / monitor clamping and that hiding its main
# form leaves the independent shortcut visible. No API/worker is started.
$ball=[BridgeFloatBall]::new((Join-Path $PSScriptRoot 'panel/panel-icon.png'))
try {
    $area=[Drawing.Rectangle]::new(-1920,0,1920,1040)
    $bounded=[BridgeFloatBall]::ClampToScreen([Drawing.Point]::new(-5,1200),$area,[Drawing.Size]::new(50,50))
    if($bounded.X -ne -50 -or $bounded.Y -ne 990){throw 'Floating ball monitor clamp'}
        $image=$ball.RenderBall()
    try {
        if($image.GetPixel(0,0).A -ne 0 -or $image.GetPixel([int]($image.Width/2),[int]($image.Height/2)).A -ne 255){throw 'Floating ball alpha edges'}
        $partial=0;for($y=0;$y -lt $image.Height;$y++){for($x=0;$x -lt $image.Width;$x++){ $a=$image.GetPixel($x,$y).A;if($a -gt 0 -and $a -lt 255){$partial++} }}
        if($partial -lt 10){throw 'Floating ball lacks antialias pixels'}
    } finally {$image.Dispose()}
    $ball.Show(); $form.Hide()
    if(!$ball.Visible -or $ball.ShowInTaskbar -or !$ball.TopMost){throw 'Floating ball window flags'}
    $form.Show()
} finally {$ball.Dispose()}
if(!$brandVersion.Visible -or $brandVersion.Text -ne "v$bridgeVersion" -or $brandVersion.Top -lt $brand.Bottom -or $brandVersion.Bottom -gt $overview.Top){throw 'Missing or clipped desktop version'}
$usageLabel.Visible=$false
foreach($row in $usageRows){
    $row.Label.Visible=$row.Track.Visible=$row.Percent.Visible=$true
    $row.Label.Text='5 小时'
    $row.Percent.Text='100%'
}
$details.Text='连接状态'
$status.Text='运行中'
# Validate known task references only (mask is explicitly not an original).
$taskId='PSB-1700000000123-ab'
$fixtureEntry=Join-Path $results ($taskId+'.png')
[IO.File]::Copy((Join-Path $results 'sample-1.png'),$fixtureEntry)
$fixtureTask=Join-Path $root $taskId
[void][IO.Directory]::CreateDirectory($fixtureTask)
[IO.File]::WriteAllText((Join-Path $fixtureTask 'task.json'),(@{id=$taskId;kind='edit';attachments=@()}|ConvertTo-Json))
[IO.File]::Copy((Join-Path $results 'sample-2.png'),(Join-Path $fixtureTask 'selection.png'))
$fixture=Get-Item -LiteralPath $fixtureEntry
if(Get-AlbumCompareReference $fixture){throw 'Selection mask misidentified as reference'}
[IO.File]::Copy((Join-Path $results 'sample-3.png'),(Join-Path $fixtureTask 'reference.png'))
$comparison=Get-AlbumCompareReference $fixture
if(!$comparison -or (Split-Path -Leaf $comparison.path) -ne 'reference.png'){throw 'Task reference lookup failed'}
$preview=[BridgeCompareView]::new($fixtureEntry,$comparison.path,$comparison.label)
try {
    $preview.ZoomBy(2)
    if($preview.Zoom -ne 2){throw 'Compare zoom failed'}
    $preview.ZoomBy(100)
    if($preview.Zoom -ne 12){throw 'Compare zoom upper bound failed'}
    $preview.ResetView()
    if($preview.Zoom -ne 1){throw 'Compare zoom reset failed'}
} finally {$preview.Dispose()}
Show-AlbumCompare $fixture
[IO.File]::Delete($fixtureEntry)
Show-HomeSettings
Show-OrderSettings $form
Show-ApiSettings $form

Show-BridgeHelp
Show-BridgeGuide
[BridgeMotion]::Enabled=$false
Show-BridgePage $false -Exchange
$jobBoard.PerformClick()
function Get-Recipe($entry){return [pscustomobject]@{prompt='sample';provider='codex';images=@()}}
$sampleEntry=[pscustomobject]@{BaseName="PSB-1700000000000-ab";FullName=(Join-Path $PSScriptRoot "bridge.ico")}
if((Get-AlbumDisplayTitle $sampleEntry) -cne "PSB_自定义_尺寸未知_Codex_1700000000000-ab"){throw "Incorrect desktop task name"}
Show-RepeatDialog @{}
$homeConfig.folder=$Directory
$folderShortcut.Visible=$true
$changeDirectory.Visible=$true
$startButton.Enabled=$startButton.Visible=$true
$directoryLabel.Left=$startButton.Right+14
$usageState.rows=@(1..7|ForEach-Object{[PSCustomObject]@{name="API $_";quota="test";current=1;total=2}})
foreach($size in @($form.MinimumSize,[Drawing.Size]::new(1120,716),[Drawing.Size]::new(1460,910))){
 $form.Size=$size
 if($env:PSBRIDGE_TEST_NATIVE -and $size.Width -eq 1120){$form.ClientSize=[Drawing.Size]::new((1114*[BridgeGlass]::Density),(678*[BridgeGlass]::Density))}
 foreach($view in 0..2){
   if($view -eq 0){Show-BridgePage $false;Update-HomeLayout}
   if($view -eq 1){Show-BridgePage $true}
   if($view -eq 2){Show-BridgePage $false -Exchange}
   Set-DesktopOrder
   Audit-View $form "main $($size.Width)-$view"
   if($size.Width -eq 1120){
       Save-Probe $form "page$view"
       if($view -eq 0){
           $sample=$meterTiles[0]
           $sample.Bind("Gemini App","平台额度未提供","本月 1 次  ·  累计 2 次","未提供 token 统计")
           Save-Probe $sample "meter-$([BridgeGlass]::Density)"
           $sample.Bind("Gemini API","本月估算  USD 1.5939","本月 12345 次  ·  累计 123456 次","12,345,678 tokens · 12345 次记录")
           Save-Probe $sample "long-$([BridgeGlass]::Density)"
           Show-MeterTiles
       }
   }

 }
}

if($grid.Controls.Count -ne 7 -or !$picture.Image){throw "Preview grid missing $dirHelp"}
if(@($workspace.Controls|Where-Object Text -eq '磨砂玻璃').Count){throw 'Extra glass switch'}
[BridgeMotion]::Enabled=$true
Show-BridgePage $false
foreach($skin in 'mac-light','mac-dark','atlas','native'){
    if([BridgeGlass]::ThemeId -ne $skin){Switch-BridgeTheme $skin}
    foreach($view in 1,2,0,2,1,0,1,2,0){
        Show-BridgePage ($view -eq 1) -Exchange:($view -eq 2)
        [Windows.Forms.Application]::DoEvents()
        $pages=@($workspace,$gallery,$exchangePage)
        if(@($pages|Where-Object Visible).Count -ne 1 -or !$pages[$view].Visible -or $pages[$view].Left -ne $workspace.Left -or [Math]::Abs($workspace.Left-$navigation.Right-1) -gt 1){throw 'Stale page'}
        if($resultSelect.Parent.BackColor.ToArgb() -ne [BridgeGlass]::Paper.ToArgb()){throw 'Stale combo'}
    }
    if([BridgeGlass]::ThemeId -ne $skin){throw 'Theme switch failed'}
    Save-Probe $form ("skin-"+$skin)
}
Finish-BridgeMotion
# Paint into a reused, dirty surface without WM_ERASEBKGND. Even a shorter
# reading must completely replace the last one, including the pager.
function Get-MeterPaint($part,$seed) {
    $image=[Drawing.Bitmap]::new($part.Width,$part.Height)
    $target=[Drawing.Graphics]::FromImage($image)
    $argsPaint=[Windows.Forms.PaintEventArgs]::new($target,$part.ClientRectangle)
    $stream=[IO.MemoryStream]::new()
    try {
        $target.Clear($seed)
        $paint=$part.GetType().GetMethod('OnPaint',[Reflection.BindingFlags]'Instance,NonPublic')
        [void]$paint.Invoke($part,[object[]]@($argsPaint))
        $target.Flush()
        $image.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
        [Convert]::ToBase64String($stream.ToArray())
    } finally {$stream.Dispose();$argsPaint.Dispose();$target.Dispose();$image.Dispose()}
}
function Test-MeterPages {
    $data=@(1..7|ForEach-Object{[pscustomobject]@{name="供应商 $_";quota='平台额度未提供';pinned=$true;current=0;total=0;reported=0;tokens=0}})
    $data[0].name='GPT · Codex'
    $data[0].quota='5 小时剩余 61% · 7 天剩余 62%'
    $data[0].reported=2;$data[0].tokens=54326;$data[0].current=1;$data[0].total=2
    $data[3].name='墨墨代理'
    $data[6].name='短'
    $steps=0
    foreach($skin in 'mac-light','mac-dark','atlas','native'){
        if([BridgeGlass]::ThemeId -ne $skin){Switch-BridgeTheme $skin}
        foreach($size in @([Drawing.Size]::new(1120,716),$form.MinimumSize)){
            $form.Size=$size
            Update-ServiceUsage $data
            Update-HomeLayout
            $cap=if($workspace.Width -lt 900*($cards.Height/182.0)){2}else{3}
            $last=[int][math]::Ceiling(7/$cap)-1
            foreach($cycle in 1..4){
                foreach($n in @(1..$last)+@(($last-1)..0)){
                    if($usageState.page -lt $n){$meterForward.PerformClick()}else{$meterBack.PerformClick()}
                    $steps++
                    [Windows.Forms.Application]::DoEvents()
                    if($usageState.page -ne $n -or $meterPage.Text -ne "用量  $($n+1) / $($last+1)"){throw 'Wrong meter counter'}
                    $expected=[Math]::Min($cap,7-$n*$cap)
                    if(@($meterTiles|Where-Object Visible).Count -ne $expected){throw 'Stale meter on last page'}
                    for($i=0;$i -lt $expected;$i++){
                        $part=$meterTiles[$i]
                        if($part.AccessibleName.Split([char]13)[0] -ne $data[$n*$cap+$i].name){throw 'Stale service'}
                    }
                    if($cycle -eq 1){
                        foreach($part in @($meterBack,$meterPage,$meterForward,$meterTiles[0])){
                            if((Get-MeterPaint $part Magenta) -cne (Get-MeterPaint $part Green)){throw 'Previous frame leaked into meter'}
                        }
                    }
                }
                $data[0].current=$cycle
                Update-ServiceUsage $data
                if(!$meterTiles[0].AccessibleName.Contains("本月 $cycle 次")){throw 'Stale usage after refresh'}
            }
        }
    }
    "PASS $steps meter page turns, 16 data updates, dirty-buffer pixel checks and partial last pages"
}
Test-MeterPages
function Test-RefreshAction {
    function Request-CodexUsageRefresh { $script:refreshCount++ }
    $script:refreshCount=0
    $queue=Join-Path $root 'quota-refresh.request'
    $navSaved=$layoutOrders['navigation']
    $layoutOrders['navigation']=@(9,8,5,7,6,0,2,1,4,3)
    if((@(Get-LayoutOrder 'navigation') -join ',') -ne '9,8,7,6,0,2,1,4,3'){throw 'Old sidebar order changed'}
    $layoutOrders['navigation']=$navSaved
    if($refreshMeters.Parent -ne $workspace -or $refreshMeters.Width -ne $refreshMeters.Height -or $refreshMeters.Region.IsVisible(0,0)){throw 'Refresh shape'}
    foreach($skin in 'native','atlas'){
        if([BridgeGlass]::ThemeId -ne $skin){Switch-BridgeTheme $skin}
        $refreshMeters.PerformClick()
        $refreshMeters.PerformClick()
        if(!$refreshMeters.Busy -or !(Test-Path -LiteralPath $queue)){throw 'Missing refresh'}
        Save-Probe $refreshMeters "busy-$skin"
        $script:quotaRequested=[DateTimeOffset]::UtcNow.AddSeconds(-3)
        Update-QuotaButton @{updatedAt=[DateTimeOffset]::UtcNow}
        if(!$refreshMeters.Busy){throw 'Premature completion'}
        [IO.File]::Delete($queue)
        Update-QuotaButton @{updatedAt=[DateTimeOffset]::UtcNow.AddMinutes(-5)}
        if(!$refreshMeters.Busy){throw 'Old heartbeat'}
        Update-QuotaButton @{updatedAt=[DateTimeOffset]::UtcNow}
        if($refreshMeters.Busy){throw 'Stuck after refresh'}
        Save-Probe $refreshMeters "ready-$skin"
    }
    if($script:refreshCount -ne 2){throw 'Duplicate refresh'}
    'PASS round refresh, pending/ack, debounce, old sidebar order'
}
Test-RefreshAction
'PASS 18 page transitions, populated gallery and both themes'
[BridgeMotion]::Enabled=$false
$form.Size=$form.MinimumSize
Show-BridgePage $false
$oldOrder=$layoutOrders['sections']
$cases=0
foreach($a in 0..3){foreach($b in 0..3){foreach($c in 0..3){
 $order=@($a,$b,$c,($a -bxor $b -bxor $c))
 if(($order|Select-Object -Unique).Count -ne 4){continue}
 $layoutOrders['sections']=$order
 Update-HomeLayout
 Audit-View $form 'section order'
 if($logFrame.Height -lt 50){throw "log height $($logFrame.Height)"}
 $cases++
}}}
"PASS $cases section orders"
$layoutOrders['sections']=$oldOrder
foreach($options in @('bridge,codex,gemini,path,log,latest,meters','meters,latest,log,gemini,codex,bridge','latest,path,gemini','meters,log','codex,bridge,log,path,latest','bridge,latest','log','latest,log','gemini,meters,path')){
 $homeConfig.items=@($options.Split(','))
 Set-HomeModules
 Audit-View $form "config"
}
$homeConfig.items=@($modules.Keys)
Set-HomeModules
foreach($factor in 1.25,1.2){
    $form.Scale([Drawing.SizeF]::new($factor,$factor))
    foreach($n in 0..2){
        Show-BridgePage ($n -eq 1) -Exchange:($n -eq 2)
        Set-DesktopOrder
        Audit-View $form "scaled main $n"
    }
}
"Dialogs checked: "+($script:dialogsSeen -join ' / ')
if($script:dialogsSeen.Count -lt 10){throw 'Missing dialog'}
"BOUNDARY ISSUE COUNT $($script:errorsFound.Count)"
$script:errorsFound | Select-Object -First 52

$form.Dispose()
if($script:errorsFound.Count -gt 0){throw 'Overlapping controls or clipped edges'}
'PASS desktop layouts and dialogs'
