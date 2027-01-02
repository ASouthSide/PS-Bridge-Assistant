param(
    [Parameter(Mandatory)][string]$Directory,
    [switch]$Check,
    [switch]$Tutorial,
    [switch]$StartInTray,
    [string]$ImportFile = ''
)

$ErrorActionPreference = 'Stop'
$runtime=Join-Path $PSScriptRoot 'runtime'
if(Test-Path -LiteralPath (Join-Path $runtime 'node.exe')){$env:Path=$runtime+';'+$env:Path}
. (Join-Path $PSScriptRoot 'Find-Codex.ps1')
. (Join-Path $PSScriptRoot 'API-Settings.ps1')
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
if (!('BridgeGlass' -as [type])) {
    Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'Glass.cs'))) -ReferencedAssemblies System.Drawing,System.Windows.Forms
}

$root = (Resolve-Path -LiteralPath $Directory).ProviderPath
$showWindowEvent = $null
if (!$Check) {
    $hasher = [Security.Cryptography.SHA256]::Create()
    try {
        $rootHash = [BitConverter]::ToString($hasher.ComputeHash([Text.Encoding]::UTF8.GetBytes($root.ToUpperInvariant()))).Replace('-', '')
    } finally {
        $hasher.Dispose()
    }
    if ($BridgeWindow -and !$BridgeTest) { $rootHash = "Desktop" }
    $created = $false
    $showWindowEvent = [Threading.EventWaitHandle]::new(
        $false, [Threading.EventResetMode]::AutoReset, "Local\PSGPTBridge-$rootHash", [ref]$created
    )
    if (!$created) {
        if ($ImportFile -and [IO.File]::Exists($ImportFile)) {
            $pendingFile = Join-Path $env:LOCALAPPDATA 'PS-GPT-Bridge\pending-import.txt'
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $pendingFile))
            [IO.File]::WriteAllText($pendingFile, [IO.Path]::GetFullPath($ImportFile), [Text.UTF8Encoding]::new($false))
        }
        [void]$showWindowEvent.Set()
        $showWindowEvent.Dispose()
        return
    }
}
$heartbeat = Join-Path $root 'bridge.json'
$lockPath = Join-Path $root 'bridge.lock'
$launcher = Join-Path $PSScriptRoot 'Start-Background.ps1'
$errorLog = Join-Path $root 'bridge-launch-error.log'
$outputLog = Join-Path $root 'bridge-launch.log'
$eventLog = Join-Path $root 'bridge-events.log'
$previousEventLog = Join-Path $root 'bridge-events.previous.log'
$panelHeartbeat = Join-Path $root 'photoshop-panel.json'
$panelManifest = Join-Path $env:APPDATA 'Adobe\CEP\extensions\local.ps.gpt.bridge.cep\CSXS\manifest.xml'
$script:launchProcess = $null
$script:launchError = ''
$script:panelStatus = ''
$script:usageProcess = $null
$script:usageOutput = $null
$script:nextUsageCheck = [DateTime]::MinValue
$script:panelRevision = 0
$script:logRevision = ''
$script:trayAction = $null
$script:restartBridge = $false
$script:restartInTray = $false
$panelEvents = New-Object 'System.Collections.Generic.Queue[string]'

function Get-Color([string]$hex) { [Drawing.ColorTranslator]::FromHtml($hex) }
$theme = @{
    Canvas = Get-Color '#F5F5F7'
    Navigation = Get-Color '#EBEBF0'
    Selected = Get-Color '#DCEBFF'
    Surface = Get-Color '#FFFFFF'
    Inset = Get-Color '#F2F2F7'
    Border = Get-Color '#DDDDE3'
    Text = Get-Color '#1D1D1F'
    Muted = Get-Color '#6E6E73'
    Accent = Get-Color '#007AFF'
    Primary = Get-Color '#FFFFFF'
    Hover = Get-Color '#E7E7EC'
    Warning = Get-Color '#B25000'
    Error = Get-Color '#D70015'
    Success = Get-Color '#248A3D'
}
[BridgeGlass]::LoadDesign((Join-Path $PSScriptRoot 'panel'))
$designFile=Join-Path $env:LOCALAPPDATA 'PS-GPT-Bridge\desktop-design.txt'
$script:themeOrder = @('mac-light','mac-dark','atlas','native')
$script:themeLabels = @{ 'mac-light'='Mac 浅色'; 'mac-dark'='Mac 深色'; 'atlas'='晴蓝'; 'native'='暖雾' }
$script:themeIcons = @{ 'mac-light'='sun'; 'mac-dark'='moon'; 'atlas'='spark'; 'native'='sun' }
function Set-BridgePalette([string]$id) {
    if ($id -notin $script:themeOrder) { $id = 'mac-light' }
    [BridgeGlass]::ThemeId = $id
    $dark = [BridgeGlass]::IsDark
    $theme.Canvas=[BridgeGlass]::Tone('canvas',$(if($dark){'#1C1C1E'}else{'#F5F5F7'}))
    $theme.Navigation=[BridgeGlass]::Tone('well',$(if($dark){'#242426'}else{'#EBEBF0'}))
    $theme.Border=[BridgeGlass]::Tone('line',$(if($dark){'#3D3D42'}else{'#DDDDE3'}))
    $theme.Text=[BridgeGlass]::Tone('ink',$(if($dark){'#F5F5F7'}else{'#1D1D1F'}))
    $theme.Muted=[BridgeGlass]::Tone('muted',$(if($dark){'#98989F'}else{'#6E6E73'}))
    $theme.Accent=[BridgeGlass]::Accent
    $theme.Surface=[BridgeGlass]::Paper
    $theme.Inset=[BridgeGlass]::Inset
    $theme.Selected=[BridgeGlass]::Wash
    $theme.Hover=[BridgeGlass]::Tone('hover',$(if($dark){'#3A3A3F'}else{'#E7E7EC'}))
    $theme.Warning=[BridgeGlass]::Tone('warning',$(if($dark){'#FF9F0A'}else{'#B25000'}))
    $theme.Error=[BridgeGlass]::Tone('error',$(if($dark){'#FF453A'}else{'#D70015'}))
    $theme.Success=[BridgeGlass]::Tone('live',$(if($dark){'#30D158'}else{'#248A3D'}))
}
$startupTheme = 'mac-light'
if([IO.File]::Exists($designFile)){
    try {
        $designLines=[IO.File]::ReadAllLines($designFile)
        if ($designLines[0] -in $script:themeOrder) { $startupTheme = $designLines[0] }
        [BridgeGlass]::Frost=$designLines[1] -ne 'off'
    } catch {}
}
Set-BridgePalette $startupTheme
$form = if ($BridgeWindow) { $BridgeWindow } else { New-Object Windows.Forms.Form }
$form.Text = 'PS Bridge'
$form.Icon = [Drawing.Icon]::new((Join-Path $PSScriptRoot 'bridge.ico'),32,32)
$form.StartPosition = 'CenterScreen'
$form.AutoScaleMode = 'None'
$form.ClientSize = [Drawing.Size]::new(1160, 700)
$form.MinimumSize = [Drawing.Size]::new(1020, 560)
$form.BackColor = $theme.Navigation
$form.ForeColor = $theme.Text
$form.Font = [Drawing.Font]::new('Microsoft YaHei UI', 9.5)
$headingFont = [Drawing.Font]::new('Microsoft YaHei UI', 10.5, [Drawing.FontStyle]::Bold)
$displayFont = [Drawing.Font]::new('Microsoft YaHei UI', 16, [Drawing.FontStyle]::Bold)
$smallFont = [Drawing.Font]::new('Microsoft YaHei UI', 9)

