$results = Join-Path $root 'results'
$album = @{files=@();stamp='';selected='';latest='';busy=$false;pending='';nextScan=[datetime]::MinValue}
$gallery = New-Object BridgeImagePage
$gallery.Bounds = $workspace.Bounds
$gallery.Anchor = $workspace.Anchor
$gallery.BackColor = $theme.Canvas
$gallery.Visible = $false
$form.Controls.Add($gallery)
$galleryTitle = Add-Label '成图预览' 24 14 260 40 $gallery
$galleryTitle.Font = $displayFont
$folderButton = Add-Button '打开成图目录' 795 18 140 $gallery
$folderButton.IconName = 'folder'
$folderButton.Anchor = 'Top,Right'
$compareButton = Add-Button '放大对比' 653 18 132 $gallery
$compareButton.IconName = 'compare'
$compareButton.Anchor = 'Top,Right'
$compareButton.Enabled = $false
$previous = Add-Button '上一张' 24 66 96 $gallery
$previous.IconName = 'prev'
$nextImage = Add-Button '下一张' 839 66 96 $gallery
$nextImage.IconName = 'next'
$nextImage.Anchor = 'Top,Right'
$resultSelect = New-Object BridgeCombo
$resultSelect.DropDownStyle = 'DropDownList'
$resultSelect.FlatStyle = 'Flat'
$resultSelect.SetBounds(130,70,699,28)
$resultSelect.Anchor = 'Top,Left,Right'
$resultSelect.AccessibleName = '成图记录'
$gallery.Controls.Add($resultSelect)
$picture = New-Object Windows.Forms.PictureBox
$picture.SizeMode = 'Zoom'
$picture.BackColor = $theme.Surface
$picture.SetBounds(24,114,911,354)
$picture.Anchor = 'Top,Bottom,Left,Right'
$gallery.Controls.Add($picture)
$emptyView = Add-Label '暂无成图，生成完成后将自动显示在这里。' 0 0 200 40 $picture
$emptyView.Dock = 'Fill'
$emptyView.TextAlign = 'MiddleCenter'
$emptyView.ForeColor = $theme.Muted
$filmstrip = New-Object BridgeFilmstrip
$filmstrip.SetBounds(24,478,911,82)
$filmstrip.Anchor = 'Bottom,Left,Right'
$filmstrip.Font = $smallFont
$gallery.Controls.Add($filmstrip)
$filmstrip.Add_SelectedIndexChanged({
    if (!$album.busy -and $filmstrip.SelectedIndex -ge 0 -and $filmstrip.SelectedIndex -lt $resultSelect.Items.Count -and $resultSelect.SelectedIndex -ne $filmstrip.SelectedIndex) {
        $resultSelect.SelectedIndex = $filmstrip.SelectedIndex
    }
})
$imageInfo = Add-Label '' 24 568 911 26 $gallery
$imageInfo.Anchor = 'Bottom,Left,Right'
$imageInfo.AutoEllipsis = $true
$imageInfo.Font = $smallFont
$imageInfo.ForeColor = $theme.Muted
$notice = Add-Label '' 24 596 911 32 $gallery
$notice.Anchor = 'Bottom,Left,Right'
$notice.Font = $smallFont
$notice.ForeColor = $theme.Accent
$notice.AutoEllipsis = $true
$copyButton = Add-Button '复制选项' 24 640 112 $gallery
$copyButton.IconName = 'copy'
$viewOriginal = Add-Button '查看原图' 146 640 112 $gallery
$viewOriginal.IconName = 'eye'
$clearButton = Add-Button '删除缓存' 268 640 112 $gallery
$clearButton.IsDanger = $true
$clearButton.IconName = 'trash'
$clearButton.ForeColor = $theme.Error
foreach ($btn in $copyButton,$viewOriginal,$clearButton) { $btn.Anchor = 'Bottom,Left' }
$placeButton = Add-Button '确认置入 PS' 791 640 144 $gallery -Primary
$placeButton.IconName = 'layers'
$placeButton.Anchor = 'Bottom,Right'
$placeButton.Enabled = $false
$retryButton = Add-Button '重新生成' 651 640 128 $gallery
$retryButton.IconName = 'refresh'
$retryButton.Anchor = 'Bottom,Right'
$resultsButton.Add_Click({ Show-BridgePage $true })
$folderButton.Add_Click({
    try {
        [void][IO.Directory]::CreateDirectory($results)
        Start-Process -FilePath explorer.exe -ArgumentList ('"' + $results + '"')
    } catch { $notice.Text = $_.Exception.Message }
})
function New-BridgeDialog($caption,$width,$height) {
    $window = New-Object Windows.Forms.Form
    $window.Text = "PS Bridge · $caption"
    $window.ClientSize = [Drawing.Size]::new($width,$height)
    $window.StartPosition = 'CenterParent'
    $window.FormBorderStyle = 'FixedDialog'
    $window.MaximizeBox = $window.MinimizeBox = $false
    $window.BackColor = $theme.Canvas
    $window.ForeColor = $theme.Text
    $window.Font = $form.Font
    $window
}
function Get-AlbumRecord($file) {
    try { [IO.File]::ReadAllText($file) | ConvertFrom-Json } catch { $null }
}
function Get-Recipe($entry) {
    if (!$entry -or $entry.BaseName -cnotmatch '^(?:PSB|ps bridge|psgpt)-\d{13}-[a-f0-9]+$') { return }
    foreach ($file in @((Join-Path $root ($entry.BaseName + '\task.json')),[IO.Path]::ChangeExtension($entry.FullName,'.json'))) {
        $record = Get-AlbumRecord $file
        if ($record.id -ceq $entry.BaseName) { return $record }
    }
}
function Get-AlbumImageSize($entry) {
    try {
        $stream = [IO.File]::Open($entry.FullName,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::ReadWrite)
        try {
            $header = [byte[]]::new(24)
            if ($stream.Read($header,0,$header.Length) -ne $header.Length -or
                [BitConverter]::ToString($header,0,8) -ne '89-50-4E-47-0D-0A-1A-0A' -or
                [Text.Encoding]::ASCII.GetString($header,12,4) -cne 'IHDR') { return '尺寸未知' }
            [array]::Reverse($header,16,4)
            [array]::Reverse($header,20,4)
            $width = [BitConverter]::ToUInt32($header,16)
            $height = [BitConverter]::ToUInt32($header,20)
            if ($width -and $height) { return "$width×$height" }
            return '尺寸未知'
        } finally { $stream.Dispose() }
    } catch { return '尺寸未知' }
}
function Get-AlbumTitlePart($value,$fallback) {
    $part = ([string]$value -replace '[\x00-\x1f_]+',' ').Trim()
    if (!$part) { return $fallback }
    return $part.Substring(0,[Math]::Min(60,$part.Length))
}
function Get-AlbumDisplayTitle($entry) {
    if ($entry.BaseName -cnotmatch '^(?:PSB|ps bridge|psgpt)-\d{13}-[a-f0-9]+$') { return $entry.BaseName }
    $recipe = Get-Recipe $entry
    $service = $recipe.providerName
    if (!$service) {
        $names = @{codex='Codex';geminiApp='Gemini App';gemini='Gemini API';openai='OpenAI API';grs='GRS API'
            aji='阿吉 AI';jimeng='即梦官方 API';jimengWeb='即梦网页端';jimengProxy='即梦兼容 API';momo='墨墨代理'}
        if ($recipe.provider -and $names.ContainsKey($recipe.provider)) { $service = $names[$recipe.provider] }
        else { $service = $recipe.provider }
    }
    $preset = Get-AlbumTitlePart $recipe.presetName '自定义'
    $service = Get-AlbumTitlePart $service '未知渠道'
    $prefix=if($entry.BaseName -cmatch '^PSB-'){'PSB'}else{'AI插件生成'}
    return ($prefix+'_{0}_{1}_{2}_{3}') -f $preset,(Get-AlbumImageSize $entry),$service,($entry.BaseName -replace '^(?:PSB|ps bridge|psgpt)-','')
}
function Set-PreviewImage($box,$entry,$limit) {
    $old = $box.Image
    $box.Image = $null
    if ($old) { $old.Dispose() }
    if (!$entry) { return }
    $img = [Drawing.Image]::FromFile($entry.FullName)
    try {
        $scale = [Math]::Min(1.0,$limit / [Math]::Max($img.Width,$img.Height))
        $w = [Math]::Max(1,[int]($img.Width*$scale))
        $h = [Math]::Max(1,[int]($img.Height*$scale))
        $box.Image = [Drawing.Bitmap]::new($img,$w,$h)
        return "$($img.Width) × $($img.Height) px"
    } finally { $img.Dispose() }
}
function Show-AlbumEntry {
    $idx = $resultSelect.SelectedIndex
    $entry = if ($idx -ge 0) { $album.files[$idx] }
    $album.selected = $entry
    $previous.Enabled = $idx -gt 0
    $nextImage.Enabled = $idx -ge 0 -and $idx -lt ($album.files.Count - 1)
    $resultSelect.Enabled = $clearButton.Enabled = [bool]$entry
    $emptyView.Text = '暂无成图，生成完成后将自动显示在这里。'
    $imageInfo.Text = ''
    try {
        $dims = Set-PreviewImage $picture $entry 2048
        if ($entry) {
            $imageInfo.Text = "$($idx+1) / $($album.files.Count)     $dims     $([Math]::Round($entry.Length/1MB,2)) MB     $(Format-BridgeTaskName $entry.Name)"
        }
    } catch { $emptyView.Text = '预览加载失败，请检查原图。' }
    $emptyView.Visible = !$picture.Image
    if ($filmstrip -and $filmstrip.SelectedIndex -ne $idx) { $filmstrip.SelectedIndex = $idx }
    $placeButton.Enabled = $copyButton.Enabled = $viewOriginal.Enabled = $compareButton.Enabled = [bool]$picture.Image
    $retryButton.Enabled = [bool]$picture.Image -and !$album.pending
}
$resultSelect.Add_SelectedIndexChanged({ if (!$album.busy) { Show-AlbumEntry } })
$previous.Add_Click({ $resultSelect.SelectedIndex-- })
$nextImage.Add_Click({ $resultSelect.SelectedIndex++ })
function Update-ResultList([switch]$Force) {
    if ($album.busy -or (!$Force -and [datetime]::UtcNow -lt $album.nextScan)) { return }
    $album.nextScan = [datetime]::UtcNow.AddSeconds(2)
    try {
        if ($album.pending) {
            $progress = Get-AlbumRecord (Join-Path $root ($album.pending + '\status.json'))
            if ($progress.message) { $notice.Text = $progress.message }
            if ($progress.stage -in 'done','error','cancelled') {
                $album.pending = ''
                $retryButton.Enabled = [bool]$picture.Image
            }
        }
        $stamp = [IO.Directory]::GetLastWriteTimeUtc($results).Ticks
        if (!$Force -and $album.stamp -eq $stamp) { return }
        $items = @(Get-ChildItem -LiteralPath $results -File -Filter '*.png' -ErrorAction SilentlyContinue |
            Where-Object { !($_.Attributes -band [IO.FileAttributes]::ReparsePoint) } | Sort-Object LastWriteTimeUtc -Descending)
        $album.busy = $true
        $index = 0
        $resultSelect.BeginUpdate()
        try {
            $resultSelect.Items.Clear()
            $album.files = $items
            foreach ($entry in $items) {
                $n = $resultSelect.Items.Add((Get-AlbumDisplayTitle $entry) + '    ·    ' + $entry.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))
                if ($entry.Name -eq $album.selected.Name -and ($gallery.Visible -or $album.latest -eq $items[0].Name)) { $index = $n }
            }
            if ($items.Count) { $resultSelect.SelectedIndex = $index }
            if ($filmstrip) {
                $fPaths = [string[]]@($items | ForEach-Object { $_.FullName })
                $fCaps = [string[]]@($items | ForEach-Object { $_.LastWriteTime.ToString('HH:mm') })
                $filmstrip.SetEntries($fPaths, $fCaps, $(if ($items.Count) { $index } else { -1 }))
            }
            $album.latest = $items[0].Name
            Show-AlbumEntry
            [void](Set-PreviewImage $latestPicture $items[0] 720)
            $latestEmpty.Visible = !$latestPicture.Image
            $album.stamp = $stamp
        } finally { $resultSelect.EndUpdate(); $album.busy = $false }
    } catch { $notice.Text = '读取成图失败。' + $_.Exception.Message; $album.stamp = $stamp }
}
$viewOriginal.Add_Click({
    try { Start-Process -FilePath $album.selected.FullName }
    catch { $notice.Text = '打开失败。' + $_.Exception.Message }
})
$picture.Add_DoubleClick({ if($compareButton.Enabled){$compareButton.PerformClick()} })
$copyMenu = New-Object Windows.Forms.ContextMenuStrip
$copyMenu.Font = $form.Font
[BridgeGlass]::Menu($copyMenu)
foreach ($label in '复制图片','复制文件','复制路径','复制提示词') {
    $copyItem = $copyMenu.Items.Add($label)
    $copyItem.Add_Click({
        param($sender,$eventArgs)
        try {
            $file = $album.selected.FullName
            switch ($sender.Text) {
                '复制图片' {
                    $original = [Drawing.Image]::FromFile($file)
                    $png = [IO.MemoryStream]::new([IO.File]::ReadAllBytes($file))
                    try {
                        $data = New-Object Windows.Forms.DataObject
                        $data.SetImage($original)
                        $data.SetData('PNG',$false,$png)
                        [Windows.Forms.Clipboard]::SetDataObject($data,$true,5,80)
                    } finally { $original.Dispose(); $png.Dispose() }
                }
                '复制文件' {
                    $paths = New-Object Collections.Specialized.StringCollection
                    [void]$paths.Add($file)
                    [Windows.Forms.Clipboard]::SetFileDropList($paths)
                }
                '复制路径' { [Windows.Forms.Clipboard]::SetText($file) }
                '复制提示词' {
                    $promptText = (Get-Recipe $album.selected).prompt
                    if (!$promptText) { $notice.Text = '这张成图没有保存提示词。'; return }
                    [Windows.Forms.Clipboard]::SetText($promptText)
                }
            }
            $notice.Text = '已' + $sender.Text
        } catch { $notice.Text = '复制失败。' + $_.Exception.Message }
    })
}
$copyButton.Add_Click({ $copyMenu.Show($copyButton,0,$copyButton.Height) })

