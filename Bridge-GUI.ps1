param(
    [Parameter(Mandatory)][string]$Directory,
    [switch]$Check,
    [switch]$Tutorial,
    [switch]$StartInTray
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
    Canvas = Get-Color '#F4F7FB'
    Navigation = Get-Color '#EDF2F9'
    Selected = Get-Color '#D5E7FF'
    Surface = Get-Color '#FFFFFF'
    Inset = Get-Color '#EFF4FB'
    Border = Get-Color '#CDD9EA'
    Text = Get-Color '#172238'
    Muted = Get-Color '#54647A'
    Accent = Get-Color '#075FC5'
    Primary = Get-Color '#FFFFFF'
    Hover = Get-Color '#E0EAF7'
    Warning = Get-Color '#925200'
    Error = Get-Color '#D70015'
}
[BridgeGlass]::LoadDesign((Join-Path $PSScriptRoot 'panel'))
$designFile=Join-Path $env:LOCALAPPDATA 'PS-GPT-Bridge\desktop-design.txt'
function Set-BridgePalette([bool]$native) {
    [BridgeGlass]::Native=$native
    $theme.Canvas=[BridgeGlass]::Tone('canvas','#FFFFFF')
    $theme.Navigation=[BridgeGlass]::Tone('well','#F5F5F8')
    $theme.Border=[BridgeGlass]::Tone('line','#E6E6EB')
    $theme.Text=[BridgeGlass]::Tone('ink','#0B0B0F')
    $theme.Muted=[BridgeGlass]::Tone('muted','#6E6E76')
    $theme.Accent=[BridgeGlass]::Accent
    $theme.Surface=[BridgeGlass]::Paper
    $theme.Inset=[BridgeGlass]::Inset
    $theme.Selected=[BridgeGlass]::Wash
    $theme.Hover=[BridgeGlass]::Tone('hover','#E4EFFF')
}
$nativeStartup=$false
if([IO.File]::Exists($designFile)){
    try {
        $designLines=[IO.File]::ReadAllLines($designFile)
        $nativeStartup=$designLines[0] -eq 'native'
        [BridgeGlass]::Frost=$designLines[1] -ne 'off'
    } catch {}
}
Set-BridgePalette $nativeStartup
$form = if ($BridgeWindow) { $BridgeWindow } else { New-Object Windows.Forms.Form }
$form.Text = 'PS Bridge'
$form.Icon = [Drawing.Icon]::new((Join-Path $PSScriptRoot 'bridge.ico'),32,32)
$form.StartPosition = 'CenterScreen'
$form.AutoScaleMode = 'None'
$form.ClientSize = [Drawing.Size]::new(1114, 678)
$form.MinimumSize = [Drawing.Size]::new(1004, 548)
$form.BackColor = $theme.Navigation
$form.ForeColor = $theme.Text
$form.Font = [Drawing.Font]::new('Microsoft YaHei UI', 10)
$headingFont = [Drawing.Font]::new('Microsoft YaHei UI', 11, [Drawing.FontStyle]::Bold)
$displayFont = [Drawing.Font]::new('Microsoft YaHei UI', 16, [Drawing.FontStyle]::Bold)
$smallFont = [Drawing.Font]::new('Microsoft YaHei UI', 9.5)

$navigation = New-Object Windows.Forms.Panel
$navigation.SetBounds(0, 0, 187, 678)
$navigation.Anchor = 'Top, Bottom, Left'
$form.Controls.Add($navigation)
$workspace = New-Object BridgePage
$workspace.SetBounds(188, 0, 926, 678)
$workspace.Anchor = 'Top, Bottom, Left, Right'
$workspace.BackColor = $theme.Canvas
$form.Controls.Add($workspace)

function Add-Label($value, $x, $y, $width, $height, $parent = $workspace) {
    $label = New-Object BridgeLabel
    $label.Text = $value
    $label.UseMnemonic = $false
    $label.SetBounds($x, $y, $width, $height)
    $label.TextAlign = 'MiddleLeft'
    $parent.Controls.Add($label)
    $label
}