$navigation = New-Object Windows.Forms.Panel
$navigation.SetBounds(0, 0, 200, 700)
$navigation.Anchor = 'Top, Bottom, Left'
$navigation.BackColor = $theme.Navigation
$form.Controls.Add($navigation)
$workspace = New-Object BridgePage
$workspace.SetBounds(201, 0, 959, 700)
$workspace.Anchor = 'Top, Bottom, Left, Right'
$workspace.BackColor = $theme.Canvas
$form.Controls.Add($workspace)

function Add-Label($value, $x, $y, $width, $height, $parent = $workspace) {
    $label = New-Object BridgeLabel
    $label.Text = $value
    $label.UseMnemonic = $false
    $label.ForeColor = $theme.Text
    $label.SetBounds($x, $y, $width, $height)
    $label.TextAlign = 'MiddleLeft'
    $parent.Controls.Add($label)
    $label
}

function Add-Button($value, $x, $y, $width, $parent = $workspace, [switch]$Primary) {
    $button = New-Object BridgeButton
    $button.Text = $value
    $button.SetBounds($x, $y, $width, 34)
    $button.FlatStyle = 'Flat'
    $button.FlatAppearance.BorderColor = $theme.Border
    $button.FlatAppearance.MouseOverBackColor = $theme.Hover
    $button.FlatAppearance.MouseDownBackColor = $theme.Selected
    $button.BackColor = $theme.Surface
    $button.ForeColor = $theme.Text
    $button.Cursor = [Windows.Forms.Cursors]::Hand
    if ($Primary) {
        $button.IsPrimary = $true
        $button.BackColor = $theme.Accent
        $button.ForeColor = $theme.Primary
        $button.FlatAppearance.BorderSize = 0
        $button.FlatAppearance.MouseOverBackColor = $theme.Accent
        $button.FlatAppearance.MouseDownBackColor = $theme.Accent
    }
    $parent.Controls.Add($button)
    $button
}

$navFont = [Drawing.Font]::new('Microsoft YaHei UI', 10)
$script:navIcons = @{}
function New-NavGlyphBitmap($glyph, $color) {
    $dpi = [BridgeGlass]::Density
    $icon = [Drawing.Bitmap]::new([int](30*$dpi),[int](20*$dpi))
    $icon.SetResolution((96*$dpi),(96*$dpi))
    $graphics = [Drawing.Graphics]::FromImage($icon)
    $font = [Drawing.Font]::new('Segoe MDL2 Assets', 11.5)
    $brush = [Drawing.SolidBrush]::new($color)
    try {
        $graphics.TextRenderingHint = 'AntiAliasGridFit'
        $graphics.DrawString([string][char]$glyph, $font, $brush, 0, 1)
    } finally {
        $graphics.Dispose()
        $font.Dispose()
        $brush.Dispose()
    }
    $icon
}

$script:navVectorMap = @{
    0xE80F = 'home'
    0xEB9F = 'photo'
    0xE8B7 = 'folder'
    0xE713 = 'gear'
    0xE9D2 = 'sliders'
    0xE82D = 'book'
    0xE939 = 'chat'
    0xE71B = 'link'
}
function Set-NavigationItem($button, $glyph, [switch]$Selected) {
    $button.IsNav = $true
    $button.IsActive = [bool]$Selected
    if ($script:navVectorMap.ContainsKey($glyph)) { $button.IconName = $script:navVectorMap[$glyph] }
    $button.Height = 40
    $button.ForeColor = if($Selected){$theme.Accent}else{$theme.Muted}
    $button.Font = $navFont
    $button.TextAlign = 'MiddleLeft'
    $button.Padding = [Windows.Forms.Padding]::new(14,0,0,0)
    $button.FlatAppearance.BorderSize = 0
    $button.BackColor = if ($Selected) { $theme.Selected } else { $theme.Navigation }
    $button.FlatAppearance.MouseOverBackColor = $theme.Hover
    $button.FlatAppearance.MouseDownBackColor = $theme.Selected
    $button.ImageAlign = 'MiddleLeft'
    $button.TextImageRelation = 'ImageBeforeText'
    $normalIcon = New-NavGlyphBitmap $glyph $theme.Muted
    $activeIcon = New-NavGlyphBitmap $glyph $theme.Accent
    $script:navIcons[$button] = @{ Normal = $normalIcon; Active = $activeIcon; Glyph = $glyph }
    $button.Image = if ($Selected) { $activeIcon } else { $normalIcon }
}

$logo=New-Object Windows.Forms.PictureBox
$logo.SetBounds(16,18,32,32)
# Draw the native icon directly. Framework ToBitmap misreads PNG-compressed ICO frames.
$brandIcon = [Drawing.Icon]::new((Join-Path $PSScriptRoot 'bridge.ico'),48,48)
$logo.Add_Paint({
    param($sender,$eventArgs)
    $eventArgs.Graphics.DrawIcon($brandIcon, $sender.ClientRectangle)
})
$navigation.Controls.Add($logo)
$bridgeVersion = if ($BridgeWindow) { [Windows.Forms.Application]::ProductVersion } else { '1.0.0.8' }
$brand = Add-Label 'PS Bridge' 56 12 132 24 $navigation
$brandVersion = Add-Label ("v"+$bridgeVersion) 56 36 132 19 $navigation
$brandVersion.Font = $smallFont
$brandVersion.ForeColor = $theme.Muted
$brand.Font = [Drawing.Font]::new('Microsoft YaHei UI', 11.5, [Drawing.FontStyle]::Bold)
$overview = Add-Button '运行概览' 10 74 180 $navigation
Set-NavigationItem $overview 0xE80F -Selected
$overview.Add_Click({ Show-BridgePage $false; Refresh-BridgeWindow; Request-CodexUsageRefresh })
$selectionBar = New-Object Windows.Forms.Panel
$selectionBar.SetBounds(1, 10, 3, 20)
$selectionBar.BackColor = $theme.Accent
$overview.Controls.Add($selectionBar)
$navLeaf=New-Object BridgeLeaf
$navLeaf.Attach($overview,0)
function Set-ActivePage($item,[bool]$active) {
    $item.IsActive = $active
    $item.BackColor = if ($active) { $theme.Selected } else { $theme.Navigation }
    $item.ForeColor = if ($active) { $theme.Accent } else { $theme.Muted }
    $item.Font = $navFont
    $item.FlatAppearance.MouseOverBackColor = if ($active) { $theme.Selected } else { $theme.Hover }
    if ($script:navIcons.ContainsKey($item)) {
        $pair = $script:navIcons[$item]
        $item.Image = if ($active) { $pair.Active } else { $pair.Normal }
    }
    $item.Invalidate()
}
Set-ActivePage $overview $true
$resultsButton = Add-Button '成图预览' 10 120 180 $navigation
Set-NavigationItem $resultsButton 0xEB9F
$openButton = Add-Button '交接目录' 10 166 180 $navigation
Set-NavigationItem $openButton 0xE8B7
$apiButton = Add-Button 'API 设置' 10 644 180 $navigation
Set-NavigationItem $apiButton 0xE713
$apiButton.Anchor = 'Top, Left'

$title = Add-Label '运行概览' 24 14 116 40
$title.Font = $displayFont
$overviewHelp = Add-Label '？' 142 20 26 28
$overviewHelp.IconName = 'help'
$overviewHelp.Cursor = [Windows.Forms.Cursors]::Help
$overviewHelp.AccessibleName='运行概览说明'
$overviewHelp.ForeColor=$theme.Muted
$detection = Add-Label '自动检测已开启' 758 18 176 32
$detection.Anchor = 'Top, Right'
$detection.TextAlign = 'MiddleRight'
$detection.ForeColor = $theme.Muted
$detection.Font = $smallFont
$detection.AutoEllipsis = $true
[BridgeGlass]::Indicator($detection)

