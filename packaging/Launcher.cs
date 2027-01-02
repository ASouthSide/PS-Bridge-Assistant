using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using System.Threading;
using System.Management.Automation;
using System.Management.Automation.Runspaces;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using System.Collections.Generic;
[assembly: AssemblyTitle("PS Bridge")]
[assembly: AssemblyProduct("PS Bridge")]
[assembly: AssemblyCompany("南城pp")]
[assembly: AssemblyVersion("1.0.0.8")]
[assembly: AssemblyFileVersion("1.0.0.8")]
[assembly: AssemblyInformationalVersion("1.0.0.8")]

public sealed class BridgeApplication : Form {
    static readonly string Home=AppDomain.CurrentDomain.BaseDirectory;
    static FileStream lease;
    static bool restart, background;
    static string root;
    public static void Restart(bool tray){ restart=true; background=tray; }
    public static void RunWindow(Form window) { Application.Run(window); }
    public static void ReleaseWorker(){
        if(lease!=null){lease.Dispose();lease=null;}
    }
    public static Process StartWorker(string codex){
        string guard=Path.Combine(root,"codex-worker.pid");
        if(lease!=null) return null;
        try {
            lease=File.Open(Path.Combine(root,"bridge.lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);
            if(File.Exists(guard)){
                // Only a stale marker opens exclusively. A worker keeps its writer until exit.
                using(var stream=File.Open(guard,FileMode.Open,FileAccess.Read,FileShare.None))
                using(var reader=new StreamReader(stream)){
                    int pid;
                    if(Int32.TryParse(reader.ReadToEnd().Trim(),out pid) && pid>0){
                        try { using(var old=Process.GetProcessById(pid)){
                            if(!old.HasExited && old.ProcessName=="node"){ ReleaseWorker(); return null; }
                        }} catch(ArgumentException){}
                    }
                }
                File.Delete(guard);
            }
            var psi=new ProcessStartInfo(Path.Combine(Home,@"runtime\node.exe"),
                "\""+Path.Combine(Home,"CodexWorker.js")+"\" \""+root.TrimEnd('\\')+"\" \""+codex+"\""){
                UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=Home,RedirectStandardError=true,
                RedirectStandardOutput=true,StandardErrorEncoding=Encoding.UTF8,StandardOutputEncoding=Encoding.UTF8};
            var child=new Process{StartInfo=psi};
            child.OutputDataReceived+=(s,e)=>Log("bridge-launch.log",e.Data);
            child.ErrorDataReceived+=(s,e)=>Log("bridge-launch-error.log",e.Data);
            child.Start();child.BeginOutputReadLine();child.BeginErrorReadLine();
            return child;
        }catch(IOException ex){
            ReleaseWorker();
            if((ex.HResult&65535)==32 || (ex.HResult&65535)==33)return null;
            throw;
        }catch{ReleaseWorker();throw;}
    }
    static void Log(string file,string line){
        if(line==null)return;
        try{File.AppendAllText(Path.Combine(root,file),line+Environment.NewLine);}catch(IOException){}catch(UnauthorizedAccessException){}
    }
    // Only the local worker's redirected pipe receives plaintext. Never write it to a log.
    static int ReadVault(){
        try{
            if(!Console.IsOutputRedirected)return 1;
            var path=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"PS-GPT-Bridge\api.json");
            string json;
            using(var fs=File.Open(path,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete))
            using(var sr=new StreamReader(fs)){
                json=sr.ReadToEnd();
                var data=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(json);
                if(data.ContainsKey("dpapiV1"))
                    json=Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String((string)data["dpapiV1"]),null,DataProtectionScope.CurrentUser));
                else {
                    var bytes=ProtectedData.Protect(Encoding.UTF8.GetBytes(json),null,DataProtectionScope.CurrentUser);
                    if(Encoding.UTF8.GetString(ProtectedData.Unprotect(bytes,null,DataProtectionScope.CurrentUser))!=json)return 1;
                    var temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
                    try{
                        File.WriteAllText(temp,new JavaScriptSerializer().Serialize(new {dpapiV1=Convert.ToBase64String(bytes)}));
                        if(File.ReadAllText(path)==json)File.Replace(temp,path,null);
                    }finally{File.Delete(temp);}
                }
            }
            byte[] body=Encoding.UTF8.GetBytes(json);
            using(var output=Console.OpenStandardOutput())output.Write(body,0,body.Length);
            return 0;
        }catch{return 1;}
    }
    // Use the system DPI. BridgeGlass scales layout once, fonts stay in points.
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    static string ParseImportArg(string[] args){
        for(int i=0;i<args.Length;i++){
            if(string.Equals(args[i],"--import",StringComparison.OrdinalIgnoreCase) && i+1<args.Length){
                string p=args[i+1].Trim().Trim('"');
                if(!string.IsNullOrEmpty(p) && p.EndsWith(".psbridge",StringComparison.OrdinalIgnoreCase))
                    try{return Path.GetFullPath(p);}catch{}
            }
        }
        if(args.Length==1){
            string single=args[0].Trim().Trim('"');
            if(!single.StartsWith("-") && single.EndsWith(".psbridge",StringComparison.OrdinalIgnoreCase))
                try{return Path.GetFullPath(single);}catch{}
        }
        return "";
    }
    static bool HandOffToRunning(string importFile){
        if(string.IsNullOrEmpty(importFile))return false;
        EventWaitHandle wake;
        if(!EventWaitHandle.TryOpenExisting(@"Local\PSGPTBridge-Desktop",out wake))return false;
        using(wake){
            string pending=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"PS-GPT-Bridge\pending-import.txt");
            Directory.CreateDirectory(Path.GetDirectoryName(pending));
            File.WriteAllText(pending,importFile,new UTF8Encoding(false));
            wake.Set();
            return true;
        }
    }
    [STAThread] static int Main(string[] args) {
        if(args.Length==1 && args[0]=="--worker-vault")return ReadVault();
        bool test=args.Length==1 && args[0]=="--self-test";
        string importFile=test?"":ParseImportArg(args);
        if(!test && !string.IsNullOrEmpty(importFile) && HandOffToRunning(importFile))return 0;
        try {
            var systemAware=new IntPtr(-2);
            if(!SetProcessDpiAwarenessContext(systemAware))SetThreadDpiAwarenessContext(systemAware);
        } catch(EntryPointNotFoundException) {}
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try{
            string prefs=BridgeDirectory.Shared;
            if(test){
                root=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"PSBridge-Check-"+Guid.NewGuid().ToString("N"))).FullName;
                foreach(var env in new[]{"LOCALAPPDATA","APPDATA","CODEX_HOME"})Environment.SetEnvironmentVariable(env,root);
                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
            }else {
                try {
                    root=BridgeDirectory.Read(prefs);
                    BridgeDirectory.Check(root,Home);
                }catch(Exception error){
                    if(MessageBox.Show("无法使用已保存的交接目录。请检查磁盘或权限。\r\n"+error.Message+"\r\n是否更改目录？取消将保留原设置。",
                        "PS Bridge",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return 2;
                    using(var picker=new FolderBrowserDialog{Description="选择 PS Bridge 共用的交接目录"}){
                        if(picker.ShowDialog()!=DialogResult.OK)return 2;
                        BridgeDirectory.Choose(picker.SelectedPath);
                        root=BridgeDirectory.Read(prefs);
                    }
                }
            }
            Directory.SetCurrentDirectory(Home);
            Environment.SetEnvironmentVariable("PATH",Path.Combine(Home,"runtime")+";"+Environment.GetEnvironmentVariable("PATH"));
            using(var instance=new Mutex(false,@"Local\PSBridge.Desktop.Running"))
            using(var form=new BridgeApplication())
            using(var ui=RunspaceFactory.CreateRunspace()){
                ui.ApartmentState=ApartmentState.STA;
                ui.ThreadOptions=PSThreadOptions.UseCurrentThread;
                ui.Open();
                ui.SessionStateProxy.SetVariable("BridgeHome",Home);
                ui.SessionStateProxy.SetVariable("BridgeWindow",form);
                ui.SessionStateProxy.SetVariable("BridgeTest",test);
                using(var reader=new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("winforms")))
                using(var view=PowerShell.Create()){
                    view.Runspace=ui;
                    view.AddScript(reader.ReadToEnd()).AddParameter("Directory",root)
                        .AddParameter("StartInTray",Array.IndexOf(args,"--tray")>=0 && string.IsNullOrEmpty(importFile))
                        .AddParameter("Tutorial",Array.IndexOf(args,"--tutorial")>=0)
                        .AddParameter("ImportFile",importFile);
                    view.Invoke();
                    if(test){
                        foreach(var e in view.Streams.Error)Console.Error.WriteLine(e.Exception.Message+" "+e.ScriptStackTrace);
                        bool heartbeat=File.Exists(Path.Combine(root,"bridge.json")),pending=File.Exists(Path.Combine(root,"codex-worker.pid"));
                        Log("self-test.txt","heartbeat="+heartbeat+" pending="+pending+" errors="+view.Streams.Error.Count+" state="+view.InvocationStateInfo.State);
                        foreach(var issue in view.Streams.Error)Log("self-test.txt",issue.Exception.Message+" "+issue.ScriptStackTrace);
                        if(!heartbeat||pending||view.Streams.Error.Count!=0||view.InvocationStateInfo.State!=PSInvocationState.Completed)return 4;
                        Console.WriteLine("PASS desktop form, native worker, heartbeat and tray exit");
                    }
                }
                GC.KeepAlive(instance);
            }
            if(restart)Process.Start(Application.ExecutablePath,background?"--tray":"");
            return 0;
        } catch(Exception e) {
            if(test){Console.Error.WriteLine(e.ToString());return 3;}
            MessageBox.Show(e.Message,"PS Bridge",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;
        } finally{ ReleaseWorker(); }
    }
}
