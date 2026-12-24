using System;

using System.IO;
using System.Reflection;
using System.Diagnostics;
using System.IO.Compression;
using System.Windows.Forms;
using System.Drawing;
[assembly:System.Reflection.AssemblyProduct("PS Bridge")]
[assembly: AssemblyTitle("PS Bridge安装程序")]
[assembly: AssemblyCompany("南城pp")]
[assembly: AssemblyVersion("1.0.0.7")]
[assembly: AssemblyFileVersion("1.0.0.7")]
[assembly: AssemblyInformationalVersion("1.0.0.7")]
class Setup : Form {
 Label text=new Label(); Button install=new Button(), exit=new Button();
 CheckBox guide=new CheckBox(); ProgressBar progress=new ProgressBar();
 string home;
 readonly Deployment deploy=new Deployment();
 TextBox location=new TextBox(), exchange=new TextBox();
 Button programBrowse=new Button(), exchangeBrowse=new Button();
 void FolderRow(string title,int y,TextBox field,Button browse,bool program){
  var label=new Label{Text=title,AutoSize=true};label.Location=new Point(30,y);
  field.SetBounds(30,y+28,488,32);field.AccessibleName=title;
  browse.Text="浏览…";browse.SetBounds(528,y+24,92,35);
  browse.Click+=(s,e)=>{
   using(var dialog=new FolderBrowserDialog()){
    dialog.Description=program?"选择安装位置，程序将放在 PS Bridge 子文件夹内。":"选择两端共用的专用交接目录。旧目录文件不会移动。";
    if(Directory.Exists(field.Text))dialog.SelectedPath=field.Text;
    if(dialog.ShowDialog(this)!=DialogResult.OK)return;
    var picked=dialog.SelectedPath;
    if(program){
     location.Text=deploy.ProgramFolder(picked);
     SyncLocation();
    }else exchange.Text=picked;
   }
  };
  Controls.AddRange(new Control[]{label,field,browse});
 }
 static string[] required={"PS Bridge.exe","Settings-Archive.js","runtime/node.exe","runtime/LICENSE","Uninstall.exe","Bridge-API.js","CodexWorker.js","Image-Cache.js","panel/main.js","panel/index.html","panel/photoshop.jsx","panel/elements.js","panel/studio.js","panel/pixels.js","panel/PS Bridge Panel.exe","panel/CSXS/manifest.xml","panel/panel-small.png","panel/panel-small_x2.png","panel/panel-small@2X.png","bridge.ico","vendor/playwright-core/index.js","Quota.js"};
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
 string suggestedExchange;
 void SyncLocation(){
  string destination=deploy.ProgramFolder(location.Text);
  location.Text=destination;
  if(!deploy.Upgrading && String.Equals(exchange.Text,suggestedExchange,StringComparison.OrdinalIgnoreCase)){
   suggestedExchange=Path.Combine(destination,"Exchange");
   exchange.Text=suggestedExchange;
  }
 }
 Setup(){
  Deployment.Style(this);
  Text="PS Bridge · 安装"; Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
  Font=new Font("Microsoft YaHei UI",10); AutoScaleMode=AutoScaleMode.Dpi;
  ClientSize=new Size(650,508); FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;
  BackColor=Color.FromArgb(245,246,250);ForeColor=Color.FromArgb(29,29,31);
  var brand=new PictureBox{Image=Icon.ToBitmap(),SizeMode=PictureBoxSizeMode.Zoom};brand.SetBounds(26,24,44,44);Controls.Add(brand);
  var title=new Label{Text="PS Bridge  "+Deployment.Version,Font=new Font("Microsoft YaHei UI",17,FontStyle.Bold)};title.SetBounds(82,27,400,43);Controls.Add(title);
  text.SetBounds(30,82,590,82);
  text.Text="安装桌面应用和 Photoshop 面板，保留已有设置。支持 Windows x64 和 Photoshop 2022–2026。将为当前用户启用 CEP 11 / 12 未签名扩展加载，请仅安装可信扩展。";
  location.Text=deploy.Home;
  try {exchange.Text=deploy.Exchange();}catch(IOException){exchange.Text="";}
  suggestedExchange=Path.Combine(location.Text,"Exchange");
  location.Leave+=(s,e)=>{try{SyncLocation();}catch(ArgumentException){}catch(IOException){}};
  FolderRow(deploy.Upgrading?"程序位置（可更改）":"程序位置",168,location,programBrowse,true);
  FolderRow("交接目录 · 桌面与 Photoshop 共用",244,exchange,exchangeBrowse,false);
  var hint=new Label{Text="选择上级目录时自动补全 PS Bridge。更改程序位置不会移动作品。",ForeColor=Color.DimGray};
  hint.SetBounds(30,312,590,30);Controls.Add(hint);
  guide.Text="完成后打开使用教程（可随时跳过）";guide.Checked=!deploy.Upgrading;guide.SetBounds(30,350,570,32);
  progress.SetBounds(30,397,590,6);progress.Visible=false;
  install.Text="安装";install.BackColor=Color.FromArgb(0,122,255);install.ForeColor=Color.White;install.FlatStyle=FlatStyle.Flat;install.FlatAppearance.BorderSize=0;
  install.SetBounds(478,433,142,44);exit.Text="取消";exit.SetBounds(359,433,108,44);
  Controls.AddRange(new Control[]{text,guide,progress,install,exit});
  exit.Click+=(s,e)=>Close();install.Click+=Install;AcceptButton=install;
 }
 async void Install(object sender,EventArgs ev){
  if(home!=null){Process.Start(Path.Combine(home,"PS Bridge.exe"),guide.Checked?"--tutorial":"");Close();return;}
  install.Enabled=exit.Enabled=ControlBox=false;progress.Visible=true;progress.Style=ProgressBarStyle.Marquee;
  text.Text="正在安装桌面助手和 Photoshop 面板…";
  try{
   Deployment.CheckRunning();
   SyncLocation();
   deploy.Home=location.Text;
   string selected=BridgeDirectory.Normalize(exchange.Text);
   location.Enabled=programBrowse.Enabled=exchangeBrowse.Enabled=exchange.Enabled=false;
   var dest=deploy.Home;
   await System.Threading.Tasks.Task.Run(()=>{
    var stage=Path.Combine(Path.GetTempPath(),"PSBridge-Setup-"+Guid.NewGuid().ToString("N"));
    try{ Unpack(stage); deploy.Install(stage,selected); }
    finally{ Deployment.ClearStage(stage); }
   });
   home=dest;text.Text="安装完成。\r\n\r\n请重启 Photoshop，在「窗口 → 扩展功能（旧版）」里打开 PS Bridge。如旧版助手仍在托盘中，请退出旧版或重新登录 Windows 后再打开。";
   install.Text="启动助手";exit.Text="完成";
  }catch(Exception ex){location.Enabled=programBrowse.Enabled=exchangeBrowse.Enabled=exchange.Enabled=true;text.Text="安装未完成。请确认目录可写，且 Photoshop 面板文件未被占用。";MessageBox.Show(ex.Message,Text);}
  finally{progress.Visible=false;install.Enabled=exit.Enabled=ControlBox=true;}
 }
 [STAThread] static int Main(string[] args){
  if(args.Length==1 && args[0]=="--verify"){try{Unpack(null);return 0;}catch{return 1;}}
  Application.EnableVisualStyles();
  using(var mutex=new System.Threading.Mutex(false,@"Local\PSBridge.Setup")){
    try{if(!mutex.WaitOne(0))return 2;}catch(System.Threading.AbandonedMutexException){}
    try{Application.Run(new Setup());}catch(Exception ex){MessageBox.Show(ex.Message,Deployment.Name);return 1;}
  }
  return 0;
 }
}
