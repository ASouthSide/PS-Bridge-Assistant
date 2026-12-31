$homeFile = Join-Path $env:LOCALAPPDATA 'PS-GPT-Bridge\home.json'
$homeButton = Add-Button '主页设置' 10 596 180 $navigation
Set-NavigationItem $homeButton 0xE9D2
$homeButton.Anchor = 'Bottom, Left'
$modules = [ordered]@{meters='额度与累计用量'; bridge='桥接状态'; codex='Codex 剩余用量'; gemini='Gemini API'; path='交接目录'; log='运行日志'; latest='最新成图'}
$cardMap = @{bridge=$bridgeCard;codex=$usageCard;gemini=$geminiCard}
$homeConfig = @{items=@($modules.Keys);motion=$true;folder=''}
$folderShortcut = Add-Button '' 704 270 198
$folderShortcut.IconName = 'folder'
$folderShortcut.Anchor = 'Top,Right'
$folderShortcut.AutoEllipsis = $true
$folderShortcut.UseMnemonic = $false
$folderShortcut.ForeColor = $theme.Accent
$folderShortcut.Add_Click({
    if ([IO.Directory]::Exists($homeConfig.folder)) {
        Start-Process -FilePath explorer.exe -ArgumentList ('"' + $homeConfig.folder + '"')
    } else {
        [void][Windows.Forms.MessageBox]::Show($form,'文件夹已移动或暂时不可访问，请在主页设置中重新选择。','打开文件夹')
    }
})
try {
    $storedHome = Get-Content -LiteralPath $homeFile -Raw -Encoding UTF8 | ConvertFrom-Json
    $chosen = @($storedHome.items | Where-Object { $_ -in $modules.Keys } | Select-Object -Unique)
    if ($chosen.Count) {
        if (!$storedHome.layoutVersion -and 'meters' -notin $chosen) { $chosen = @('meters') + $chosen }
        $homeConfig.items = $chosen
    }
    $homeConfig.motion = $storedHome.motion -ne $false
    if ($storedHome.folder -and [IO.Path]::IsPathRooted($storedHome.folder)) {
        $homeConfig.folder = [IO.Path]::GetFullPath($storedHome.folder)
    }
} catch {}

