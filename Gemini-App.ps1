param([Parameter(Mandatory)][string]$Job,[switch]$BackgroundWorker,[switch]$Probe,[int]$OwnerId)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.ComponentModel;
public static class BridgeGeminiWindow {
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
    struct Startup {
        public int cb;
        public string reserved,desktop,title;
        public int x,y,w,h,cols,rows,fill,flags;
        public short show,bytes;
        public IntPtr data,input,output,error;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Info { public IntPtr process,thread; public int pid,tid; }
    [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateDesktop(string name,IntPtr device,IntPtr mode,uint flags,uint access,IntPtr sa);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr h);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CreateProcess(string exe,StringBuilder args,IntPtr a,IntPtr b,bool inherit,uint flags,IntPtr env,string cwd,ref Startup si,out Info info);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h,uint ms);
    [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h,out int result);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern IntPtr GetThreadDesktop(uint id);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool GetUserObjectInformation(IntPtr h,int index,StringBuilder name,int size,out int needed);
    [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out int pid);
    [DllImport("user32.dll")] static extern IntPtr GetClipboardOwner();
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint msg,IntPtr w,IntPtr l);
    delegate bool Child(IntPtr h,IntPtr arg);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h,Child callback,IntPtr data);
    [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr h);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,StringBuilder text,int len);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h,int msg,IntPtr wp,string lp,int flags,int wait,out IntPtr result);
    public static string OpenFiles(IntPtr h,string files) {
        if(!OwnWindow(h)) return "wrong desktop";
        IntPtr edit=IntPtr.Zero,open=IntPtr.Zero;
        var trace=new StringBuilder();
        EnumChildWindows(h,delegate(IntPtr ctrl,IntPtr unused){
            var text=new StringBuilder(100);GetClassName(ctrl,text,100);
            int id=GetDlgCtrlID(ctrl),parent=GetDlgCtrlID(GetParent(ctrl));
            if(text.ToString()=="Edit" || text.ToString()=="Button")trace.Append(text+"="+id+"/"+parent+" ");
            if(text.ToString()=="Edit" && (parent==1148 || id==1148 || id==1001)) edit=ctrl;
            if(text.ToString()=="Button" && id==1)open=ctrl;
            return true;
        },IntPtr.Zero);
        if(edit==IntPtr.Zero || open==IntPtr.Zero || files.Length==0) return trace.ToString();
        IntPtr ok;
        if(SendMessageTimeout(edit,12,IntPtr.Zero,files,2,2500,out ok)==IntPtr.Zero || ok==IntPtr.Zero)return "write failed";
        return PostMessage(open,245,IntPtr.Zero,IntPtr.Zero)?"ok":"open failed";
    }
    const string Desk="PSBridgeGeminiWorkspace";
    static bool OnDesktop(uint tid) {
        int n; var name=new StringBuilder(256);
        return tid!=0 && GetUserObjectInformation(GetThreadDesktop(tid),2,name,512,out n) && name.ToString()==Desk;
    }
    public static bool IsWorker(){return OnDesktop(GetCurrentThreadId());}
    public static bool OwnWindow(IntPtr h){ int id; return h!=IntPtr.Zero && OnDesktop(GetWindowThreadProcessId(h,out id)); }
    public static bool OwnClipboard(){return OwnWindow(GetClipboardOwner());}
    public static int Start(string exe,string args,bool wait) {
        var desktop=CreateDesktop(Desk,IntPtr.Zero,IntPtr.Zero,0,0x01ff,IntPtr.Zero);
        if(desktop==IntPtr.Zero) throw new Win32Exception();
        try {
            var s=new Startup(); s.cb=Marshal.SizeOf(s);s.desktop=Desk;
            Info p;
            if(!CreateProcess(exe,new StringBuilder("\""+exe+"\" "+args),IntPtr.Zero,IntPtr.Zero,false,0x08000000,IntPtr.Zero,System.IO.Path.GetDirectoryName(exe),ref s,out p)) throw new Win32Exception();
            CloseHandle(p.thread);
            try {
                if(!wait) return p.pid;
                int code;
                if(WaitForSingleObject(p.process,610000)!=0 || !GetExitCodeProcess(p.process,out code)) throw new TimeoutException();
                return code;
            } finally { CloseHandle(p.process); }
        } finally { CloseDesktop(desktop); }
    }
}
'@
$report = Join-Path $Job 'app-status.txt'
if (!$BackgroundWorker) {
    try {
        $arguments = '-NoProfile -STA -WindowStyle Hidden -File "'+$PSCommandPath+'" -Job "'+$Job+'" -BackgroundWorker -OwnerId '+$PID
        if ($Probe) { $arguments += ' -Probe' }
        $exitCode = [BridgeGeminiWindow]::Start((Join-Path $PSHOME 'powershell.exe'),$arguments,$true)
        if ($exitCode -ne 0) {
            if (Test-Path -LiteralPath $report) { throw [IO.File]::ReadAllText($report) }
            throw 'Gemini 静默工作进程没有完成。'
        }
        if ($Probe) { [IO.File]::ReadAllText($report) }
        exit 0
    } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }
}
if (![BridgeGeminiWindow]::IsWorker()) { exit 1 }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
[void][BridgeGeminiWindow]::SetProcessDPIAware()
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$tree = [Windows.Automation.TreeScope]::Descendants
$all = [Windows.Automation.Condition]::TrueCondition
$invoke = [Windows.Automation.InvokePattern]::Pattern
$value = [Windows.Automation.ValuePattern]::Pattern
$expand = [Windows.Automation.ExpandCollapsePattern]::Pattern
$namespace = [Windows.Automation.AutomationElement]::RootElement
$task = Get-Content -LiteralPath (Join-Path $Job 'task.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$optimizing = $task.kind -eq 'optimize'
$geminiWindow = [IntPtr]::Zero

function Check-Job {
    if (!(Get-Process -Id $OwnerId -ErrorAction SilentlyContinue) -or (Test-Path -LiteralPath (Join-Path $Job 'cancel'))) {
        throw '已取消 Gemini App 任务。'
    }
}
function Wait-Gemini($action, [int]$seconds, [string]$errorText) {
    $deadline = [DateTime]::UtcNow.AddSeconds($seconds)
    do {
        Check-Job
        try { $result = & $action; if ($result) { return $result } }
        catch [System.Windows.Automation.ElementNotAvailableException] {}
        Start-Sleep -Milliseconds 400
    } while ([DateTime]::UtcNow -lt $deadline)
    throw $errorText
}
function Find-Control([string]$pattern, [string]$type = '') {
    foreach ($item in $app.FindAll($tree,$all)) {
        $current = $item.Current
        if (!$current.IsOffscreen -and $current.Name -match $pattern -and
            (!$type -or $current.ControlType.ProgrammaticName -eq "ControlType.$type")) { return $item }
    }
}
function Count-Attachments {
    @($app.FindAll($tree,$all) | Where-Object {
        $_.Current.ControlType -eq [Windows.Automation.ControlType]::Button -and
        !$_.Current.IsOffscreen -and $_.Current.Name -match '^移除附件|^Remove attachment'
    }).Count
}
function Click-MenuItem($control) {
    if ($control.GetSupportedPatterns() -contains $invoke) {
        $control.GetCurrentPattern($invoke).Invoke()
    } elseif ($control.GetSupportedPatterns() -contains [Windows.Automation.SelectionItemPattern]::Pattern) {
        $control.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    } else { throw 'Gemini 控件不支持后台调用，已停止以免打扰当前窗口。' }
}
function Get-GeminiFileDialog {
    $nested = Find-Control '^打开$|^Open$|^另存为$|^Save As$' 'Window'
    if ($nested -and $nested.Current.ClassName -eq '#32770') { return $nested }
    foreach ($window in $namespace.FindAll([Windows.Automation.TreeScope]::Children,$all)) {
        if ($window.Current.ClassName -eq '#32770' -and (Get-Process -Id $window.Current.ProcessId).Path -eq $process.Path) { return $window }
    }
}
function Upload-References($files) {
    if (!$files.Count) { return }
    $menu = Wait-Gemini { Find-Control '^上传和工具$|^Upload and tools$' 'Button' } 10 '未找到 Gemini 的上传菜单。'
    $menu.GetCurrentPattern($expand).Expand()
    Start-Sleep -Milliseconds 500
    $intro = Find-Control '^以后再说$|^Maybe later$|^Not now$' 'Button'
    if ($intro -and (Find-Control '^立即体验$|^Try it now$' 'Button')) {
        $intro.GetCurrentPattern($invoke).Invoke()
        $menu = Wait-Gemini { Find-Control '^上传和工具$|^Upload and tools$' 'Button' } 8 '关闭功能介绍后未找到 Gemini 上传菜单。'
        $menu.GetCurrentPattern($expand).Expand()
    }
    $upload = Wait-Gemini { Find-Control '^上传文件|^Upload files' 'MenuItem' } 8 '未找到 Gemini 的上传文件入口。'
    Click-MenuItem $upload
    $dialog = Wait-Gemini { Get-GeminiFileDialog } 10 'Gemini 没有打开本地文件选择器。'
    $quoted = if ($files.Count -eq 1) { [string]$files[0] } else { ($files | ForEach-Object { '"' + $_ + '"' }) -join ' ' }
    Start-Sleep -Milliseconds 450
    $handle=[IntPtr]$dialog.Current.NativeWindowHandle
    if ((Get-Process -Id $dialog.Current.ProcessId).Path -ne $process.Path -or [BridgeGeminiWindow]::OpenFiles($handle,$quoted) -ne 'ok') {
        throw '文件选择器不支持静默上传，未提交任务。'
    }
    Start-Sleep -Milliseconds 1600
    $second = Get-GeminiFileDialog
    if ($second -and (Get-Process -Id $second.Current.ProcessId).Path -eq $process.Path) {
        [void][BridgeGeminiWindow]::OpenFiles([IntPtr]$second.Current.NativeWindowHandle,$quoted)
        Start-Sleep -Milliseconds 1500
    }
    [void](Wait-Gemini { if (!(Get-GeminiFileDialog)) { $true } } 8 'Gemini 未接受选择的参考图。')
    [void](Wait-Gemini {
        if ((Count-Attachments) -eq $files.Count) { $true }
    } 20 'Gemini 未确认全部参考图。为避免提交不完整的请求，已停止。')
}
function Return-Image {
    $copy = Wait-Gemini {
        if (Find-Control '^停止回答$|^Stop response$' 'Button') { return }
        $button = Find-Control '^复制图片$|^Copy image$' 'Button'
        if ($button) { return $button }

    } 540 'Gemini 没有提供可回传的成图。'
    $before = [Windows.Forms.Clipboard]::GetDataObject()
    $sequence = [BridgeGeminiWindow]::GetClipboardSequenceNumber()
    $copied = $false
    try {
        $image = $null
        for ($attempt=0; $attempt -lt 3 -and !$image; $attempt++) {
            Start-Sleep -Seconds 2
            $copy = Wait-Gemini { Find-Control '^复制图片$|^Copy image$' 'Button' } 8 'Gemini 成图的复制按钮已关闭。'
            if ($attempt -eq 1 -and $copy.GetSupportedPatterns() -contains $invoke) {
                $copy.GetCurrentPattern($invoke).Invoke()
            } else { Click-MenuItem $copy }
            for ($i=0; $i -lt 16 -and !$image; $i++) {
                Check-Job
                Start-Sleep -Milliseconds 450
                if ([BridgeGeminiWindow]::OwnClipboard() -and [BridgeGeminiWindow]::GetClipboardSequenceNumber() -ne $sequence -and [Windows.Forms.Clipboard]::ContainsImage()) {
                    $image = [Windows.Forms.Clipboard]::GetImage()
                }
            }
        }
        if (!$image) { throw 'Gemini 未能将成图写入剪贴板。' }
        $copied = $true
        try { $image.Save((Join-Path $Job 'app-result.png'),[Drawing.Imaging.ImageFormat]::Png) }
        finally { $image.Dispose() }
    } finally {
        if ($copied -and [BridgeGeminiWindow]::OwnClipboard()) {
            if ($before) { [Windows.Forms.Clipboard]::SetDataObject($before,$true) }
            else { [Windows.Forms.Clipboard]::Clear() }
        }
    }
}

try {
    function Get-BackgroundGemini {
        $ids = @(Get-Process Gemini -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
        $namespace.FindAll([Windows.Automation.TreeScope]::Children,$all) | Where-Object {
            $_.Current.ProcessId -in $ids -and $_.Current.ClassName -eq 'Chrome_WidgetWin_1' -and
            [BridgeGeminiWindow]::OwnWindow([IntPtr]$_.Current.NativeWindowHandle)
        } | Sort-Object { $_.Current.BoundingRectangle.Width } -Descending | Select-Object -First 1
    }
    $app = Get-BackgroundGemini
    if (!$app) {
        if (Get-Process Gemini -ErrorAction SilentlyContinue) { throw '请先从托盘完全退出正在运行的 Gemini，再使用静默模式。未切换到前台。' }
        $base = Join-Path $env:LOCALAPPDATA 'Google\Gemini'
        $version = Get-ChildItem -LiteralPath $base -Directory | Where-Object { $_.Name -match '^app-\d+\.\d+\.\d+$' } | Sort-Object { [version]$_.Name.Substring(4) } -Descending | Select-Object -First 1
        if (!$version) { throw '未找到可静默启动的 Gemini App。' }
        $exe = Join-Path $version.FullName 'Gemini.exe'
        [void][BridgeGeminiWindow]::Start($exe,'--force-renderer-accessibility --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows',$false)
        $app = Wait-Gemini { Get-BackgroundGemini } 35 'Gemini 未能在后台启动，已取消前台回退。'
    }
    $geminiWindow = [IntPtr]$app.Current.NativeWindowHandle
    $process = Get-Process -Id $app.Current.ProcessId
    $staleDialog = Get-GeminiFileDialog
    if ($staleDialog -and (Get-Process -Id $staleDialog.Current.ProcessId).Path -eq $process.Path -and [BridgeGeminiWindow]::OwnWindow([IntPtr]$staleDialog.Current.NativeWindowHandle)) {
        [void][BridgeGeminiWindow]::PostMessage([IntPtr]$staleDialog.Current.NativeWindowHandle,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)
        Start-Sleep -Milliseconds 500
    }
    $intro = Find-Control '^以后再说$|^Maybe later$|^Not now$' 'Button'
    if (!$Probe -and $intro -and (Find-Control '^立即体验$|^Try it now$' 'Button')) { $intro.GetCurrentPattern($invoke).Invoke() }
    $composer = Wait-Gemini { Find-Control '^为 Gemini 输入提示$|^Ask Gemini$|^Enter a prompt' 'Edit' } 30 'Gemini 后台输入框不可访问，请检查登录和网络。'
    if ($Probe) {
        [IO.File]::WriteAllText($report,"desktop=isolated; composer="+($composer.GetSupportedPatterns() -contains $value))
        return
    }
    $draft = ([string]$composer.GetCurrentPattern($value).Current.Value).Trim()
    if ($draft -and $draft -notmatch '^(问问 Gemini|Ask Gemini|为 Gemini 输入提示|描述你的图片|Describe your image)$') {
        throw 'Gemini 当前对话有未发送的草稿，请先处理草稿。'
    }
    if ((Count-Attachments) -gt 0) { throw 'Gemini 当前有未发送的附件，请先处理当前对话。' }
    $new = Find-Control '^发起新对话$|^Gemini – 发起新对话$|^New chat$'
    if (!$new -and (Find-Control '^你说 |^You said|^复制提示$|^Copy prompt$')) {
        $new = Find-Control '^开启临时对话$|^Turn on Temporary Chat$'
        if (!$new) { throw '找不到 Gemini 新对话入口，请先打开一个空白对话。' }
    }
    if ($new) {
        $new.GetCurrentPattern($invoke).Invoke()
        Start-Sleep -Milliseconds 700
    }
    if (Find-Control '^停止回答$|^Stop response$|^你说 |^You said|^复制提示$|^Copy prompt$') {
        throw 'Gemini 尚未切换到空白对话。'
    }
    if (!$optimizing) {
        $menu = Wait-Gemini { Find-Control '^上传和工具$|^Upload and tools$' 'Button' } 12 '未找到 Gemini 工具菜单。'
        $menu.GetCurrentPattern($expand).Expand()
        $mode = Wait-Gemini { Find-Control '^制作图片$|^Create images?$' 'CheckBox' } 8 'Gemini 客户端没有显示出图工具。'
        $toggle = $mode.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern)
        if ($toggle.Current.ToggleState -ne 'On') { $toggle.Toggle() }
    }
    $files = @(if ($task.analysisSource -or $task.kind -notin 'text','optimize') { Join-Path $Job 'reference.png' }
        foreach ($file in $task.attachments) { Join-Path $Job $file })
    Check-Job
    Upload-References $files
    $composer = Wait-Gemini { Find-Control '^为 Gemini 输入提示$|^Ask Gemini$|^Enter a prompt' 'Edit' } 15 '未找到 Gemini 输入框。'
    $preparedPrompt = Join-Path $Job 'app-prompt.txt'
    $prompt = if ($optimizing -and ($task.analysisSource -or $task.roleAction -or $task.conversation)) {
        Get-Content -LiteralPath $preparedPrompt -Raw -Encoding UTF8
    } elseif ($optimizing) {
        "请优化下面的图像生成或编辑提示词。结合已上传的参考图，保留原意和限制，只返回可直接使用的提示词。`n`n" + $task.prompt
    } else {
        $resolution = if ($task.resolution) { "目标分辨率：$($task.resolution)" }
        $direction=if(Test-Path -LiteralPath $preparedPrompt){Get-Content -LiteralPath $preparedPrompt -Raw -Encoding UTF8}else{$task.prompt}
        $background=if($task.transparentFx){'纯黑背景'}else{$task.background}
        (@('请生成或编辑一张图片。',$direction,$task.size,$task.quality,$background,$resolution) | Where-Object {$_}) -join "`n"
    }
    $composer.GetCurrentPattern($value).SetValue($prompt)
    [void](Wait-Gemini {
        $actual = [string]$composer.GetCurrentPattern($value).Current.Value
        if (($actual -replace '\s+', ' ').Trim() -ceq ($prompt -replace '\s+', ' ').Trim()) { $true }
    } 5 'Gemini 输入框没有接收完整提示词。')
    $send = Wait-Gemini { $b=Find-Control '^发送$|^Send message$|^Send$' 'Button'; if($b -and $b.Current.IsEnabled){$b} } 25 'Gemini 没有启用发送按钮。'
    Check-Job
    [IO.File]::Open((Join-Path $Job 'app-submitted'),'CreateNew','Write').Dispose()
    $send.GetCurrentPattern($invoke).Invoke()
    if ($optimizing) {
        $copy = Wait-Gemini {
            if (!(Find-Control '^停止回答$|^Stop response$' 'Button')) { Find-Control '^复制$|^Copy response$|^Copy$' 'Button' }
        } 360 'Gemini 没有返回可复制的提示词。'
        $before = [Windows.Forms.Clipboard]::GetDataObject()
        $sequence = [BridgeGeminiWindow]::GetClipboardSequenceNumber()
        $copied = $false
        try {
            $copy.GetCurrentPattern($invoke).Invoke()
            [void](Wait-Gemini { if ([BridgeGeminiWindow]::OwnClipboard() -and [BridgeGeminiWindow]::GetClipboardSequenceNumber() -ne $sequence) { $true } } 8 'Gemini 没有将回答写入剪贴板。')
            $copied = $true
            $reply = [Windows.Forms.Clipboard]::GetText().Trim()
            if (!$reply -or $reply -eq $prompt) { throw '无法从 Gemini 读取优化结果。' }
            [IO.File]::WriteAllText((Join-Path $Job 'optimized.txt'),$reply,[Text.UTF8Encoding]::new($false))
        } finally {
            if ($copied -and [BridgeGeminiWindow]::OwnClipboard()) {
                if ($before) { [Windows.Forms.Clipboard]::SetDataObject($before,$true) }
                else { [Windows.Forms.Clipboard]::Clear() }
            }
        }
    } else { Return-Image }
} catch {
    [IO.File]::WriteAllText($report,$_.Exception.Message)
    exit 1
} finally {
    if ([BridgeGeminiWindow]::OwnWindow($geminiWindow)) {
        [void][BridgeGeminiWindow]::PostMessage($geminiWindow,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)
        if ($process) { [void]$process.WaitForExit(4500) }
    }
}