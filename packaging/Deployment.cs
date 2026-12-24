using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Windows.Forms;
using System.Threading;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32;

internal sealed class Deployment {
    internal const string Version="1.0.0.7", Name="PS Bridge", Id="local.ps.gpt.bridge.cep", Record="psgpt-install-state.json";
    internal const string App="PS Bridge.exe", RemoveExe="Uninstall.exe", Inventory="installed-files.txt";
    internal string Home;
    string installedHome;
    internal readonly string Panel, Local, Profile, Entry, Adobe;
    readonly string[] links;
    internal readonly bool Upgrading;
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=64*1024*1024};
    static readonly string[] panelFiles={"CSXS\\manifest.xml","main.js","index.html","tokens.css","themes.css","gradient.js","shader-native.png","shader-atlas.png","photoshop.jsx","content-align.jsx","elements.js","pixels.js","studio.js","panel-small.png","panel-small_x2.png","panel-small@2X.png","panel-icon.png","PS Bridge Panel.exe"};
    static readonly string[] localSettings={"api.json","layout-order.json","home.json","appearance.txt","desktop-design.txt","codex-windows.json"};
    static readonly string[] userSettings={"panel-settings.json","panel-settings.backup.json","exchange.txt","completion-sound","failure-sound","presets-before-import.json"};
    static string Special(Environment.SpecialFolder folder){return Environment.GetFolderPath(folder);}
    static string P(string dir,string name){return Path.Combine(dir,name);}
    internal Deployment(string test=null){
        string local=test==null?Special(Environment.SpecialFolder.LocalApplicationData):P(test,"local");
        string roaming=test==null?Special(Environment.SpecialFolder.ApplicationData):P(test,"roaming");
        Panel=P(roaming,@"Adobe\CEP\extensions\"+Id);
        Local=P(local,"PS-GPT-Bridge");Profile=P(roaming,"PS-GPT-Bridge");
        string reg=test==null?@"Software\":@"Software\PSBridgeTests\"+Path.GetFileName(test)+@"\";
        Entry=reg+@"Microsoft\Windows\CurrentVersion\Uninstall\PS-Bridge-Assistant";
        using(var key=Registry.CurrentUser.OpenSubKey(Entry)){
            string prior=key==null?null:key.GetValue("InstallLocation") as string;
            if(!String.IsNullOrWhiteSpace(prior)){
                prior=BridgeDirectory.Normalize(prior);
                if(!Path.GetFileName(prior).Equals("PS Bridge",StringComparison.OrdinalIgnoreCase)
                  && !BridgeDirectory.Same(prior,P(local,@"Programs\PS-Bridge-Assistant")))
                    throw new IOException("应用安装记录无效。");
                installedHome=Home=prior;Upgrading=true;
            }
        }
        if(Home==null)Home=test!=null?P(test,@"Program Files\PS Bridge"):
            Directory.Exists(@"D:\")?@"D:\Program Files\PS Bridge":P(local,@"Programs\PS Bridge");
        Adobe=reg+@"Adobe\CSXS.";
        links=new[]{test==null?Special(Environment.SpecialFolder.DesktopDirectory):P(test,"desktop"),
                    test==null?Special(Environment.SpecialFolder.Programs):P(test,"start")};
    }
    internal string ProgramFolder(string value){
        string path=(value??"").Trim().Replace('/','\\');
        if(path.Length==3 && path[1]==':' && path[2]=='\\')path=Path.Combine(path,Name);
        path=BridgeDirectory.Normalize(path);
        if(installedHome!=null && BridgeDirectory.Same(installedHome,path))return installedHome;
        return String.Equals(Path.GetFileName(path),Name,StringComparison.OrdinalIgnoreCase)?path:P(path,Name);
    }
    static string Link(string dir){return P(dir,"PS Bridge.lnk");}
    static void Safe(string path){
        string current=Path.GetFullPath(path);
        while(!string.IsNullOrEmpty(current) && current!=Path.GetPathRoot(current)){
            try{
                if((File.GetAttributes(current)&FileAttributes.ReparsePoint)!=0)
                    throw new IOException("不能通过链接操作 "+path+" ("+current+")");
            }catch(FileNotFoundException){}catch(DirectoryNotFoundException){}
            current=Path.GetDirectoryName(current);
        }
    }
    static void Empty(string folder){
        if(Directory.Exists(folder) && !Directory.EnumerateFileSystemEntries(folder).Any())Directory.Delete(folder);
    }
    [System.Runtime.InteropServices.DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window,int attr,ref int value,int size);
    static void RoundBounds(Control item,int preferred){
        int width=item.Width,height=item.Height;
        int d=Math.Min(Math.Min(width,height),preferred*2);
        if(d<2)return;
        using(var boundary=new System.Drawing.Drawing2D.GraphicsPath()){
            boundary.AddArc(0,0,d,d,180,90);boundary.AddArc(width-d,0,d,d,270,90);
            boundary.AddArc(width-d,height-d,d,d,0,90);boundary.AddArc(0,height-d,d,d,90,90);
            boundary.CloseFigure();item.Region=new System.Drawing.Region(boundary);
        }
    }
    internal static void Style(Form win){
        win.ControlAdded+=delegate(object sender,ControlEventArgs e){
            var button=e.Control as Button;
            if(button==null)return;
            bool primary=button.FlatStyle==FlatStyle.Flat;
            button.FlatStyle=FlatStyle.Flat;button.FlatAppearance.BorderSize=0;
            if(!primary){
                button.BackColor=System.Drawing.Color.FromArgb(227,237,252);
                button.ForeColor=System.Drawing.Color.FromArgb(23,78,143);
                button.FlatAppearance.MouseOverBackColor=System.Drawing.Color.FromArgb(213,231,253);
            }
            button.SizeChanged+=delegate{RoundBounds(button,Math.Max(10,button.Height/3));};
            RoundBounds(button,Math.Max(10,button.Height/3));
        };
        win.HandleCreated+=delegate{
            int rounded=2;
            try{if(DwmSetWindowAttribute(win.Handle,33,ref rounded,4)==0)return;}catch(DllNotFoundException){}
            RoundBounds(win,16);
        };
        win.SizeChanged+=delegate{if(win.IsHandleCreated && win.Region!=null)RoundBounds(win,16);};
    }
    internal static void CheckRunning(){
        Mutex instance;
        if(Mutex.TryOpenExisting(@"Local\PSBridge.Desktop.Running",out instance)){
            instance.Dispose();throw new IOException("请从托盘退出 PS Bridge，再继续。");
        }
    }
    internal string Exchange(){
        // Read the pre-1.0.0.4 panel setting only if a shared location has never been saved.
        string file=P(Profile,"exchange.txt"),panel=P(Profile,"panel-settings.json");
        if(File.Exists(file) && !String.IsNullOrWhiteSpace(File.ReadAllText(file)))return BridgeDirectory.Read(file);
        string root=P(Home,"Exchange");
        foreach(var source in new[]{panel,P(Profile,"panel-settings.backup.json")}){
            if(!File.Exists(source))continue;
            Dictionary<string,object> data;
            try{data=json.Deserialize<Dictionary<string,object>>(File.ReadAllText(source));}
            catch(ArgumentException){continue;}
            catch(InvalidOperationException){continue;}
            if(data==null)continue;
            object last;
            if(data.TryGetValue("ps-gpt-folder-v1",out last) && !string.IsNullOrWhiteSpace(last as string))root=(string)last;
            break;
        }
        return BridgeDirectory.Normalize(root);
    }
    internal class Mode {
        public bool hadValue{get;set;}
        public string kind{get;set;}
        public object value{get;set;}
        public string extensionId{get;set;}
        public Mode cep11{get;set;}
    }
    Mode Current(int version) {
        using(var key=Registry.CurrentUser.OpenSubKey(Adobe+version)){
            const string prop="PlayerDebugMode";
            if(key==null || key.GetValue(prop)==null)return new Mode();
            return new Mode{hadValue=true,kind=key.GetValueKind(prop).ToString(),value=key.GetValue(prop,null,RegistryValueOptions.DoNotExpandEnvironmentNames)};
        }
    }
    void Restore(int version, Mode mode){
        if(mode==null)return;
        using(var key=Registry.CurrentUser.OpenSubKey(Adobe+version,true)){
            if(key==null || Convert.ToString(key.GetValue("PlayerDebugMode"))!="1")return;
            if(!mode.hadValue)key.DeleteValue("PlayerDebugMode",false);
            else key.SetValue("PlayerDebugMode",mode.value,(RegistryValueKind)Enum.Parse(typeof(RegistryValueKind),mode.kind));
        }
    }
    Mode Original(){
        string record=P(Panel,Record);
        Safe(record);
        if(!File.Exists(record)){
            if(Directory.Exists(Panel)&&Directory.EnumerateFileSystemEntries(Panel).Any())
                throw new IOException("发现未登记的同名面板，已保留原文件。");
            var fresh=Current(12);fresh.extensionId=Id;fresh.cep11=Current(11);return fresh;
        }
        var saved=json.Deserialize<Mode>(File.ReadAllText(record));
        if(saved==null||saved.extensionId!=Id)throw new IOException("面板安装记录不匹配。");
        if(saved.cep11==null)saved.cep11=Current(11);
        return saved;
    }
    // Only accept known payload paths relative to this application's own directory.
    static string Owned(string home,string relative){
        if(string.IsNullOrEmpty(relative) || Path.IsPathRooted(relative) || relative.Contains(":") || relative.Contains("..") ||
           relative.Contains("/") || relative.IndexOfAny(Path.GetInvalidPathChars())>=0)throw new IOException("安装记录中的路径无效。");
        string full=Path.GetFullPath(P(home,relative));
        if(!full.StartsWith(home+"\\",StringComparison.OrdinalIgnoreCase))throw new IOException("安装记录越界。");
        Safe(full);return full;
    }
    static string[] Previous(string home){
        string inv=Owned(home,Inventory);
        if(!File.Exists(inv)){
            if(Directory.Exists(home)&&Directory.EnumerateFileSystemEntries(home).Any(x=>!String.Equals(x,P(home,"Exchange"),StringComparison.OrdinalIgnoreCase)))throw new IOException("安装目录中存在未登记文件，无法覆盖。");
            return new string[0];
        }
        string[] files=File.ReadAllLines(inv);
        if((!files.Contains(App)&&!files.Contains("PS-Bridge.exe"))||!files.Contains(RemoveExe))throw new IOException("安装清单无效。");
        foreach(string f in files)Owned(home,f);
        return files;
    }
    static dynamic Shortcut(string file){
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        return shell.CreateShortcut(file);
    }
    void Register(long size){
        using(var key=Registry.CurrentUser.CreateSubKey(Entry)){
            key.SetValue("DisplayName",Name);
            key.SetValue("Publisher","南城pp");
            key.SetValue("DisplayVersion",Version);
            key.SetValue("DisplayIcon",P(Home,App)+",0");
            key.SetValue("InstallLocation",Home);
            key.SetValue("InstallDate",DateTime.Now.ToString("yyyyMMdd"));
            key.SetValue("EstimatedSize",(int)(size/1024));
            key.SetValue("URLInfoAbout","https://github.com/ASouthSide/PS-Bridge-Assistant");
            key.SetValue("NoModify",1);key.SetValue("NoRepair",1);
            key.SetValue("UninstallString","\""+P(Home,RemoveExe)+"\"");
        }
    }
    static void Copy(string src,string dst){
        Safe(dst);Directory.CreateDirectory(Path.GetDirectoryName(dst));File.Copy(src,dst,true);
    }
    // Check write access without creating or truncating files. A running CEP helper can
    // still hold the installed executable after the desktop assistant has exited.
    static void CheckReplaceable(string path,bool panel){
        if(!File.Exists(path))return;
        try{
            using(File.Open(path,FileMode.Open,FileAccess.Write,FileShare.Read)){}
        }catch(IOException ex){
            throw new IOException("无法更新 "+Path.GetFileName(path)+"。"+
                (panel?"请保存工作并退出 Photoshop 后重试。":"请从托盘退出 PS Bridge 后重试。"),ex);
        }
    }
    internal void Install(string stage,string selected=null){
        var saved=Original();
        string root=BridgeDirectory.Normalize(selected??Exchange());
        Safe(Home);Safe(root);
        if(BridgeDirectory.Same(Home,root))throw new IOException("交接目录必须与程序目录分开。");
        string prior=installedHome;
        bool moving=prior!=null && !BridgeDirectory.Same(prior,Home);
        string[] retired=new string[0];
        if(moving){
            if(prior.StartsWith(Home+"\\",StringComparison.OrdinalIgnoreCase) ||
               Home.StartsWith(prior+"\\",StringComparison.OrdinalIgnoreCase))
                throw new IOException("请选择旧程序目录以外的位置。");
            if(File.Exists(Owned(Home,Inventory)))throw new IOException("目标位置已有其他安装，请另选目录。");
            retired=Previous(prior);
        }
        var previous=Previous(Home);
        var files=Directory.GetFiles(stage,"*",SearchOption.AllDirectories).Select(x=>x.Substring(stage.Length+1)).ToArray();
        if(!files.Contains(App)||!files.Contains(RemoveExe))throw new IOException("程序文件不完整。");
        foreach(var f in files)if(File.Exists(Owned(Home,f))&&!previous.Contains(f))throw new IOException("不能覆盖其他文件 "+f);
        foreach(var f in panelFiles)CheckReplaceable(Owned(Panel,f),true);
        foreach(var f in previous)CheckReplaceable(Owned(Home,f),false);
        foreach(var f in retired)CheckReplaceable(Owned(prior,f),false);
        string backup=stage+".rollback";
        Safe(backup);
        Directory.CreateDirectory(backup);
        var undo=new Stack<Action>();
        Action<string> protect=dest=>{
            Safe(dest);
            if(File.Exists(dest)){
                string copy=P(backup,Guid.NewGuid().ToString("N"));
                File.Copy(dest,copy);
                undo.Push(()=>Copy(copy,dest));
            }else undo.Push(()=>File.Delete(dest));
        };
        var mode11=Current(11);var mode12=Current(12);
        try{
            Directory.CreateDirectory(root);
            BridgeDirectory.Check(root,Home);
            Directory.CreateDirectory(Profile);
            foreach(string f in files){
                var to=Owned(Home,f);protect(to);Copy(P(stage,f),to);
            }
            foreach(string f in previous.Except(files)){
                string old=Owned(Home,f);protect(old);File.Delete(old);
            }
            string list=Owned(Home,Inventory);
            protect(list);File.WriteAllLines(list,files);
            foreach(string f in panelFiles){
                string to=Owned(Panel,f);protect(to);Copy(P(stage,@"panel\"+f),to);
            }
            var oldHelper=Owned(Panel,"PS-Bridge-Panel.exe");
            if(File.Exists(oldHelper)){protect(oldHelper);File.Delete(oldHelper);}
            var legacy=Owned(Panel,"Hide-ResizeGripper.ps1");
            if(File.Exists(legacy)){protect(legacy);File.Delete(legacy);}
            string record=Owned(Panel,Record);protect(record);
            File.WriteAllText(record,json.Serialize(saved),Encoding.UTF8);
            string exchange=P(Profile,"exchange.txt");
            Safe(exchange);
            if(!File.Exists(exchange)||!String.Equals(File.ReadAllText(exchange).Trim().Replace('/','\\'),root,StringComparison.OrdinalIgnoreCase)){
                protect(exchange);BridgeDirectory.Save(exchange,root);
            }
            foreach(var dir in links){
                Directory.CreateDirectory(dir);
                var oldLink=P(dir,"启动 PS 桥接助手.lnk");
                Safe(oldLink);
                if(File.Exists(oldLink) && String.Equals((string)Shortcut(oldLink).TargetPath,P(Home,"PS-Bridge.exe"),StringComparison.OrdinalIgnoreCase)){
                    protect(oldLink);File.Delete(oldLink);
                }
                var path=Link(dir);
                Safe(path);
                if(File.Exists(path)){
                    string target=(string)Shortcut(path).TargetPath;
                    if(!String.Equals(target,P(Home,App),StringComparison.OrdinalIgnoreCase) &&
                       !(moving && String.Equals(target,P(prior,App),StringComparison.OrdinalIgnoreCase)))
                        throw new IOException("已有同名快捷方式，请先为其改名。");
                }
                protect(path);
                dynamic link=Shortcut(path);
                link.TargetPath=P(Home,App);link.Arguments="";link.WorkingDirectory=Home;
                link.Description="打开 PS Bridge";link.IconLocation=P(Home,App)+",0";link.Save();
            }
            foreach(var v in new[]{11,12})using(var key=Registry.CurrentUser.CreateSubKey(Adobe+v)){
                key.SetValue("PlayerDebugMode","1",RegistryValueKind.String);
            }
            // Retire only manifest-owned program files. Keep Exchange and user files in place.
            if(retired.Length>0){
                foreach(string f in retired.Concat(new[]{Inventory})){
                    var old=Owned(prior,f);
                    if(!File.Exists(old))continue;
                    if(f.StartsWith(@"Exchange\",StringComparison.OrdinalIgnoreCase) ||
                       old.StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase))
                        throw new IOException("旧版安装清单与交接目录冲突。");
                    protect(old);File.Delete(old);
                }
            }
            Register(files.Sum(f=>new FileInfo(P(stage,f)).Length));
        }catch{
            Restore(11,mode11);Restore(12,mode12);
            while(undo.Count>0)undo.Pop()();
            throw;
        }
        installedHome=Home;
        ClearStage(backup);
        if(retired.Length>0)try{PruneEmpty(prior,retired);}catch(IOException){}catch(UnauthorizedAccessException){}

    }
    internal static void ClearStage(string dir){
        if(!Directory.Exists(dir))return;
        Safe(dir);
        foreach(var file in Directory.GetFiles(dir)){Safe(file);File.Delete(file);}
        foreach(var child in Directory.GetDirectories(dir))ClearStage(child);
        Empty(dir);
    }
    static void PruneEmpty(string home,string[] files){
        foreach(string file in files){
            string dir=Path.GetDirectoryName(P(home,file));
            while(dir.Length>home.Length){Empty(dir);dir=Path.GetDirectoryName(dir);}
        }
        Empty(home);
    }
    internal void Uninstall(bool keep){
        var files=Previous(Home);
        if(files.Length==0)throw new IOException("没有找到本应用的安装记录。");
        string record=Owned(Panel,Record);
        Mode saved=File.Exists(record)?Original():null;
        var targets=files.Select(f=>Owned(Home,f)).ToList();
        if(saved!=null)targets.AddRange(panelFiles.Select(f=>Owned(Panel,f)));
        if(!keep){
            targets.AddRange(localSettings.Select(f=>Owned(Local,f)));
            targets.AddRange(userSettings.Select(f=>Owned(Profile,f)));
            Safe(P(Profile,"reset-panel-once"));
        }
        foreach(string file in targets){
            if(File.Exists(file) && !file.Equals(Application.ExecutablePath,StringComparison.OrdinalIgnoreCase))
                using(var probe=File.Open(file,FileMode.Open,FileAccess.Read,FileShare.None)){}
        }
        foreach(var dir in links){
            var path=Link(dir);Safe(path);
            if(File.Exists(path) && String.Equals((string)Shortcut(path).TargetPath,P(Home,App),StringComparison.OrdinalIgnoreCase))File.Delete(path);
        }
        if(!keep){
            Directory.CreateDirectory(Profile);
            File.WriteAllText(P(Profile,"reset-panel-once"),"1");
        }
        foreach(var file in targets){
            if(file.Equals(P(Home,RemoveExe),StringComparison.OrdinalIgnoreCase))continue;
            if(File.Exists(file))File.Delete(file);
        }
        if(saved!=null){
            Restore(11,saved.cep11);Restore(12,saved);
            File.Delete(record);Empty(P(Panel,"CSXS"));Empty(Panel);
        }
        var self=P(Home,RemoveExe);
        if(self.Equals(Application.ExecutablePath,StringComparison.OrdinalIgnoreCase)){
            // The running image cannot be unlinked on Windows. Move it out of the installation.
            string tmp=P(Path.GetTempPath(),"PSBridge-"+Guid.NewGuid().ToString("N")+".tmp");
            File.Move(self,tmp);
        }else File.Delete(self);
        File.Delete(P(Home,Inventory));
        PruneEmpty(Home,files);
        installedHome=null;
        Registry.CurrentUser.DeleteSubKey(Entry,false);
    }
}