$latestTitle = Add-Label '最新成图  ›' 24 324 148 28
$latestTitle.IconName = 'photo'
$latestTitle.Font = $headingFont
$latestTitle.Cursor = [Windows.Forms.Cursors]::Hand
$latestTitle.Add_MouseEnter({ $latestTitle.ForeColor = $theme.Accent })
$latestTitle.Add_MouseLeave({ $latestTitle.ForeColor = $theme.Text })
$tooltip.SetToolTip($latestTitle,'查看最新成图')
$latestPicture = New-Object Windows.Forms.PictureBox
$latestPicture.SizeMode = 'Zoom'
$latestPicture.BackColor = $theme.Surface
$latestPicture.Cursor = [Windows.Forms.Cursors]::Hand
$workspace.Controls.Add($latestPicture)
$latestEmpty = Add-Label '' 0 0 100 30 $latestPicture
$latestEmpty.Dock = 'Fill'
$latestEmpty.TextAlign = 'MiddleCenter'
$latestEmpty.ForeColor = $theme.Muted
$latestEmpty.AccessibleName = '暂无成图，打开成图预览'
[BridgeGlass]::EmptyGallery($latestEmpty)
foreach ($item in $latestTitle,$latestPicture,$latestEmpty) {
    $item.Add_Click({ Show-BridgePage $true; if ($resultSelect.Items.Count) { $resultSelect.SelectedIndex = 0 } })
}
# Leave room for the round refresh action only on rows reaching the bottom edge.
function Get-OverviewRight([int]$bottom) {
    $right=$workspace.ClientSize.Width-$cards.Left
    $clearance=[int]($cards.Left/3)
    if($refreshMeters -and $bottom -gt $refreshMeters.Top-$clearance){
        return [Math]::Min($right,$refreshMeters.Left-$clearance)
    }
    return $right
}
function Set-OverviewPathBounds {
    $right=Get-OverviewRight $directoryLabel.Bottom
    $folderShortcut.Left=$right-$folderShortcut.Width
    $directoryLabel.Width=$right-$directoryLabel.Left-[int][bool]$homeConfig.folder*($folderShortcut.Width+12)
}
function Update-HomeLayout {
    $items = $homeConfig.items
    $logOn = 'log' -in $items
    $photoOn = 'latest' -in $items
    $directoryLabel.Visible = 'path' -in $items
    $hasCards = [bool]($items -match '^(bridge|codex|gemini)$')
    $hasPath = 'path' -in $items -or $startButton.Enabled -or $homeConfig.folder
    # Use the controls' scaled bounds instead of reserving a fixed number of pixels.
    $scale = $cards.Height/182.0
    $hasMeters = 'meters' -in $items -and $usageState.rows.Count -gt 0
    $compact = $hasMeters -and $hasCards -and ($logOn -or $photoOn) -and $workspace.ClientSize.Height -lt 590*$scale
    $gap = [int]($(if($compact){7}else{14})*$scale)
    $top=$title.Bottom+$gap
    if($hasMeters){
        # Preserve all four lines of each card and leave usable space below the log header.
        $meterHeight=[int]($(if($compact){94}else{116})*$scale)
        foreach($meter in $meterTiles){$meter.SetLayout($compact,$meterHeight)}
    }
    $usageState.height=if($hasMeters){$meterTiles[0].Height+$gap}else{0}
    $cardHeight=if($hasCards){$cards.Height+$gap}else{0}
    $pathHeight=if($hasPath){[Math]::Max($directoryLabel.Height,$startButton.Height)+$gap}else{0}
    $height=[Math]::Max(($logHeader.Height+20),($workspace.ClientSize.Height-$top-$usageState.height-$cardHeight-$pathHeight-$gap))
    $contentTop = $top
    foreach ($part in (Get-LayoutOrder 'sections')) {
        if ($part -eq 3 -and $usageState.height) {
            foreach ($meter in $meterTiles) { $meter.Top = $top }
            $top += $usageState.height
        }
        if ($part -eq 0 -and $hasCards) { $cards.Top = $top; $top += $cardHeight }
        if ($part -eq 1 -and $hasPath) {
            $directoryLabel.Top = $startButton.Top = $folderShortcut.Top = $top
            $top += $pathHeight
        }
        if ($part -eq 2 -and ($logOn -or $photoOn)) { $contentTop = $top; $top += $height+$gap }
    }
    $cards.Width=(Get-OverviewRight $cards.Bottom)-$cards.Left
    Show-MeterTiles
    $top = $contentTop
    $folderShortcut.Visible = [bool]$homeConfig.folder
    if ($homeConfig.folder) {
        $folderShortcut.Text = '打开  ' + (Split-Path -Leaf $homeConfig.folder)
        $tooltip.SetToolTip($folderShortcut,$homeConfig.folder)
    }
    Set-OverviewPathBounds
    $width = (Get-OverviewRight ($top+$height))-$cards.Left
    $photoWidth = if ($logOn -and $photoOn) { [int]($width * .32) } elseif ($photoOn) { $width } else { 0 }
    $logWidth = if ($photoOn -and $logOn) { $width - $photoWidth - 16 } else { $width }
    $left = $photoLeft = $cards.Left
    if ($photoOn -and $logOn) {
        if ([array]::IndexOf($items,'log') -lt [array]::IndexOf($items,'latest')) { $photoLeft += $logWidth + 16 }
        else { $left += $photoWidth + 16 }
    }
    $logArea.Visible=$logOn
    $latestTitle.Visible=$latestPicture.Visible=$photoOn
    if($logOn){
        $logArea.SetBounds($left,$top,$logWidth,$height)
        $minTools=$followLog.Width+$copyLogBtn.Width+16
        $logFilterPanel.Visible=($logWidth - $minTools - $logTitle.Width) -ge ($logFilterPanel.Width)
    }
    if($photoOn){
        $latestTitle.Left=$photoLeft
        $latestTitle.Top=$top
        $latestPicture.SetBounds($photoLeft,($top+$logHeader.Height),$photoWidth,($height-$logHeader.Height))
    }
}
function Set-HomeModules {
    $cards.SuspendLayout()
    $cards.Controls.Clear()
    $cards.ColumnStyles.Clear()
    $order = @($homeConfig.items | Where-Object { $cardMap.ContainsKey($_) })
    $cards.Visible = $order.Count -gt 0
    $cards.ColumnCount = [Math]::Max(1,$order.Count)
    for ($i=0; $i -lt $order.Count; $i++) {
        $slot = $order[$i]
        $weight = @{bridge=39;codex=32;gemini=29}[$slot]
        [void]$cards.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new('Percent',$weight))
        $cardMap[$slot].Margin = [Windows.Forms.Padding]::new([int]($i -gt 0)*6,0,[int]($i -lt ($order.Count-1))*6,0)
        $cards.Controls.Add($cardMap[$slot],$i,0)
    }
    $cards.ResumeLayout($true)
    Update-HomeLayout
}
$workspace.Add_Resize({ if($workspace.Width -gt 300 -and $workspace.Height -gt 240){Update-HomeLayout} })
$form.Add_Shown({Update-HomeLayout})
$startButton.Add_EnabledChanged({ Update-HomeLayout })