function Add-Button($value, $x, $y, $width, $parent = $workspace, [switch]$Primary) {
    $button = New-Object BridgeButton
    $button.Text = $value
    $button.SetBounds($x, $y, $width, 36)
    $button.FlatStyle = 'Flat'
    $button.FlatAppearance.BorderColor = $theme.Border
    $button.FlatAppearance.MouseOverBackColor = $theme.Hover
    $button.FlatAppearance.MouseDownBackColor = $theme.Selected
    $button.BackColor = $theme.Surface
    $button.Cursor = [Windows.Forms.Cursors]::Hand
    if ($Primary) {
        $button.BackColor = $theme.Accent
        $button.ForeColor = $theme.Primary
        $button.FlatAppearance.BorderSize = 0
        $button.FlatAppearance.MouseOverBackColor = $theme.Accent
        $button.FlatAppearance.MouseDownBackColor = $theme.Accent
    }
    $parent.Controls.Add($button)
    $button
}

$navFont = [Drawing.Font]::new('Microsoft YaHei UI', 10.5)
$script:navIcons = @{}
function New-NavGlyphBitmap($glyph, $color) {
    $dpi = [BridgeGlass]::Density
    $icon = [Drawing.Bitmap]::new([int](32*$dpi),[int](22*$dpi))
    $icon.SetResolution((96*$dpi),(96*$dpi))
    $graphics = [Drawing.Graphics]::FromImage($icon)
    $font = [Drawing.Font]::new('Segoe MDL2 Assets', 12)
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

function Set-NavigationItem($button, $glyph, [switch]$Selected) {
    $button.Height = 42
    $button.ForeColor = if($Selected){$theme.Accent}else{$theme.Muted}
    $button.Font = $navFont
    $button.TextAlign = 'MiddleLeft'
    $button.Padding = [Windows.Forms.Padding]::new(12,0,0,0)
    $button.FlatAppearance.BorderSize = 0
    $button.BackColor = if ($Selected) { $theme.Selected } else { $theme.Navigation }
    $button.FlatAppearance.MouseOverBackColor = $theme.Hover
    $button.FlatAppearance.MouseDownBackColor = $theme.Selected
    $button.ImageAlign = 'MiddleLeft'
    $button.TextImageRelation = 'ImageBeforeText'
    $normalIcon = New-NavGlyphBitmap $glyph (Get-Color '#475D7A')
    $activeIcon = New-NavGlyphBitmap $glyph $theme.Accent
    $script:navIcons[$button] = @{ Normal = $normalIcon; Active = $activeIcon; Glyph = $glyph }
    $button.Image = if ($Selected) { $activeIcon } else { $normalIcon }
}

$logo=New-Object Windows.Forms.PictureBox
$logo.SetBounds(12,18,32,32)
# Draw the native icon directly. Framework ToBitmap misreads PNG-compressed ICO frames.
$brandIcon = [Drawing.Icon]::new((Join-Path $PSScriptRoot 'bridge.ico'),48,48)
$logo.Add_Paint({
    param($sender,$eventArgs)
    $eventArgs.Graphics.DrawIcon($brandIcon, $sender.ClientRectangle)
})
$navigation.Controls.Add($logo)
$bridgeVersion = if ($BridgeWindow) { [Windows.Forms.Application]::ProductVersion } else { '1.0.0.7beta' }
$brand = Add-Label 'PS Bridge' 48 12 137 25 $navigation
$brandVersion = Add-Label ("v"+$bridgeVersion) 48 37 137 20 $navigation
$brandVersion.Font = $smallFont
$brandVersion.ForeColor = $theme.Muted
$brand.Font = [Drawing.Font]::new('Microsoft YaHei UI', 12, [Drawing.FontStyle]::Bold)
$overview = Add-Button '运行概览' 8 74 171 $navigation
Set-NavigationItem $overview 0xE80F -Selected
$overview.Add_Click({ Show-BridgePage $false; Refresh-BridgeWindow; Request-CodexUsageRefresh })
$selectionBar = New-Object Windows.Forms.Panel
$selectionBar.SetBounds(1, 11, 3, 20)
$selectionBar.BackColor = $theme.Accent
$overview.Controls.Add($selectionBar)
$navLeaf=New-Object BridgeLeaf
$navLeaf.Attach($overview,0)
function Set-ActivePage($item,[bool]$active) {
    $item.BackColor = if ($active) { $theme.Selected } else { $theme.Navigation }
    $item.ForeColor = if ($active) { $theme.Accent } else { $theme.Muted }
    $item.Font = $navFont
    $item.FlatAppearance.MouseOverBackColor = if ($active) { $theme.Selected } else { $theme.Hover }
    if ($script:navIcons.ContainsKey($item)) {
        $pair = $script:navIcons[$item]
        $item.Image = if ($active) { $pair.Active } else { $pair.Normal }
    }
}
Set-ActivePage $overview $true
$resultsButton = Add-Button '成图预览' 8 122 171 $navigation
Set-NavigationItem $resultsButton 0xEB9F
$openButton = Add-Button '交接目录' 8 170 171 $navigation
Set-NavigationItem $openButton 0xE8B7
$apiButton = Add-Button 'API 设置' 8 622 171 $navigation
Set-NavigationItem $apiButton 0xE713
$apiButton.Anchor = 'Top, Left'

$title = Add-Label '运行概览' 22 14 110 42
$title.Font = $displayFont
$overviewHelp = Add-Label '？' 136 20 28 28
$overviewHelp.Cursor = [Windows.Forms.Cursors]::Help
$overviewHelp.AccessibleName='运行概览说明'
$overviewHelp.ForeColor=$theme.Muted
$detection = Add-Label '自动检测已开启' 724 20 178 32
$detection.Anchor = 'Top, Right'
$detection.TextAlign = 'MiddleRight'
$detection.ForeColor = $theme.Muted
$detection.Font = $smallFont
$detection.AutoEllipsis = $true
[BridgeGlass]::Indicator($detection)

$cards = New-Object Windows.Forms.TableLayoutPanel
$cards.SetBounds(24, 74, 878, 182)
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
    $heading = Add-Label $titleText 48 9 ($panel.Width - 58) 28 $panel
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

$status = Add-Label '' 16 44 ($bridgeCard.Width - 32) 36 $bridgeCard
$status.Anchor = 'Top, Left, Right'
$status.Font = $displayFont
$details = Add-Label '' 16 82 ($bridgeCard.Width - 32) 40 $bridgeCard
$panelLabel = Add-Label '' 16 124 ($bridgeCard.Width - 32) 48 $bridgeCard
foreach ($line in $details, $panelLabel) {
    $line.Anchor = 'Top, Left, Right'
    $line.AutoEllipsis = $true
    $line.Font = $smallFont
    $line.ForeColor = $theme.Muted
}
$appUsage = Add-Button 'App' ($geminiCard.Width - 67) 9 57 $geminiCard
$appUsage.Anchor = 'Top, Right'
$appUsage.Height = 28
$appUsage.Font = $smallFont
$appUsage.ForeColor = $theme.Accent
$appUsage.BackColor = $theme.Inset

$appUsage.FlatAppearance.BorderSize = 0
$geminiCost = Add-Label '' 16 42 ($geminiCard.Width - 32) 30 $geminiCard
$geminiCost.Anchor = 'Top, Left, Right'
$geminiCost.Font = [Drawing.Font]::new('Microsoft YaHei UI',11.5,[Drawing.FontStyle]::Bold)
$geminiCost.ForeColor = $theme.Accent
$geminiQuota = Add-Label '' 16 72 ($geminiCard.Width - 32) 55 $geminiCard
$geminiQuota.Anchor = 'Top, Left, Right'
$geminiQuota.ForeColor = $theme.Muted
$geminiQuota.Font = $smallFont
$links = New-Object Windows.Forms.TableLayoutPanel
$links.ColumnCount = 3
$links.RowCount = 1
$links.SetBounds(13, 132, ($geminiCard.Width - 26), 38)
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
    $button.Height = 32
    $button.BackColor = $theme.Inset
}
$apiUsage.Add_Click({ Start-Process 'https://aistudio.google.com/rate-limit' })
$billing.Add_Click({ Start-Process 'https://aistudio.google.com/billing' })
$spend.Add_Click({ Start-Process 'https://aistudio.google.com/spend' })
$appUsage.Add_Click({ Start-Process 'https://gemini.google.com/app' })