function Get-ReferenceNames($recipe) {
    if ($recipe.kind -in 'layer','selection','edit') { 'reference.png' }
    if ($recipe.kind -eq 'edit') { 'selection.png' }
    foreach ($name in $recipe.attachments) {
        if ($name -cnotmatch '^attachment-[1-9]\d*\.(png|jpe?g|bmp)$') { throw '参考图名称无效。' }
        $name
    }
}
function Test-ReferenceFile($path) {
    $info = Get-Item -LiteralPath $path -ErrorAction SilentlyContinue
    return ($info -and !$info.PSIsContainer -and !($info.Attributes -band [IO.FileAttributes]::ReparsePoint) -and $info.Length -gt 0 -and $info.Length -le 20MB)
}
# Only compare against a known, surviving reference in this task's own
# exchange directory. Selection masks and arbitrary external paths are not originals.
function Get-AlbumCompareReference($entry) {
    if(!$entry -or $entry.BaseName -cnotmatch '^(?:PSB|ps bridge|psgpt)-\d{13}-[a-f0-9]+$'){return}
    $recipe=Get-Recipe $entry
    if(!$recipe){return}
    $directory=Join-Path $root $entry.BaseName
    $info=Get-Item -LiteralPath $directory -ErrorAction SilentlyContinue
    if(!$info -or !$info.PSIsContainer -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint)){return}
    try{$names=@(Get-ReferenceNames $recipe)}catch{return}
    foreach($name in $names){
        if($name -eq 'selection.png'){continue}
        $candidate=Join-Path $directory $name
        if(Test-ReferenceFile $candidate){
            return [pscustomobject]@{path=$candidate;label=if($name -eq 'reference.png'){'任务参考：PS 来源'}else{"任务参考：$name"}}
        }
    }
}
function Show-AlbumCompare($entry) {
    $reference=Get-AlbumCompareReference $entry
    $path=if($reference){$reference.path}else{''}
    $label=if($reference){$reference.label}else{''}
    $view=$null
    $win=New-BridgeDialog '放大与参考图对比' 850 570
    $win.FormBorderStyle='Sizable'
    $win.MinimumSize=[Drawing.Size]::new(660,440)
    try {
        try {$view=[BridgeCompareView]::new($entry.FullName,$path,$label)}
        catch {if(!$path){throw};$view=[BridgeCompareView]::new($entry.FullName,'','')}
        $hintHeader=Add-Label '缩放对比' 22 12 128 36 $win
        $hintHeader.Font=$displayFont
        $compareHelp=Add-Label '？' 156 17 28 28 $win
        $compareHelp.IconName='help'
        $compareHelp.Cursor=[Windows.Forms.Cursors]::Help
        $tooltip.SetToolTip($compareHelp,'滚轮缩放，两侧拖动同步；双击复位。预览最长边 4096 像素，完整成图请用查看原图。任务参考图不一定是完整原片。')
        $plus=Add-Button '放大' 420 12 92 $win
        $minus=Add-Button '缩小' 522 12 92 $win
        $reset=Add-Button '复位' 624 12 92 $win
        $done=Add-Button '关闭' 726 12 100 $win
        foreach($b in $plus,$minus,$reset,$done){$b.Anchor='Top,Right'}
        $view.SetBounds(24,62,802,484)
        $view.Anchor='Top,Bottom,Left,Right'
        $win.Controls.Add($view)
        $plus.Add_Click({$view.ZoomBy(1.25)})
        $minus.Add_Click({$view.ZoomBy(.8)})
        $reset.Add_Click({$view.ResetView()})
        $done.DialogResult='OK'
        [BridgeGlass]::Surface($win,$false)
        [BridgeGlass]::Style($win)
        [void]$win.ShowDialog($form)
    }finally{
        $win.Dispose()
        if($view -and !$view.IsDisposed){$view.Dispose()}
    }
}
$compareButton.Add_Click({
    if(!$album.selected){return}
    $album.busy=$true
    try{Show-AlbumCompare $album.selected}
    catch {$notice.Text='打开对比失败。'+$_.Exception.Message}
    finally {$album.busy=$false}
})
function Submit-RepeatTask($entry,$recipe,$provider,$content,$mode) {
    if (!$content.Trim()) { throw '请填写提示词。' }
    $id = 'PSB-' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + '-' + [guid]::NewGuid().ToString('N')
    $job = Join-Path $root $id
    $task = [ordered]@{id=$id;provider=$provider;providerName=$services[$provider];presetName=$recipe.presetName;prompt=$content.Trim();kind='text';model='default';attachments=@();confirmPlacement=$true}
    $files = @{}
    if ($recipe) {
        $task.series = if($recipe.series){$recipe.series}else{$entry.BaseName}
        $task.sourceTask = $entry.BaseName
        foreach ($key in 'size','quality','background','generationStrength','transparentFx','documentId','documentWidth','documentHeight','placementOptions','project','role','photoshopSession') { $task[$key] = $recipe.$key }
        if ($recipe.provider -ceq $provider) {
            foreach ($key in 'openaiModel','openaiQuality','codexModel','codexThinking','geminiModel','geminiThinking','runningHubModel','resolution','upscale4k','upscaleTarget','model') {
                $task[$key] = $recipe.$key
            }
        }
    }
    if ($mode -eq 'original') {
        $sourceFolder = Join-Path $root $entry.BaseName
        if ((Get-Item -LiteralPath $sourceFolder).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw '参考图目录异常。' }
        $task.kind = $recipe.kind
        $task.bounds = $recipe.bounds
        $task.attachments = @($recipe.attachments | Where-Object { $_ })
        foreach ($name in Get-ReferenceNames $recipe) { $files[$name] = Join-Path $sourceFolder $name }
    } elseif ($mode -eq 'result') {
        $task.attachments = @('attachment-1.png')
        $files['attachment-1.png'] = $entry.FullName
    }
    foreach ($file in $files.Values) {
        if (!(Test-ReferenceFile $file)) { throw '参考图已清理或超过 20 MB，请改选其他方式。' }
    }
    [void][IO.Directory]::CreateDirectory($job)
    try {
        foreach ($name in $files.Keys) { [IO.File]::Copy($files[$name],(Join-Path $job $name)) }
        [IO.File]::WriteAllText((Join-Path $job 'task.json'),($task | ConvertTo-Json -Depth 8))
        [IO.File]::WriteAllText((Join-Path $job 'ready'),'1')
    } catch {
        [IO.File]::WriteAllText((Join-Path $job 'cleanup'),'1')
        throw
    }
    $album.pending = $id
    $notice.Text = '已加入队列，生成完成后请在 Photoshop「待置入」中确认。'
    $retryButton.Enabled = $false
}
function Show-RepeatDialog($entry) {
    $recipe = Get-Recipe $entry
    $services = [ordered]@{codex='Codex';geminiApp='Gemini App'}
    $labels = @{openai='OpenAI';gemini='Gemini';grs='GRS API';aji='阿吉 AI';runninghub='RunningHub';jimeng='即梦官方 API';jimengWeb='即梦网页端';jimengProxy='即梦兼容 API';momo='墨墨代理';custom='自定义兼容 API'}
    foreach ($service in (Read-BridgeState).imageCapabilities.services) {
        if (!$service.image) { continue }
        $services[$service.id] = if ($service.name) { $service.name } else { $labels[$service.id] }
    }
    $sortedServices = [ordered]@{}
    foreach ($id in @('codex','geminiApp') + @($layoutOrders.providers) + @($services.Keys)) {
        if ($id -is [string] -and $services.Contains($id)) { $sortedServices[$id] = $services[$id] }
    }
    $services = $sortedServices
    $win = New-BridgeDialog '重新生成' 584 426
    $heading = Add-Label '重新生成' 22 16 300 36 $win
    $heading.Font = $displayFont
    [void](Add-Label '出图供应商' 24 63 240 24 $win)
    [void](Add-Label '参考方式' 288 63 268 24 $win)
    $serviceBox = New-Object BridgeCombo
    $modeBox = New-Object BridgeCombo
    $serviceBox.SetBounds(24,92,250,30)
    $modeBox.SetBounds(288,92,272,30)
    foreach ($box in $serviceBox,$modeBox) { $box.DropDownStyle = 'DropDownList'; $win.Controls.Add($box) }
    $serviceBox.Items.AddRange([object[]]@($services.Values))
    if ($recipe.provider) { $serviceBox.SelectedIndex = [array]::IndexOf(@($services.Keys),$recipe.provider) }
    $modes = [ordered]@{}
    $names = @(Get-ReferenceNames $recipe)
    if ($names.Count -and !@($names | Where-Object { !(Test-ReferenceFile (Join-Path $root ($entry.BaseName + '\' + $_))) }).Count) {
        $modes.original = '复用原始参考图'
    }
    $modes.text = '仅使用提示词'
    if ($entry.Length -le 20MB) { $modes.result = '用当前成图作参考' }
    $initialMode = @($modes.Keys)[0]
    $sortedModes = [ordered]@{}
    foreach ($index in (Get-LayoutOrder 'repeatMode')) {
        $modeId = @('original','text','result')[$index]
        if ($modes.Contains($modeId)) { $sortedModes[$modeId] = $modes[$modeId] }
    }
    $modes = $sortedModes
    $modeBox.Items.AddRange([object[]]@($modes.Values))
    $modeBox.SelectedIndex = [array]::IndexOf(@($modes.Keys),$initialMode)
    [void](Add-Label '提示词' 24 134 200 22 $win)
    $editor = New-Object Windows.Forms.TextBox
    $editor.Multiline = $true
    $editor.ScrollBars = 'Vertical'
    $editor.SetBounds(24,162,536,116)
    $editor.Text = [string]$recipe.prompt
    $win.Controls.Add($editor)
    $warning = Add-Label '将发送所选素材，可能消耗额度。原渠道沿用生成参数，切换渠道使用其默认模型。' 24 286 536 66 $win
    $warning.ForeColor = $theme.Warning
    if ($names.Count -and !$modes.original) { $warning.Text = '原参考图已清理，请确认参考方式。' + $warning.Text }
    $upscale = if ($recipe.upscaleTarget -in '4K','8K') { $recipe.upscaleTarget } elseif ($recipe.upscale4k) { '4K' }
    if ($upscale) { $warning.Text += " 原渠道将请求 ${upscale} 放大。" }
    $send = Add-Button '确认生成' 436 366 124 $win -Primary
    $cancel = Add-Button '取消' 326 366 100 $win
    $cancel.Width = 124
    Set-ButtonOrder 'repeatActions' @($cancel,$send) @(302,436)
    $cancel.DialogResult = 'Cancel'
    $win.CancelButton = $cancel
    $send.Add_Click({
        try {
            if ($serviceBox.SelectedIndex -lt 0) { $warning.Text = '请先选择出图供应商。'; return }
            if (!(Test-BridgeLock)) { $warning.Text = '请先在运行概览启动 PS Bridge。'; return }
            Submit-RepeatTask $entry $recipe (@($services.Keys)[$serviceBox.SelectedIndex]) $editor.Text (@($modes.Keys)[$modeBox.SelectedIndex])
            $win.DialogResult = 'OK'
        } catch { $warning.Text = $_.Exception.Message }
    })
    [BridgeGlass]::Surface($win,$false)
    [BridgeGlass]::Style($win)
    try { [void]$win.ShowDialog($form) } finally { $win.Dispose() }
}
$retryButton.Add_Click({
    $album.busy = $true
    try { Show-RepeatDialog $album.selected }
    catch { $notice.Text = $_.Exception.Message }
    finally { $album.busy = $false }
})
function Clear-AlbumCache($entry,[bool]$recycle) {
    if ($entry.BaseName -cmatch '^(?:PSB|ps bridge|psgpt)-\d{13}-[a-f0-9]+$') {
        $job = Join-Path $root $entry.BaseName
        if ([IO.Directory]::Exists($job)) {
            if ((Get-Item -LiteralPath $job).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw '任务目录异常。' }
            $progress = Get-AlbumRecord (Join-Path $job 'status.json')
            if ($progress.stage -notin 'done','error','cancelled') { throw '任务正在处理中，请稍后重试。' }
            if(Test-Path -LiteralPath (Join-Path $job 'keep-cache')){throw '请先在插件的连接页中打开成图缓存，取消锁定。'}
            if($progress.stage -ne 'done'){throw '仅已完成的成图可移入回收站。'}
            $mode=if($recycle){'1'}else{'keep-archive'}
            [IO.File]::WriteAllText((Join-Path $job 'evict-image-cache'),$mode)
            [BridgeFeedback]::Recycled($gallery,'已提交清理请求')
            $notice.Text='已提交回收请求，可在插件连接页的成图缓存中恢复。'
            return
        }
        $sidecar = [IO.Path]::ChangeExtension($entry.FullName,'.json')
        if (!$recycle) { $notice.Text='只有归档副本，无待清理任务。'; return }
    }
    if ($recycle) {
        Add-Type -AssemblyName Microsoft.VisualBasic
        [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($entry.FullName,'OnlyErrorDialogs','SendToRecycleBin','ThrowException')
        [BridgeFeedback]::Recycled($gallery,'成图已移入回收站')
    }
    $notice.Text = if ($recycle) { '已清理缓存，成图已移到回收站。' } else { '已提交缓存清理，成图备份已保留。' }
}
$clearButton.Add_Click({
    $album.busy = $true
    try {
        $id=$album.selected.BaseName
        if($id -cmatch '^(?:PSB|ps bridge|psgpt)-\d{13}-[a-f0-9]+$'){
            $job=Join-Path $root $id
            $lockPathForImage=Join-Path $job 'keep-cache'
            if([IO.File]::Exists($lockPathForImage)){
                if(((Get-Item -LiteralPath $job).Attributes -bor (Get-Item -LiteralPath $lockPathForImage).Attributes) -band [IO.FileAttributes]::ReparsePoint){throw '任务目录异常。'}
                $answer=[Windows.Forms.MessageBox]::Show($form,'当前成图已锁定。是否取消锁定并继续选择删除范围？','取消锁定','YesNo','Question','Button2')
                if($answer -eq 'Yes'){
                    [IO.File]::Delete($lockPathForImage)
                    $notice.Text='已取消锁定。'
                } else { return }
            }
        }
        $tip = "将清理当前任务的参考图和提示词，取消该图待置入状态。是否同时将成图备份移到回收站？"
        $tip += [Environment]::NewLine + '是：同时移走成图    否：只清缓存    取消：不做更改'
        $answer = [Windows.Forms.MessageBox]::Show($form,$tip,'删除当前成图缓存','YesNoCancel','Warning','Button3')
        if ($answer -ne 'Cancel') { Clear-AlbumCache $album.selected ($answer -eq 'Yes') }
    } catch { $notice.Text = $_.Exception.Message }
    finally { $album.busy = $false; Update-ResultList -Force }
})
