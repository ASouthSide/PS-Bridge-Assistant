$exchangePage = New-Object Windows.Forms.Panel
$exchangePage.Bounds = $workspace.Bounds
$exchangePage.Anchor = $workspace.Anchor
$exchangePage.Visible = $false
$form.Controls.Add($exchangePage)
$exchangeTitle = Add-Label '交接目录' 22 14 280 42 $exchangePage
$exchangeTitle.Font = $displayFont
$upDir = Add-Button '上一级' 550 18 90 $exchangePage
$reloadDir = Add-Button '刷新' 650 18 80 $exchangePage
$systemDir = Add-Button '在资源管理器打开' 740 18 162 $exchangePage
foreach ($button in $upDir,$reloadDir,$systemDir) { $button.Anchor = 'Top,Right' }
$dirPath = Add-Label $root 24 61 878 32 $exchangePage
$dirPath.Anchor = 'Top,Left,Right'
$dirPath.AutoEllipsis = $true
$dirPath.ForeColor = $theme.Muted
$filesTitle = Add-Label '目录内容' 24 103 210 34 $exchangePage
$gridTitle = Add-Label '成图' 273 103 480 34 $exchangePage
$filesTitle.Font = $gridTitle.Font = $headingFont
$dirFiles = New-Object Windows.Forms.ListBox
$dirFiles.SetBounds(24,146,231,454)
$dirFiles.BorderStyle = 'None'
$dirFiles.IntegralHeight = $false
$dirFiles.Anchor = 'Top,Bottom,Left'
$exchangePage.Controls.Add($dirFiles)
$grid = New-Object Windows.Forms.FlowLayoutPanel
$grid.SetBounds(273,146,629,454)
$grid.Anchor = 'Top,Bottom,Left,Right'
$grid.AutoScroll = $true
$grid.BackColor = [Drawing.Color]::Transparent
$exchangePage.Controls.Add($grid)
$gridPrev = Add-Button '上一页' 706 616 92 $exchangePage
$gridNext = Add-Button '下一页' 810 616 92 $exchangePage
$gridNext.Anchor = $gridPrev.Anchor = 'Bottom,Right'
$dirHelp = Add-Label '双击进入文件夹，单击成图放大预览' 24 612 540 42 $exchangePage
$dirHelp.Anchor = 'Bottom,Left,Right'
$dirHelp.ForeColor = $theme.Muted
$browser = @{dir=$root; items=@(); stamp=''; grid=''; page=0; scan=[datetime]::MinValue}
function Assert-BridgeDirectory($dir) {
    $current = [IO.DirectoryInfo]::new($dir)
    while ($current -and $current.FullName -ne $root) {
        if (!$current.Exists -or ($current.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw '目录已移动或为链接。' }
        $current = $current.Parent
    }
    if (!$current) { throw '请在交接目录内浏览。' }
}
function Update-Exchange([switch]$Force) {
    if (!$Force -and $browser.scan -gt [datetime]::UtcNow) { return }
    $browser.scan = [datetime]::UtcNow.AddSeconds(2)
    try {
        Assert-BridgeDirectory $browser.dir
        $stamp = $browser.dir + '|' + [IO.Directory]::GetLastWriteTimeUtc($browser.dir).Ticks
        if ($Force -or $stamp -ne $browser.stamp) {
            $items = @(Get-ChildItem -LiteralPath $browser.dir | Where-Object { !($_.Attributes -band [IO.FileAttributes]::ReparsePoint) } | Sort-Object @{Expression='PSIsContainer';Descending=$true},Name)
            $pos = $dirFiles.TopIndex
            $dirFiles.BeginUpdate()
            try {
                $dirFiles.Items.Clear()
                foreach ($item in $items) {
                    $prefix = if ($item.PSIsContainer) { '›  ' } else { '   ' }
                    [void]$dirFiles.Items.Add($prefix + $item.Name)
                }
                if ($dirPath.Text -eq $browser.dir -and $pos -ge 0 -and $pos -lt $items.Count) { $dirFiles.TopIndex = $pos }
                $browser.items = $items
                $browser.stamp = $stamp
                $dirPath.Text = $browser.dir
                $upDir.Enabled = $browser.dir -ne $root
            } finally { $dirFiles.EndUpdate() }
        }
        $count = $album.files.Count
        $pages = [Math]::Max(1,[int][Math]::Ceiling($count/12))
        $browser.page = [Math]::Min($browser.page,$pages-1)
        $key = "$($album.stamp)|$($browser.page)"
        if (!$Force -and $key -eq $browser.grid) { return }
        if ($count) { Assert-BridgeDirectory $results }
        $gridPrev.Enabled = $browser.page -gt 0
        $gridNext.Enabled = $browser.page+1 -lt $pages
        $gridTitle.Text = if ($count) { "成图  ·  $count 张      $($browser.page+1) / $pages" } else { '暂无成图，生成后将在这里显示' }
        $grid.SuspendLayout()
        try {
            while ($grid.Controls.Count) {
                $tile = $grid.Controls[0]
                if ($tile.Image) { $tile.Image.Dispose() }
                $tile.Dispose()
            }
            $grid.AutoScrollPosition = [Drawing.Point]::Empty
            for ($i=$browser.page*12; $i -lt $count -and $i -lt ($browser.page+1)*12; $i++) {
                $file = $album.files[$i]
                $tile = Add-Button $file.LastWriteTime.ToString('MM-dd  HH:mm:ss') 0 0 144 $grid
                $tile.Height = 142
                $tile.Tag = $file.FullName
                $tile.Font = $smallFont
                $tile.TextImageRelation = 'ImageAboveText'
                $tile.FlatAppearance.BorderSize = 0
                [BridgeGlass]::Round($tile,12,$true)
                try { [void](Set-PreviewImage $tile $file 104) } catch { $tile.Text = '图片暂不可用'; $tile.Enabled = $false }
                $tooltip.SetToolTip($tile,$file.Name)
                $tile.Add_Click({ Open-ExchangeResult $this.Tag })
            }
            $browser.grid = $key
        } finally { $grid.ResumeLayout() }
    } catch { $dirHelp.Text = $_.Exception.Message; $browser.dir = $root }
}
function Open-ExchangeResult($file) {
    for ($i=0;$i -lt $album.files.Count;$i++) {
        if ($album.files[$i].FullName -eq $file) {
            $resultSelect.SelectedIndex = $i
            $notice.Text = '确认后置入当前 Photoshop 文档，无文档时新建。'
            Show-BridgePage $true
            return
        }
    }
    $dirHelp.Text = '成图已移动，请刷新。'
}
$dirFiles.Add_DoubleClick({
    if ($dirFiles.SelectedIndex -lt 0) { return }
    $item = $browser.items[$dirFiles.SelectedIndex]
    if ($item.PSIsContainer) { $browser.dir = $item.FullName; Update-Exchange -Force }
    elseif ($item.DirectoryName -eq $results -and $item.Extension -eq '.png') { Open-ExchangeResult $item.FullName }
    else { $dirHelp.Text = "$($item.Name)   ·   $($item.Length) 字节" }
})
$upDir.Add_Click({ $browser.dir = [IO.Directory]::GetParent($browser.dir).FullName; Update-Exchange -Force })
$reloadDir.Add_Click({ Update-ResultList -Force; Update-Exchange -Force })
$systemDir.Add_Click({ try { Assert-BridgeDirectory $browser.dir; Start-Process explorer.exe -ArgumentList ('"'+$browser.dir+'"') } catch { $dirHelp.Text = $_.Exception.Message } })
$gridPrev.Add_Click({ $browser.page--; Update-Exchange -Force })
$gridNext.Add_Click({ $browser.page++; Update-Exchange -Force })

$archiveScript = Join-Path $PSScriptRoot 'panel\photoshop.jsx'
function Invoke-ArchivePlacement($entry) {
    Assert-BridgeDirectory $results
    $file = Get-Item -LiteralPath $entry.FullName
    if ($file.DirectoryName -ne $results -or $file.Extension -ne '.png' -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $file.Length -ne $entry.Length -or $file.LastWriteTimeUtc -ne $entry.LastWriteTimeUtc) { throw '成图已变化，请重新预览。' }
    $img = [Drawing.Image]::FromFile($file.FullName)
    try { $rw = $img.Width; $rh = $img.Height } finally { $img.Dispose() }
    $job = ''
    $task = $null
    $kind = 'text'
    $range = ''
    $candidate = Join-Path $root $file.BaseName
    if ($file.BaseName -cmatch '^psgpt-\d{13}-[a-f0-9]+$' -and (Test-Path -LiteralPath (Join-Path $candidate 'pending-placement'))) {
        Assert-BridgeDirectory $candidate
        $job = $candidate
        $task = Get-AlbumRecord (Join-Path $job 'task.json')
        if ($task.id -cne $file.BaseName -or (Get-AlbumRecord (Join-Path $job 'status.json')).stage -ne 'done') { throw '任务尚未就绪。' }
        if ($task.kind -eq 'edit') {
            $kind = 'edit'
            $b = $task.bounds
            $range = @($b.left,$b.top,$b.right,$b.bottom) -join ','
        }
    }
    $recipe = if ($job) { $task } else { Get-Recipe $file }
    $service = if ($recipe.providerName) { $recipe.providerName } else { $recipe.provider }
    $values = @($file.FullName,$rw,$rh,$job,[int]$task.documentId,[int]$task.documentWidth,[int]$task.documentHeight,$kind,$range,$file.BaseName,[string]$recipe.presetName,[string]$service)
    $json = ConvertTo-Json -InputObject $values -Compress
    $jsx = ConvertTo-Json -InputObject $archiveScript -Compress
    $js = '(function(){var f=new File('+ $jsx +');f.encoding="UTF-8";if(!f.open("r"))throw Error("JSX");var src=f.read();f.close();var old=$.global.PSGPT;try{eval(src);return $.global.PSGPT.placeArchive.apply(null,'+$json+');}finally{$.global.PSGPT=old;}}())'
    $photoshop = New-Object -ComObject Photoshop.Application
    try { $reply = $photoshop.DoJavaScript($js) }
    finally { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($photoshop) }
    if ($reply -ne 'OK|') { throw "置入失败 $reply" }
    if ($job) {
        try { [void][IO.File]::Open((Join-Path $job 'cleanup'),'CreateNew','Write').Dispose() }
        catch { return '已置入，任务缓存待清理。' }
    }
    return '已置入 Photoshop，原图保留在交接目录。'
}
$placeButton.Add_Click({
    if ($album.busy -or !$album.selected) { return }
    $album.busy = $true
    $gallery.Enabled = $false
    $notice.Text = '正在置入 Photoshop…'
    $notice.Refresh()
    try { $notice.Text = Invoke-ArchivePlacement $album.selected }
    catch { $notice.Text = $_.Exception.Message }
    finally { $gallery.Enabled = $true; $album.busy = $false }
})