$cards = New-Object Windows.Forms.TableLayoutPanel
$cards.SetBounds(24, 72, 911, 182)
$cards.Anchor = 'Top, Left, Right'
$cards.ColumnCount = 3
$cards.RowCount = 1
foreach ($percent in 39, 32, 29) {
    [void]$cards.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new('Percent', $percent))
}
$workspace.Controls.Add($cards)

function Add-DashboardCard($column, $titleText) {
    $panel = New-Object Windows.Forms.Panel
    $panel.Dock = 'Fill'
    $panel.Margin = [Windows.Forms.Padding]::new(6, 0, 6, 0)
    $panel.BackColor = $theme.Surface
    [BridgeGlass]::Surface($panel,$true)
    $cards.Controls.Add($panel, $column, 0)
    [BridgeGlass]::MetricIcon($panel, $column)
    $heading = Add-Label $titleText 50 11 ($panel.Width - 62) 26 $panel
    $heading.Anchor = 'Top, Left, Right'
    $heading.AutoEllipsis = $true
    if ($column -eq 2) { $heading.Width = $panel.Width - 118 }
    $heading.Font = $headingFont
    $panel
}
$bridgeCard = Add-DashboardCard 0 '桥接状态'
$bridgeCard.Margin = [Windows.Forms.Padding]::new(0, 0, 6, 0)
$usageCard = Add-DashboardCard 1 'Codex 剩余用量'
$geminiCard = Add-DashboardCard 2 'Gemini API'
$geminiCard.Margin = [Windows.Forms.Padding]::new(6, 0, 0, 0)

$status = Add-Label '' 16 46 ($bridgeCard.Width - 32) 34 $bridgeCard
$status.Anchor = 'Top, Left, Right'
$status.Font = $displayFont
$details = Add-Label '' 16 84 ($bridgeCard.Width - 32) 40 $bridgeCard
$panelLabel = Add-Label '' 16 126 ($bridgeCard.Width - 32) 44 $bridgeCard
foreach ($line in $details, $panelLabel) {
    $line.Anchor = 'Top, Left, Right'
    $line.AutoEllipsis = $true
    $line.Font = $smallFont
    $line.ForeColor = $theme.Muted
}
$appUsage = Add-Button 'App' ($geminiCard.Width - 66) 10 54 $geminiCard
$appUsage.IsPill = $true
$appUsage.Anchor = 'Top, Right'
$appUsage.Height = 26
$appUsage.Font = $smallFont
$appUsage.ForeColor = $theme.Accent
$appUsage.BackColor = $theme.Inset
$appUsage.FlatAppearance.BorderSize = 0
$geminiCost = Add-Label '' 16 44 ($geminiCard.Width - 32) 28 $geminiCard
$geminiCost.Anchor = 'Top, Left, Right'
$geminiCost.Font = [Drawing.Font]::new('Microsoft YaHei UI',11.5,[Drawing.FontStyle]::Bold)
$geminiCost.ForeColor = $theme.Accent
$geminiQuota = Add-Label '' 16 74 ($geminiCard.Width - 32) 52 $geminiCard
$geminiQuota.Anchor = 'Top, Left, Right'
$geminiQuota.ForeColor = $theme.Muted
$geminiQuota.Font = $smallFont
$links = New-Object Windows.Forms.TableLayoutPanel
$links.ColumnCount = 3
$links.RowCount = 1
$links.SetBounds(13, 134, ($geminiCard.Width - 26), 36)
$links.Anchor = 'Top, Left, Right'
$geminiCard.Controls.Add($links)
foreach ($column in 0..2) {
    [void]$links.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new('Percent', 33.33))
}
$apiUsage = Add-Button '限额' 0 0 60 $links
$billing = Add-Button '余额' 0 0 60 $links
$spend = Add-Button '账单' 0 0 60 $links
foreach ($button in $apiUsage, $billing, $spend) {
    $button.Dock = 'Fill'
    $button.Font = $smallFont
    $button.Height = 30
    $button.Margin = [Windows.Forms.Padding]::new(3, 2, 3, 2)
    $button.BackColor = $theme.Inset
}
$apiUsage.Add_Click({ Start-Process 'https://aistudio.google.com/rate-limit' })
$billing.Add_Click({ Start-Process 'https://aistudio.google.com/billing' })
$spend.Add_Click({ Start-Process 'https://aistudio.google.com/spend' })
$appUsage.Add_Click({ Start-Process 'https://gemini.google.com/app' })

$usageLabel = Add-Label '正在读取用量…' 16 48 ($usageCard.Width - 32) 64 $usageCard
$usageLabel.Anchor = 'Top, Left, Right'
$usageLabel.ForeColor = $theme.Muted
$usageRows = @(foreach ($top in 44, 110) {
    $width = $usageCard.Width - 32
    $usageLine = Add-Label '' 16 $top ($width - 74) 38 $usageCard
    $usageLine.ForeColor = $theme.Muted
    $percentValue = Add-Label '' ($usageCard.Width - 84) $top 68 28 $usageCard
    $percentValue.Anchor = 'Top, Right'
    $percentValue.Font = [Drawing.Font]::new('Microsoft YaHei UI',12,[Drawing.FontStyle]::Bold)
    $percentValue.TextAlign = 'MiddleRight'
    $percentValue.ForeColor = $theme.Accent
    $percentValue.Visible = $false
    $usageLine.Anchor = 'Top, Left, Right'
    $usageLine.Font = $smallFont
    $usageLine.AutoEllipsis = $true
    $usageLine.Visible = $false
    $track = New-Object BridgeProgressBar
    $track.SetBounds(16, $top + 44, $width, 7)
    $track.Anchor = 'Top, Left, Right'
    $track.Visible = $false
    $usageCard.Controls.Add($track)
    [pscustomobject]@{ Label = $usageLine; Percent = $percentValue; Track = $track }
})

