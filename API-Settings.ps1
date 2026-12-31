function Show-ApiSettings($owner) {
    . (Join-Path $PSScriptRoot 'Vault.ps1')
    $file = Join-Path $env:LOCALAPPDATA 'PS-GPT-Bridge\api.json'
    $config = [ordered]@{}
    if (Test-Path -LiteralPath $file) {
        $saved = Read-BridgeConfig $file | ConvertFrom-Json
        foreach ($property in $saved.PSObject.Properties) { $config[$property.Name] = $property.Value }
    }
    $builtins = [ordered]@{ openai='OpenAI'; deepseek='DeepSeek'; gemini='Gemini'; grs='GRS API'; aji='阿吉 AI'; runninghub='RunningHub'; jimeng='即梦官方 API'; jimengWeb='即梦网页端'; jimengProxy='即梦兼容 API'; momo='墨墨代理'; custom='自定义兼容 API' }
    $channels = [ordered]@{}
    $removed = @($config.removedProviders | Where-Object { $null -ne $_ -and $builtins.Contains($_) })
    foreach ($id in @($builtins.Keys) + @($config.Keys | Where-Object { $_ -cmatch '^svc_[a-f0-9]{32}$' })) {
        if ($id -in $removed) { continue }
        $channels[$id] = if ($config[$id].displayName) { $config[$id].displayName } else { $builtins[$id] }
    }
    foreach ($id in @($layoutOrders.providers)) {
        if ($id -is [string] -and $channels.Contains($id)) {
            $name = $channels[$id]
            $channels.Remove($id)
            $channels.Add($id,$name)
        }
    }
    $bases = @{jimeng='https://visual.volcengineapi.com'; jimengWeb='https://jimeng.jianying.com'; aji='https://ai.ajiai.top/v1'; runninghub='https://www.runninghub.cn'; openai='https://api.openai.com/v1'; deepseek='https://api.deepseek.com'; gemini='https://generativelanguage.googleapis.com/v1beta/openai'}
    $defaults = @{openai='gpt-4.1-mini'; deepseek='deepseek-flash'; gemini='gemini-4-hydrogen'}
    $dialog = New-Object Windows.Forms.Form
    $dialog.Text = 'PS Bridge · API 设置'
    $dialog.ClientSize = [Drawing.Size]::new(720, 620)
    $dialog.StartPosition = 'CenterParent'
    $dialog.FormBorderStyle = 'FixedDialog'
    $dialog.MaximizeBox = $false
    $dialog.MinimizeBox = $false
    $dialog.AutoScaleMode = 'None'
    $dialog.Font = $owner.Font
    $dialog.BackColor = $theme.Canvas
    $dialog.ForeColor = $theme.Text
    $sidebar = New-Object Windows.Forms.Panel
    $sidebar.SetBounds(0,0,164,620)
    $sidebar.BackColor = $theme.Navigation
    $dialog.Controls.Add($sidebar)
    $caption = Add-Label 'AI 供应商' 17 16 138 34 $sidebar
    $caption.Font = $headingFont
    $caption.ForeColor = $theme.Text
    $providerList = New-Object BridgeOrderList
    $providerList.SetBounds(10,60,144,330)
    $providerList.IntegralHeight = $false
    $providerList.HorizontalScrollbar = $true
    $providerList.BorderStyle = 'None'
    $providerList.BackColor = $theme.Navigation
    $providerList.Font = $smallFont
    $providerList.AccessibleName = '选择供应商'
    $sidebar.Controls.Add($providerList)
    $providerUp = Add-Button '上移' 10 412 68 $sidebar
    $providerUp.IconName = 'up'
    $providerDown = Add-Button '下移' 86 412 68 $sidebar
    $providerDown.IconName = 'down'
    function Move-Provider($step) {
        $pos = $providerList.SelectedIndex
        $dest = $pos+$step
        if ($pos -lt 0 -or $dest -lt 0 -or $dest -ge $channels.Count) { return }
        $id = @($channels.Keys)[$pos]
        $ids = @($channels.Keys)
        $ordered = [Collections.ArrayList]::new([object[]]$ids)
        $moving = $ordered[$pos]
        $ordered.RemoveAt($pos)
        $ordered.Insert($dest,$moving)
        $ids = $ordered.ToArray()
        try {
            Save-LayoutOrder 'providers' $ids
            $state.updating = $true
            $name = $channels[$id]
            $channels.Remove($id)
            $channels.Insert($dest,$id,$name)
            $providerList.Items.RemoveAt($pos)
            $providerList.Items.Insert($dest,$name)
            $providerList.SelectedIndex = $dest
            $hint.Text = '供应商顺序已保存。'
        } catch { $hint.Text = '排序失败。'+$_.Exception.Message }
        finally { $state.updating = $false }
    }
    $providerList.MoveRow=[Action[int,int]]{param($from,$to) Move-Provider ($to-$from)}
    $providerUp.Add_Click({ Move-Provider -1 })
    $providerDown.Add_Click({ Move-Provider 1 })
    $addProvider = Add-Button '添加供应商' 10 462 144 $sidebar
    $addProvider.IconName = 'plus'
    $removeProvider = Add-Button '删除供应商' 572 16 124 $dialog
    $removeProvider.IsDanger = $true
    $removeProvider.IconName = 'trash'
    $removeProvider.ForeColor = $theme.Error
    $removeProvider.FlatAppearance.BorderSize = 0
    $nameLabel = Add-Label '显示名称' 188 16 76 34 $dialog
    $serviceName = New-Object Windows.Forms.TextBox
    $serviceName.SetBounds(268,21,296,30)
    $serviceName.MaxLength = 48
    $serviceName.AccessibleName = '供应商显示名称'
    $dialog.Controls.Add($serviceName)

    $fieldOrder = @(Get-LayoutOrder 'apiFields')
    $fieldLabels = @{}
    function Add-ApiField($caption, $top, $type, $left = 190, $width = 506) {
        $rowIndex = [int](($top-64)/65)
        $top = 64+65*[array]::IndexOf($fieldOrder,$rowIndex)
        $label = Add-Label $caption $left $top $width 22 $dialog
        $fieldLabels[$caption] = $label
        $label.ForeColor = $theme.Text
        $box = if ($caption -eq 'API 密钥') { New-Object BridgeKeyField } elseif ($type -eq 'ComboBox') { New-Object BridgeCombo } else { New-Object "Windows.Forms.$type" }
        $box.AccessibleName = $caption
        $box.SetBounds($left, ($top + 28), $width, 30)
        $box.BackColor = $theme.Surface
        $box.ForeColor = $theme.Text
        $box.Font = [Drawing.Font]::new('Microsoft YaHei UI', 10)
        if ($type -eq 'ComboBox') {
            $box.FlatStyle = 'Flat'
            $box.DropDownWidth = 480
        } else {
            $box.BorderStyle = 'FixedSingle'
        }
        $dialog.Controls.Add($box)
        $box
    }
    $base = Add-ApiField 'API 基础地址 · HTTPS' 64 'TextBox'
    $key = Add-ApiField 'API 密钥' 129 'TextBox'
    $key.UseSystemPasswordChar = $true
    $chat = Add-ApiField '提示词优化模型' 194 'ComboBox'
    $secret = New-Object BridgeKeyField
    $secret.Bounds = $chat.Bounds
    $secret.Font = $chat.Font
    $secret.UseSystemPasswordChar = $true
    $secret.AccessibleName = 'Secret Key'
    $secret.Visible = $false
    $dialog.Controls.Add($secret)
    $image = Add-ApiField '出图模型' 259 'ComboBox'
    $proxy = Add-ApiField '全局 HTTP 代理（可选）' 324 'TextBox' 190 290
    $proxy.Text = [string]$config.proxy
    $budget = Add-ApiField 'Gemini 月预算（美元，可选）' 324 'TextBox' 494 202
    $budget.Text = [string]$config.gemini.monthlyBudgetUsd
    $hint = Add-Label '' 188 386 508 52 $dialog
    $hint.ForeColor = $theme.Muted
    $detect = Add-Button '检测模型' 190 462 118 $dialog
    $detect.IconName = 'spark'
    $save = Add-Button '保存设置' 578 462 118 $dialog -Primary
    $save.IconName = 'check'
    $close = Add-Button '关闭' 478 462 90 $dialog
    $close.Width = $save.Width = $detect.Width = 118
    Set-ButtonOrder 'apiActions' @($detect,$close,$save) @(190,450,578)
    foreach ($action in $detect,$close,$save) { $action.Top = 562 }
    # The usage controls have an opaque row, isolated from transparent form repaints.
    $usageRow = New-Object Windows.Forms.Panel
    $usageRow.SetBounds(188,440,508,44)
    $usageRow.BackColor = $theme.Surface
    $dialog.Controls.Add($usageRow)
    [BridgeGlass]::Round($usageRow,11,$true)
    $showUsage = New-Object BridgeToggle
    $showUsage.Text = '在概览和插件中显示用量'
    $showUsage.ForeColor = $theme.Text
    $showUsage.SetBounds(10,4,230,36)
    $usageRow.Controls.Add($showUsage)
    $limitLabel = Add-Label '月调用额度' 250 4 92 36 $usageRow
    $limitBox = New-Object Windows.Forms.NumericUpDown
    $limitBox.Maximum = 999999999
    $limitBox.SetBounds(348,10,148,26)
    $usageRow.Controls.Add($limitBox)
    $usageHint = Add-Label '填 0 仅统计用量，不限制调用。保存后可在助手概览和 PS「连接」页查看。' 190 488 505 54 $dialog
    $usageHint.ForeColor = $theme.Muted
    $appOptions = Add-Button '额度与用量' 10 516 144 $sidebar
    $appOptions.IconName = 'gauge'
    $displaySettings = @{}
    if ($config.serviceDisplay) {
        foreach ($prop in $config.serviceDisplay.PSObject.Properties) { $displaySettings[$prop.Name] = $prop.Value }
    }
    function Show-ServiceQuota {
        Store-ApiFields
        $popup = New-BridgeDialog '额度与用量' 752 576
        $captionText = Add-Label 'API 与客户端额度' 20 10 470 36 $popup
        $captionText.Font = $headingFont
        $refreshQuota = Add-Button '刷新用量' 604 12 122 $popup
        [void](Add-Label '首页显示  /  服务' 22 58 194 26 $popup)
        [void](Add-Label '平台额度与本机用量' 222 58 330 26 $popup)
        [void](Add-Label '月 / 总额度（次）' 565 58 165 26 $popup)
        $table = New-Object Windows.Forms.Panel
        $table.SetBounds(20,90,712,368)
        $table.AutoScroll = $true
        $table.BackColor = $theme.Surface
        $popup.Controls.Add($table)
        $fieldsByApp = @{}
        $y = 0
        $services = [ordered]@{}
        foreach ($id in $channels.Keys) { $services[$id] = $channels[$id] }
        $services['codex'] = 'GPT / Codex'
        $services['geminiApp'] = 'Gemini App'
        $tips = New-Object Windows.Forms.ToolTip
        foreach ($appId in $services.Keys) {
            $box = New-Object BridgeChip
            $box.Text = $services[$appId]
            $box.AutoEllipsis = $true
            $box.UseMnemonic = $false
            $box.Checked = [bool]$displaySettings[$appId].pinned
            $box.SetBounds(10,($y+3),182,29)
            $table.Controls.Add($box)
            $tips.SetToolTip($box,$box.Text)
            $kind = if ($appId -in 'codex','geminiApp') { '客户端' } else { 'API' }
            $tag = Add-Label $kind 30 ($y+34) 156 20 $table
            $tag.ForeColor = $theme.Muted
            $tag.Font = $smallFont
            $quotaInfo = Add-Label '' 202 ($y+4) 350 26 $table
            $quotaInfo.ForeColor = $theme.Accent
            $quotaInfo.AutoEllipsis = $true
            $totals = Add-Label '' 202 ($y+30) 350 30 $table
            $totals.Font = $smallFont
            $totals.AutoEllipsis = $true
            $capField = New-Object Windows.Forms.NumericUpDown
            $capField.Maximum = 999999999
            $capField.Value = [int]$displaySettings[$appId].cap
            $capField.SetBounds(560,($y+4),120,28)
            $totalField = New-Object Windows.Forms.NumericUpDown
            $totalField.Maximum = 999999999
            $totalField.Value = [int]$displaySettings[$appId].totalCap
            $totalField.SetBounds(560,($y+39),120,28)
            $tips.SetToolTip($capField,'本机月额度（次）')
            $tips.SetToolTip($totalField,'本机累计总额度（次）')
            $table.Controls.Add($totalField)
            $tokenQuota = New-Object BridgeToggle
            $tokenQuota.Text = '查询 New API 额度'
            $tokenQuota.ForeColor = $theme.Text
            $tokenQuota.SetBounds(12,($y+58),184,29)
            $tokenQuota.Visible = $appId -in 'momo','custom','jimengProxy' -or $appId -like 'svc_*'
            $tokenQuota.Checked = [bool]$displaySettings[$appId].tokenQuota
            $tips.SetToolTip($tokenQuota,'向已配置的同域 /api/usage/token/ 发送密钥查询余额，仅在确认供应商支持时开启。')
            $table.Controls.Add($tokenQuota)
            $quotaInfo.Height=42
            $totals.Top=$y+48
            $totals.Height=42
            $table.Controls.Add($capField)
            $fieldsByApp[$appId] = @($box,$capField,$quotaInfo,$totals,$totalField,$tokenQuota)
            $y += 94
        }
        function Update-QuotaTable {
            $snapshot = Read-BridgeState
            $fresh = $snapshot.updatedAt -and ([DateTimeOffset]::UtcNow-[DateTimeOffset]$snapshot.updatedAt).TotalSeconds -lt 20
            foreach ($appId in $fieldsByApp.Keys) {
                $row = $snapshot.imageCapabilities.serviceUsage | Where-Object { $_.id -eq $appId } | Select-Object -First 1
                $cells = $fieldsByApp[$appId]
                $summary = if (!$row) { '等待助手同步' } elseif (!$fresh) { '助手离线，显示上次统计' } else { $row.quota }
                if ($row.budget) { $summary += ' · '+$row.budget }
                $details = if (!$row) { '暂无统计' } elseif ($row.unavailable) { '本机统计不可用' } else {
                    $tokens = if ($row.reported) { ' · '+$row.tokens+' tokens' } else { '' }
                    "本月 $($row.current) 次 · 累计 $($row.total) 次$tokens"
                }
                if ($row.totalCap) { $details += " · 总剩余 $($row.totalLeft)/$($row.totalCap) 次" }
                if ($row.cap) { $details += " · 月剩余 $($row.left)/$($row.cap) 次" }
                $cells[2].Text = $summary
                $cells[3].Text = $details
                $tips.SetToolTip($cells[2],$summary)
                $tips.SetToolTip($cells[3],$details)
            }
        }
        $quotaTimer = New-Object Windows.Forms.Timer
        $quotaTimer.Interval = 2500
        $quotaTimer.Add_Tick({Update-QuotaTable})
        $quotaTimer.Start()
        $refreshQuota.Add_Click({ Request-QuotaRefresh; Update-QuotaTable })
        $info = Add-Label '上框为月额度，下框为累计总额度（本机调用次数，0 不限）。平台余额按支持情况刷新，使用已保存的配置。' 22 464 706 44 $popup
        $info.ForeColor = $theme.Muted
        [void](Add-Label '确定后，请回到 API 设置点击「保存设置」。' 22 516 430 36 $popup)
        $cancelQuota = Add-Button '取消' 488 516 108 $popup
        $cancelQuota.DialogResult = 'Cancel'
        $popup.CancelButton = $cancelQuota
        $okButton = Add-Button '确定' 606 516 120 $popup -Primary
        $okButton.DialogResult = 'OK'
        [BridgeGlass]::Surface($popup,$false)
        [BridgeGlass]::Style($popup)
        [BridgeGlass]::Round($table,14,$true)
        try {
            Update-QuotaTable
            if ($popup.ShowDialog($dialog) -eq 'OK') {
                foreach ($appId in $fieldsByApp.Keys) {
                    $displaySettings[$appId] = @{pinned=$fieldsByApp[$appId][0].Checked;cap=[int]$fieldsByApp[$appId][1].Value;totalCap=[int]$fieldsByApp[$appId][4].Value;tokenQuota=$fieldsByApp[$appId][5].Checked}
                }
                if ($state.provider) {
                    $showUsage.Checked = $displaySettings[$state.provider].pinned
                    $limitBox.Value = $displaySettings[$state.provider].cap
                }
                $hint.Text = '额度选项已更新，点击「保存设置」同步到双端。'
            }
        } finally { $quotaTimer.Dispose(); $tips.Dispose(); $popup.Dispose() }
    }
    $appOptions.Add_Click({ Show-ServiceQuota })
    $dialog.CancelButton = $close
    $close.DialogResult = 'Cancel'
    $state = @{ provider = ''; child = $null; output = $null; initial = @{} }
    $state.updating = $false
    $fieldMap = [ordered]@{ baseUrl = $base; apiKey = $key; model = $chat; imageModel = $image }
    function Show-GeminiKeyType {
        if ($state.provider -ne 'gemini') { return }
        if ($key.Text.Trim().StartsWith('AQ.')) {
            $hint.Text = '已识别 Gemini AQ. 授权密钥格式。请使用 Google 官方地址，点击「检测模型」验证。'
        } else { $hint.Text = '月预算仅用于估算本机桥接的剩余金额。实际扣费和余额请查看 AI Studio。' }
    }
    $key.Add_TextChanged({ if(!$state.updating){ Show-GeminiKeyType } })
    function Store-ApiFields {
        if (!$state.provider) { return }
        $provider = $state.provider
        $displaySettings[$provider] = @{pinned=$showUsage.Checked;cap=[int]$limitBox.Value;totalCap=[int]$displaySettings[$provider].totalCap;tokenQuota=[bool]$displaySettings[$provider].tokenQuota}
        $entry = $config[$provider]
        $label = $serviceName.Text.Trim()
        if ($label -and $label -cne $channels[$provider]) {
            if (!$entry) { $entry = [pscustomobject]@{} }
            $entry | Add-Member -NotePropertyName displayName -NotePropertyValue $label -Force
            $config[$provider] = $entry
            $channels[$provider] = $label
            $state.updating = $true
            $providerList.Items[([array]::IndexOf(@($channels.Keys),$provider))] = $label
            $state.updating = $false
        }
        if ($provider -eq 'jimeng' -and $secret.Text.Trim() -cne [string]$entry.secretKey) {
            if (!$entry) { $entry = [pscustomobject]@{} }
            $entry | Add-Member -NotePropertyName secretKey -NotePropertyValue $secret.Text.Trim() -Force
            $config[$provider] = $entry
        }
        foreach ($field in $fieldMap.Keys) {
            if ($provider -eq 'jimengWeb' -or ($provider -eq 'jimeng' -and $field -ne 'apiKey')) { continue }
            $value = $fieldMap[$field].Text.Trim()
            if ($value -ceq $state.initial[$field]) { continue }
            if (!$entry) { $entry = [pscustomobject]@{} }
            $entry | Add-Member -NotePropertyName $field -NotePropertyValue $value -Force
            $config[$provider] = $entry
        }
        if ($proxy.Text.Trim() -cne [string]$config.proxy) { $config['proxy'] = $proxy.Text.Trim() }
    }
    function Set-BudgetVisibility($provider) {
        $showBudget = $provider -eq 'gemini'
        $fieldLabels['Gemini 月预算（美元，可选）'].Visible = $showBudget
        $budget.Visible = $showBudget
        if ($budget.Parent -ne $dialog) {
            $budget.Parent.Visible = $showBudget
            $right = if ($showBudget) { $budget.Parent.Left - [Math]::Round(14*$dialog.Font.Height/20) } else { $budget.Parent.Right }
            $proxy.Parent.Width = $right - $proxy.Parent.Left
        }
    }
    function Set-JimengFields([bool]$official) {
        # Glass wraps each input in its own panel. Hide the frame too.
        $chat.Visible = !$official
        $secret.Visible = $official
        if ($chat.Parent -ne $dialog) { $chat.Parent.Visible = !$official }
        if ($secret.Parent -ne $dialog) { $secret.Parent.Visible = $official }
    }
    function Update-ApiFields($provider) {
        [BridgeEye]::Conceal($key)
        [BridgeEye]::Conceal($secret)
        Store-ApiFields
        $state.updating=$true
        $dialog.SuspendLayout()
        try {
            $state.provider = $provider
            $showUsage.Enabled = $limitBox.Enabled = [bool]$provider
            $showUsage.Checked = [bool]$displaySettings[$provider].pinned
            $limitBox.Value = [int]$displaySettings[$provider].cap
            $serviceName.Text = if ($provider) { $channels[$provider] } else { '' }
            $serviceName.Enabled = $detect.Enabled = $removeProvider.Enabled = [bool]$provider
            $budget.Enabled = $channels.Contains('gemini')
            Set-BudgetVisibility $provider
            if (!$provider) {
                foreach ($field in $fieldMap.Values) { $field.Enabled=$false; $field.Text='' }
                $secret.Text=''
                Set-JimengFields $false
                $hint.Text = '点击左下角添加兼容 API 或恢复内置供应商。'
                return
            }
            $entry = $config[$provider]
            $official = $provider -eq 'jimeng'
            $web = $provider -eq 'jimengWeb'
            $base.Enabled = !$official -and !$web
            $base.Text = if (!$official -and !$web -and $entry.baseUrl) { $entry.baseUrl } else { [string]$bases[$provider] }
            $key.Enabled = !$web
            $key.Text = [string]$entry.apiKey
            if ($chat.Items.Count) { $chat.Items.Clear() }
            if ($image.Items.Count) { $image.Items.Clear() }
            $chat.Text = if ($entry.model) { $entry.model } else { [string]$defaults[$provider] }
            $image.Enabled = !$official -and !$web -and $provider -ne 'deepseek'
            $image.Text = if ($official) { '即梦 4.0 · jimeng_t2i_v40' }
                elseif ($web) { '沿用网页图片模型 · 单张' }
                elseif ($entry.imageModel) { $entry.imageModel }
                elseif ($provider -eq 'openai') { 'gpt-image-2.6-sunburst' }
                elseif ($provider -eq 'gemini') { 'gemini-nano-banana-3' }
                elseif ($provider -eq 'runninghub') { 'rhart-image-n-g31-flash-official' }
                else { '' }
            $fieldLabels['API 密钥'].Text = if ($official) { 'Access Key ID' } else { 'API 密钥' }
            $fieldLabels['提示词优化模型'].Text = if ($official) { 'Secret Key' } else { '提示词优化模型' }
            Set-JimengFields $official
            $chat.Enabled = !$web
            $key.AccessibleName = $fieldLabels['API 密钥'].Text
            $secret.Text = if ($official) { [string]$entry.secretKey } else { '' }
            $detect.Text = if ($web) { '登录即梦' } elseif ($official) { '接口文档' } else { '检测模型' }
            foreach ($field in $fieldMap.Keys) { $state.initial[$field] = $fieldMap[$field].Text.Trim() }
            $hint.Text = if ($provider -eq 'gemini') { '月预算仅用于估算本机桥接的剩余金额。实际扣费和余额请查看 AI Studio。' }
                elseif ($official) { '使用火山引擎视觉服务密钥，仅出图。支持纯文本和 HTTPS 参考图网址。' }
                elseif ($web) { '使用独立浏览器登录。完成登录后请关闭该窗口，再从 PS 提交单张出图。' }
                elseif ($provider -eq 'jimengProxy') { '填写第三方 OpenAI 兼容地址与专用密钥，检测模型后选择即梦出图模型。' }
                elseif ($provider -eq 'aji') { '填写阿吉 AI 专用密钥后点击「检测模型」，分别选择优化和出图模型。' }
                elseif ($provider -eq 'runninghub') { '请填写 RunningHub 企业级共享 API Key。出图支持国内站和国际站。国内站可配置 LLM 优化模型。' }
                else { '可手动填写模型 ID，或点击「检测模型」从列表中选择。' }
            Show-GeminiKeyType
        } finally {
            $state.updating=$false
            $dialog.ResumeLayout($false)
        }
    }
    function Refresh-ServiceList($target) {
        $state.updating = $true
        $providerList.Items.Clear()
        foreach ($label in $channels.Values) { [void]$providerList.Items.Add($label) }
        if (!$target -and $channels.Count) { $target = @($channels.Keys)[0] }
        if ($target) { $providerList.SelectedIndex = [array]::IndexOf(@($channels.Keys),$target) }
        $state.updating = $false
        Update-ApiFields $target
    }
    $providerList.Add_SelectedIndexChanged({
        if (!$state.updating -and $providerList.SelectedIndex -ge 0) {
            $nextProvider=@($channels.Keys)[$providerList.SelectedIndex]
            if($state.provider -ne $nextProvider){Update-ApiFields $nextProvider}
        }
    })
    $serviceMenu = New-Object Windows.Forms.ContextMenuStrip
    $serviceMenu.Font = $owner.Font
    function Add-ServiceEntry($id) {
        Store-ApiFields
        $state.provider = ''
        if (!$id) {
            $id = 'svc_' + [guid]::NewGuid().ToString('N')
            $label = '新供应商'
            $n = 1
            while ($label -in $channels.Values) { $n++; $label = "新供应商 $n" }
            $config[$id] = [pscustomobject]@{displayName=$label}
            $channels[$id] = $label
        } else {
            $channels[$id] = $builtins[$id]
            $config['removedProviders'] = @($builtins.Keys | Where-Object { !$channels.Contains($_) })
        }
        Refresh-ServiceList $id
        $hint.Text = '兼容 OpenAI 格式。填写优化或出图模型后，对应服务会显示在插件中。'
        [void]$serviceName.Focus()
        $serviceName.SelectAll()
    }
    $addProvider.Add_Click({
        if ($channels.Count -ge 6 -and !@($builtins.Keys | Where-Object { !$channels.Contains($_) }).Count) { Add-ServiceEntry ''; return }
        $serviceMenu.Items.Clear()
        $newItem = $serviceMenu.Items.Add('添加 OpenAI 兼容 API')
        $newItem.Add_Click({ Add-ServiceEntry '' })
        foreach ($id in $builtins.Keys) {
            if ($channels.Contains($id)) { continue }
            $item = $serviceMenu.Items.Add('恢复 ' + $builtins[$id])
            $item.Tag = $id
            $item.Add_Click({ param($sender,$eventArgs) Add-ServiceEntry $sender.Tag })
        }
        $serviceMenu.Show($addProvider,0,$addProvider.Height)
    })
    function Remove-ServiceEntry {
        $id = $state.provider
        $state.provider = ''
        $channels.Remove($id)
        $displaySettings.Remove($id)
        $config.Remove($id)
        if ($id -eq 'gemini') { $budget.Text = '' }
        $config['removedProviders'] = @($builtins.Keys | Where-Object { !$channels.Contains($_) })
        Refresh-ServiceList ''
        $hint.Text = '已从列表移除。保存后生效，关闭可放弃更改。'
    }
    $removeProvider.Add_Click({
        if ([Windows.Forms.MessageBox]::Show($dialog, "保存后将删除「$($serviceName.Text)」的本地设置和密钥，是否继续？", '删除供应商','YesNo','Warning','Button2') -eq 'Yes') {
            Remove-ServiceEntry
        }
    })
    function Test-ServiceSettings($id,[switch]$DetectOnly) {
        $entry = $config[$id]
        if ($id -like 'svc_*' -and (!$entry.baseUrl -or (!$DetectOnly -and !$entry.model -and !$entry.imageModel))) {
            $hint.Text = "请为「$($channels[$id])」填写地址及至少一种模型。"
            return $false
        }
        if ($id -eq 'jimengProxy' -and !$entry.baseUrl -and ($DetectOnly -or $entry.apiKey -or $entry.imageModel -or $entry.model)) {
            $hint.Text = '请填写即梦第三方服务提供的 HTTPS 兼容地址。'
            return $false
        }
        if ($id -eq 'aji' -and $null -ne $entry.baseUrl -and !$entry.baseUrl) {
            $hint.Text = '请填写 AJI 的 HTTPS API 基础地址。'
            return $false
        }
        if ($entry.baseUrl) {
            $url = $null
            if (![uri]::TryCreate($entry.baseUrl,'Absolute',[ref]$url) -or $url.Scheme -ne 'https' -or $url.UserInfo -or $url.Query -or $url.Fragment) {
                $hint.Text = "「$($channels[$id])」需要不含密钥、查询和片段的 HTTPS 地址。"
                return $false
            }
            if ($id -eq 'runninghub' -and ($url.Host -notmatch '^(www\.)?runninghub\.(cn|ai)$' -or !$url.IsDefaultPort)) {
                $hint.Text = 'RunningHub 请填写官方 runninghub.cn 或 runninghub.ai 地址。'
                return $false
            }
        }
        return $true
    }
    Refresh-ServiceList ''
    $save.Add_Click({
        try {
            Store-ApiFields
            if ($state.provider -and !$serviceName.Text.Trim()) { $hint.Text = '请填写显示名称。'; return }
            if (@($channels.Values | Group-Object | Where-Object Count -gt 1).Count) { $hint.Text = '请使用不同的供应商名称。'; return }
            foreach ($id in $channels.Keys) { if (!(Test-ServiceSettings $id)) { return } }
            if ($budget.Enabled -and $budget.Text.Trim() -cne [string]$config.gemini.monthlyBudgetUsd) {
                $amount = $budget.Text.Trim()
                if ($amount -and ($amount -notmatch '^\d{1,9}(\.\d{1,4})?$' -or [double]$amount -le 0)) {
                    $hint.Text = '月预算请填写大于零的美元金额，或留空。'
                    return
                }
                if (!$config.gemini) { $config['gemini'] = [pscustomobject]@{} }
                $config.gemini | Add-Member -NotePropertyName monthlyBudgetUsd -NotePropertyValue $amount -Force
            }
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $file))
            $config['serviceDisplay'] = $displaySettings
            $temporary = $file + '.' + [guid]::NewGuid().ToString('N') + '.tmp'
            [IO.File]::WriteAllText($temporary, (Protect-BridgeConfig ($config | ConvertTo-Json -Depth 8)), [Text.UTF8Encoding]::new($false))
            if (Test-Path -LiteralPath $file) { [IO.File]::Replace($temporary, $file, [NullString]::Value) }
            else { [IO.File]::Move($temporary, $file) }
            $hint.Text = '设置已保存。下次任务会自动读取。'
        } catch { $hint.Text = '保存失败。请确认本地设置文件可写。' }
    })
    $detectProgress=[BridgeFeedback]::Progress($dialog,$detect)
    $detectProgress.Left=322
    $timer = New-Object Windows.Forms.Timer
    $timer.Interval = 250
    $timer.Add_Tick({
        if (!$state.child.HasExited -or !$state.output.IsCompleted) { return }
        $timer.Stop()
        $detectProgress.Visible=$false
        try {
            $reply = $state.output.GetAwaiter().GetResult() | ConvertFrom-Json
            if ($reply.error) { $hint.Text = [string]$reply.error; return }
            if (!$reply.models) { $hint.Text = '该渠道没有返回可用模型。'; return }
            foreach ($field in $chat,$image) {
                $current = $field.Text
                $field.Items.Clear()
                $models = if ($state.provider -eq 'runninghub' -and $field -eq $chat) { $reply.chatModels } else { $reply.models }
                if ($models) { $field.Items.AddRange([object[]]@($models)) }
                if ($field -eq $chat -and $models) {
                    $entry=$config[$state.provider]
                    if (!$entry) { $entry=[pscustomobject]@{}; $config[$state.provider]=$entry }
                    $entry | Add-Member NoteProperty chatModels @($models | Where-Object { $_ -is [string] -and $_.Length -le 160 } | Select-Object -First 250) -Force
                }
                $field.Text = $current
            }
            $hint.Text = if ($reply.publicList) { "GRS 公开列表共 $(@($reply.models).Count) 个模型，未验证密钥。请选择模型后保存。" }
                elseif ($state.provider -eq 'runninghub') { "RunningHub 账户已校验，已列出 $(@($reply.models).Count) 个插件支持的出图模型。请选择模型后保存。" }
                else { "检测到 $(@($reply.models).Count) 个模型。请选择所需模型后保存。" }
        } catch { $hint.Text = '模型检测未返回有效结果。' }
        finally {
            $state.child.Dispose()
            $state.child = $null
            $removeProvider.Enabled = $detect.Enabled = $sidebar.Enabled = $true
        }
    })
    $detect.Add_Click({
        try {
            Store-ApiFields
            if ($state.provider -eq 'jimengWeb') {
                $login = New-Object Diagnostics.ProcessStartInfo
                $login.FileName = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
                $login.Arguments = '"' + (Join-Path $PSScriptRoot 'Jimeng-Web.js') + '" --login'
                $login.UseShellExecute = $false
                $login.CreateNoWindow = $true
                [void][Diagnostics.Process]::Start($login)
                $hint.Text = '请在独立 Chrome 或 Edge 中登录即梦，登录后关闭该窗口。'
                return
            }
            if ($state.provider -eq 'jimeng') {
                [void][Diagnostics.Process]::Start('https://docs.volcengine.com/docs/jimeng-ai/jimeng-ai-image-generation-40-interface-documentation?lang=zh')
                return
            }
            if (!(Test-ServiceSettings $state.provider -DetectOnly)) { return }
            $info = New-Object Diagnostics.ProcessStartInfo
            $info.FileName = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
            $info.Arguments = '"' + (Join-Path $PSScriptRoot 'Bridge-API.js') + '" --models ' + $state.provider
            $info.UseShellExecute = $false
            $info.CreateNoWindow = $true
            $info.RedirectStandardInput = $true
            $info.RedirectStandardOutput = $true
            $info.StandardOutputEncoding = [Text.UTF8Encoding]::new($false)
            $state.child = [Diagnostics.Process]::Start($info)
            $state.output = $state.child.StandardOutput.ReadToEndAsync()
            $json = $config | ConvertTo-Json -Depth 8 -Compress
            $bytes = [Text.Encoding]::UTF8.GetBytes($json)
            $state.child.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
            $state.child.StandardInput.Close()
            $removeProvider.Enabled = $detect.Enabled = $sidebar.Enabled = $false
            $hint.Text = '正在请求模型列表…'
            $detectProgress.Begin()
            $timer.Start()
        } catch { $hint.Text = '无法启动模型检测，请检查 Node.js。' }
    })
    [BridgeGlass]::Surface($dialog,$false)
    [BridgeGlass]::Style($dialog)
    Set-JimengFields ($state.provider -eq 'jimeng')
    Set-BudgetVisibility $state.provider
    try { [void]$dialog.ShowDialog($owner) }
    finally {
        $serviceMenu.Dispose()
        $timer.Dispose()
        if ($state.child) {
            if (!$state.child.HasExited) { $state.child.Kill() }
            $state.child.Dispose()
        }
        $dialog.Dispose()
    }
}
