# Layout preferences live separately from API credentials and module visibility.
$layoutPath = Join-Path (Split-Path -Parent $homeFile) 'layout-order.json'
$layoutOrders = @{}
try {
    $savedOrders = [IO.File]::ReadAllText($layoutPath) | ConvertFrom-Json
    foreach ($property in $savedOrders.PSObject.Properties) { $layoutOrders[$property.Name] = @($property.Value) }
} catch {}
# Retire slot 5 (refresh) without renumbering saved sidebar entries. New entries are inserted before the bottom two slots.
$navItems = @($overview,$resultsButton,$openButton,$homeButton,$apiButton,
              $null,$guideButton,$feedbackButton,$authorText,$projectButton)
$requiredNavItems = @($feedbackButton,$authorText,$projectButton)
$defaultOrders = @{
    navigation = @(0,1,2,6,7,8,9,3,4)
    sections = @(3,0,1,2)
}
$layoutGroups = [ordered]@{
    navigation = @('侧边导航') + @($navItems | ForEach-Object {
        if ($null -eq $_) { '' } elseif ($_ -in $requiredNavItems) { $_.Text + '  · 常驻' } else { $_.Text }
    })
    sections = @('主页区域','状态卡片','交接目录与快捷入口','日志与成图','额度与累计用量')
    geminiLinks = @('Gemini API 操作','限额','余额','账单')
    albumActions = @('成图预览操作','复制','查看原图','删除缓存','重新生成','确认置入 PS')
    albumMenu = @('成图复制菜单','复制图片','复制文件','复制路径','复制提示词')
    albumPages = @('成图翻页','上一张','下一张')
    directory = @('交接目录工具','上一级','刷新','在资源管理器打开')
    directoryPages = @('目录翻页','上一页','下一页')
    apiFields = @('API 设置字段','API 基础地址','API 密钥','提示词优化模型','出图模型','代理与月预算')
    apiActions = @('API 设置操作','检测模型','关闭','保存设置')
    repeatMode = @('重新生成参考方式','复用原始参考图','仅使用提示词','用当前成图作参考')
    repeatActions = @('重新生成操作','取消','确认生成')
}
function Get-LayoutOrder($groupId,[switch]$Default) {
    $range = 0..($layoutGroups[$groupId].Count-2)
    if ($defaultOrders.ContainsKey($groupId)) { $range = $defaultOrders[$groupId] }
    $saved = @($layoutOrders[$groupId] | Where-Object {
        ($_ -is [int] -or $_ -is [long]) -and $_ -in $range
    } | ForEach-Object { [int]$_ } | Select-Object -Unique)
    if ($Default -or !$saved.Count) { return $range }
    $missing = @($range | Where-Object { $_ -notin $saved })
    if ($groupId -eq 'navigation' -and $saved.Count -eq 5 -and $missing.Count -and $missing[0] -eq 6) {
        return $saved[0..2] + $missing + $saved[3..4]
    }
    if ($groupId -eq 'sections' -and 3 -in $missing) { return $missing + $saved }
    return $saved + $missing
}
function Save-LayoutOrder($groupId,$sequence) {
    $candidate = $layoutOrders.Clone()
    $candidate[$groupId] = @($sequence)
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $layoutPath))
    $temp = $layoutPath + '.' + [guid]::NewGuid().ToString('N')
    [IO.File]::WriteAllText($temp,($candidate | ConvertTo-Json -Depth 4))
    if ([IO.File]::Exists($layoutPath)) { [IO.File]::Replace($temp,$layoutPath,[NullString]::Value) }
    else { [IO.File]::Move($temp,$layoutPath) }
    $layoutOrders[$groupId] = @($sequence)
}
function Set-ButtonOrder($groupId,$buttons,$positions) {
    $indices = @(Get-LayoutOrder $groupId)
    for ($i=0;$i -lt $indices.Count;$i++) {
        $control = $buttons[$indices[$i]]
        $control.Left = $positions[$i]
        $control.TabIndex = $i
    }
}
$originalCopyItems = @($copyMenu.Items)
function Set-NavigationOrder {
    $indices = @(Get-LayoutOrder 'navigation')
    $scale=$logo.Height/32.0
    $first=$brandVersion.Bottom+[int](17*$scale)
    $margin=[int](4*$scale)
    $step = [Math]::Min([int](48*$scale),[int][Math]::Floor(($navigation.Height-$first-$margin)/$indices.Count))
    $navigation.SuspendLayout()
    try {
        for ($i=0;$i -lt $indices.Count;$i++) {
            $control = $navItems[$indices[$i]]
            if ($control -in $requiredNavItems) { $control.Visible = $true }
            $control.Anchor = 'Top,Left'
            $control.Top = if ($i -lt $indices.Count-2) { ($first+$step*$i) } else { ($navigation.Height-$margin-$step*($indices.Count-$i)) }
            $control.Height = [Math]::Min([int](42*$scale),$step-2)
            $control.TabIndex = $i
        }
    } finally { $navigation.ResumeLayout() }
}
$navigation.Add_Resize({ if ($navigation.Height -gt 400) { Set-NavigationOrder } })
function Set-DesktopOrder {
    Set-NavigationOrder
    $links.SuspendLayout()
    $links.Controls.Clear()
    $linkItems = @($apiUsage,$billing,$spend)
    $col = 0
    foreach ($index in (Get-LayoutOrder 'geminiLinks')) {
        $links.Controls.Add($linkItems[$index],$col,0)
        $col++
    }
    $links.ResumeLayout()
    $scale=$cards.Height/182.0
    $edge=[int](24*$scale)
    $gap=[int](10*$scale)
    $albumWidth=[int](132*$scale)
    $stride=$albumWidth+$gap
    $albumButtons = @($copyButton,$viewOriginal,$clearButton,$retryButton,$placeButton)
    $indices = @(Get-LayoutOrder 'albumActions')
    for ($i=0;$i -lt 5;$i++) {
        $control = $albumButtons[$indices[$i]]
        $control.Anchor = if ($i -lt 3) { 'Bottom,Left' } else { 'Bottom,Right' }
        $control.Width = $albumWidth
        $control.Left = if ($i -lt 3) { $edge+$stride*$i } else { $gallery.ClientSize.Width-$edge-$albumWidth-$stride*(4-$i) }
        $control.TabIndex = 5+$i
    }
    $copyMenu.Items.Clear()
    foreach ($index in (Get-LayoutOrder 'albumMenu')) { [void]$copyMenu.Items.Add($originalCopyItems[$index]) }
    $pageButtons = @($previous,$nextImage)
    $indices = @(Get-LayoutOrder 'albumPages')
    $pageButtons[$indices[0]].Anchor = 'Top,Left'
    $pageButtons[$indices[1]].Anchor = 'Top,Right'
    Set-ButtonOrder 'albumPages' $pageButtons @($edge,($gallery.ClientSize.Width-$edge-$pageButtons[$indices[1]].Width))
    $right = $exchangePage.ClientSize.Width-$edge
    $tools = @($upDir,$reloadDir,$systemDir)
    $left = $right-$upDir.Width-$reloadDir.Width-$systemDir.Width-2*$gap
    foreach ($index in (Get-LayoutOrder 'directory')) {
        $tools[$index].Left = $left
        $left += $tools[$index].Width+$gap
    }
    Set-ButtonOrder 'directoryPages' @($gridPrev,$gridNext) @(($right-$gridNext.Width-$gridPrev.Width-[int](12*$scale)),($right-$gridNext.Width))
    Update-HomeLayout
}
function Show-OrderSettings($owner) {
    $layoutWindow = New-BridgeDialog '自定义排序' 440 466
    $orderSearch = New-Object BridgeSearch
    $orderSearch.SetBounds(24,12,392,42)
    $layoutWindow.Controls.Add($orderSearch)
    $scopeBox = New-Object BridgeCombo
    $scopeBox.DropDownStyle = 'DropDownList'
    $scopeBox.SetBounds(24,66,392,32)
    $layoutWindow.Controls.Add($scopeBox)
    $orderList = New-Object BridgeOrderList
    $orderList.SetBounds(24,108,254,220)
    $orderList.BorderStyle = 'None'
    $orderList.IntegralHeight = $false
    $orderList.Font = $smallFont
    $layoutWindow.Controls.Add($orderList)
    $moveUp = Add-Button '上移' 290 108 126 $layoutWindow
    $moveDown = Add-Button '下移' 290 154 126 $layoutWindow
    $defaultsButton = Add-Button '恢复本组默认' 290 214 126 $layoutWindow
    $doneButton = Add-Button '完成' 290 406 126 $layoutWindow -Primary
    $doneButton.DialogResult = 'OK'
    $orderHint = Add-Label '' 24 338 392 60 $layoutWindow
    $orderHint.ForeColor = $theme.Muted
    $scopeKeys = @($layoutGroups.Keys)
    foreach ($id in $scopeKeys) { [void]$scopeBox.Items.Add($layoutGroups[$id][0]) }
    function Show-OrderList($position) {
        $id = $scopeKeys[$scopeBox.SelectedIndex]
        $orderHint.Text = if ($id -eq 'navigation') {
            '标有「常驻」的三项可调整顺序，不能隐藏或删除。拖动或用箭头调整，自动保存。'
        } else { '拖动或用箭头调整，自动保存。主页卡片和日志的顺序在主页组件中调整。' }
        $orderList.Items.Clear()
        foreach ($index in (Get-LayoutOrder $id)) { [void]$orderList.Items.Add($layoutGroups[$id][$index+1]) }
        $orderList.SelectedIndex = $position
    }
    function Move-LayoutItem($step) {
        $id = $scopeKeys[$scopeBox.SelectedIndex]
        $sequence = @(Get-LayoutOrder $id)
        $pos = $orderList.SelectedIndex
        $dest = $pos+$step
        if (!$step) { $sequence = @(Get-LayoutOrder $id -Default); $dest = 0 }
        elseif ($pos -lt 0 -or $dest -lt 0 -or $dest -ge $sequence.Count) { return }
        else {
            $ordered = [Collections.ArrayList]::new([object[]]$sequence)
            $moving = $ordered[$pos]
            $ordered.RemoveAt($pos)
            $ordered.Insert($dest,$moving)
            $sequence = $ordered.ToArray()
        }
        try {
            Save-LayoutOrder $id $sequence
            Set-DesktopOrder
            Show-OrderList $dest
        } catch { $orderHint.Text = $_.Exception.Message }
    }
    $scopeBox.Add_SelectedIndexChanged({ Show-OrderList 0 })
    $orderList.MoveRow=[Action[int,int]]{param($from,$to) Move-LayoutItem ($to-$from)}
    function Update-OrderSearch {
        if($orderSearch.Field.Composing){return}
        $query=$orderSearch.Field.Text.Trim()
        if(!$query){Show-OrderList 0;return}
        foreach($key in $scopeKeys){
            $group=$layoutGroups[$key]
            $items=@(Get-LayoutOrder $key)
            for($i=0;$i -lt $items.Count;$i++){
                if(([string]$group[0]).IndexOf($query,[StringComparison]::OrdinalIgnoreCase) -ge 0 -or
                   ([string]$group[$items[$i]+1]).IndexOf($query,[StringComparison]::OrdinalIgnoreCase) -ge 0){
                    $scopeBox.SelectedIndex=[array]::IndexOf($scopeKeys,$key)
                    Show-OrderList $i
                    return
                }
            }
        }
        $orderHint.Text='没有匹配的分组或选项。'
    }
    $orderSearch.Field.Add_TextChanged({ Update-OrderSearch })
    $orderSearch.Field.Add_CompositionChanged({ if(!$orderSearch.Field.Composing){Update-OrderSearch} })
    $moveUp.Add_Click({ Move-LayoutItem -1 })
    $moveDown.Add_Click({ Move-LayoutItem 1 })
    $defaultsButton.Add_Click({ Move-LayoutItem 0 })
    $scopeBox.SelectedIndex = 0
    [BridgeGlass]::Surface($layoutWindow,$false)
    [BridgeGlass]::Style($layoutWindow)
    try { [void]$layoutWindow.ShowDialog($owner) } finally { $layoutWindow.Dispose() }
}
Set-DesktopOrder