$startButton = Add-Button '启动助手' 24 270 116 -Primary
$startButton.IconName = 'play'
$directoryLabel = Add-Button $root 152 270 783
$directoryLabel.Height = 34
$directoryLabel.IconName = 'folder'
$directoryLabel.TextAlign = 'MiddleLeft'
$directoryLabel.ImageAlign = 'MiddleLeft'
$directoryLabel.TextImageRelation = 'ImageBeforeText'
$directoryLabel.Padding = [Windows.Forms.Padding]::new(12,0,10,0)
$directoryLabel.Image = New-NavGlyphBitmap 0xE8B7 $theme.Accent
$directoryLabel.AccessibleName = "浏览交接目录 $root"
$directoryLabel.UseMnemonic = $false
$directoryLabel.Font = $smallFont
$directoryLabel.FlatAppearance.BorderSize = 0
$directoryLabel.BackColor = $theme.Surface
$directoryLabel.Anchor = 'Top, Left, Right'
$directoryLabel.AutoEllipsis = $true
$directoryLabel.ForeColor = $theme.Muted
$tooltip = New-Object Windows.Forms.ToolTip
$tooltip.SetToolTip($overviewHelp,'显示桥接后台、Photoshop 连接和本机用量。关闭桌面窗口不会退出后台。')
$tooltip.SetToolTip($directoryLabel, "浏览交接目录 · $root")
$tooltip.SetToolTip($appUsage, '在 Gemini 的设置中查看用量限制')
# A single layout unit keeps the log header outside the scrolling text.
$logArea = New-Object Windows.Forms.Panel
$logArea.SetBounds(24,322,600,320)
$logArea.BackColor='Transparent'
$workspace.Controls.Add($logArea)
$logHeader=New-Object Windows.Forms.Panel
$logHeader.Dock='Top'
$logHeader.Height=38
$logHeader.BackColor='Transparent'
$logHeader.Padding=[Windows.Forms.Padding]::new(0,0,0,6)
$logTitle=Add-Label '运行日志' 0 0 110 30 $logHeader
$logTitle.IconName='terminal'
$logTitle.Font=$headingFont
$logTitle.Dock='Left'
$script:logFilter='all'
$logFilterPanel=New-Object Windows.Forms.FlowLayoutPanel
$logFilterPanel.Dock='Left'
$logFilterPanel.Width=182
$logFilterPanel.WrapContents=$false
$logFilterPanel.BackColor='Transparent'
$logFilterPanel.Padding=[Windows.Forms.Padding]::new(4,2,0,0)
$logHeader.Controls.Add($logFilterPanel)
$logFilterButtons=[ordered]@{}
foreach($pair in @(@('all','全部'),@('error','错误'),@('success','成功'))){
    $fb=Add-Button $pair[1] 0 0 54 $logFilterPanel
    $fb.Height=26
    $fb.IsPill=$true
    $fb.Font=$smallFont
    $fb.Tag=$pair[0]
    $fb.Margin=[Windows.Forms.Padding]::new(0,0,4,0)
    $fb.Add_Click({
        $script:logFilter=[string]$this.Tag
        Update-LogFilterStyle
        $script:logRevision=''
        Update-BridgeLog
    })
    $logFilterButtons[$pair[0]]=$fb
}
function Update-LogFilterStyle {
    foreach($k in $logFilterButtons.Keys){
        $btn=$logFilterButtons[$k]
        $active=$k -eq $script:logFilter
        $btn.BackColor=if($active){$theme.Selected}else{$theme.Surface}
        $btn.ForeColor=if($active){$theme.Accent}else{$theme.Muted}
        $btn.Invalidate()
    }
}
Update-LogFilterStyle
$copyLogBtn=Add-Button '复制' 0 0 72 $logHeader
$copyLogBtn.Height=26
$copyLogBtn.IsPill=$true
$copyLogBtn.IconName='copy'
$copyLogBtn.Font=$smallFont
$copyLogBtn.Dock='Right'
$copyLogBtn.Add_Click({
    if($logView.Text){
        try{ [Windows.Forms.Clipboard]::SetText($logView.Text) } catch {}
    }
})
$followLog=New-Object BridgeToggle
$followLog.Text='跟随最新日志'
$followLog.Checked=$true
$followLog.ForeColor=$theme.Muted
$followLog.Width=156
$followLog.Dock='Right'
$logHeader.Controls.Add($followLog)
$logHeader.Controls.SetChildIndex($copyLogBtn,0)
$logHeader.Controls.SetChildIndex($followLog,1)
$logHeader.Controls.SetChildIndex($logFilterPanel,2)
$logHeader.Controls.SetChildIndex($logTitle,3)
$logFrame=New-Object Windows.Forms.Panel
$logFrame.Dock='Fill'
$logFrame.BackColor=$theme.Surface
$logFrame.Padding=[Windows.Forms.Padding]::new(14,12,10,12)
$logArea.Controls.Add($logFrame)
$logArea.Controls.Add($logHeader)
[BridgeGlass]::EnableDoubleBuffer($logArea)
[BridgeGlass]::EnableDoubleBuffer($logHeader)
$logView = New-Object BridgeLogView
$logView.AccessibleName = '运行日志'
$logFrame.Controls.Add($logView)
[BridgeGlass]::Round($logFrame,14,$true)

function Show-UsageError {
    foreach ($row in $usageRows) {
        $row.Percent.Visible = $row.Label.Visible = $false
        $row.Track.Visible = $false
    }
    $usageLabel.Text = '暂时无法读取用量，稍后自动重试。'
    $usageLabel.Visible = $true
}

function Update-CodexUsage {
    if($BridgeTest){return}
    if ($script:usageProcess) {
        if (!$script:usageProcess.HasExited -or !$script:usageOutput.IsCompleted) { return }
        try {
            if ($script:usageProcess.ExitCode -ne 0) { throw 'No usage data' }
            $windows = @($script:usageOutput.GetAwaiter().GetResult() | ConvertFrom-Json | ForEach-Object { $_ })
            if (!$windows.Count) { throw 'No quota windows' }
            try {
                $quotaBase = Join-Path $env:LOCALAPPDATA 'PS-GPT-Bridge'
                [void][IO.Directory]::CreateDirectory($quotaBase)
                $quotaData = @{time=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds();windows=$windows}
                [IO.File]::WriteAllText((Join-Path $quotaBase 'codex-windows.json'),($quotaData | ConvertTo-Json -Depth 4))
            } catch {}
            $usageLabel.Visible = $false
            for ($i = 0; $i -lt $usageRows.Count; $i++) {
                $row = $usageRows[$i]
                $window = $windows[$i]
                $row.Percent.Visible = $row.Label.Visible = [bool]$window
                $row.Track.Visible = [bool]$window
                if (!$window) { continue }
                $minutes = $window.durationMinutes
                $duration = if (!$minutes) { '当前周期' }
                    elseif ($minutes % 1440 -eq 0) { "$($minutes / 1440) 天" }
                    elseif ($minutes % 60 -eq 0) { "$($minutes / 60) 小时" }
                    else { "$minutes 分钟" }
                $reset = if ($window.resetsAt) {
                    [DateTimeOffset]::FromUnixTimeSeconds($window.resetsAt).ToLocalTime().ToString('MM-dd HH:mm') + ' 重置'
                }
                $row.Label.Text = "$duration`r`n$reset"
                $row.Percent.Text = "$($window.remainingPercent)%"
                $row.Percent.AccessibleName = "$duration 剩余 $($window.remainingPercent)%"
                $row.Percent.ForeColor = if ($window.remainingPercent -le 10) { $theme.Warning } else { $theme.Accent }
                $row.Track.FillColor = $row.Percent.ForeColor
                $row.Track.Percent = [double]$window.remainingPercent
            }
        } catch {
            Show-UsageError
        } finally {
            $script:usageProcess.Dispose()
            $script:usageProcess = $null
            $script:usageOutput = $null
        }
        return
    }
    if ([DateTime]::UtcNow -lt $script:nextUsageCheck) { return }
    $script:nextUsageCheck = [DateTime]::UtcNow.AddMinutes(5)
    try {
        $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
        $codex = Find-CodexExecutable
        $info = New-Object Diagnostics.ProcessStartInfo
        $info.FileName = $node
        $info.Arguments = '"' + (Join-Path $PSScriptRoot 'Read-CodexUsage.js') + '" "' + $codex + '"'
        $info.WorkingDirectory = $PSScriptRoot
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $info.RedirectStandardOutput = $true
        $script:usageProcess = [Diagnostics.Process]::Start($info)
        $script:usageOutput = $script:usageProcess.StandardOutput.ReadToEndAsync()
    } catch {
        Show-UsageError
    }
}

function Update-PanelStatus {
    $level = 'INFO'
    if (!(Test-Path -LiteralPath $panelManifest -PathType Leaf)) {
        $message = 'Photoshop 插件未安装。'
        $level = 'WARN'
    } elseif (!(Get-Process -Name Photoshop -ErrorAction SilentlyContinue)) {
        $message = 'Photoshop 插件已安装，Photoshop 未运行。'
    } else {
        $panel = $null
        try {
            $panel = Get-Content -LiteralPath $panelHeartbeat -Encoding UTF8 -Raw | ConvertFrom-Json
            $age = [Math]::Abs(([DateTimeOffset]::UtcNow - [DateTimeOffset]$panel.updatedAt).TotalSeconds)
            if ($age -gt 20) { $panel = $null }
        } catch { $panel = $null }
        if ($panel) {
            $message = "Photoshop 插件已连接（Photoshop $($panel.photoshopVersion)）。"
        } else {
            $message = 'Photoshop 已运行，等待插件面板连接。请打开 PS Bridge 面板。'
        }
    }
    if ($message -ne $script:panelStatus) {
        $script:panelStatus = $message
        $panelLabel.Text = $message
        $script:panelRevision++
        $panelEvents.Enqueue("[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] [$level] $message")
        if ($panelEvents.Count -gt 200) { [void]$panelEvents.Dequeue() }
    }
}