[BridgeMotion]::Enabled=[bool]$homeConfig.motion
$motionTimer = New-Object Windows.Forms.Timer
$motionTimer.Interval = 16
$motion = @{clock=[Diagnostics.Stopwatch]::new(); target=$overview}
function Finish-BridgeMotion {
    $motionTimer.Stop()
    if($motion.page -and $motion.page.Visible){$motion.page.Refresh()}
    $motion.target.Controls.Add($selectionBar)
    $selectionBar.SetBounds(1,[int](($motion.target.Height-20)/2),3,20)
}
$motionTimer.Add_Tick({
    $ms=$motion.clock.Elapsed.TotalMilliseconds
    if($ms -ge 530 -or ![BridgeMotion]::Active){Finish-BridgeMotion;return}
    $end=$motion.target.Top+[int](($motion.target.Height-20)/2)
    $lead=[BridgeMotion]::Lead($ms,250)
    $trail=[BridgeMotion]::Spring(($ms-80),450)
    $up=$end -lt $motion.startTop
    $top=$motion.startTop+($end-$motion.startTop)*$(if($up){$lead}else{$trail})
    $bottom=$motion.startBottom+($end+20-$motion.startBottom)*$(if($up){$trail}else{$lead})
    $selectionBar.SetBounds($motion.target.Left+1,[int]$top,3,[Math]::Max(4,[int]($bottom-$top)))
})
function Show-BridgePage([bool]$showGallery,[switch]$Exchange) {
    $target = if ($Exchange) { $openButton } elseif ($showGallery) { $resultsButton } else { $overview }
    if ($showGallery) { Update-ResultList }
    if ($target -eq $motion.target) { return }
    $motionTimer.Stop()
    $motion.startTop = $selectionBar.Top
    if($selectionBar.Parent -ne $navigation){$motion.startTop+=$motion.target.Top}
    $motion.startBottom=$motion.startTop+$selectionBar.Height
    # Prepare the incoming children off screen. Keep native control positions fixed
    # and animate only the selection indicator, including on interrupted transitions.
    if ($Exchange) { Update-ResultList; Update-Exchange -Force }
    $motion.page = if ($Exchange) { $exchangePage } elseif ($showGallery) { $gallery } else { $workspace }
    Set-ActivePage $motion.target $false
    $motion.target = $target
    Set-ActivePage $target $true
    $form.SuspendLayout()
    try {
        foreach ($page in $workspace,$gallery,$exchangePage) {
            if ($page -ne $motion.page) { $page.Hide() }
        }
        $motion.page.Reveal()
    } finally { $form.ResumeLayout($true) }
    $navLeaf.Attach($target,$(if($Exchange){2}elseif($showGallery){1}else{0}))
    if ([BridgeMotion]::Active) {
        $navigation.Controls.Add($selectionBar)
        $selectionBar.BringToFront()
        $selectionBar.Left = $target.Left + 1
        $selectionBar.Top = $motion.startTop
        $motion.clock.Restart()
        $motionTimer.Start()
    } else { Finish-BridgeMotion }
}

