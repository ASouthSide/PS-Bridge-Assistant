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
    // Only children created by this worker belong to this job. Kill-on-close
    // catches Electron tray leftovers without touching a user's foreground app.
    static IntPtr ownedJob=IntPtr.Zero;
    [StructLayout(LayoutKind.Sequential)] struct BasicLimit {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)] struct IoCounters {
        public ulong ReadOperationCount,WriteOperationCount,OtherOperationCount,ReadTransferCount,WriteTransferCount,OtherTransferCount;
    }
    [StructLayout(LayoutKind.Sequential)] struct ExtendedLimit {
        public BasicLimit BasicLimitInformation;
        public IoCounters IoInfo;
        public UIntPtr ProcessMemoryLimit,JobMemoryLimit,PeakProcessMemoryUsed,PeakJobMemoryUsed;
    }
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr attributes,string name);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int cls,ref ExtendedLimit info,uint length);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll",SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool TerminateProcess(IntPtr process,uint code);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access,bool inherit,int pid);
    [DllImport("kernel32.dll")] static extern bool IsProcessInJob(IntPtr process,IntPtr job,out bool result);
    public static bool OwnProcess(int pid){
        if(ownedJob==IntPtr.Zero)return false;
        IntPtr process=OpenProcess(0x1000,false,pid);
        if(process==IntPtr.Zero)return false;
        try{bool yes;return IsProcessInJob(process,ownedJob,out yes)&&yes;}
        finally{CloseHandle(process);}
    }
    public static int StartOwned(string exe,string args){
        if(ownedJob!=IntPtr.Zero)throw new InvalidOperationException("Gemini job already exists.");
        IntPtr desktop=CreateDesktop(Desk,IntPtr.Zero,IntPtr.Zero,0,0x01ff,IntPtr.Zero);
        if(desktop==IntPtr.Zero)throw new Win32Exception();
        IntPtr job=IntPtr.Zero;Info p=new Info();bool assigned=false,started=false;
        try{
            job=CreateJobObject(IntPtr.Zero,null);if(job==IntPtr.Zero)throw new Win32Exception();
            var limits=new ExtendedLimit();limits.BasicLimitInformation.LimitFlags=0x2000;
            if(!SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(limits)))throw new Win32Exception();
            var s=new Startup();s.cb=Marshal.SizeOf(s);s.desktop=Desk;
            // Suspend first, so Electron cannot spawn children before ownership is recorded.
            if(!CreateProcess(exe,new StringBuilder("\""+exe+"\" "+args),IntPtr.Zero,IntPtr.Zero,false,0x08000004,IntPtr.Zero,System.IO.Path.GetDirectoryName(exe),ref s,out p))throw new Win32Exception();
            if(!AssignProcessToJobObject(job,p.process))throw new Win32Exception();
            assigned=true;
            if(ResumeThread(p.thread)==0xffffffff)throw new Win32Exception();
            started=true;ownedJob=job;job=IntPtr.Zero;return p.pid;
        }finally{
            // In the assignment-failure path the process is still suspended and guaranteed ours.
            if(!started && !assigned && p.process!=IntPtr.Zero)TerminateProcess(p.process,1);
            if(p.thread!=IntPtr.Zero)CloseHandle(p.thread);
            if(p.process!=IntPtr.Zero)CloseHandle(p.process);
            if(job!=IntPtr.Zero)CloseHandle(job);
            CloseDesktop(desktop);
        }
    }
    public static void CloseOwned(){if(ownedJob!=IntPtr.Zero){var job=ownedJob;ownedJob=IntPtr.Zero;CloseHandle(job);}}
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
function Find-Composer {
    $field=Find-Control '^为 Gemini 输入提示$|^Ask Gemini$|^Enter a prompt|^问问 Gemini$|^描述你的图片$|^Describe your image' 'Edit'
    if($field -and $field.Current.IsEnabled -and ($field.GetSupportedPatterns() -contains $value)){return $field}
}
function Open-ToolsMenu([string]$pattern,[string]$type,[int]$seconds=20) {
    $deadline=[DateTime]::UtcNow.AddSeconds($seconds)
    do{
        Check-Job
        try{
            $fresh=Get-BackgroundGemini
            if($fresh){$script:app=$fresh}
            # An already open tool menu need not be toggled a second time.
            $item=Find-Control $pattern $type
            if($item -and $item.Current.IsEnabled){return $item}
            $login=Find-Control '^登录即可体验工具|^Sign in to' 'Button'
            if($login){throw 'Gemini App 尚未登录，请登录后从托盘退出，再试。'}
            $intro=Find-Control '^以后再说$|^Maybe later$|^Not now$' 'Button'
            if($intro -and (Find-Control '^立即体验$|^Try it now$' 'Button')){
                $intro.GetCurrentPattern($invoke).Invoke()
                Start-Sleep -Milliseconds 600
                continue
            }
            $menu=Find-Control '^上传和工具$|^Upload and tools$' 'Button'
            if($menu -and $menu.Current.IsEnabled -and ($menu.GetSupportedPatterns() -contains $expand)){
                $state=$menu.GetCurrentPattern($expand)
                if($state.Current.ExpandCollapseState -ne [Windows.Automation.ExpandCollapseState]::Expanded){$state.Expand()}
            }
        }catch{
            if($_.Exception.Message -like 'Gemini App 尚未登录*'){throw}
            # Chromium rebuilds menus after switching chat/mode; reacquire on
            # transient UI Automation failures instead of using stale controls.
        }
        Start-Sleep -Milliseconds 500
    }while([DateTime]::UtcNow -lt $deadline)
    throw 'Gemini 工具菜单未稳定显示所需功能，请检查登录、网络与模型权限。'
}
function Select-ImageMode {
    $deadline=[DateTime]::UtcNow.AddSeconds(25)
    do{
        Check-Job
        try{
            $mode=Open-ToolsMenu '^制作图片$|^Create images?$' 'CheckBox' 8
            $toggle=$mode.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern)
            if($toggle.Current.ToggleState -eq 'On'){return}
            $toggle.Toggle()
            # A successful toggle may close the menu and replace the composer.
            Start-Sleep -Milliseconds 1000
            return
        }catch{
            if($_.Exception.Message -like 'Gemini App 尚未登录*'){throw}
        }
        Start-Sleep -Milliseconds 400
    }while([DateTime]::UtcNow -lt $deadline)
    throw 'Gemini 制作图片模式无法稳定开启，未提交任务。'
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
    $upload = Open-ToolsMenu '^上传文件|^Upload files' 'MenuItem' 20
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
function Find-ImageCopy {
    # Older Gemini clients expose a direct image-copy button. Newer versions
    # expose copy as a MenuItem in the image editor's own three-dot toolbar.
    try{
        $fresh=Get-BackgroundGemini
        if($fresh){$script:app=$fresh}
        if(Find-Control '^停止回答$|^Stop response$|^Stop generating$' 'Button'){return}
        $direct=Find-Control '^复制图片$|^复制图像$|^Copy image$' 'Button'
        if($direct -and $direct.Current.IsEnabled){return $direct}
        # The current client also has a contextual ellipsis immediately beside
        # "Edit image" on the generated image card. Distinguish it from
        # ordinary conversation/response menus by geometry and control type.
        $items=$app.FindAll($tree,$all)
        $edits=@($items|Where-Object{
            $c=$_.Current;!$c.IsOffscreen -and $c.IsEnabled -and $c.ControlType.ProgrammaticName -eq 'ControlType.Button' -and $c.Name -match '^(编辑图片|Edit image)$'
        })
        if($edits.Count -eq 1){
            $er=$edits[0].Current.BoundingRectangle
            $menus=@($items|Where-Object{
                $c=$_.Current;$r=$c.BoundingRectangle
                !$c.IsOffscreen -and $c.IsEnabled -and $c.Name -match '^(更多选项|More options)$' -and
                $c.ControlType.ProgrammaticName -eq 'ControlType.Button' -and [Math]::Abs($r.Top-$er.Top) -lt [Math]::Max(12,$er.Height*.5) -and
                $r.Left -ge $er.Right -and $r.Left-$er.Right -lt [Math]::Max(32,$er.Height*.8)
            })
            if($menus.Count -eq 1 -and ($menus[0].GetSupportedPatterns() -contains $expand)){
                $m=$menus[0].GetCurrentPattern($expand)
                if($m.Current.ExpandCollapseState -eq [Windows.Automation.ExpandCollapseState]::Expanded){
                    $copy=Find-Control '^复制$|^Copy$' 'MenuItem'
                    if($copy -and $copy.Current.IsEnabled){return $copy}
                }else{$m.Expand()}
                return
            }
        }
        $undo=Find-Control '^撤销$|^Undo$' 'Button'
        $redo=Find-Control '^重做$|^Redo$' 'Button'
        if($undo -and $redo){
            # Only use a generic Copy menu item when we have proven we're
            # inside the image viewer, never on an ordinary text response.
            $copy=Find-Control '^复制$|^Copy$' 'MenuItem'
            if($copy -and $copy.Current.IsEnabled){return $copy}
            $wr=$app.Current.BoundingRectangle
            $options=@($app.FindAll($tree,$all)|Where-Object {
                $c=$_.Current;$r=$c.BoundingRectangle
                !$c.IsOffscreen -and $c.IsEnabled -and $c.Name -match '^(更多选项|More options)$' -and
                $c.ControlType.ProgrammaticName -eq 'ControlType.Button' -and $r.Top -lt $wr.Top+.25*$wr.Height -and $r.Left -gt $wr.Left+.55*$wr.Width
            })
            if($options.Count -eq 1 -and ($options[0].GetSupportedPatterns() -contains $expand)){
                $menu=$options[0].GetCurrentPattern($expand)
                if($menu.Current.ExpandCollapseState -ne [Windows.Automation.ExpandCollapseState]::Expanded){$menu.Expand()}
            }
            return
        }
        # In a verified new chat, allow only a single generated-image viewer.
        # Do not click image-editing, regeneration, or other chat controls.
        $images=@($app.FindAll($tree,$all)|Where-Object{
            $c=$_.Current
            !$c.IsOffscreen -and $c.IsEnabled -and $c.ControlType.ProgrammaticName -eq 'ControlType.Button' -and
            $c.Name -match '(?:AI 生成|AI.generated|AI generated)$' -and $c.Name.Length -le 120
        })
        if($images.Count -eq 1 -and ($images[0].GetSupportedPatterns() -contains $invoke)){
            $images[0].GetCurrentPattern($invoke).Invoke()
        }
    }catch [System.Windows.Automation.ElementNotAvailableException] {}
     catch [System.Management.Automation.MethodInvocationException] {}
}
function Return-Image {
    $copy = Wait-Gemini { Find-ImageCopy } 540 'Gemini 没有提供可回传的成图。'
    $before = [Windows.Forms.Clipboard]::GetDataObject()
    $sequence = [BridgeGeminiWindow]::GetClipboardSequenceNumber()
    $copied = $false
    try {
        $image = $null
        for ($attempt=0; $attempt -lt 3 -and !$image; $attempt++) {
            Start-Sleep -Seconds 2
            $copy = Wait-Gemini { Find-ImageCopy } 15 'Gemini 成图的复制入口不可访问。'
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
            $_.Current.ProcessId -in $ids -and [BridgeGeminiWindow]::OwnProcess($_.Current.ProcessId) -and $_.Current.ClassName -eq 'Chrome_WidgetWin_1' -and
            [BridgeGeminiWindow]::OwnWindow([IntPtr]$_.Current.NativeWindowHandle)
        } | Sort-Object { $_.Current.BoundingRectangle.Width } -Descending | Select-Object -First 1
    }
    if (Get-Process Gemini -ErrorAction SilentlyContinue) { throw '请先从托盘完全退出正在运行的 Gemini，再使用静默模式。不会关闭用户的前台 Gemini。' }
    $base = Join-Path $env:LOCALAPPDATA 'Google\Gemini'
    $version = Get-ChildItem -LiteralPath $base -Directory | Where-Object { $_.Name -match '^app-\d+\.\d+\.\d+$' } | Sort-Object { [version]$_.Name.Substring(4) } -Descending | Select-Object -First 1
    if (!$version) { throw '未找到可静默启动的 Gemini App。' }
    $exe = Join-Path $version.FullName 'Gemini.exe'
    [void][BridgeGeminiWindow]::StartOwned($exe,'--force-renderer-accessibility --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows')
    $app = Wait-Gemini { Get-BackgroundGemini } 35 'Gemini 未能在后台启动，已取消前台回退。'
    $geminiWindow = [IntPtr]$app.Current.NativeWindowHandle
    $process = Get-Process -Id $app.Current.ProcessId
    $staleDialog = Get-GeminiFileDialog
    if ($staleDialog -and (Get-Process -Id $staleDialog.Current.ProcessId).Path -eq $process.Path -and [BridgeGeminiWindow]::OwnWindow([IntPtr]$staleDialog.Current.NativeWindowHandle)) {
        [void][BridgeGeminiWindow]::PostMessage([IntPtr]$staleDialog.Current.NativeWindowHandle,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)
        Start-Sleep -Milliseconds 500
    }
    $intro = Find-Control '^以后再说$|^Maybe later$|^Not now$' 'Button'
    if (!$Probe -and $intro -and (Find-Control '^立即体验$|^Try it now$' 'Button')) { $intro.GetCurrentPattern($invoke).Invoke() }
    $composer = Wait-Gemini { Find-Composer } 30 'Gemini 后台输入框不可访问，请检查登录和网络。'
    if ($Probe) {
        Start-Sleep -Seconds 4
        $script:app=Get-BackgroundGemini
        if(!$app){throw 'Gemini 隔离窗口已消失。'}
        $menu=Wait-Gemini { Find-Control '^上传和工具$|^Upload and tools$' 'Button' } 10 'Gemini 工具菜单不可访问。'
        $menu.GetCurrentPattern($expand).Expand()
        $mode=$null;$upload=$null;$login=$null
        for($i=0;$i -lt 20;$i++){
            Start-Sleep -Milliseconds 400
            $mode=Find-Control '^制作图片$|^Create images?$' 'CheckBox'
            $upload=Find-Control '^上传文件|^Upload files' 'MenuItem'
            $login=Find-Control '^登录即可体验工具|^Sign in to' 'Button'
            if(($mode -and $upload) -or $login){break}
        }
        $info=@{desktop="isolated";composer=$false;loginRequired=[bool]$login;imageEnabled=[bool]($mode -and $mode.Current.IsEnabled);uploadEnabled=[bool]($upload -and $upload.Current.IsEnabled)}
        try{$menu.GetCurrentPattern($expand).Collapse()}catch{}
        $script:app=Get-BackgroundGemini
        $composer=Wait-Gemini { Find-Composer } 10 'Gemini 输入框不能静默写入。'
        $info.composer=[bool]$composer
        [IO.File]::WriteAllText($report,($info|ConvertTo-Json -Compress))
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
        Start-Sleep -Milliseconds 1900
    }
    if (Find-Control '^停止回答$|^Stop response$|^你说 |^You said|^复制提示$|^Copy prompt$') {
        throw 'Gemini 尚未切换到空白对话。'
    }
    if (!$optimizing) { Select-ImageMode }
    $files = @(if ($task.analysisSource -or $task.kind -notin 'text','optimize') { Join-Path $Job 'reference.png' }
        foreach ($file in $task.attachments) { Join-Path $Job $file })
    Check-Job
    Upload-References $files
    $composer = Wait-Gemini { Find-Composer } 15 '未找到 Gemini 输入框。'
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
    try {
        if ($process -and [BridgeGeminiWindow]::OwnProcess($process.Id) -and [BridgeGeminiWindow]::OwnWindow($geminiWindow)) {
            [void][BridgeGeminiWindow]::PostMessage($geminiWindow,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)
            [void]$process.WaitForExit(4500)
        }
    } finally {
        [BridgeGeminiWindow]::CloseOwned()
    }
}