$usageLabel = Add-Label '正在读取用量…' 16 46 ($usageCard.Width - 32) 64 $usageCard
$usageLabel.Anchor = 'Top, Left, Right'
$usageLabel.ForeColor = $theme.Muted
$usageRows = @(foreach ($top in 42, 108) {
    $width = $usageCard.Width - 32
    $usageLine = Add-Label '' 16 $top ($width - 72) 40 $usageCard
    $usageLine.ForeColor = $theme.Muted
    $percentValue = Add-Label '' ($usageCard.Width - 82) $top 66 28 $usageCard
    $percentValue.Anchor = 'Top, Right'
    $percentValue.Font = [Drawing.Font]::new('Microsoft YaHei UI',12,[Drawing.FontStyle]::Bold)
    $percentValue.TextAlign = 'MiddleRight'
    $percentValue.ForeColor = $theme.Accent
    $percentValue.Visible = $false
    $usageLine.Anchor = 'Top, Left, Right'
    $usageLine.Font = $smallFont
    $usageLine.AutoEllipsis = $true
    $usageLine.Visible = $false
    $track = New-Object Windows.Forms.Panel
    $track.SetBounds(16, $top + 46, $width, 6)
    $track.Anchor = 'Top, Left, Right'
    $track.BackColor = $theme.Selected
    $track.Visible = $false
    $fill = New-Object Windows.Forms.Panel
    $fill.Dock = 'Left'
    $fill.BackColor = $theme.Accent
    $track.Controls.Add($fill)
    $track.Add_Resize({
        param($sender, $eventArgs)
        $sender.Controls[0].Width = [int]($sender.ClientSize.Width * [double]$sender.Tag / 100)
    })
    $usageCard.Controls.Add($track)
    [pscustomobject]@{ Label = $usageLine; Percent = $percentValue; Track = $track; Fill = $fill }
})