function Show-HomeSettings {
    $win = New-BridgeDialog '主页设置' 506 552
    $heading = Add-Label '主页组件' 22 16 128 34 $win
    $heading.Font = $displayFont
    # Keep drag ordering and advanced layout groups reachable without the
    # dedicated sort entry button; the title's context menu is optional.
    $homeHelp = Add-Label '？' 156 19 28 28 $win
    $homeHelp.IconName = 'help'
    $homeHelp.ForeColor = $theme.Muted
    $homeHelp.AccessibleName = '主页组件说明'
    $homeHelp.Cursor = [Windows.Forms.Cursors]::Help
    $tooltip.SetToolTip($homeHelp,'区内可直接拖动或用上下按钮排序；右键主页组件标题可调整跨区布局。额度卡片按 API 设置中勾选的服务显示。')
    $homeOrderMenu = New-Object Windows.Forms.ContextMenuStrip
    [BridgeGlass]::Menu($homeOrderMenu)
    $layoutItem = $homeOrderMenu.Items.Add('调整布局')
    $layoutItem.Add_Click({
        $pending = @(foreach ($label in $choices.CheckedItems) { $modules.Keys | Where-Object { $modules[$_] -eq $label } })
        Show-OrderSettings $win
        Fill-Choices $pending
    })
    $heading.ContextMenuStrip = $homeOrderMenu
    $win.Add_Disposed({$homeOrderMenu.Dispose()})
    # Keep actionable feedback visible; explanatory text lives in the tooltip.
    $help = Add-Label '' 24 58 458 46 $win
    $help.ForeColor = $theme.Muted
    $choices = New-Object BridgeChecklist
    $choices.SetBounds(24,108,316,164)
    $choices.Font = $headingFont
    $choices.BorderStyle = 'None'
    $choices.CheckOnClick = $true
    $win.Controls.Add($choices)
    $up = Add-Button '上移' 356 118 126 $win
    $down = Add-Button '下移' 356 162 126 $win
    $reset = Add-Button '恢复默认' 356 220 126 $win
    $motionRow = New-Object Windows.Forms.Panel
    $motionRow.SetBounds(24,278,224,36)
    $motionRow.BackColor = $theme.Surface
    $win.Controls.Add($motionRow)
    [BridgeGlass]::Round($motionRow,10,$true)
    $animate = New-Object BridgeToggle
    $animate.Text = '启用交互动画'
    $animate.Checked = $homeConfig.motion
    $animate.ForeColor = $theme.Text
    $animate.SetBounds(8,2,208,32)
    $motionRow.Controls.Add($animate)
    $appearance=Add-Button '背景与效果' 356 278 126 $win
    $appearance.Add_Click({ [BridgeAppearance]::Edit($win); Update-DesignView })
    $choose = Add-Button '＋ 添加文件夹快捷入口' 24 322 224 $win
    $remove = Add-Button '移除入口' 356 322 126 $win
    $folderHint = Add-Label $homeConfig.folder 24 366 458 30 $win
    $folderHint.AutoEllipsis = $true
    $folderHint.ForeColor = $theme.Muted
    $choose.Add_Click({
        $picker = New-Object Windows.Forms.FolderBrowserDialog
        $picker.Description = '选择要固定在主页的文件夹'
        $picker.ShowNewFolderButton = $false
        try {
            if ($picker.ShowDialog($win) -eq 'OK') { $folderHint.Text = $picker.SelectedPath }
        } finally { $picker.Dispose() }
    })
    $remove.Add_Click({ $folderHint.Text = '' })
    $groups = @(@('bridge','codex','gemini'),@('path'),@('log','latest'),@('meters'))
    $choiceGroups = @{}
    function Fill-Choices($selected) {
        $choices.Items.Clear()
        foreach ($partId in (Get-LayoutOrder 'sections')) {
            $group = $groups[$partId]
            foreach ($key in $group) { $choiceGroups[$modules[$key]] = $partId }
            $ordered = @($selected | Where-Object { $_ -in $group }) + @($group | Where-Object { $_ -notin $selected })
            foreach ($key in $ordered) { [void]$choices.Items.Add($modules[$key],$key -in $selected) }
        }
    }
    Fill-Choices $homeConfig.items
    function Move-Choice($step) {
        $n = $choices.SelectedIndex
        $dest = $n + $step
        if ($n -lt 0 -or $dest -lt 0 -or $dest -ge $choices.Items.Count ) { return }
        if ($choiceGroups[$choices.Items[$n]] -ne $choiceGroups[$choices.Items[$dest]]) {
            $help.Text = '跨区域移动请右键主页组件标题，在调整布局中选择「主页区域」。'
            return
        }
        $label = $choices.Items[$n]
        $active = $choices.GetItemChecked($n)
        $choices.Items.RemoveAt($n)
        $choices.Items.Insert($dest,$label)
        $choices.SetItemChecked($dest,$active)
        $choices.SelectedIndex = $dest
    }
    $choices.MoveRow=[Action[int,int]]{param($from,$to) Move-Choice ($to-$from)}
    $up.Add_Click({ Move-Choice -1 })
    $down.Add_Click({ Move-Choice 1 })
    $reset.Add_Click({ Fill-Choices @($modules.Keys); $animate.Checked = $true; $folderHint.Text = '' })
    $cacheSettings = Join-Path $root 'image-cache-settings.json'
    $cacheSaved = 0
    try {
        $raw = Get-Content -LiteralPath $cacheSettings -Encoding UTF8 -Raw -ErrorAction Stop | ConvertFrom-Json
        if ($raw.limitMb -is [ValueType] -and $raw.limitMb -ge 0 -and $raw.limitMb -le 1000000) { $cacheSaved = [int]$raw.limitMb }
    } catch {}
    [void](Add-Label '成图缓存上限（MB）' 24 414 220 26 $win)
    $cacheLimit = New-Object Windows.Forms.NumericUpDown
    $cacheLimit.SetBounds(356,412,126,30)
    $cacheLimit.Maximum = 1000000
    $cacheLimit.Value = $cacheSaved
    $win.Controls.Add($cacheLimit)
    $cacheHint = Add-Label '0 为关闭。超限时先清理最早的成图缓存。' 24 452 458 28 $win
    $cacheHint.ForeColor = $theme.Muted
    $exportConfig=Add-Button '导出配置' 24 494 98 $win
    $importConfig=Add-Button '导入配置' 132 494 98 $win
    $exportConfig.Add_Click({Show-SettingsTransfer $win $false})
    $importConfig.Add_Click({Show-SettingsTransfer $win $true})
    $apply = Add-Button '保存设置' 356 494 126 $win -Primary
    $cancel = Add-Button '取消' 246 494 100 $win
    $cancel.DialogResult = 'Cancel'
    $win.CancelButton = $cancel
    $apply.Add_Click({
        try {
            $ids = @(foreach ($label in $choices.CheckedItems) { $modules.Keys | Where-Object { $modules[$_] -eq $label } })
            if (!$ids.Count) { $help.Text = '请至少选择一个主页组件。'; return }
            $next = @{layoutVersion=2;items=$ids;motion=$animate.Checked;folder=$folderHint.Text}
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $homeFile))
            $tmp = $homeFile + '.' + [guid]::NewGuid().ToString('N')
            [IO.File]::WriteAllText($tmp,($next | ConvertTo-Json))
            if ([IO.File]::Exists($homeFile)) { [IO.File]::Replace($tmp,$homeFile,[NullString]::Value) }
            else { [IO.File]::Move($tmp,$homeFile) }
            if ($cacheLimit.Value -ne $cacheSaved) {
                $cacheTemp = $cacheSettings + '.' + [guid]::NewGuid().ToString('N') + '.tmp'
                try {
                    [IO.File]::WriteAllText($cacheTemp,(@{limitMb=[int]$cacheLimit.Value;review=([bool]$raw.review)} | ConvertTo-Json -Compress))
                    if ([IO.File]::Exists($cacheSettings)) { [IO.File]::Replace($cacheTemp,$cacheSettings,[NullString]::Value) }
                    else { [IO.File]::Move($cacheTemp,$cacheSettings) }
                } finally { if ([IO.File]::Exists($cacheTemp)) { [IO.File]::Delete($cacheTemp) } }
            }
            $homeConfig.items = $ids
            $homeConfig.motion = $animate.Checked
            [BridgeMotion]::Enabled=$animate.Checked
            $homeConfig.folder = $folderHint.Text
            Set-HomeModules
            Show-BridgePage $false
            $win.DialogResult = 'OK'
        } catch { $help.Text = '无法保存布局。' + $_.Exception.Message }
    })
    [BridgeGlass]::Surface($win,$false)
    [BridgeGlass]::Style($win)
    try { [void]$win.ShowDialog($form); $reloaded=$win.DialogResult -eq 'Retry' } finally { $win.Dispose() }
    if($reloaded){ Start-TrayAction 'Restart' }
}
$homeButton.Add_Click({
    Set-ActivePage $homeButton $true
    try { Show-HomeSettings } finally { Set-ActivePage $homeButton $false }
})
