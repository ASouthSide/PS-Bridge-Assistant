function Find-CodexExecutable {
    $command = Get-Command codex.exe -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($command) { return $command.Source }

    $packages = Get-AppxPackage -Name OpenAI.Codex -ErrorAction SilentlyContinue |
        Sort-Object Version -Descending
    foreach ($package in $packages) {
        if (!$package.InstallLocation) { continue }
        $candidate = Join-Path $package.InstallLocation 'app\resources\codex.exe'
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
    }
    throw '未找到 Codex。请确认当前 Windows 用户已安装 Codex 桌面版或 Codex CLI。'
}