function Format-BridgeTaskName([string]$value) {
    return $value -creplace '\bpsgpt-(?=\d{13}-[a-f0-9]+\b)', 'ps bridge-'
}

function Update-BridgeLog {
    if (!$followLog.Checked -and $logView.Text) { return }
    $files = @($eventLog, $previousEventLog)
    if ($script:launchError) { $files += $errorLog }
    $revision = (@($script:panelRevision, $script:launchError, $script:logFilter) + @(foreach ($file in $files) {
        $stamp = Get-Item -LiteralPath $file -ErrorAction SilentlyContinue
        if ($stamp) { "$($stamp.LastWriteTimeUtc.Ticks)/$($stamp.Length)" } else { '-' }
    })) -join '|'
    if ($revision -eq $script:logRevision) { return }
    $lines = @(Get-Content -LiteralPath $eventLog -Encoding UTF8 -Tail 200 -ErrorAction SilentlyContinue)
    if ($lines.Count -lt 200) {
        $lines = @(Get-Content -LiteralPath $previousEventLog -Encoding UTF8 -Tail (200 - $lines.Count) -ErrorAction SilentlyContinue) + $lines
    }
    $lines += $panelEvents.ToArray()
    $lines = @(for ($i = 0; $i -lt $lines.Count; $i++) {
        $timestamp = $lines[$i] -replace '^\[([^\]]+)\].*$', '$1'
        [pscustomobject]@{ Timestamp = $timestamp; Order = $i; Text = $lines[$i] }
    })
    $lines = @($lines | Sort-Object Timestamp, Order | Select-Object -Last 200 -ExpandProperty Text)
    if ($script:launchError) {
        $errors = @()
        try {
            $bytes = [IO.File]::ReadAllBytes($errorLog)
            try { $errorText = [Text.UTF8Encoding]::new($false, $true).GetString($bytes) }
            catch { $errorText = [Text.Encoding]::GetEncoding(54936).GetString($bytes) }
            $errors = @($errorText.Trim() -split '\r?\n' | Where-Object { $_ } | Select-Object -Last 20)
        } catch {}
        if ($errors.Count) { $lines += @('── 启动错误 ──') + $errors }
    }
    $filtered = switch ($script:logFilter) {
        'error' { @($lines | Where-Object { $_ -match '\[ERROR\]|启动错误' }) }
        'success' { @($lines | Where-Object { $_ -match '\[SUCCESS\]|已启动|已连接|已保留|已收到|完成|成功|已置入|已回传' }) }
        default { $lines }
    }
    $emptyMsg = switch ($script:logFilter) {
        'error' { '当前没有错误日志。' }
        'success' { '当前没有成功事件记录。' }
        default { '暂无日志。启动助手后，运行信息会出现在这里。' }
    }
    $text = if ($filtered.Count) { $filtered -join "`r`n" } else { $emptyMsg }
    $text = Format-BridgeTaskName $text
    $script:logRevision = $revision
    if ($logView.Text -ne $text) {
        $logView.SetLog($text)
    }
}

$followLog.Add_CheckedChanged({ if ($followLog.Checked) { Update-BridgeLog } })

function Test-BridgeLock {
    # The worker can outlive its launcher. Both keep their respective files open.
    foreach ($file in @($lockPath, (Join-Path $root 'codex-worker.pid'))) {
        if (![IO.File]::Exists($file)) { continue }
        try {
            $probe = [IO.File]::Open($file, 'Open', 'Read', 'None')
            $probe.Dispose()
        } catch [IO.IOException] {
            if (($_.Exception.HResult -band 65535) -in 32,33) { return $true }
        }
    }
    return $false
}

function Read-BridgeState {
    try {
        Get-Content -LiteralPath $heartbeat -Encoding UTF8 -Raw | ConvertFrom-Json
    } catch {
        $null
    }
}

$usageState = @{height=0;page=0;rows=@();stamp=''}
$meterBack = New-Object BridgeMeterArrow
$meterBack.Text = '‹'
$meterBack.SetBounds(548,18,34,32)
$meterBack.AccessibleName = '上一页服务用量'
$meterPage = New-Object BridgeMeterCounter
$meterPage.SetBounds(584,18,110,32)
$meterPage.ForeColor = $theme.Muted
$meterForward = New-Object BridgeMeterArrow
$meterForward.Text = '›'
$meterForward.SetBounds(696,18,34,32)
$meterForward.AccessibleName = '下一页服务用量'
foreach ($part in $meterBack,$meterPage,$meterForward) {
    $part.Anchor = 'Top,Right'
    $part.Visible = $false
    $workspace.Controls.Add($part)
}
$meterTiles = @(foreach ($i in 0..2) {
    $tile = New-Object BridgeMeterCard
    $tile.Name="meter-$i"
    $tile.SetBounds(24,72,280,116)
    $tile.Font=$smallFont
    $tile.HeadingFont=$headingFont
    $tile.Visible=$false
    $workspace.Controls.Add($tile)
    $tile
})
function Show-MeterTiles {
    $rows = $usageState.rows
    if ('meters' -notin $homeConfig.items) { $rows = @() }
    $capacity = if ($workspace.Width -lt 900*($cards.Height/182.0)) { 2 } else { 3 }
    $pages = [Math]::Max(1,[int][Math]::Ceiling($rows.Count/$capacity))
    $usageState.page = [Math]::Max(0,[Math]::Min([int]$usageState.page,($pages-1)))
    $offset = $usageState.page*$capacity
    $count = [Math]::Min($capacity,($rows.Count-$offset))
    $meterPage.Text = "用量  $($usageState.page+1) / $pages"
    $meterBack.Enabled = $usageState.page -gt 0
    $meterForward.Enabled = $usageState.page -lt ($pages-1)
    $meterBack.Visible = $meterForward.Visible = $meterPage.Visible = $pages -gt 1
    $columns = [Math]::Max(1,[Math]::Min($capacity,$rows.Count))
    $gap=[int]($cards.Left/2)
    $rowRight=Get-OverviewRight $meterTiles[0].Bottom
    $span=($rowRight-$cards.Left+$gap)/$columns
    for ($i=0; $i -lt 3; $i++) {
        $tile = $meterTiles[$i]
        if ($i -ge $count) { $tile.Visible = $false; continue }
        $item = $rows[$i+$offset]
        $x = [int]($i*$span)
        $tile.SetBounds(($cards.Left+$x),$tile.Top,([int](($i+1)*$span)-$x-$gap),$tile.Height)
        $limits = @()
        if ($item.totalCap) { $limits += "总剩余 $($item.totalLeft)/$($item.totalCap) 次" }
        if ($item.cap) { $limits += "月剩余 $($item.left)/$($item.cap) 次" }
        if ($item.budget) { $limits += $item.budget }
        if ($item.quota -ne '平台额度未提供' -or !$limits.Count) { $limits += $item.quota }
        $balance = $limits -join ' · '
        $totals = if ($item.unavailable) { '本机统计不可用' } else { "本月 $($item.current) 次  ·  累计 $($item.total) 次" }
        $tokens = if ($item.reported) { '{0:N0} tokens · {1} 次记录' -f $item.tokens,$item.reported }
            elseif (!$item.unavailable) { '未提供 token 统计' } else { '' }
        $tile.Bind($item.name,$balance,$totals,$tokens)
        if ($tooltip.GetToolTip($tile) -ne $tile.AccessibleName) { $tooltip.SetToolTip($tile,$tile.AccessibleName) }
        $tile.Visible = $true
    }
}
$meterBack.Add_Click({ $usageState.page--; Show-MeterTiles })
$meterForward.Add_Click({ $usageState.page++; Show-MeterTiles })
function Update-ServiceUsage($rows) {
    $visibleRows = @($rows | Where-Object { $_.pinned })
    $key = ConvertTo-Json -InputObject $visibleRows -Compress -Depth 3
    if ($key -eq $usageState.stamp) { return }
    $usageState.stamp = $key
    $usageState.rows = $visibleRows
    Update-HomeLayout
}
function Update-BridgeStatus {
    $state = Read-BridgeState
    Update-ServiceUsage $state.imageCapabilities.serviceUsage
    Update-QuotaButton $state
    $usage = $state.imageCapabilities.geminiApiUsage
    $geminiCost.Text = if ($null -ne $usage.monthlyUsd) { '本月估算  ${0:F4}' -f $usage.monthlyUsd } else { '本月估算  —' }
    $budgetText = if ($usage.unavailable) { '本机费用记录不可用' }
        elseif ($usage.unknown) { "$($usage.unknown) 次缺少计价数据" }
        elseif ($null -ne $usage.remaining) { '预算剩余  ${0:F4}' -f $usage.remaining }
        else { '月预算未设置' }
    $recentText = if ($usage.limited) { '最近请求已限流 · 429' }
        elseif ($null -ne $usage.tokens) { "最近 $($usage.tokens) tokens" }
        else { '本机暂无用量记录' }
    $geminiQuota.Text = $budgetText + [Environment]::NewLine + $recentText
    $tooltip.SetToolTip($geminiCost, "本月本机调用 $([int]$usage.count) 次，按官方标准价估算。实际扣费请查看账单。")
    $locked = Test-BridgeLock
    $fresh = $false
    if ($state.updatedAt) {
        try {
            $updated = [DateTimeOffset]$state.updatedAt
            $fresh = ([DateTimeOffset]::UtcNow - $updated).TotalSeconds -lt 15
        } catch {}
    }
    if ($script:launchProcess -and $script:launchProcess.HasExited) {
        if ($script:launchProcess.ExitCode -ne 0 -and !$locked) {
            $script:launchError = '启动失败，请查看交接目录下的 bridge-launch-error.log。'
        }
        if ($BridgeWindow) { [BridgeApplication]::ReleaseWorker() }
        $script:launchProcess.Dispose()
        $script:launchProcess = $null
    }

    $stateTitle = '已停止'
    $stateDetail = '点击「启动助手」后，回到 Photoshop 的桥接面板使用。'
    $stateColor = $theme.Muted
    if ($locked -and $fresh -and $state.provider -eq 'codex') {
        $stateTitle = '运行中'
        $stateDetail = "$($state.message)  最近响应 $($updated.ToLocalTime().ToString('HH:mm:ss'))"
        $stateColor = if ($state.available) { $theme.Success } else { $theme.Warning }
    } elseif ($locked -or $script:launchProcess) {
        $stateTitle = '等待助手响应'
        $stateDetail = '正在等待交接目录中的 Codex 后台更新状态。'
        $stateColor = $theme.Warning
    } elseif ($script:launchError) {
        $stateTitle = '启动失败'
        $stateDetail = $script:launchError
        $stateColor = $theme.Error
    }
    $status.Text = $stateTitle
    $status.ForeColor = $stateColor
    $details.Text = $stateDetail
    $wasEnabled = $startButton.Enabled
    $startButton.Enabled = !$locked -and !$script:launchProcess
    $startButton.Visible = $startButton.Enabled
    if ($startButton.Enabled -ne $wasEnabled) { Update-HomeLayout }
    $directoryLabel.Left = if ($startButton.Enabled) { $startButton.Right + 14 } else { $cards.Left }
    Set-OverviewPathBounds
}

