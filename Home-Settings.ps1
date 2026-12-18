$homeFile = Join-Path $env:LOCALAPPDATA 'PS-GPT-Bridge\home.json'
$homeButton = Add-Button '主页设置' 8 574 171 $navigation
Set-NavigationItem $homeButton 0xE9D2
$homeButton.Anchor = 'Bottom, Left'
$modules = [ordered]@{meters='额度与累计用量'; bridge='桥接状态'; codex='Codex 剩余用量'; gemini='Gemini API'; path='交接目录'; log='运行日志'; latest='最新成图'}
$cardMap = @{bridge=$bridgeCard;codex=$usageCard;gemini=$geminiCard}
$homeConfig = @{items=@($modules.Keys);motion=$true;folder=''}
$folderShortcut = Add-Button '' 704 274 198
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

$latestTitle = Add-Label '最新成图  ›' 24 324 128 28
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
$latestEmpty = Add-Label '生成后在此预览' 0 0 100 30 $latestPicture
$latestEmpty.Dock = 'Fill'
$latestEmpty.TextAlign = 'MiddleCenter'
$latestEmpty.ForeColor = $theme.Muted
foreach ($item in $latestTitle,$latestPicture,$latestEmpty) {
    $item.Add_Click({ Show-BridgePage $true; if ($resultSelect.Items.Count) { $resultSelect.SelectedIndex = 0 } })
}
function Update-HomeLayout {
    $items = $homeConfig.items
    $logOn = 'log' -in $items
    $photoOn = 'latest' -in $items
    $directoryLabel.Visible = 'path' -in $items
    $hasCards = [bool]($items -match '^(bridge|codex|gemini)$')
    $hasPath = 'path' -in $items -or $startButton.Enabled -or $homeConfig.folder
    $usageState.height = if ('meters' -in $items -and $usageState.rows.Count) { 130 } else { 0 }
    $top = 74
    $height = [Math]::Max(20,$workspace.Height-137-$usageState.height-196*[int]$hasCards-52*[int]$hasPath)
    $contentTop = $top
    foreach ($part in (Get-LayoutOrder 'sections')) {
        if ($part -eq 3 -and $usageState.height) {
            foreach ($meter in $meterTiles) { $meter.Box.Top = $top }
            $top += $usageState.height
        }
        if ($part -eq 0 -and $hasCards) { $cards.Top = $top; $top += 196 }
        if ($part -eq 1 -and $hasPath) {
            $directoryLabel.Top = $startButton.Top = $folderShortcut.Top = $top
            $top += 52
        }
        if ($part -eq 2 -and ($logOn -or $photoOn)) { $contentTop = $top; $top += $height+53 }
    }
    Show-MeterTiles
    $top = $contentTop
    $folderShortcut.Visible = [bool]$homeConfig.folder
    if ($homeConfig.folder) {
        $folderShortcut.Text = '打开  ' + (Split-Path -Leaf $homeConfig.folder)
        $tooltip.SetToolTip($folderShortcut,$homeConfig.folder)
    }
    $directoryLabel.Width = $cards.Right - $directoryLabel.Left - [int][bool]$homeConfig.folder * 210
    $width = $cards.Width
    $photoWidth = if ($logOn -and $photoOn) { [int]($width * .32) } elseif ($photoOn) { $width } else { 0 }
    $logWidth = if ($photoOn -and $logOn) { $width - $photoWidth - 16 } else { $width }
    $left = $photoLeft = $cards.Left
    if ($photoOn -and $logOn) {
        if ([array]::IndexOf($items,'log') -lt [array]::IndexOf($items,'latest')) { $photoLeft += $logWidth + 16 }
        else { $left += $photoWidth + 16 }
    }
    $logTitle.Visible = $followLog.Visible = $logFrame.Visible = $logOn
    $latestTitle.Visible = $latestPicture.Visible = $photoOn
    $logTitle.Left = $left
    $logTitle.Top = $followLog.Top = $top
    $followLog.Left = $left + $logWidth - $followLog.Width
    $logFrame.SetBounds($left,($top+39),$logWidth,$height)
    $latestTitle.Left = $photoLeft
    $latestTitle.Top = $top
    $latestPicture.SetBounds($photoLeft,($top+39),$photoWidth,$height)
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
$workspace.Add_Resize({ Update-HomeLayout })
$startButton.Add_EnabledChanged({ Update-HomeLayout })

function Test-Motion {
    $homeConfig.motion -and [Windows.Forms.SystemInformation]::IsMenuAnimationEnabled -and ![Windows.Forms.SystemInformation]::HighContrast
}
$motionTimer = New-Object Windows.Forms.Timer
$motionTimer.Interval = 16
$motion = @{clock=[Diagnostics.Stopwatch]::new(); target=$overview}
$motionTimer.Add_Tick({
    $t = [Math]::Min(1.0,$motion.clock.Elapsed.TotalMilliseconds/240.0)
    $shift = [Math]::Pow((1-$t),4)
    $selectionBar.Top = $motion.target.Top + 11 + [int]($motion.delta*$shift)
    $motion.page.Left = $navigation.Right + 1 + [int](16*$shift)
    if ($t -ge 1) {
        $motionTimer.Stop()
        $motion.page.Left = $navigation.Right + 1
        $motion.target.Controls.Add($selectionBar)
        $selectionBar.Location = [Drawing.Point]::new(1,11)
    }
})
function Show-BridgePage([bool]$showGallery,[switch]$Exchange) {
    $target = if ($Exchange) { $openButton } elseif ($showGallery) { $resultsButton } else { $overview }
    if ($showGallery) { Update-ResultList }
    if ($target -eq $motion.target) { return }
    $motionTimer.Stop()
    $motion.delta = $motion.target.Top - $target.Top
    Set-ActivePage $motion.target $false
    $motion.target = $target
    Set-ActivePage $target $true
    $gallery.Visible = $showGallery
    $workspace.Visible = !$showGallery -and !$Exchange
    $exchangePage.Visible = [bool]$Exchange
    if ($Exchange) { Update-ResultList -Force; Update-Exchange -Force }
    $motion.page = if ($Exchange) { $exchangePage } elseif ($showGallery) { $gallery } else { $workspace }
    $workspace.Left = $exchangePage.Left = $gallery.Left = $navigation.Right + 1
    if (Test-Motion) {
        $navigation.Controls.Add($selectionBar)
        $selectionBar.BringToFront()
        $selectionBar.Left = $target.Left + 1
        $selectionBar.Top = $target.Top + 11 + $motion.delta
        $motion.clock.Restart()
        $motionTimer.Start()
    } else {
        $target.Controls.Add($selectionBar)
        $selectionBar.Location = [Drawing.Point]::new(1,11)
    }
}

function Show-HomeSettings {
    $win = New-BridgeDialog '主页设置' 506 552
    $heading = Add-Label '主页组件' 22 16 280 34 $win
    $customOrder = Add-Button '自定义排序' 356 16 126 $win
    $customOrder.Add_Click({
        $pending = @(foreach ($label in $choices.CheckedItems) { $modules.Keys | Where-Object { $modules[$_] -eq $label } })
        Show-OrderSettings $win
        Fill-Choices $pending
    })
    $heading.Font = $displayFont
    $help = Add-Label '区内用上下按钮排序，跨区请选「自定义排序 → 主页区域」。额度卡片按 API 设置中勾选的服务显示。' 24 58 458 50 $win
    $help.ForeColor = $theme.Muted
    $choices = New-Object Windows.Forms.CheckedListBox
    $choices.SetBounds(24,108,316,164)
    $choices.Font = $headingFont
    $choices.BorderStyle = 'None'
    $choices.CheckOnClick = $true
    $win.Controls.Add($choices)
    $up = Add-Button '上移' 356 118 126 $win
    $down = Add-Button '下移' 356 162 126 $win
    $reset = Add-Button '恢复默认' 356 220 126 $win
    $animate = New-Object Windows.Forms.CheckBox
    $animate.Text = '启用切换动画'
    $animate.Checked = $homeConfig.motion
    $animate.SetBounds(24,274,232,30)
    $appearance=Add-Button '背景与效果' 356 268 126 $win
    $appearance.Add_Click({ [BridgeAppearance]::Edit($win) })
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
    $win.Controls.Add($animate)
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
            $help.Text = '跨区域移动请打开「自定义排序」，在下拉列表中选择「主页区域」。'
            return
        }
        $label = $choices.Items[$n]
        $active = $choices.GetItemChecked($n)
        $choices.Items.RemoveAt($n)
        $choices.Items.Insert($dest,$label)
        $choices.SetItemChecked($dest,$active)
        $choices.SelectedIndex = $dest
    }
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
            $homeConfig.folder = $folderHint.Text
            Set-HomeModules
            Show-BridgePage $false
            $win.DialogResult = 'OK'
        } catch { $help.Text = '无法保存布局。' + $_.Exception.Message }
    })
    [BridgeGlass]::Surface($win,$false)
    [BridgeGlass]::Style($win)
    try { [void]$win.ShowDialog($form) } finally { $win.Dispose() }
}
$homeButton.Add_Click({
    Set-ActivePage $homeButton $true
    try { Show-HomeSettings } finally { Set-ActivePage $homeButton $false }
})