$startButton = Add-Button '启动助手' 24 274 108 -Primary
$directoryLabel = Add-Button $root 146 275 756
$directoryLabel.Height = 36
$directoryLabel.TextAlign = 'MiddleLeft'
$directoryLabel.ImageAlign = 'MiddleLeft'
$directoryLabel.TextImageRelation = 'ImageBeforeText'
$directoryLabel.Padding = [Windows.Forms.Padding]::new(9,0,8,0)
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
$tooltip.SetToolTip($appUsage,'查看 Gemini App 用量')
$tooltip.SetToolTip($directoryLabel, "浏览交接目录 · $root")
$tooltip.SetToolTip($appUsage, '在 Gemini 的设置中查看用量限制')
# A single layout unit keeps the log header outside the scrolling text.
$logArea = New-Object Windows.Forms.Panel
$logArea.SetBounds(24,327,580,300)
$logArea.BackColor='Transparent'
$workspace.Controls.Add($logArea)
$logHeader=New-Object Windows.Forms.Panel
$logHeader.Dock='Top'
$logHeader.Height=40
$logHeader.BackColor='Transparent'
$logHeader.Padding=[Windows.Forms.Padding]::new(0,0,0,8)
$logTitle=Add-Label '运行日志' 0 0 116 32 $logHeader
$logTitle.Font=$headingFont
$logTitle.Dock='Left'
$followLog=New-Object BridgeToggle
$followLog.Text='跟随最新日志'
$followLog.Checked=$true
$followLog.ForeColor=$theme.Muted
$followLog.Width=168
$followLog.Dock='Right'
$logHeader.Controls.Add($followLog)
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
[BridgeGlass]::Round($logFrame,16,$true)
foreach ($row in $usageRows) {
    [BridgeGlass]::Round($row.Track,4,$false)
    [BridgeGlass]::Round($row.Fill,4,$false)
}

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
                $row.Fill.BackColor = $row.Percent.ForeColor
                $row.Track.Tag = [double]$window.remainingPercent
                $row.Fill.Width = [int]($row.Track.ClientSize.Width * $row.Track.Tag / 100)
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
    $revision = (@($script:panelRevision, $script:launchError) + @(foreach ($file in $files) {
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
    $text = if ($lines.Count) { $lines -join "`r`n" } else { '暂无日志。启动助手后，运行信息会出现在这里。' }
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
$meterBack.SetBounds(522,18,36,36)
$meterBack.AccessibleName = '上一页服务用量'
$meterPage = New-Object BridgeMeterCounter
$meterPage.SetBounds(560,18,110,36)
$meterPage.ForeColor = $theme.Muted
$meterForward = New-Object BridgeMeterArrow
$meterForward.Text = '›'
$meterForward.SetBounds(672,18,36,36)
$meterForward.AccessibleName = '下一页服务用量'
foreach ($part in $meterBack,$meterPage,$meterForward) {
    $part.Anchor = 'Top,Right'
    $part.Visible = $false
    $workspace.Controls.Add($part)
}
$meterTiles = @(foreach ($i in 0..2) {
    $tile = New-Object BridgeMeterCard
    $tile.Name="meter-$i"
    $tile.SetBounds(24,74,280,116)
    $tile.Font=$navFont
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
    $color = '#54647A'
    if ($locked -and $fresh -and $state.provider -eq 'codex') {
        $stateTitle = '运行中'
        $stateDetail = "$($state.message)  最近响应 $($updated.ToLocalTime().ToString('HH:mm:ss'))"
        $color = if ($state.available) { '#127344' } else { '#925200' }
    } elseif ($locked -or $script:launchProcess) {
        $stateTitle = '等待助手响应'
        $stateDetail = '正在等待交接目录中的 Codex 后台更新状态。'
        $color = '#925200'
    } elseif ($script:launchError) {
        $stateTitle = '启动失败'
        $stateDetail = $script:launchError
        $color = '#D70015'
    }
    $status.Text = $stateTitle
    $status.ForeColor = [Drawing.ColorTranslator]::FromHtml($color)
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
[BridgeGlass]::Round($exchangePage,18,$false)
. (Join-Path $PSScriptRoot 'Settings-Transfer.ps1')
. (Join-Path $PSScriptRoot 'Home-Settings.ps1')
. (Join-Path $PSScriptRoot 'Support.ps1')
. (Join-Path $PSScriptRoot 'Desktop-Order.ps1')
[BridgeGlass]::EnableDoubleBuffer($form)
[BridgeGlass]::EnableDoubleBuffer($navigation)
[BridgeGlass]::Surface($workspace,$false)
[BridgeGlass]::Surface($gallery,$false)
[BridgeGlass]::Round($workspace,18,$false)
[BridgeGlass]::Round($gallery,18,$false)
[BridgeGlass]::Round($selectionBar,2,$false)
$styleButton=Add-Button '晴蓝' 174 17 90
$styleButton.AccessibleName='切换晴蓝和暖雾主题'
$tooltip.SetToolTip($styleButton,'点击切换主题，Shift + 点击切换磨砂效果')
function Save-BridgeDesign([bool]$native,[bool]$frost) {
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($designFile))
    $name=if($native){'native'}else{'atlas'}
    $glass=if($frost){'on'}else{'off'}
    $tmp=$designFile+'.'+[guid]::NewGuid().ToString('N')
    [IO.File]::WriteAllLines($tmp,[string[]]@($name,$glass))
    if([IO.File]::Exists($designFile)){[IO.File]::Replace($tmp,$designFile,[NullString]::Value)}
    else{[IO.File]::Move($tmp,$designFile)}
}
function Update-DesignView {
    $native=[BridgeGlass]::Native
    $styleButton.Text=if($native){'暖雾'}else{'晴蓝'}
    $title.ForeColor=$theme.Text
    $brandVersion.ForeColor=$theme.Muted
    $detection.ForeColor=$theme.Muted
    $meterPage.ForeColor=$detection.ForeColor
    $form.Invalidate($true)
}
function Update-DesignControls($container,$previous) {
    foreach($part in $container.Controls){
        $fg=$part.ForeColor.ToArgb(); $bg=$part.BackColor.ToArgb()
        foreach($key in 'Text','Muted','Accent','Border','Selected','Navigation','Hover','Inset','Canvas','Surface'){
            if($fg -eq $previous[$key].ToArgb()){$part.ForeColor=$theme[$key]}
            if($bg -eq $previous[$key].ToArgb()){$part.BackColor=$theme[$key]}
        }
        if($part -is [Windows.Forms.Button]){
            $part.FlatAppearance.BorderColor=$theme.Border
            $part.FlatAppearance.MouseDownBackColor=if($part.BackColor -eq $theme.Accent){$theme.Accent}else{$theme.Selected}
            $part.FlatAppearance.MouseOverBackColor=if($part.BackColor -eq $theme.Accent){$theme.Accent}else{$theme.Hover}
        }
        if($part.HasChildren){Update-DesignControls $part $previous}
    }
}
$styleButton.Add_Click({
    if([Windows.Forms.Control]::ModifierKeys -band [Windows.Forms.Keys]::Shift){
        try {
            $frost=![BridgeGlass]::Frost
            Save-BridgeDesign ([BridgeGlass]::Native) $frost
            [BridgeGlass]::Frost=$frost
            $form.Invalidate($true)
        } catch {
            [void][Windows.Forms.MessageBox]::Show($form,$_.Exception.Message,'背景保存失败')
        }
        return
    }
    $next=![BridgeGlass]::Native
    try {
        Save-BridgeDesign $next ([BridgeGlass]::Frost)
    } catch {
        [void][Windows.Forms.MessageBox]::Show($form,$_.Exception.Message,'主题保存失败')
        return
    }
    $oldPalette=$theme.Clone()
    Set-BridgePalette $next
    $form.BackColor=$theme.Navigation
    $form.ForeColor=$theme.Text
    $workspace.BackColor=$theme.Canvas
    $oldDirectoryImage=$directoryLabel.Image
    $directoryLabel.Image=New-NavGlyphBitmap 0xE8B7 $theme.Accent
    if($oldDirectoryImage){$oldDirectoryImage.Dispose()}
    Update-DesignControls $form $oldPalette
    foreach($control in $script:navIcons.Keys) {
        $icons=$script:navIcons[$control]
        $active=$control.Image -eq $icons.Active
        $oldIcon=$icons.Active
        $icons.Active=New-NavGlyphBitmap $icons.Glyph $theme.Accent
        Set-ActivePage $control $active
        $oldIcon.Dispose()
    }
    Update-DesignView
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
    if ($showWindowEvent.WaitOne(0)) {
        Show-BridgeWindow
    } else {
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
        if($StartInTray){$form.Hide();$form.Opacity=1}
        if(!$BridgeTest -and $floatBall -and !$floatBall.Visible){$floatBall.Show()}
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