$startButton.Add_Click({
    try {
        if (Test-BridgeLock) { return }
        $script:launchError = ''
        if ($BridgeWindow) {
            try { $codex = Find-CodexExecutable } catch { $codex = 'codex.exe' }
            if ($BridgeTest) { $codex=Join-Path $root 'missing-test-codex.exe' }
            $script:launchProcess = [BridgeApplication]::StartWorker($codex)
        } else {
        $exe = Join-Path $PSHOME 'powershell.exe'
        $arguments = '-NoProfile -STA -ExecutionPolicy RemoteSigned -File "' + $launcher + '" -Directory "' + $root + '"'
        $script:launchProcess = Start-Process -FilePath $exe -ArgumentList $arguments `
            -WorkingDirectory $PSScriptRoot -WindowStyle Hidden `
            -RedirectStandardOutput $outputLog -RedirectStandardError $errorLog -PassThru
        }
        Update-BridgeStatus
    } catch {
        if($BridgeTest){throw}
        [void][Windows.Forms.MessageBox]::Show($form, $_.Exception.Message, '启动助手失败')
    }
})
$openButton.Add_Click({ Show-BridgePage $false -Exchange })
$directoryLabel.Cursor = [Windows.Forms.Cursors]::Hand
$directoryLabel.Add_Click({ $openButton.PerformClick() })
. (Join-Path $PSScriptRoot 'Bridge-Gallery.ps1')
. (Join-Path $PSScriptRoot 'Bridge-Exchange.ps1')
[BridgeGlass]::Surface($exchangePage,$false)
[BridgeGlass]::Round($exchangePage,16,$false)
. (Join-Path $PSScriptRoot 'Settings-Transfer.ps1')
. (Join-Path $PSScriptRoot 'Home-Settings.ps1')
. (Join-Path $PSScriptRoot 'Support.ps1')
. (Join-Path $PSScriptRoot 'Desktop-Order.ps1')
[BridgeGlass]::EnableDoubleBuffer($form)
[BridgeGlass]::EnableDoubleBuffer($navigation)
[BridgeGlass]::Surface($workspace,$false)
[BridgeGlass]::Surface($gallery,$false)
[BridgeGlass]::Round($workspace,16,$false)
[BridgeGlass]::Round($gallery,16,$false)
[BridgeGlass]::Round($selectionBar,2,$false)
$styleButton=Add-Button 'Mac 浅色' 176 17 118
$styleButton.IsPill=$true
$styleButton.Height=32
$styleButton.IconName='sun'
$styleButton.AccessibleName='切换皮肤主题'
$tooltip.SetToolTip($styleButton,'点击切换皮肤（Mac 浅色 / Mac 深色 / 晴蓝 / 暖雾），Shift + 点击切换背景磨砂')
function Save-BridgeDesign([string]$themeId,[bool]$frost) {
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($designFile))
    $glass=if($frost){'on'}else{'off'}
    $tmp=$designFile+'.'+[guid]::NewGuid().ToString('N')
    [IO.File]::WriteAllLines($tmp,[string[]]@($themeId,$glass))
    if([IO.File]::Exists($designFile)){[IO.File]::Replace($tmp,$designFile,[NullString]::Value)}
    else{[IO.File]::Move($tmp,$designFile)}
}
function Update-DesignView {
    $cur=[BridgeGlass]::ThemeId
    $styleButton.Text=$script:themeLabels[$cur]
    $styleButton.IconName=$script:themeIcons[$cur]
    foreach($lbl in $brand,$title,$logTitle,$latestTitle,$galleryTitle,$exchangeTitle,$filesTitle,$gridTitle){
        if($lbl){$lbl.ForeColor=$theme.Text}
    }
    foreach($card in $bridgeCard,$usageCard,$geminiCard){
        if(!$card){continue}
        foreach($child in $card.Controls){
            if($child -is [Windows.Forms.Label] -and $child.Font.Bold -and $child.ForeColor -ne $theme.Accent -and $child.ForeColor -ne $theme.Warning -and $child.ForeColor -ne $theme.Error -and $child.ForeColor -ne $theme.Success){
                $child.ForeColor=$theme.Text
            }
        }
    }
    if($status -and $status.Text -eq '运行中'){$status.ForeColor=$theme.Success}
    $brandVersion.ForeColor=$theme.Muted
    $detection.ForeColor=$theme.Muted
    $meterPage.ForeColor=$detection.ForeColor
    $logView.BackColor=$theme.Surface
    $logView.ForeColor=$theme.Text
    if($grid){$grid.BackColor=$theme.Canvas}
    if($dirFiles){$dirFiles.BackColor=$theme.Surface;$dirFiles.ForeColor=$theme.Text}
    if($picture){$picture.BackColor=$theme.Surface}
    if($latestPicture){$latestPicture.BackColor=$theme.Surface}
    $script:logRevision=''
    Update-LogFilterStyle
    [BridgeAppearance]::SyncWindowTheme($form,[BridgeGlass]::IsDark)
    if($floatBall -and !$floatBall.IsDisposed){$floatBall.RefreshBall()}
    $form.Invalidate($true)
}
function Update-DesignControls($container,$previous) {
    foreach($part in $container.Controls){
        $fg=$part.ForeColor.ToArgb(); $bg=$part.BackColor.ToArgb()
        $fgMatched=$false
        foreach($key in 'Text','Muted','Accent','Border','Selected','Navigation','Hover','Inset','Canvas','Surface','Warning','Error','Success'){
            if($fg -eq $previous[$key].ToArgb()){$part.ForeColor=$theme[$key];$fgMatched=$true}
            if($bg -eq $previous[$key].ToArgb()){$part.BackColor=$theme[$key]}
        }
        if(!$fgMatched -and ($part -is [Windows.Forms.Label] -or $part -is [Windows.Forms.CheckBox])){
            $part.ForeColor=$theme.Text
        }
        if($part -is [Windows.Forms.Button]){
            $part.FlatAppearance.BorderColor=$theme.Border
            $part.FlatAppearance.MouseDownBackColor=if($part.BackColor -eq $theme.Accent){$theme.Accent}else{$theme.Selected}
            $part.FlatAppearance.MouseOverBackColor=if($part.BackColor -eq $theme.Accent){$theme.Accent}else{$theme.Hover}
        }
        if($part.HasChildren){Update-DesignControls $part $previous}
    }
}
function Switch-BridgeTheme([string]$nextId) {
    try {
        Save-BridgeDesign $nextId ([BridgeGlass]::Frost)
    } catch {
        [void][Windows.Forms.MessageBox]::Show($form,$_.Exception.Message,'主题保存失败')
        return
    }
    $oldPalette=$theme.Clone()
    Set-BridgePalette $nextId
    $form.BackColor=$theme.Navigation
    $form.ForeColor=$theme.Text
    $navigation.BackColor=$theme.Navigation
    $workspace.BackColor=$theme.Canvas
    $gallery.BackColor=$theme.Canvas
    $exchangePage.BackColor=$theme.Canvas
    $oldDirectoryImage=$directoryLabel.Image
    $directoryLabel.Image=New-NavGlyphBitmap 0xE8B7 $theme.Accent
    if($oldDirectoryImage){$oldDirectoryImage.Dispose()}
    Update-DesignControls $form $oldPalette
    foreach($control in $script:navIcons.Keys) {
        $icons=$script:navIcons[$control]
        $active=$control.Image -eq $icons.Active
        $oldActive=$icons.Active
        $oldNormal=$icons.Normal
        $icons.Normal=New-NavGlyphBitmap $icons.Glyph $theme.Muted
        $icons.Active=New-NavGlyphBitmap $icons.Glyph $theme.Accent
        Set-ActivePage $control $active
        if($oldActive){$oldActive.Dispose()}
        if($oldNormal){$oldNormal.Dispose()}
    }
    Update-DesignView
    Update-BridgeLog
}
$styleButton.Add_Click({
    if([Windows.Forms.Control]::ModifierKeys -band [Windows.Forms.Keys]::Shift){
        try {
            $frost=![BridgeGlass]::Frost
            Save-BridgeDesign ([BridgeGlass]::ThemeId) $frost
            [BridgeGlass]::Frost=$frost
            $form.Invalidate($true)
        } catch {
            [void][Windows.Forms.MessageBox]::Show($form,$_.Exception.Message,'背景保存失败')
        }
        return
    }
    $idx=[array]::IndexOf($script:themeOrder,[BridgeGlass]::ThemeId)
    $next=$script:themeOrder[(($idx+1) % $script:themeOrder.Count)]
    Switch-BridgeTheme $next
})
Update-DesignView
[BridgeGlass]::Style($form)
# Reflow the full, user-ordered sidebar after WinForms DPI scaling.
Set-NavigationOrder

