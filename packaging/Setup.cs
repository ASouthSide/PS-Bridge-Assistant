using System;
using System.IO;
using System.Reflection;
using System.Diagnostics;
using System.IO.Compression;
using System.Windows.Forms;
using System.Drawing;
[assembly: AssemblyTitle("PS 桥接助手安装程序")]
[assembly: AssemblyCompany("南城pp")]
[assembly: AssemblyVersion("1.0.0.4")]
[assembly: AssemblyFileVersion("1.0.0.4")]
[assembly: AssemblyInformationalVersion("1.0.0.4")]
class Setup : Form {
 Label text=new Label(); Button install=new Button(), exit=new Button();
 CheckBox guide=new CheckBox(); ProgressBar progress=new ProgressBar();
 string home;
 static string[] required={"PS-Bridge.exe","runtime/node.exe","runtime/LICENSE","Bridge-GUI.ps1","Bridge-API.js","CodexWorker.js","Image-Cache.js","Support.ps1","Install-CEP.ps1","Install.ps1","panel/main.js","panel/index.html","panel/photoshop.jsx","panel/elements.js","panel/studio.js","panel/pixels.js","Vault.ps1","panel/Hide-ResizeGripper.ps1","panel/CSXS/manifest.xml","panel/panel-small.png","bridge.ico","vendor/playwright-core/index.js","Quota.js"};
 static void Unpack(string path) {
  using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
  using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)) {
   foreach(var file in required) if(zip.GetEntry(file)==null)throw new IOException("缺少文件 "+file);
   foreach(var e in zip.Entries) {
    if(e.FullName.IndexOf(':')>=0 || e.FullName.Contains("..") || Path.IsPathRooted(e.FullName))throw new IOException("安装文件路径无效");
    if(path==null){using(var read=e.Open())read.CopyTo(Stream.Null);continue;}
    var dest=Path.GetFullPath(Path.Combine(path,e.FullName));
    if(!dest.StartsWith(path+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new IOException();
    Directory.CreateDirectory(Path.GetDirectoryName(dest));
    if(e.Name!="")e.ExtractToFile(dest,false);
   }
  }
 }
 Setup(){
  Text="PS 桥接助手 · 安装"; Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
  Font=new Font("Microsoft YaHei",10); AutoScaleMode=AutoScaleMode.Dpi;
  ClientSize=new Size(548,388); FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;
  BackColor=Color.FromArgb(245,246,250);ForeColor=Color.FromArgb(29,29,31);
  var brand=new PictureBox{Image=Icon.ToBitmap(),SizeMode=PictureBoxSizeMode.Zoom};brand.SetBounds(26,24,44,44);Controls.Add(brand);
  var title=new Label{Text="PS 桥接助手  1.0.0.4",Font=new Font("Microsoft YaHei",17,FontStyle.Bold)};title.SetBounds(82,27,400,43);Controls.Add(title);
  text.SetBounds(30,90,486,145);
  text.Text="将为当前用户安装桌面助手、Photoshop CEP 面板和独立 Node.js 运行时，并在桌面及开始菜单创建快捷方式。\r\n\r\n适配目标为 Windows x64、Photoshop 2022–2026。安装会为当前用户启用 CEP 11 / 12 的未签名扩展加载。请仅安装可信扩展。安装完成后请重启 Photoshop。";
  guide.Text="完成后打开使用教程（可随时跳过）";guide.Checked=true;guide.SetBounds(30,240,470,32);
  progress.SetBounds(30,282,486,6);progress.Visible=false;
  install.Text="安装";install.BackColor=Color.FromArgb(0,122,255);install.ForeColor=Color.White;install.FlatStyle=FlatStyle.Flat;install.FlatAppearance.BorderSize=0;
  install.SetBounds(374,314,142,44);exit.Text="取消";exit.SetBounds(255,314,108,44);
  Controls.AddRange(new Control[]{text,guide,progress,install,exit});
  exit.Click+=(s,e)=>Close();install.Click+=Install;AcceptButton=install;
 }
 async void Install(object sender,EventArgs ev){
  if(home!=null){Process.Start(Path.Combine(home,"PS-Bridge.exe"),guide.Checked?"--tutorial":"");Close();return;}
  install.Enabled=exit.Enabled=ControlBox=false;progress.Visible=true;progress.Style=ProgressBarStyle.Marquee;
  text.Text="正在安装桌面助手和 Photoshop 面板…";
  try{
   var dest=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PS-Bridge-Assistant","1.0.0.4-"+Guid.NewGuid().ToString("N").Substring(0,8));
   await System.Threading.Tasks.Task.Run(()=>{
    Unpack(dest);
    var ps=Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe");
    var start=new ProcessStartInfo(ps,"-NoProfile -STA -ExecutionPolicy RemoteSigned -WindowStyle Hidden -File \""+Path.Combine(dest,"Install.ps1")+"\""){CreateNoWindow=true,UseShellExecute=false,WorkingDirectory=dest,RedirectStandardError=true};
    using(var p=Process.Start(start)){var err=p.StandardError.ReadToEnd();p.WaitForExit();if(p.ExitCode!=0)throw new Exception(err);}
   });
   home=dest;text.Text="安装完成。\r\n\r\n请重启 Photoshop，在「窗口 → 扩展功能（旧版）」里打开 PS 桥接助手。如旧版助手仍在托盘中，请退出旧版或重新登录 Windows 后再打开。";
   install.Text="启动助手";exit.Text="完成";
  }catch(Exception ex){text.Text="安装未完成。请确认目录可写，且 Photoshop 面板文件未被占用。";MessageBox.Show(ex.Message,Text);}
  finally{progress.Visible=false;install.Enabled=exit.Enabled=ControlBox=true;}
 }
 [STAThread] static int Main(string[] args){
  if(args.Length==1 && args[0]=="--verify"){try{Unpack(null);return 0;}catch{return 1;}}
  Application.EnableVisualStyles();Application.Run(new Setup());return 0;
 }
}
