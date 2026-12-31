$exchangePage = New-Object BridgeImagePage
$exchangePage.Bounds = $workspace.Bounds
$exchangePage.Anchor = $workspace.Anchor
$exchangePage.BackColor = $theme.Canvas
$exchangePage.Visible = $false
$form.Controls.Add($exchangePage)
$exchangeTitle = Add-Label '交接目录' 24 14 190 40 $exchangePage
$exchangeTitle.Font = $displayFont
$jobBoard = Add-Button '任务看板' 423 18 122 $exchangePage
$jobBoard.IconName = 'board'
$jobBoard.Anchor = 'Top,Right'
$jobBoard.Add_Click({
    $win=New-BridgeDialog '任务看板' 840 540
    $table=New-Object Windows.Forms.ListView
    $table.SetBounds(18,20,804,443)
    $table.View='Details'
    $table.FullRowSelect=$true
    $table.HideSelection=$false
    $win.Controls.Add($table)
    [void]$table.Columns.Add('任务',253)
    [void]$table.Columns.Add('渠道',110)
    [void]$table.Columns.Add('状态',406)
    $retrieve=Add-Button '取回远端结果' 640 475 180 $win
    $detail=Add-Label '取回仅查询已有平台任务号。状态不明时，重新生成可能再次计费。' 20 475 613 48 $win
    $refresh={
        $focus=if($table.SelectedItems.Count){$table.SelectedItems[0].Text}
        $table.BeginUpdate()
        try {
            $table.Items.Clear()
            foreach($jobInfo in (Get-ChildItem -LiteralPath $root -Directory | Where-Object {$_.Name -cmatch '^(?:PSB|ps bridge|psgpt)-\d{13}-[a-f0-9]+$' -and !($_.Attributes -band [IO.FileAttributes]::ReparsePoint)} | Sort-Object CreationTime -Descending | Select-Object -First 200)){
                $jobDir=$jobInfo.FullName
                $recipe=Get-AlbumRecord (Join-Path $jobDir 'task.json')
                if($recipe.id -cne $jobInfo.Name){continue}
                $state=Get-AlbumRecord (Join-Path $jobDir 'status.json')
                $placed=Get-AlbumRecord (Join-Path $jobDir 'placed.json')
                $label=if($placed.layerId){"已置入 #$($placed.layerId) $($placed.colorStatus) $($placed.warning)"}elseif(Test-Path -LiteralPath (Join-Path $jobDir 'placing.json')){'置入回执待核对'}elseif($state.message){$state.message}else{'排队中'}
                $item=$table.Items.Add((Format-BridgeTaskName $recipe.id))
                [void]$item.SubItems.Add([string]$recipe.provider)
                [void]$item.SubItems.Add([string]$label)
                if($state.stage -in 'error','cancelled' -and (Get-AlbumRecord (Join-Path $jobDir 'remote.json')).id){$item.Tag=$jobDir}
                if($focus -eq $item.Text){$item.Selected=$true}
            }
        }finally{$table.EndUpdate()}
    }
    $retrieve.Add_Click({
        if(!$table.SelectedItems.Count -or !$table.SelectedItems[0].Tag){$detail.Text='请选择有远端回执且失败或已取消的任务。';return}
        $jobDir=$table.SelectedItems[0].Tag
        Assert-BridgeDirectory $jobDir
        [IO.File]::WriteAllText((Join-Path $jobDir 'recover-remote'),'1')
        $detail.Text='已请求取回，请等待后台查询。'
    })
    $tick=New-Object Windows.Forms.Timer
    $tick.Interval=4000
    $tick.Add_Tick($refresh)
    [BridgeGlass]::Surface($win,$false)
    [BridgeGlass]::Style($win)
    try{& $refresh; $tick.Start();[void]$win.ShowDialog($form)}finally{$tick.Stop();$tick.Dispose();$win.Dispose()}
})
$upDir = Add-Button '上一级' 555 18 96 $exchangePage
$upDir.IconName = 'up'
$reloadDir = Add-Button '刷新' 661 18 86 $exchangePage
$reloadDir.IconName = 'refresh'
$systemDir = Add-Button '在资源管理器打开' 757 18 178 $exchangePage
$systemDir.IconName = 'external'
foreach ($button in $upDir,$reloadDir,$systemDir) { $button.Anchor = 'Top,Right' }
$changeDirectory = Add-Button '更改目录' 808 62 127 $exchangePage
$changeDirectory.IconName = 'folder'
$changeDirectory.Anchor = 'Top,Right'
$changeDirectory.Visible = [bool]$BridgeWindow
$changeDirectory.Add_Click({
    if ($script:trayAction) { return }
    $chooser = New-Object Windows.Forms.FolderBrowserDialog
    try {
        $chooser.Description = '选择桌面和 Photoshop 共用的交接目录。原目录中的任务和图片不会移动。'
        $chooser.SelectedPath = $root
        if ($chooser.ShowDialog($form) -ne 'OK') { return }
        if ([BridgeDirectory]::Same($chooser.SelectedPath,$root)) { return }
        [BridgeDirectory]::Choose($chooser.SelectedPath)
        Start-TrayAction 'Restart'
    } catch {
        [void][Windows.Forms.MessageBox]::Show($form,$_.Exception.GetBaseException().Message,'更改交接目录失败')
    } finally { $chooser.Dispose() }
})
$dirPath = Add-Label $root 24 62 770 32 $exchangePage
$dirPath.Anchor = 'Top,Left,Right'
$dirPath.AutoEllipsis = $true
$dirPath.ForeColor = $theme.Muted
$filesTitle = Add-Label '目录内容' 24 104 210 32 $exchangePage
$filesTitle.IconName = 'folder'
$gridTitle = Add-Label '成图' 274 104 480 32 $exchangePage
$gridTitle.IconName = 'grid'
$filesTitle.Font = $gridTitle.Font = $headingFont
$dirFiles = New-Object Windows.Forms.ListBox
$dirFiles.SetBounds(24,144,232,478)
$dirFiles.BorderStyle = 'None'
$dirFiles.IntegralHeight = $false
$dirFiles.Anchor = 'Top,Bottom,Left'
$exchangePage.Controls.Add($dirFiles)
$grid = New-Object Windows.Forms.FlowLayoutPanel
$grid.SetBounds(274,144,661,478)
$grid.Anchor = 'Top,Bottom,Left,Right'
$grid.AutoScroll = $true
$grid.BackColor = $theme.Canvas
$exchangePage.Controls.Add($grid)
$gridPrev = Add-Button '上一页' 727 640 98 $exchangePage
$gridPrev.IconName = 'prev'
$gridNext = Add-Button '下一页' 837 640 98 $exchangePage
$gridNext.IconName = 'next'
$gridNext.Anchor = $gridPrev.Anchor = 'Bottom,Right'
$dirHelp = Add-Label '双击进入文件夹，单击成图放大预览' 24 638 560 36 $exchangePage
$dirHelp.Anchor = 'Bottom,Left,Right'
$dirHelp.Font = $smallFont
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
                    [void]$dirFiles.Items.Add($prefix + (Format-BridgeTaskName $item.Name))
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
            # Tiles are created after the form has already been scaled for display DPI.
            $dpi = [BridgeGlass]::Density
            for ($i=$browser.page*12; $i -lt $count -and $i -lt ($browser.page+1)*12; $i++) {
                $file = $album.files[$i]
                $tile = Add-Button $file.LastWriteTime.ToString('MM-dd  HH:mm:ss') 0 0 ([int](150*$dpi)) $grid
                $tile.Height = [int](146*$dpi)
                $tile.IsGalleryTile = $true
                $tile.Tag = $file.FullName
                $tile.Font = $smallFont
                $tile.TextImageRelation = 'ImageAboveText'
                $tile.FlatAppearance.BorderSize = 0
                [BridgeGlass]::Round($tile,12,$false)
                try { [void](Set-PreviewImage $tile $file ([int](104*$dpi))) } catch { $tile.Text = '图片暂不可用'; $tile.Enabled = $false }
                $tooltip.SetToolTip($tile,(Format-BridgeTaskName $file.Name))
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
    else { $dirHelp.Text = "$(Format-BridgeTaskName $item.Name)   ·   $($item.Length) 字节" }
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
    if ($file.BaseName -cmatch '^(?:PSB|ps bridge|psgpt)-\d{13}-[a-f0-9]+$' -and (Test-Path -LiteralPath (Join-Path $candidate 'pending-placement'))) {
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
    $placed=if($job){Get-AlbumRecord (Join-Path $job 'placed.json')}
    $options=if($placed.options){$placed.options}elseif($recipe.placementOptions){$recipe.placementOptions}else{[pscustomobject]@{align=$true;mask='auto'}}
    $options | Add-Member NoteProperty match $true -Force
    $options | Add-Member NoteProperty repaired $false -Force
    $options | Add-Member NoteProperty session ([string]$recipe.photoshopSession) -Force
    $options | Add-Member NoteProperty series ([string]$recipe.series) -Force
    if(!$job -and $recipe.kind -eq 'edit'){throw '缺少原任务蒙版，请先恢复原任务。'}
    if($task.kind -eq 'selection'){
        $kind='selection'
        $b=$task.bounds
        $range=@($b.left,$b.top,$b.right,$b.bottom) -join ','
    }
    $values = @($file.FullName,$rw,$rh,$job,[int]$recipe.documentId,[int]$recipe.documentWidth,[int]$recipe.documentHeight,$kind,$range,$file.BaseName,[string]$recipe.presetName,[string]$service,$options)
    $jsx = ConvertTo-Json -InputObject $archiveScript -Compress
    $photoshop = New-Object -ComObject Photoshop.Application
    try {
        $json = ConvertTo-Json -InputObject $values -Compress -Depth 12
        $js = '(function(){var f=new File('+ $jsx +');f.encoding="UTF-8";if(!f.open("r"))throw Error("JSX");var src=f.read();f.close();var old=$.global.PSGPT;try{eval(src);return $.global.PSGPT.placeArchive.apply(null,'+$json+');}finally{$.global.PSGPT=old;}}())'
        $reply = $photoshop.DoJavaScript($js)
    } finally { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($photoshop) }
    if (!$reply.StartsWith('OK|')) { throw "置入失败 $reply" }
    $parts=$reply.Split('|')
    if($job -and $parts.Length -ge 7){
        $receipt=@{session=$options.session;parentId=[int]$parts[7];roundId=[int]$parts[8];documentId=[int]$parts[1];layerId=[int]$parts[2];name=[Uri]::UnescapeDataString($parts[3]);warning=$parts[4];colorStatus=$parts[5];colorPreview=($parts[6] -eq '1');options=$options;placedAt=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}
        $dest=Join-Path $job 'placed.json'
        $temp=$dest+'.'+[guid]::NewGuid().ToString('N')
        [IO.File]::WriteAllText($temp,($receipt | ConvertTo-Json -Depth 12))
        if([IO.File]::Exists($dest)){[IO.File]::Replace($temp,$dest,[NullString]::Value)}else{[IO.File]::Move($temp,$dest)}
    }
    $detail=if($parts.Length -ge 7){@($parts[4],$parts[5]) -join ' '}else{$parts[1]}
    return "已置入 Photoshop，成图可回看。 $detail"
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