Set-HomeModules
$apiButton.Add_Click({
    try {
        Set-ActivePage $apiButton $true
        Show-ApiSettings $form
    } catch {
        [void][Windows.Forms.MessageBox]::Show($form, $_.Exception.Message, '无法打开 API 设置')
    } finally { Set-ActivePage $apiButton $false }
})

function Refresh-BridgeWindow {
    Update-BridgeStatus
    Update-PanelStatus
    Update-ResultList
    Update-BridgeLog
}

function Request-CodexUsageRefresh {
    if (!$script:usageProcess) {
        $script:nextUsageCheck = [DateTime]::UtcNow
        Update-CodexUsage
    }
}

function Show-BridgeWindow {
    Refresh-BridgeWindow
    Request-CodexUsageRefresh
    $form.Show()
    if ($form.WindowState -eq 'Minimized') { $form.WindowState = 'Normal' }
    $form.Activate()
}

# The shortcut is not a modal dialog and must not block restart or exit.
function Get-BridgeDialogCount {
    @([Windows.Forms.Application]::OpenForms | Where-Object { $_ -ne $form -and $_ -isnot [BridgeFloatBall] }).Count
}

function Switch-BridgeWindow {
    if ($script:trayAction -or (Get-BridgeDialogCount) -gt 0) { return }
    if ($form.Visible -and $form.WindowState -ne 'Minimized') { $form.Hide() }
    else { Show-BridgeWindow }
}

function Start-TrayAction([string]$action) {
    if ($script:trayAction) { return }
    if ((Get-BridgeDialogCount) -gt 0) {
        $tray.ShowBalloonTip(3500,'PS Bridge','请先完成并关闭当前设置或预览窗口。',[Windows.Forms.ToolTipIcon]::Info)
        return
    }
    $script:trayAction = @{name=$action;started=[DateTimeOffset]::UtcNow;requested=''}
    $script:restartInTray = !$form.Visible
    $restartItem.Enabled = $exitItem.Enabled = $false
    $tray.Text = if ($action -eq 'Restart') { 'PS Bridge · 正在重启' } else { 'PS Bridge · 正在退出' }
    Update-TrayAction
}

function Update-TrayAction {
    if($BridgeWindow -and $script:launchProcess -and $script:launchProcess.HasExited){[BridgeApplication]::ReleaseWorker()}
    $action = $script:trayAction
    if (!$action) { return }
    $now = [DateTimeOffset]::UtcNow
    try {
        if (!(Test-BridgeLock) -and (!$script:launchProcess -or $script:launchProcess.HasExited)) {
            if ((Get-BridgeDialogCount) -gt 0) { return }
            $script:restartBridge = $action.name -eq 'Restart'
            $timer.Stop()
            [Windows.Forms.Application]::Exit()
            return
        }
        $state = Read-BridgeState
        if ($state.instanceId -match '^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$' -and $state.provider -eq 'codex' -and $state.updatedAt) {
            $stamp = [DateTimeOffset]$state.updatedAt
            $newEnough = !$script:launchProcess -or $stamp.LocalDateTime -ge $script:launchProcess.StartTime
            if ($newEnough -and ($now-$stamp).TotalSeconds -lt 15 -and $action.requested -ne $state.instanceId) {
                [IO.File]::WriteAllText((Join-Path $root ('bridge-stop-'+$state.instanceId)),'')
                $action.requested = $state.instanceId
                $tray.ShowBalloonTip(3500,'PS Bridge','后台会先完成当前任务，再关闭。',[Windows.Forms.ToolTipIcon]::Info)
            }
        }
        if (($now-$action.started).TotalSeconds -gt 25 -and !$action.requested) {
            throw '未收到桥接后台的最新状态，请稍后重试。'
        }
    } catch {
        $script:trayAction = $null
        $restartItem.Enabled = $exitItem.Enabled = $true
        $tray.Text = 'PS Bridge'
        $tray.ShowBalloonTip(4500,'无法完成桥接操作',$_.Exception.Message,[Windows.Forms.ToolTipIcon]::Warning)
    }
}

