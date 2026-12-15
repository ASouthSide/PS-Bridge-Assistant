param([Parameter(Mandatory)][int]$CepProcessId,[switch]$Once)
$ErrorActionPreference = 'Stop'

# CEP's renderer can launch the helper. Follow its ancestry to this panel's browser.
$browser = Get-CimInstance Win32_Process -Filter "ProcessId=$CepProcessId"
while ($browser -and $browser.Name -ieq 'CEPHtmlEngine.exe' -and $browser.CommandLine -match '(?:\s|")--type=') {
    $parentId = [int]$browser.ParentProcessId
    if (!$parentId -or $parentId -eq $browser.ProcessId) { return }
    $browser = Get-CimInstance Win32_Process -Filter "ProcessId=$parentId"
}
if (!$browser -or $browser.Name -ine 'CEPHtmlEngine.exe' -or
    $browser.CommandLine -notmatch 'local\.ps\.gpt\.bridge\.cep(?:\.panel)?(?![\w.\-])') { return }
$photoshop = Get-Process -Id $browser.ParentProcessId -ErrorAction SilentlyContinue
$cep = Get-Process -Id $browser.ProcessId -ErrorAction SilentlyContinue
if (!$cep -or !$photoshop -or $photoshop.ProcessName -ine 'Photoshop') { return }
$mutex = [Threading.Mutex]::new($false, "Local\PSBridge-ResizeGripper-$($cep.Id)")
$owned = $false
try {
    try { $owned = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned = $true }
    if (!$owned) { return }
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class PsBridgeResizeGripper {
    delegate bool VisitWindow(IntPtr window, IntPtr unused);
    [DllImport("user32.dll")] static extern bool EnumWindows(VisitWindow visit, IntPtr unused);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr root, VisitWindow visit, IntPtr unused);
    [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int capacity);

    static bool HasClass(IntPtr window, string expected) {
        var name = new StringBuilder(80);
        GetClassName(window, name, name.Capacity);
        return name.ToString() == expected;
    }

    public static int Hide(uint photoshop, uint browser) {
        var visited = new HashSet<IntPtr>();
        int hidden = 0;
        EnumWindows((root, _) => {
            uint pid;
            GetWindowThreadProcessId(root, out pid);
            if (pid != photoshop || !IsWindowVisible(root)) return true;
            EnumChildWindows(root, (window, ignored) => {
                if (!IsWindowVisible(window) || !HasClass(window, "OWL.ResizeGripper") || !visited.Add(window)) return true;
                IntPtr palette = GetParent(window);
                if (!HasClass(palette, "OWL.Palette")) return true;
                bool hasBridge = false;
                EnumChildWindows(palette, (view, unused) => {
                    uint owner;
                    GetWindowThreadProcessId(view, out owner);
                    hasBridge = owner == browser && (HasClass(view, "CefBrowserWindow") || HasClass(view, "Chrome_WidgetWin_0"));
                    return !hasBridge;
                }, IntPtr.Zero);
                if (hasBridge && ShowWindowAsync(window, 0)) hidden++;
                return true;
            }, IntPtr.Zero);
            return true;
        }, IntPtr.Zero);
        return hidden;
    }
}
'@
    do {
        $hidden = [PsBridgeResizeGripper]::Hide([uint32]$photoshop.Id,[uint32]$cep.Id)
        if ($Once) { $hidden; break }
        Start-Sleep -Milliseconds 500
    } while (!$cep.HasExited -and !$photoshop.HasExited)
} finally {
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
