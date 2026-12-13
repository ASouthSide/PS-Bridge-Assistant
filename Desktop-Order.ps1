# Layout preferences live separately from API credentials and module visibility.
$layoutPath = Join-Path (Split-Path -Parent $homeFile) 'layout-order.json'
$layoutOrders = @{}
try {
    $savedOrders = [IO.File]::ReadAllText($layoutPath) | ConvertFrom-Json
    foreach ($property in $savedOrders.PSObject.Properties) { $layoutOrders[$property.Name] = @($property.Value) }
} catch {}
$layoutGroups = [ordered]@{
    navigation = @('侧边导航','运行概览','成图预览','交接目录','主页设置','API 设置')
    sections = @('主页区域','状态卡片','交接目录与快捷入口','日志与成图')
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
function Get-LayoutOrder($groupId) {
    $range = 0..($layoutGroups[$groupId].Count-2)
    @($layoutOrders[$groupId] | Where-Object { $_ -is [int] -or $_ -is [long] } | Where-Object { $_ -in $range } | ForEach-Object { [int]$_ }) + $range | Select-Object -Unique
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
function Set-DesktopOrder {
    $navItems = @($overview,$resultsButton,$openButton,$homeButton,$apiButton)
    $indices = @(Get-LayoutOrder 'navigation')
    for ($i=0;$i -lt 5;$i++) {
        $control = $navItems[$indices[$i]]
        $control.Anchor = if ($i -lt 3) { 'Top,Left' } else { 'Bottom,Left' }
        $control.Top = if ($i -lt 3) { 74+48*$i } else { $navigation.Height-56-48*(4-$i) }
        $control.TabIndex = $i
    }
    $links.SuspendLayout()
    $links.Controls.Clear()
    $linkItems = @($apiUsage,$billing,$spend)
    $col = 0
    foreach ($index in (Get-LayoutOrder 'geminiLinks')) {
        $links.Controls.Add($linkItems[$index],$col,0)
        $col++
    }
    $links.ResumeLayout()
    $albumButtons = @($copyButton,$viewOriginal,$clearButton,$retryButton,$placeButton)
    $indices = @(Get-LayoutOrder 'albumActions')
    for ($i=0;$i -lt 5;$i++) {
        $control = $albumButtons[$indices[$i]]
        $control.Anchor = if ($i -lt 3) { 'Bottom,Left' } else { 'Bottom,Right' }
        $control.Width = 132
        $control.Left = if ($i -lt 3) { 24+142*$i } else { $gallery.Width-156-142*(4-$i) }
        $control.TabIndex = 5+$i
    }
    $copyMenu.Items.Clear()
    foreach ($index in (Get-LayoutOrder 'albumMenu')) { [void]$copyMenu.Items.Add($originalCopyItems[$index]) }
    $pageButtons = @($previous,$nextImage)
    $indices = @(Get-LayoutOrder 'albumPages')
    $pageButtons[$indices[0]].Anchor = 'Top,Left'
    $pageButtons[$indices[1]].Anchor = 'Top,Right'
    Set-ButtonOrder 'albumPages' $pageButtons @(24,($gallery.Width-114))
    $right = $exchangePage.Width-24
    $tools = @($upDir,$reloadDir,$systemDir)
    $left = $right-352
    foreach ($index in (Get-LayoutOrder 'directory')) {
        $tools[$index].Left = $left
        $left += $tools[$index].Width+10
    }
    Set-ButtonOrder 'directoryPages' @($gridPrev,$gridNext) @(($right-196),($right-92))
    Update-HomeLayout
}
function Show-OrderSettings($owner) {
    $layoutWindow = New-BridgeDialog '自定义排序' 440 466
    $scopeBox = New-Object Windows.Forms.ComboBox
    $scopeBox.DropDownStyle = 'DropDownList'
    $scopeBox.SetBounds(24,28,392,32)
    $layoutWindow.Controls.Add($scopeBox)
    $orderList = New-Object Windows.Forms.ListBox
    $orderList.SetBounds(24,82,254,248)
    $orderList.BorderStyle = 'None'
    $orderList.IntegralHeight = $false
    $layoutWindow.Controls.Add($orderList)
    $moveUp = Add-Button '上移' 290 82 126 $layoutWindow
    $moveDown = Add-Button '下移' 290 130 126 $layoutWindow
    $defaultsButton = Add-Button '恢复本组默认' 290 198 126 $layoutWindow
    $doneButton = Add-Button '完成' 290 406 126 $layoutWindow -Primary
    $doneButton.DialogResult = 'OK'
    $orderHint = Add-Label '移动后自动保存。主页卡片和日志的顺序在主页组件中调整。' 24 338 392 60 $layoutWindow
    $orderHint.ForeColor = $theme.Muted
    $scopeKeys = @($layoutGroups.Keys)
    foreach ($id in $scopeKeys) { [void]$scopeBox.Items.Add($layoutGroups[$id][0]) }
    function Show-OrderList($position) {
        $id = $scopeKeys[$scopeBox.SelectedIndex]
        $orderList.Items.Clear()
        foreach ($index in (Get-LayoutOrder $id)) { [void]$orderList.Items.Add($layoutGroups[$id][$index+1]) }
        $orderList.SelectedIndex = $position
    }
    function Move-LayoutItem($step) {
        $id = $scopeKeys[$scopeBox.SelectedIndex]
        $sequence = @(Get-LayoutOrder $id)
        $pos = $orderList.SelectedIndex
        $dest = $pos+$step
        if (!$step) { $sequence = 0..($sequence.Count-1); $dest = 0 }
        elseif ($pos -lt 0 -or $dest -lt 0 -or $dest -ge $sequence.Count) { return }
        else { $sequence[$pos],$sequence[$dest] = $sequence[$dest],$sequence[$pos] }
        try {
            Save-LayoutOrder $id $sequence
            Set-DesktopOrder
            Show-OrderList $dest
        } catch { $orderHint.Text = $_.Exception.Message }
    }
    $scopeBox.Add_SelectedIndexChanged({ Show-OrderList 0 })
    $moveUp.Add_Click({ Move-LayoutItem -1 })
    $moveDown.Add_Click({ Move-LayoutItem 1 })
    $defaultsButton.Add_Click({ Move-LayoutItem 0 })
    $scopeBox.SelectedIndex = 0
    [BridgeGlass]::Surface($layoutWindow,$false)
    [BridgeGlass]::Style($layoutWindow)
    try { [void]$layoutWindow.ShowDialog($owner) } finally { $layoutWindow.Dispose() }
}
Set-DesktopOrder