$tray = $null
$trayMenu = $null
$floatBall = $null
$timer = New-Object Windows.Forms.Timer
$timer.Interval = 1000
$timer.Add_Tick({
    if ($script:trayAction) {
        Update-TrayAction
        if ($script:trayAction) { return }
    }
    if ($BridgeWindow -and !$BridgeTest -and (Get-BridgeDialogCount) -eq 0 -and [BridgeDirectory]::Changed($root)) {
        Start-TrayAction 'Restart'
        return
    }
    if ($BridgeTest -and !$script:trayAction) {
        $script:smokeTicks++
        if ((Test-Path -LiteralPath $heartbeat) -and $script:smokeTicks -ge 2) { Start-TrayAction 'Exit' }
        if ($script:smokeTicks -gt 12) { [Windows.Forms.Application]::Exit() }
    }
    $pendingImportPath = Join-Path $env:LOCALAPPDATA 'PS-GPT-Bridge\pending-import.txt'
    function Invoke-PendingImport([string]$filePath = '') {
        if ($script:trayAction -or (Get-BridgeDialogCount) -gt 0) { return }
        if (!$filePath -and [IO.File]::Exists($pendingImportPath)) {
            try {
                $filePath = [IO.File]::ReadAllText($pendingImportPath, [Text.UTF8Encoding]::new($false)).Trim()
                [IO.File]::Delete($pendingImportPath)
            } catch { $filePath = '' }
        }
        if (!$filePath -or ![IO.File]::Exists($filePath) -or ![IO.Path]::GetExtension($filePath).Equals('.psbridge',[StringComparison]::OrdinalIgnoreCase)) { return }
        Show-BridgeWindow
        if (Show-SettingsTransfer $form $true $filePath) {
            Start-TrayAction 'Restart'
        }
    }
    if ($showWindowEvent.WaitOne(0)) {
        Show-BridgeWindow
        Invoke-PendingImport
    } else {
        if ([IO.File]::Exists($pendingImportPath)) { Invoke-PendingImport }
        Update-BridgeStatus
        Update-PanelStatus
        Update-BridgeLog
    }
    if ($form.Visible -and $form.WindowState -ne 'Minimized') { Update-ResultList; if ($exchangePage.Visible) { Update-Exchange } }
    Update-CodexUsage
})
try {
    Refresh-BridgeWindow
    $trayMenu = New-Object Windows.Forms.ContextMenuStrip
    $trayMenu.Font = $form.Font
    [BridgeGlass]::Menu($trayMenu)
    $showItem = $trayMenu.Items.Add('打开 PS Bridge')
    $directoryItem = $trayMenu.Items.Add('打开交接目录')
    $feedbackItem = $trayMenu.Items.Add('问题反馈')
    $restartItem = $trayMenu.Items.Add('重启 PS Bridge')
    $exitItem = $trayMenu.Items.Add('退出')
    $showItem.Add_Click({ Show-BridgeWindow })
    $directoryItem.Add_Click({ Start-Process -FilePath 'explorer.exe' -ArgumentList ('"'+$root+'"') })
    $feedbackItem.Add_Click({ Start-Process -FilePath $surveyUrl })
    $restartItem.Add_Click({ Start-TrayAction 'Restart' })
    $exitItem.Add_Click({ Start-TrayAction 'Exit' })
    if ($Check) {
        [pscustomobject]@{
            Title = $form.Text
            Status = $status.Text
            StartEnabled = $startButton.Enabled
            PanelStatus = $script:panelStatus
            TrayItems = @($trayMenu.Items | ForEach-Object Text)
            LogText = $logView.Text
        } | ConvertTo-Json -Compress
        return
    }
    $tray = New-Object Windows.Forms.NotifyIcon
    $tray.Icon = $form.Icon
    $tray.Text = 'PS Bridge'
    $tray.ContextMenuStrip = $trayMenu
    $tray.Add_DoubleClick({ Show-BridgeWindow })
    $form.Add_FormClosing({
        param($sender, $eventArgs)
        if ($eventArgs.CloseReason -notin @(
            [Windows.Forms.CloseReason]::WindowsShutDown,
            [Windows.Forms.CloseReason]::ApplicationExitCall
        )) {
            $eventArgs.Cancel = $true
            $sender.Hide()
        }
    })
    $tray.Visible = $true
    if(!$BridgeTest){
        $floatBall = [BridgeFloatBall]::new((Join-Path $PSScriptRoot 'panel/panel-icon.png'))
        $floatBall.ShortcutMenu = $trayMenu
        $floatBall.Add_ToggleRequested({ Switch-BridgeWindow })
        $tooltip.SetToolTip($floatBall,'点击打开或关闭 PS Bridge 桌面窗口，拖动移动，右键菜单')
    }
    if($StartInTray){$form.Opacity=0}
    Request-CodexUsageRefresh
    $timer.Start()
    $form.Add_Shown({
        if($startButton.Enabled -and !(Test-BridgeLock)){$startButton.PerformClick()}
        if($StartInTray -and !$ImportFile){$form.Hide();$form.Opacity=1}
        if(!$BridgeTest -and $floatBall -and !$floatBall.Visible){$floatBall.Show()}
        if($ImportFile -and [IO.File]::Exists($ImportFile)){
            $pendingPath = Join-Path $env:LOCALAPPDATA 'PS-GPT-Bridge\pending-import.txt'
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $pendingPath))
            [IO.File]::WriteAllText($pendingPath, [IO.Path]::GetFullPath($ImportFile), [Text.UTF8Encoding]::new($false))
        }
        if($Tutorial){Show-BridgeGuide}
    })
    if ($BridgeWindow) { [BridgeApplication]::RunWindow($form) } else { [Windows.Forms.Application]::Run($form) }
} finally {
    if ($floatBall) { $floatBall.Dispose() }
    if ($tray) { $tray.Dispose() }
    if ($trayMenu) { $trayMenu.Dispose() }
    if ($showWindowEvent) { $showWindowEvent.Dispose() }
    if ($script:usageProcess) { $script:usageProcess.Dispose() }
    $timer.Dispose()
    $motionTimer.Dispose()
    $copyMenu.Dispose()
    if ($picture.Image) { $picture.Image.Dispose() }
    if ($latestPicture.Image) { $latestPicture.Image.Dispose() }
    foreach ($pair in $script:navIcons.Values) {
        if ($pair.Normal) { $pair.Normal.Dispose() }
        if ($pair.Active) { $pair.Active.Dispose() }
    }
    $brandIcon.Dispose()
    $navFont.Dispose()
    $tooltip.Dispose()
    $form.Dispose()
}
if($script:restartBridge -and $BridgeWindow){
    [BridgeApplication]::Restart($script:restartInTray)
} elseif($script:restartBridge){
    $arguments = '-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "' + $PSCommandPath + '" -Directory "' + $root + '"'
    if($script:restartInTray){$arguments+=' -StartInTray'}
    Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $arguments -WindowStyle Hidden
}
