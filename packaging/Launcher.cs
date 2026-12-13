using System;
using System.IO;
using System.Diagnostics;
using System.Windows.Forms;
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyInformationalVersion("1.0.0.0")]
class BridgeLauncher {
 [STAThread] static void Main(string[] args) {
  string home=AppDomain.CurrentDomain.BaseDirectory;
  try {
   var prefs=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"PS-GPT-Bridge","exchange.txt");
   var exchange=File.ReadAllText(prefs).Trim();
   if(!Path.IsPathRooted(exchange)||exchange.IndexOf('"')>=0||!Directory.Exists(exchange))throw new Exception("交接目录不可用，请连接磁盘或重新安装。");
   var ps=Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe");
   var cmd="-NoProfile -STA -ExecutionPolicy RemoteSigned -WindowStyle Hidden -File \""+Path.Combine(home,"Bridge-GUI.ps1")+"\" -Directory \""+exchange.TrimEnd('\\')+"\"";
   if(args.Length==1 && args[0]=="--tutorial") cmd+=" -Tutorial";
   Process.Start(new ProcessStartInfo(ps,cmd){WorkingDirectory=home,CreateNoWindow=true,UseShellExecute=false,WindowStyle=ProcessWindowStyle.Hidden});
  } catch(Exception e) {MessageBox.Show(e.Message,"PS 桥接助手");}
 }
}
