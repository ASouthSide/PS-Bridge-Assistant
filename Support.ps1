$projectUrl='https://github.com/ASouthSide/PS-Bridge-Assistant'
$surveyUrl='https://wj.qq.com/s2/29048082/ou0c/'
function Request-QuotaRefresh {
    if ($refreshMeters.Busy) { return }
    $path=Join-Path $root 'quota-refresh.request'
    try {
        try { [IO.File]::Open($path,'CreateNew','Write').Dispose() }
        catch [IO.IOException] { if (!(Test-Path -LiteralPath $path)) { throw } }
        $script:quotaRequested=[DateTimeOffset]::UtcNow
        $refreshMeters.Busy=$true
        $tooltip.SetToolTip($refreshMeters,'正在刷新额度…')
        Request-CodexUsageRefresh
    } catch {
        $script:quotaRequested=$null
        $refreshMeters.Busy=$false
        $tooltip.SetToolTip($refreshMeters,'刷新失败，点击重试')
        $tooltip.Show('无法请求刷新，请检查交接目录和助手状态。',$refreshMeters,-200,-32,3200)
    }
}
function Update-QuotaButton($state) {
    if (!$script:quotaRequested) { return }
    $elapsed=([DateTimeOffset]::UtcNow-$script:quotaRequested).TotalSeconds
    $done=$false
    if ($elapsed -ge 1 -and $state.updatedAt -and !(Test-Path -LiteralPath (Join-Path $root 'quota-refresh.request'))) {
        try { $done=([DateTimeOffset]$state.updatedAt -gt $script:quotaRequested) } catch {}
    }
    if (!$done -and $elapsed -lt 45) { return }
    $script:quotaRequested=$null
    $refreshMeters.Busy=$false
    $tooltip.SetToolTip($refreshMeters,$(if($done){'刷新额度'}else{'刷新超时，点击重试'}))
    if(!$done -and $refreshMeters.Visible){$tooltip.Show('未收到刷新结果，请检查桥接状态。',$refreshMeters,-190,-32,3200)}
}
function Show-BridgeHelp {
    $win=New-BridgeDialog '反馈与帮助' 488 366
    $heading=Add-Label ("PS Bridge  v"+$bridgeVersion) 24 12 430 42 $win
    $heading.Font=$displayFont
    [void](Add-Label '制作人  南城pp' 24 56 420 30 $win)
    $survey=Add-Button '填写反馈问卷' 24 102 209 $win -Primary
    $survey.Add_Click({Start-Process -FilePath $surveyUrl})
    $qq=Add-Button '复制 QQ 群号 894822156' 244 102 218 $win
    $qq.Add_Click({[Windows.Forms.Clipboard]::SetText('894822156');$qq.Text='群号已复制'})
    $mail=Add-Button '邮件反馈   2170224306@qq.com' 24 155 438 $win
    $mail.Add_Click({Start-Process -FilePath 'mailto:2170224306@qq.com'})
    $project=Add-Button 'GitHub · PS Bridge' 24 208 438 $win
    $project.Add_Click({Start-Process -FilePath $projectUrl})
    $tips=Add-Label '反馈时请隐藏密钥、个人路径和图片中的隐私信息。' 24 252 438 40 $win
    $tips.ForeColor=$theme.Muted
    $closeHelp=Add-Button '关闭' 350 306 112 $win
    $closeHelp.DialogResult='Cancel'
    $win.CancelButton=$closeHelp
    [BridgeGlass]::Surface($win,$false)
    [BridgeGlass]::Style($win)
    try{[void]$win.ShowDialog($form)}finally{$win.Dispose()}
}
function Show-BridgeGuide {
    $win=New-BridgeDialog '使用教程' 540 354
    $steps=@(
        @('打开 Photoshop 面板','如果刚安装，请保存工作并重启 Photoshop。打开「窗口 → 扩展功能（旧版）→ PS Bridge」。菜单名称会随 PS 版本变化。'),
        @('自动连接',"进入插件「连接」页，确认状态显示已连接。两端自动共用交接目录，可在任一端更改。当前目录为`r`n$root"),
        @('选择服务','在桌面助手「API 设置」中选供应商并保存密钥及模型。使用即梦网页端时先点「登录即梦」。使用客户端时需安装并登录对应客户端。'),
        @('准备提示词和素材','在「参考图」页选择来源。修图可选「使用提示词和图层参考」。回到「生成」，填写要求或套用预设。首次测试建议选用不含隐私的素材。'),
        @('生成、置入和回看','点击「生成并置入」，确认模型费用与上传内容。成图会自动置入原文档，可从「待置入」回看、定位原图层或重新置入。'),
        @('查看用量和获取帮助','在「API 设置 → 额度与用量」设置每月和累计提醒。点击运行概览右下角的圆形按钮刷新额度。需要帮助时可通过「反馈与帮助」联系制作人。')
    )
    $step=@{index=0}
    $count=Add-Label '' 28 18 300 28 $win
    $count.ForeColor=$theme.Accent
    $heading=Add-Label '' 28 60 484 48 $win
    $heading.Font=$displayFont
    $body=Add-Label '' 28 112 484 138 $win
    $skip=Add-Button '跳过教程' 28 286 108 $win
    $prev=Add-Button '上一步' 270 286 112 $win
    $next=Add-Button '下一步' 394 286 118 $win -Primary
    $skip.DialogResult='Cancel'
    $win.CancelButton=$skip
    $render={
        $i=$step.index
        $count.Text="使用教程    $($i+1) / $($steps.Count)"
        $heading.Text=$steps[$i][0]
        $body.Text=$steps[$i][1]
        $prev.Enabled=$i -gt 0
        $next.Text=if($i -eq $steps.Count-1){'完成'}else{'下一步'}
    }
    $prev.Add_Click({$step.index--;& $render})
    $next.Add_Click({if($step.index -eq $steps.Count-1){$win.Close()}else{$step.index++;& $render}})
    & $render
    [BridgeGlass]::Surface($win,$false)
    [BridgeGlass]::Style($win)
    try{[void]$win.ShowDialog($form)}finally{$win.Dispose()}
}
$refreshMeters=New-Object BridgeRefreshButton
$refreshMeters.SetBounds(905,646,42,42)
$refreshMeters.Anchor='Bottom,Right'
$workspace.Controls.Add($refreshMeters)
$tooltip.SetToolTip($refreshMeters,'刷新额度')
$refreshMeters.Add_Click({Request-QuotaRefresh})
$guideButton=Add-Button '使用教程' 10 266 180 $navigation
Set-NavigationItem $guideButton 0xE82D
$guideButton.Add_Click({Show-BridgeGuide})
$feedbackButton=Add-Button '反馈与帮助' 10 314 180 $navigation
Set-NavigationItem $feedbackButton 0xE939
$feedbackButton.Add_Click({Show-BridgeHelp})
$authorText=Add-Label '制作人  南城pp' 24 364 162 26 $navigation
$authorText.UseCompatibleTextRendering=$true
$authorText.Font=$smallFont
$authorText.ForeColor=$theme.Muted
$projectButton=Add-Button 'GitHub 项目' 10 398 180 $navigation
Set-NavigationItem $projectButton 0xE71B
$projectButton.Add_Click({Start-Process -FilePath $projectUrl})
