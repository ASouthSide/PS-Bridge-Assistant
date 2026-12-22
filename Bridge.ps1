param([string]$Directory,
      [ValidateSet('New','Chat','Composer','Ready','Share','Download','ModeMenu','Mode')][string]$Record,
      [string]$Name,[switch]$Calibrate)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing,UIAutomationClient
if ([string]::IsNullOrWhiteSpace($Directory)) {
 if ([Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA') {
  throw '请选择交接目录：用 powershell.exe -STA 启动，或直接提供 -Directory 参数。'
 }
 $picker = New-Object Windows.Forms.FolderBrowserDialog
 try {
  $picker.Description = '请选择和 Photoshop 面板「连接」页相同的交接目录'
  $picker.ShowNewFolderButton = $false
  if ($picker.ShowDialog() -ne [Windows.Forms.DialogResult]::OK) { return }
  $Directory = $picker.SelectedPath
 } finally { $picker.Dispose() }
}
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class BridgeDesktop {
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,IntPtr p);
 [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint from,uint to,bool attach);
 [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int command);
 [DllImport("user32.dll")] public static extern void keybd_event(byte key,byte scan,uint flags,UIntPtr extra);
 public static void Activate(IntPtr target) {
   if(GetForegroundWindow()==target) return;
   ShowWindowAsync(target,5);
   if(SetForegroundWindow(target)) return;
   var current=GetCurrentThreadId();
   var foreground=GetWindowThreadProcessId(GetForegroundWindow(),IntPtr.Zero);
   bool attached=foreground!=0 && foreground!=current && AttachThreadInput(current,foreground,true);
   try { BringWindowToTop(target); SetForegroundWindow(target); }
   finally { if(attached) AttachThreadInput(current,foreground,false); }
   if(GetForegroundWindow()!=target) {
     keybd_event(0x12,0,0,UIntPtr.Zero);
     try { SetForegroundWindow(target); }
     finally { keybd_event(0x12,0,2,UIntPtr.Zero); }
   }
 }
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);
 public static Bitmap Capture(Rectangle r) {
   var b=new Bitmap(r.Width,r.Height,PixelFormat.Format24bppRgb);
   using(var g=Graphics.FromImage(b)) g.CopyFromScreen(r.Location,Point.Empty,r.Size);
   return b;
 }
 static byte[] Bytes(Bitmap b,out int stride) {
   var bits=b.LockBits(new Rectangle(0,0,b.Width,b.Height),ImageLockMode.ReadOnly,PixelFormat.Format24bppRgb);
   try { stride=bits.Stride; var data=new byte[stride*b.Height]; Marshal.Copy(bits.Scan0,data,0,data.Length); return data; }
   finally { b.UnlockBits(bits); }
 }
 public static Point Find(Bitmap image,Bitmap pattern) {
   int stride,ps; var data=Bytes(image,out stride); var sample=Bytes(pattern,out ps);
   int w=pattern.Width,h=pattern.Height, best=241; var found=new Point(-1,-1);
   for(int y=0;y<=image.Height-h;y++) for(int x=0;x<=image.Width-w;x++) {
     int error=0;
     for(int v=1;v<h && error<best;v+=3) for(int u=1;u<w && error<best;u+=3) {
       int a=(y+v)*stride+(x+u)*3,b=v*ps+u*3;
       error+=Math.Abs(data[a]-sample[b])+Math.Abs(data[a+1]-sample[b+1])+Math.Abs(data[a+2]-sample[b+2]);
     }
     if(error<best) {best=error;found=new Point(x+w/2,y+h/2);}
   }
   return found;
 }

}
"@
[BridgeDesktop]::SetProcessDPIAware() | Out-Null
$root=(Resolve-Path -LiteralPath $Directory).ProviderPath
$configPath=Join-Path $root 'calibration.json'
$uia=[System.Windows.Automation.AutomationElement]::RootElement
$all=[System.Windows.Automation.Condition]::TrueCondition
$utf8=New-Object System.Text.UTF8Encoding($false)
$config=@{Modes=@()}
function Read-Json($path) { Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json }
if(Test-Path -LiteralPath $configPath) {
 foreach($item in (Read-Json $configPath).PSObject.Properties){ $config[$item.Name]=$item.Value }
}
function Write-Json($path,$value) {
 $temp=$path+'.tmp'
 [IO.File]::WriteAllText($temp,($value | ConvertTo-Json -Depth 7 -Compress),$utf8)
 if([IO.File]::Exists($path)){[IO.File]::Replace($temp,$path,[NullString]::Value)}else{[IO.File]::Move($temp,$path)}
}
function Get-Chat {
 foreach($item in $uia.FindAll('Children',$all)){
  $id=[IntPtr]$item.Current.NativeWindowHandle
  if($item.Current.Name -eq 'ChatGPT' -and $item.Current.ClassName -eq 'Chrome_WidgetWin_1' -and [BridgeDesktop]::IsZoomed($id)){return $item}
 }
}
function Focus-Window([IntPtr]$id) {
 if([BridgeDesktop]::GetForegroundWindow() -ne $id){
  [BridgeDesktop]::Activate($id)
  Start-Sleep -Milliseconds 350
 }
 if([BridgeDesktop]::GetForegroundWindow() -ne $id){throw '无法切换到目标窗口。'}
}
function Click([Drawing.Point]$point) {
 Focus-Window $script:window
 if(![BridgeDesktop]::SetCursorPos($point.X,$point.Y)){throw '无法操作桌面鼠标。'}
 [BridgeDesktop]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
 [BridgeDesktop]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
 Start-Sleep -Milliseconds 450
}
function Point-At($item){[Drawing.Point]::new($script:area.X+$item.x,$script:area.Y+$item.y)}
function Patch-At($point,$radius){
 [Drawing.Rectangle]::Intersect($script:area,[Drawing.Rectangle]::new($point.X-$radius,$point.Y-$radius,2*$radius+1,2*$radius+1))
}
function Find-Icon($key,[Drawing.Rectangle]$region) {
 $pattern=[Drawing.Bitmap]::new((Join-Path $root "template-$key.png"))
 $screen=[BridgeDesktop]::Capture($region)
 try{
  $point=[BridgeDesktop]::Find($screen,$pattern)
  if($point.X -ge 0){return [Drawing.Point]::new($region.X+$point.X,$region.Y+$point.Y)}
 }finally{$pattern.Dispose();$screen.Dispose()}
}
function Update-Chat {
 $chat=Get-Chat
 if(!$chat){return '请最大化 ChatGPT 桌面窗口。'}
 $script:window=[IntPtr]$chat.Current.NativeWindowHandle
 $script:processId=$chat.Current.ProcessId
 $script:area=[Windows.Forms.Screen]::FromHandle($script:window).Bounds
 foreach($key in 'New','Chat','Composer','Ready','Share','Download'){
  if(!$config[$key]){return "尚未校准 $key。"}
 }
 if($script:area.Width -ne $config.width -or $script:area.Height -ne $config.height -or $script:area.X -ne $config.x -or $script:area.Y -ne $config.y){
  return '显示器配置已变化，请恢复原配置或重新校准。'
 }
}
function Heartbeat {
 $problem=Update-Chat
 Write-Json (Join-Path $root 'bridge.json') @{
  updatedAt=[DateTime]::UtcNow.ToString('o');available=(!$problem);message=$problem;protocol=2
  modes=@($config.Modes | Where-Object {$config.ModeMenu} | ForEach-Object {$_.name})
 }
 return $problem
}
function Save-Calibration($Record,$Name){
 if($Record -eq 'Mode' -and [string]::IsNullOrWhiteSpace($Name)){throw 'Mode 需要提供 -Name。'}
 Write-Host '8 秒后记录。请切回最大化的 ChatGPT，将光标停到指定控件中心。'
 Start-Sleep -Seconds 8
 $chat=Get-Chat
 if(!$chat){throw '找不到最大化的 ChatGPT。'}
 $window=[IntPtr]$chat.Current.NativeWindowHandle
 if([BridgeDesktop]::GetForegroundWindow() -ne $window){throw 'ChatGPT 不在前台。'}
 $area=[Windows.Forms.Screen]::FromHandle($window).Bounds
 $cursor=[Windows.Forms.Cursor]::Position
 if(!$area.Contains($cursor)){throw '光标不在校准显示器上。'}
 if($config.width -and ($config.width -ne $area.Width -or $config.height -ne $area.Height -or $config.x -ne $area.X -or $config.y -ne $area.Y)){
  throw '请恢复原显示器配置，或将旧 calibration.json 移走后重新校准。'
 }
 $config.width=$area.Width;$config.height=$area.Height;$config.x=$area.X;$config.y=$area.Y
 $point=@{x=$cursor.X-$area.X;y=$cursor.Y-$area.Y}
 if($Record -eq 'Mode'){
  $config.Modes=@($config.Modes | Where-Object name -ne $Name)+@(@{name=$Name;x=$point.x;y=$point.y})
 }else{
  if($Record -in 'Ready','Share','Download'){
   $clip=Patch-At $cursor 9
   if($clip.Width -ne 19 -or $clip.Height -ne 19){throw '控件离屏幕边缘过近。'}
   $image=[BridgeDesktop]::Capture($clip)
   try{$image.Save((Join-Path $root "template-$Record.png"),[Drawing.Imaging.ImageFormat]::Png)}finally{$image.Dispose()}
  }
  $config[$Record]=$point
 }
 Write-Json $configPath $config
 Write-Host "已记录 $Record $Name"
}
if($Calibrate){
 if($Record){throw '请单独使用 -Calibrate。'}
 $steps=[ordered]@{
  New='左侧「新聊天」按钮中心。'
  Chat='打开新对话，在顶部「聊天／工作」中找到「聊天」，点进普通聊天并将光标停在「聊天」中心。'
  Composer='普通聊天的空白输入框左侧，能放文字光标的位置。'
  Ready='同一空白输入框旁的「＋」图标中心。'
  Share='打开一张已有的 ChatGPT 生成图，把光标停在图片右下角圆形分享图标中心。'
  Download='打开同一张图的「分享图像」弹窗，把光标停在弹窗底部「下载」图标中心。'
 }
 foreach($step in $steps.GetEnumerator()){
  if($config[$step.Key]){
   Write-Host ("已校准，跳过 {0}。" -f $step.Key)
   continue
  }
  Write-Host ""
  Write-Host ("[{0}] {1}" -f $step.Key,$step.Value)
  do{
   [void](Read-Host '准备好后按回车，8 秒内切回最大化的 ChatGPT 并移到目标')
   try{Save-Calibration $step.Key '';break}
   catch{Write-Warning $_.Exception.Message}
   $again=Read-Host '按回车重试，输入 Q 退出（已录项目会保留）'
   if($again -eq 'Q'){return}
  }while($true)
 }
 Write-Host '基础校准完成。关闭分享弹窗，PS Bridge 将保持运行。'
}
if($Record){
 Save-Calibration $Record $Name
 return
}
function Status($stage,$message){Write-Json (Join-Path $script:job 'status.json') @{stage=$stage;message=$message}}
function Check-Cancel {
 if(Test-Path -LiteralPath (Join-Path $script:job 'cancel')){throw [OperationCanceledException]::new('已取消。')}
}
function Keys($keys,[IntPtr]$target=$script:window) {
 if([BridgeDesktop]::GetForegroundWindow() -ne $target){throw '目标窗口已失去前台焦点。'}
 [Windows.Forms.SendKeys]::SendWait($keys)
}
function Restore-Clipboard($previous){
 if($previous){[Windows.Forms.Clipboard]::SetDataObject($previous,$true)}else{[Windows.Forms.Clipboard]::Clear()}
}
function Reference-Files($task) {
 $files=@()
 if($task.kind -ne 'text'){$files+='reference.png'}
 $names=@($task.attachments | Where-Object {$_ -ne $null})
 if(($names.Count + $files.Count) -gt 8){throw '参考图总数不能超过 8 张。'}
 foreach($name in $names){
  if($name -isnot [string] -or $name -cnotmatch '^attachment-[1-8]\.(png|jpe?g|bmp)$'){
   throw '任务中的参考图文件名无效。'
  }
  if($files -contains $name){throw '任务中有重复的参考图。'}
  $files+=$name
 }
 foreach($name in $files){
  $path=Join-Path $script:job $name
  $file=Get-Item -LiteralPath $path
  if($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $file.Length -gt 20MB){
   throw "参考图无法读取：$name"
  }
  $image=[Drawing.Image]::FromFile($file.FullName)
  try {
   $pixels=[long]$image.Width * [long]$image.Height
   if($pixels -gt 48000000){throw "参考图超过 4800 万像素：$name"}
  } finally {$image.Dispose()}
  $file.FullName
 }
}
function Submit($task){
 $uploads=@(Reference-Files $task)
 Check-Cancel
 Click (Point-At $config.New)
 Click (Point-At $config.Chat)
 if(!(Find-Icon 'Ready' (Patch-At (Point-At $config.Ready) 25))){throw '没有识别到新对话输入框，未发送。'}
 if($task.model -ne 'default'){
  $mode=$config.Modes | Where-Object name -eq $task.model | Select-Object -First 1
  if(!$mode -or !$config.ModeMenu){throw '所选模式未校准。'}
  Click (Point-At $config.ModeMenu)
  Click (Point-At $mode)
 }
 Click (Point-At $config.Composer)
 $previous=[Windows.Forms.Clipboard]::GetDataObject()
 try{
  for($index=0;$index -lt $uploads.Count;$index++){
   Check-Cancel
   Status 'upload' ('正在添加参考图 {0}/{1}' -f ($index+1),$uploads.Count)
   $image=[Drawing.Bitmap]::new($uploads[$index])
   try{
    [Windows.Forms.Clipboard]::SetImage($image)
    Keys '^v'
    Start-Sleep -Milliseconds 950
   }finally{$image.Dispose()}
  }
  if($uploads.Count){Start-Sleep -Seconds 4}
  Check-Cancel
  $lines=@('请使用图像生成功能，直接生成一张图片。',$task.prompt)
  if($uploads.Count -gt 1){$lines+=("已按编号顺序发送 "+$uploads.Count+" 张参考图，请按用户提示理解各自用途。")}
  if($task.size){$lines+=('尺寸或比例：'+$task.size)}
  if($task.quality){$lines+=('质量：'+$task.quality)}
  if($task.background){$lines+=('背景：'+$task.background)}
  if($task.kind -eq 'edit'){$lines+='第 1 张参考图是原选区外接矩形。保持构图、宽高比和未要求修改的元素，结果会在 PS 中对齐并套用选区蒙版。'}
  [Windows.Forms.Clipboard]::SetText(($lines -join [Environment]::NewLine))
  Keys '^v'
  Start-Sleep -Milliseconds 750
  Check-Cancel
  Keys '{ENTER}'
 }finally{Restore-Clipboard $previous}
}
function Get-SaveDialog {
 $condition=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ClassNameProperty,'#32770')
 foreach($candidate in $uia.FindAll('Descendants',$condition)){
  if($candidate.Current.ProcessId -eq $script:processId -and $candidate.Current.Name -match '另存为|Save As'){
   return [IntPtr]$candidate.Current.NativeWindowHandle
  }
 }
}
function Download($share){
 Status 'download' '正在接收生成图像'
 Click $share
 $script:shareOpened=$true
 $until=(Get-Date).AddSeconds(25)
 do{
  Check-Cancel
  Focus-Window $script:window
  $button=Find-Icon 'Download' (Patch-At (Point-At $config.Download) 80)
  if(!$button){Start-Sleep -Milliseconds 550}
 }until($button -or (Get-Date) -ge $until)
 if(!$button){throw '分享弹窗加载后仍未识别到下载按钮，请检查校准。'}
 Click $button
 $deadline=(Get-Date).AddSeconds(30)
 do{
  Check-Cancel
  $dialog=Get-SaveDialog
  if(!$dialog){Start-Sleep -Milliseconds 400}
 }until($dialog -or (Get-Date) -ge $deadline)
 if(!$dialog){throw '未找到 ChatGPT 的另存为窗口。'}
 Focus-Window $dialog
 $target=Join-Path $script:job 'result.png'
 $previous=[Windows.Forms.Clipboard]::GetDataObject()
 try{
  [Windows.Forms.Clipboard]::SetText($target)
  Keys '^a^v' $dialog
  Start-Sleep -Milliseconds 450
  Keys '{ENTER}' $dialog
 }finally{Restore-Clipboard $previous}
 $deadline=(Get-Date).AddSeconds(20)
 do{
  Check-Cancel
  $image=$null
  if([IO.File]::Exists($target)){try{$image=[Drawing.Image]::FromFile($target)}catch{}}
  if($image){
   try{
    if($image.RawFormat.Guid -ne [Drawing.Imaging.ImageFormat]::Png.Guid){throw '桌面端返回的文件不是 PNG。'}
    return @{stage='done';message='已收到成图';width=$image.Width;height=$image.Height}
   }finally{$image.Dispose()}
  }
  Start-Sleep -Milliseconds 300
 }until((Get-Date) -ge $deadline)
 throw '未收到完整 PNG。'
}
function Run-Task($entry){
 $script:shareOpened=$false
 $returnTo=[BridgeDesktop]::GetForegroundWindow()
 $returnToPhotoshop=$false
 if($returnTo.ToInt64()){
  try{$returnToPhotoshop=[System.Windows.Automation.AutomationElement]::FromHandle($returnTo).Current.ClassName -eq 'Photoshop'}catch{}
 }
 $script:job=$entry.FullName
 try{
  Check-Cancel
  $task=Read-Json (Join-Path $script:job 'task.json')
  if($task.id -ne $entry.Name -or $task.kind -notin 'text','layer','selection','edit' -or !$task.prompt){throw '无效任务文件。'}
  $problem=Heartbeat
  if($problem){throw $problem}
  Status 'prepare' '正在准备 ChatGPT 新对话'
  Submit $task
  Status 'generating' '等待 ChatGPT 生成'
  $deadline=(Get-Date).AddMinutes(10)
  $earliest=(Get-Date).AddSeconds(15)
  do{
   Check-Cancel
   $problem=Heartbeat
   if($problem){throw $problem}
   if((Get-Date) -ge $earliest){
    Focus-Window $script:window
    $point=Point-At $config.Share
    $region=[Drawing.Rectangle]::Intersect($script:area,[Drawing.Rectangle]::new(
      $point.X-400,$script:area.Y+130,801,$script:area.Height-260))
    $share=Find-Icon 'Share' $region
    if($share){
     $result=Download $share
     Write-Json (Join-Path $script:job 'status.json') $result
     return
    }
   }
   Start-Sleep -Seconds 5
  }until((Get-Date) -ge $deadline)
  throw '等待成图超时。请检查 ChatGPT 的生成结果或更新按钮校准。'
 }catch [OperationCanceledException]{Status 'cancelled' '已取消本地任务。'}
 catch{Status 'error' $_.Exception.Message}
 finally{
  if($script:shareOpened -and [BridgeDesktop]::GetForegroundWindow() -eq $script:window){
   try {Keys '{ESC}'}catch{}
  }
  if($returnToPhotoshop -and [BridgeDesktop]::GetForegroundWindow() -eq $script:window){
   try {Focus-Window $returnTo}catch{}
  }
 }
}
$lock=[IO.File]::Open((Join-Path $root 'bridge.lock'),'OpenOrCreate','ReadWrite','None')
try{
 Write-Host "PS Bridge 已启动：$root"
 while($true){
  $null=Heartbeat
  foreach($entry in Get-ChildItem -LiteralPath $root -Directory -Filter 'ps*'){
   if($entry.Name -notmatch '^(?:PSB|ps bridge|psgpt)-[0-9]{13}-[a-f0-9]+$' -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)){continue}
   if([DateTime]::UtcNow -gt $entry.CreationTimeUtc.AddHours(24) -or (Test-Path -LiteralPath (Join-Path $entry.FullName 'cleanup'))){
    $known='ready','task.json','status.json','status.json.tmp','reference.raw','reference.json','mask.raw','mask.json','cancel','result.png','reference.png','selection.png','cleanup'
    foreach($file in Get-ChildItem -LiteralPath $entry.FullName -File){
     if(($file.Name -in $known -or $file.Name -cmatch '^attachment-[1-8]\.(png|jpe?g|bmp)$') -and !($file.Attributes -band [IO.FileAttributes]::ReparsePoint)){if($file.Name -ne 'cleanup'){try{[IO.File]::Delete($file.FullName)}catch{}}}
    }
    $left=@(Get-ChildItem -LiteralPath $entry.FullName -Force)
    if($left.Count -eq 1 -and $left[0].Name -eq 'cleanup' -and !($left[0].Attributes -band [IO.FileAttributes]::ReparsePoint)){
     try{[IO.File]::Delete($left[0].FullName)}catch{}
    }
    if(!(Get-ChildItem -LiteralPath $entry.FullName -Force)){try{[IO.Directory]::Delete($entry.FullName)}catch{}}
    continue
   }
   if(!(Test-Path -LiteralPath (Join-Path $entry.FullName 'ready'))){continue}
   $path=Join-Path $entry.FullName 'status.json'
   if(!(Test-Path -LiteralPath $path)){Run-Task $entry}
   elseif((Read-Json $path).stage -notin 'done','error','cancelled'){
    $script:job=$entry.FullName
    Status 'error' '上次桥接中断，请重新提交。'
   }
  }
  Start-Sleep -Seconds 2
 }
}finally{$lock.Dispose()}









