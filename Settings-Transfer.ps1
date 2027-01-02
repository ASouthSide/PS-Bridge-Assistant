function Invoke-SettingsTransfer($request,$base,$shared) {
    . (Join-Path $PSScriptRoot 'Vault.ps1')
    $request.local=Join-Path $env:LOCALAPPDATA 'PS-GPT-Bridge'
    $request.profile=Join-Path $env:APPDATA 'PS-GPT-Bridge'
    $request.root=$shared
    $vaultPath=Join-Path $request.local 'api.json'
    if($request.action -eq 'export' -and [IO.File]::Exists($vaultPath)){
        $request.api=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((Read-BridgeConfig $vaultPath)))
    }
    if($request.action -eq 'apply' -and $request.api){
        $request.sealed=Protect-BridgeConfig ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($request.api)))
        $request.Remove('api')
    }
    $nodePath=Join-Path $base 'runtime\node.exe'
    if(![IO.File]::Exists($nodePath)){
        if($BridgeWindow){throw 'Missing runtime'}
        $nodePath=(Get-Command node.exe -CommandType Application -ErrorAction Stop).Source
    }
    $info=[Diagnostics.ProcessStartInfo]::new($nodePath,'"' + (Join-Path $base 'Settings-Archive.js') + '"')
    $info.UseShellExecute=$false
    $info.CreateNoWindow=$true
    $info.RedirectStandardInput=$info.RedirectStandardOutput=$info.RedirectStandardError=$true
    $info.EnvironmentVariables.Remove('NODE_OPTIONS')
    $info.EnvironmentVariables.Remove('NODE_PATH')
    $process=[Diagnostics.Process]::Start($info)
    try {
        $output=$process.StandardOutput.ReadToEndAsync()
        $errors=$process.StandardError.ReadToEndAsync()
        $bytes=[Text.Encoding]::UTF8.GetBytes(($request | ConvertTo-Json -Compress))
        try {$process.StandardInput.BaseStream.Write($bytes,0,$bytes.Length)}
        finally {[Array]::Clear($bytes,0,$bytes.Length);$process.StandardInput.Close()}
        $process.WaitForExit()
        if($process.ExitCode -ne 0){throw 'Transfer failed'}
        return ($output.Result | ConvertFrom-Json)
    } finally { $process.Dispose() }
}
function Show-SettingsTransfer($owner,[bool]$loading,[string]$initialFile='') {
    $title=if($loading){'导入加密配置'}else{'导出加密配置'}
    $box=New-BridgeDialog $title 472 358
    $filePicker=if($loading){New-Object Windows.Forms.OpenFileDialog}else{New-Object Windows.Forms.SaveFileDialog}
    $filePicker.Filter='PS Bridge 加密配置 (*.psbridge)|*.psbridge'
    $filePicker.DefaultExt='psbridge'
    $filePicker.RestoreDirectory=$true
    if(!$loading){
        $filePicker.FileName='PS Bridge '+(Get-Date -Format 'yyyy-MM-dd')+'.psbridge'
        if([IO.Directory]::Exists('D:\')){$filePicker.InitialDirectory='D:\'}
    }
    $filePicker.Title=$title
    $caption=Add-Label $title 22 12 424 32 $box
    $caption.Font=$headingFont
    $message=if($loading){'选择自己信任的备份。导入后将重启助手，请先关闭 PS 插件面板并等待任务完成。'}else{'包含已保存的 API 密钥、布局、预设、提示词和提示音。密码至少 10 位，遗忘后无法找回。'}
    $note=Add-Label $message 22 48 428 48 $box
    $note.ForeColor=$theme.Muted
    $pickFile=Add-Button '选择文件' 338 102 110 $box
    $chosenFile=Add-Label '尚未选择文件' 22 103 302 34 $box
    $chosenFile.AutoEllipsis=$true
    if($loading -and $initialFile -and [IO.File]::Exists($initialFile)){
        $chosenFile.Tag=[IO.Path]::GetFullPath($initialFile)
        $chosenFile.Text=[IO.Path]::GetFileName($chosenFile.Tag)
        if($tooltip){$tooltip.SetToolTip($chosenFile,$chosenFile.Tag)}
    }
    $pickFile.Add_Click({
        if($filePicker.ShowDialog($box) -eq 'OK'){
            $chosenFile.Tag=$filePicker.FileName
            $chosenFile.Text=[IO.Path]::GetFileName($chosenFile.Tag)
        }
    })
    $fields=@()
    foreach($i in 0,1){
        if($i -and $loading){break}
        $y=158+46*$i
        [void](Add-Label @('配置密码','确认密码')[$i] 22 $y 92 30 $box)
        $field=New-Object BridgeKeyField
        $field.UseSystemPasswordChar=$true
        $field.MaxLength=256
        $field.SetBounds(119,$y,326,32)
        $box.Controls.Add($field)
        $fields+=$field
    }
    $tip=Add-Label $(if($loading -and $chosenFile.Tag){'已关联配置文件，请输入配置密码后点击「校验并导入」。'}else{''}) 22 242 426 46 $box
    $tip.ForeColor=$theme.Muted
    $back=Add-Button '取消' 184 300 108 $box
    $back.DialogResult='Cancel'
    $box.CancelButton=$back
    $go=Add-Button $(if($loading){'校验并导入'}else{'加密导出'}) 302 300 146 $box -Primary
    $box.AcceptButton=$go
    $go.Add_Click({
        if(!$chosenFile.Tag){$tip.Text='请先选择配置文件。';return}
        if($fields[0].Text.Trim().Length -lt 10){$tip.Text='请输入至少 10 位的配置密码。';return}
        if(!$loading -and ![string]::Equals($fields[0].Text,$fields[1].Text,[StringComparison]::Ordinal)){$tip.Text='两次输入的密码不一致。';return}
        $request=@{action='export';file=$chosenFile.Tag;password=$fields[0].Text}
        $go.Enabled=$false
        $box.UseWaitCursor=$true
        $tip.Text='正在本机处理…'
        $box.Refresh()
        try {
            if($loading){
                $request.action='inspect'
                $preview=Invoke-SettingsTransfer $request $PSScriptRoot $root
                $scope=if($preview.api){'含 API 密钥及服务地址'}else{'不含 API 密钥'}
                $question="将覆盖 $($preview.count) 项已保存配置（$scope）。未保存的调整会丢弃。交接目录保持不变。确认导入并重启助手吗？"
                $box.UseWaitCursor=$false
                if([Windows.Forms.MessageBox]::Show($box,$question,'确认导入','YesNo','Warning','Button2') -ne 'Yes'){$tip.Text='已取消，配置未更改。';return}
                if(Get-Process -Name 'PS Bridge Panel' -ErrorAction SilentlyContinue){$tip.Text='请先关闭 Photoshop 中的 PS Bridge 面板。';return}
                foreach($task in Get-ChildItem -LiteralPath $root -Directory | Where-Object {$_.Name -match '^(PSB|ps bridge|psgpt)-\d{13}-[a-f0-9]+$'}){
                    $stateFile=Join-Path $task.FullName 'status.json'
                    if((Test-Path -LiteralPath (Join-Path $task.FullName 'ready')) -and (!(Test-Path -LiteralPath $stateFile) -or ([IO.File]::ReadAllText($stateFile)|ConvertFrom-Json).stage -notin 'done','error','cancelled')){
                        $tip.Text='有生成任务正在处理，完成后请重试。';return
                    }
                }
                $request.action='apply'
                $request.hash=$preview.hash
                if($preview.api){$request.api=$preview.api}
                $box.UseWaitCursor=$true
            }
            $result=Invoke-SettingsTransfer $request $PSScriptRoot $root
            if(!$loading){[void][Windows.Forms.MessageBox]::Show($box,"已加密导出 $($result.count) 项配置。请分开保管密码与备份文件。",$title)}
            $box.DialogResult='OK'
        }catch{
            $tip.Text=if($request.action -eq 'inspect'){'校验失败。请检查密码或文件是否完整。'}else{'操作失败。请检查目标目录、文件占用和可用空间。'}
        }finally{
            $request.Clear()
            $go.Enabled=$true
            $box.UseWaitCursor=$false
        }
    })
    [BridgeGlass]::Surface($box,$false)
    [BridgeGlass]::Style($box)
    if($loading -and $chosenFile.Tag){ $box.Add_Shown({ $fields[0].Focus() }) }
    $imported=$false
    try {
        if($box.ShowDialog($owner) -eq 'OK' -and $loading){
            $imported=$true
            if($owner -and $owner -ne $form){$owner.DialogResult='Retry'}
        }
    }
    finally {foreach($field in $fields){$field.Clear()};$filePicker.Dispose();$box.Dispose()}
    return $imported
}
