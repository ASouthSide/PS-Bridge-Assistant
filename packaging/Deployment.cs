using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Windows.Forms;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Threading;
using System.Text;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using Microsoft.Win32;

internal sealed class InstallSummary {
    public string Home;
    public string Exchange;
    public bool OverwroteExisting;
    public int MergedMediaCount;
    public int MergedConfigCount;
}

internal sealed class Deployment {
    internal const string Version="1.0.0.8", Name="PS Bridge", Id="local.ps.gpt.bridge.cep", Record="psgpt-install-state.json";
    internal const string App="PS Bridge.exe", RemoveExe="Uninstall.exe", Inventory="installed-files.txt";
    internal string Home;
    string installedHome;
    internal readonly string Panel, Local, Profile, Entry, Adobe, ClassesRoot;
    readonly bool isTest;
    readonly string[] links;
    internal readonly bool Upgrading;
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=64*1024*1024};
    static readonly Regex TaskRegex=new Regex(@"^(?:PSB|ps bridge|psgpt)-\d{13}-[a-f0-9]+$",RegexOptions.Compiled);
    static readonly string[] panelFiles={"CSXS\\manifest.xml","main.js","index.html","tokens.css","themes.css","gradient.js","shader-native.png","shader-atlas.png","photoshop.jsx","content-align.jsx","elements.js","pixels.js","studio.js","panel-small.png","panel-small_x2.png","panel-small@2X.png","panel-icon.png","PS Bridge Panel.exe"};
    static readonly string[] localSettings={"api.json","layout-order.json","home.json","appearance.txt","desktop-design.txt","codex-windows.json"};
    static readonly string[] userSettings={"panel-settings.json","panel-settings.backup.json","exchange.txt","completion-sound","failure-sound","presets-before-import.json"};
    static readonly string[] runtimeExchangeFiles={"bridge.json","bridge.lock","codex-worker.pid","bridge-launch.log","bridge-launch-error.log","bridge-events.log","bridge-events.previous.log","photoshop-panel.json","codex-worker.log"};
    static readonly HashSet<string> mediaExtensions=new HashSet<string>(StringComparer.OrdinalIgnoreCase){".png",".jpg",".jpeg",".webp",".bmp",".gif",".tif",".tiff",".psd",".psb"};
    static readonly HashSet<string> programAssetFiles=new HashSet<string>(StringComparer.OrdinalIgnoreCase){"bridge.ico","panel-icon.png","panel-small.png","panel-small_x2.png","panel-small@2X.png","shader-native.png","shader-atlas.png","promo-cover.jpg"};
    static string Special(Environment.SpecialFolder folder){return Environment.GetFolderPath(folder);}
    static string P(string dir,string name){return Path.Combine(dir,name);}
    internal Deployment(string test=null){
        string local=test==null?Special(Environment.SpecialFolder.LocalApplicationData):P(test,"local");
        string roaming=test==null?Special(Environment.SpecialFolder.ApplicationData):P(test,"roaming");
        Panel=P(roaming,@"Adobe\CEP\extensions\"+Id);
        Local=P(local,"PS-GPT-Bridge");Profile=P(roaming,"PS-GPT-Bridge");
        string reg=test==null?@"Software\":@"Software\PSBridgeTests\"+Path.GetFileName(test)+@"\";
        isTest=test!=null;
        ClassesRoot=reg+"Classes";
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
    internal static void ApplyWindowChrome(Form win){
        win.HandleCreated+=delegate{
            int rounded=2;
            try{DwmSetWindowAttribute(win.Handle,33,ref rounded,4);}catch(DllNotFoundException){}
        };
    }
    internal static void Style(Form win){
        ApplyWindowChrome(win);
    }
    internal static void CheckRunning(){
        Mutex instance;
        if(Mutex.TryOpenExisting(@"Local\PSBridge.Desktop.Running",out instance)){
            instance.Dispose();throw new IOException("请从托盘退出 PS Bridge，再继续。");
        }
    }
    internal string PreviousExchange(){
        string file=P(Profile,"exchange.txt"),panel=P(Profile,"panel-settings.json");
        try{
            if(File.Exists(file) && !String.IsNullOrWhiteSpace(File.ReadAllText(file)))return BridgeDirectory.Read(file);
        }catch(IOException){}catch(UnauthorizedAccessException){}
        foreach(var source in new[]{panel,P(Profile,"panel-settings.backup.json")}){
            if(!File.Exists(source))continue;
            Dictionary<string,object> data;
            try{data=json.Deserialize<Dictionary<string,object>>(File.ReadAllText(source));}
            catch(ArgumentException){continue;}
            catch(InvalidOperationException){continue;}
            if(data==null)continue;
            object last;
            if(data.TryGetValue("ps-gpt-folder-v1",out last) && !string.IsNullOrWhiteSpace(last as string)){
                try{return BridgeDirectory.Normalize((string)last);}catch(IOException){}
            }
            break;
        }
        return null;
    }
    internal string Exchange(){
        string prev=PreviousExchange();
        return prev??BridgeDirectory.Normalize(Home);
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
            var fresh=Current(12);fresh.extensionId=Id;fresh.cep11=Current(11);return fresh;
        }
        try{
            var saved=json.Deserialize<Mode>(File.ReadAllText(record));
            if(saved!=null && saved.extensionId==Id){
                if(saved.cep11==null)saved.cep11=Current(11);
                return saved;
            }
        }catch(ArgumentException){}catch(InvalidOperationException){}
        var fallback=Current(12);fallback.extensionId=Id;fallback.cep11=Current(11);return fallback;
    }
    // Only accept known payload paths relative to this application's own directory.
    static string Owned(string home,string relative){
        if(string.IsNullOrEmpty(relative) || Path.IsPathRooted(relative) || relative.Contains(":") || relative.Contains("..") ||
           relative.Contains("/") || relative.IndexOfAny(Path.GetInvalidPathChars())>=0)throw new IOException("安装记录中的路径无效。");
        string full=Path.GetFullPath(P(home,relative));
        if(!full.StartsWith(home+"\\",StringComparison.OrdinalIgnoreCase))throw new IOException("安装记录越界。");
        Safe(full);return full;
    }
    static string[] Previous(string home,bool allowMissing){
        string inv=Owned(home,Inventory);
        if(!File.Exists(inv)){
            if(!allowMissing)return new string[0];
            return new string[0];
        }
        string[] files=File.ReadAllLines(inv).Where(x=>!string.IsNullOrWhiteSpace(x)).ToArray();
        if((!files.Contains(App)&&!files.Contains("PS-Bridge.exe"))||!files.Contains(RemoveExe))return new string[0];
        foreach(string f in files)Owned(home,f);
        return files;
    }
    static dynamic Shortcut(string file){
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        return shell.CreateShortcut(file);
    }
    [System.Runtime.InteropServices.DllImport("shell32.dll")]
    static extern void SHChangeNotify(int wEventId,int uFlags,IntPtr dwItem1,IntPtr dwItem2);
    void NotifyShell(){
        if(!isTest)try{SHChangeNotify(0x08000000,0x0000,IntPtr.Zero,IntPtr.Zero);}catch{}
    }
    internal const string AssocExt=".psbridge", AssocProgId="PSBridge.Config";
    void RegisterFileAssociation(){
        string exe=P(Home,App);
        using(var ext=Registry.CurrentUser.CreateSubKey(ClassesRoot+@"\"+AssocExt)){
            ext.SetValue("",AssocProgId);
            ext.SetValue("Content Type","application/x-psbridge");
            ext.SetValue("PerceivedType","document");
        }
        using(var openWith=Registry.CurrentUser.CreateSubKey(ClassesRoot+@"\"+AssocExt+@"\OpenWithProgids")){
            openWith.SetValue(AssocProgId,"");
        }
        using(var prog=Registry.CurrentUser.CreateSubKey(ClassesRoot+@"\"+AssocProgId)){
            prog.SetValue("","PS Bridge 加密配置文件");
            prog.SetValue("FriendlyTypeName","PS Bridge 加密配置文件");
        }
        using(var icon=Registry.CurrentUser.CreateSubKey(ClassesRoot+@"\"+AssocProgId+@"\DefaultIcon")){
            icon.SetValue("","\""+exe+"\",0");
        }
        using(var open=Registry.CurrentUser.CreateSubKey(ClassesRoot+@"\"+AssocProgId+@"\shell\open")){
            open.SetValue("","使用 PS Bridge 导入配置");
        }
        using(var cmd=Registry.CurrentUser.CreateSubKey(ClassesRoot+@"\"+AssocProgId+@"\shell\open\command")){
            cmd.SetValue("","\""+exe+"\" --import \"%1\"");
        }
        NotifyShell();
    }
    void UnregisterFileAssociation(){
        try{Registry.CurrentUser.DeleteSubKeyTree(ClassesRoot+@"\"+AssocProgId,false);}catch{}
        try{
            using(var openWith=Registry.CurrentUser.OpenSubKey(ClassesRoot+@"\"+AssocExt+@"\OpenWithProgids",true)){
                if(openWith!=null)openWith.DeleteValue(AssocProgId,false);
            }
            using(var ext=Registry.CurrentUser.OpenSubKey(ClassesRoot+@"\"+AssocExt,true)){
                if(ext!=null && string.Equals(ext.GetValue("") as string,AssocProgId,StringComparison.OrdinalIgnoreCase)){
                    ext.DeleteValue("",false);
                    if(string.Equals(ext.GetValue("Content Type") as string,"application/x-psbridge",StringComparison.OrdinalIgnoreCase))
                        ext.DeleteValue("Content Type",false);
                    if(string.Equals(ext.GetValue("PerceivedType") as string,"document",StringComparison.OrdinalIgnoreCase))
                        ext.DeleteValue("PerceivedType",false);
                }
            }
            using(var ext=Registry.CurrentUser.OpenSubKey(ClassesRoot+@"\"+AssocExt)){
                if(ext!=null && ext.ValueCount==0 && (ext.SubKeyCount==0 || (ext.SubKeyCount==1 && ext.GetSubKeyNames()[0].Equals("OpenWithProgids",StringComparison.OrdinalIgnoreCase)))){
                    using(var ow=ext.OpenSubKey("OpenWithProgids")){
                        if(ow==null || (ow.ValueCount==0 && ow.SubKeyCount==0))
                            Registry.CurrentUser.DeleteSubKeyTree(ClassesRoot+@"\"+AssocExt,false);
                    }
                }
            }
        }catch{}
        NotifyShell();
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
        RegisterFileAssociation();
    }
    static void Copy(string src,string dst){
        Safe(dst);Directory.CreateDirectory(Path.GetDirectoryName(dst));File.Copy(src,dst,true);
    }
    static bool SameFileContent(string a,string b){
        var ia=new FileInfo(a);var ib=new FileInfo(b);
        if(!ia.Exists||!ib.Exists||ia.Length!=ib.Length)return false;
        using(var sha=SHA256.Create())
        using(var sa=File.OpenRead(a))
        using(var sb=File.OpenRead(b)){
            byte[] ha=sha.ComputeHash(sa),hb=sha.ComputeHash(sb);
            if(ha.Length!=hb.Length)return false;
            for(int i=0;i<ha.Length;i++)if(ha[i]!=hb[i])return false;
            return true;
        }
    }
    static string UniqueConflictPath(string dst){
        string dir=Path.GetDirectoryName(dst),name=Path.GetFileNameWithoutExtension(dst),ext=Path.GetExtension(dst);
        string candidate=P(dir,name+"-merged"+ext);
        int index=2;
        while(File.Exists(candidate)){candidate=P(dir,name+"-merged-"+index+ext);index++;}
        return candidate;
    }
    static bool IsGeneratedSubpath(string relative){
        if(string.IsNullOrEmpty(relative))return false;
        string top=relative.Split('\\')[0];
        return top.Equals("Exchange",StringComparison.OrdinalIgnoreCase)
            || top.Equals("results",StringComparison.OrdinalIgnoreCase)
            || top.Equals(".ps-bridge-trash",StringComparison.OrdinalIgnoreCase)
            || TaskRegex.IsMatch(top);
    }
    static bool IsReparsePoint(string path){
        try{return (File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0;}
        catch(IOException){return false;}catch(UnauthorizedAccessException){return false;}
    }
    static bool HasBridgeMedia(string dir){
        if(!Directory.Exists(dir)||IsReparsePoint(dir))return false;
        if(Directory.Exists(P(dir,"results"))||Directory.Exists(P(dir,".ps-bridge-trash")))return true;
        try{
            foreach(var sub in Directory.GetDirectories(dir))if(TaskRegex.IsMatch(Path.GetFileName(sub)))return true;
            foreach(var f in Directory.GetFiles(dir,"image-cache-*.json"))return true;
        }catch(IOException){}catch(UnauthorizedAccessException){}
        return false;
    }
    static int MergeFileTree(string srcDir,string dstDir,bool overwriteNewer,Action<string> protect){
        if(!Directory.Exists(srcDir)||IsReparsePoint(srcDir))return 0;
        int count=0;
        foreach(var file in Directory.GetFiles(srcDir,"*",SearchOption.AllDirectories)){
            if(IsReparsePoint(file))continue;
            string rel=file.Substring(srcDir.Length+1);
            string target=P(dstDir,rel);
            Safe(target);
            if(!File.Exists(target)){
                protect(target);Copy(file,target);count++;
            }else if(!SameFileContent(file,target)){
                if(overwriteNewer && File.GetLastWriteTimeUtc(file)>File.GetLastWriteTimeUtc(target)){
                    protect(target);Copy(file,target);count++;
                }else if(!overwriteNewer){
                    string alt=UniqueConflictPath(target);
                    protect(alt);Copy(file,alt);count++;
                }
            }
        }
        return count;
    }
    static int MergeMediaFrom(string srcDir,string dstRoot,bool includeTopMedia,Action<string> protect){
        if(!Directory.Exists(srcDir)||IsReparsePoint(srcDir)||BridgeDirectory.Same(srcDir,dstRoot))return 0;
        int count=0;
        string srcResults=P(srcDir,"results");
        if(Directory.Exists(srcResults)&&!IsReparsePoint(srcResults))
            count+=MergeFileTree(srcResults,P(dstRoot,"results"),false,protect);
        string srcTrash=P(srcDir,".ps-bridge-trash");
        if(Directory.Exists(srcTrash)&&!IsReparsePoint(srcTrash))
            count+=MergeFileTree(srcTrash,P(dstRoot,".ps-bridge-trash"),false,protect);
        foreach(var sub in Directory.GetDirectories(srcDir)){
            if(IsReparsePoint(sub))continue;
            string name=Path.GetFileName(sub);
            if(!TaskRegex.IsMatch(name))continue;
            count+=MergeFileTree(sub,P(dstRoot,name),true,protect);
        }
        foreach(var file in Directory.GetFiles(srcDir)){
            if(IsReparsePoint(file))continue;
            string name=Path.GetFileName(file);
            bool isCache=name.StartsWith("image-cache-",StringComparison.OrdinalIgnoreCase)
                && name.EndsWith(".json",StringComparison.OrdinalIgnoreCase)
                && !name.Equals("image-cache-settings.json",StringComparison.OrdinalIgnoreCase);
            bool isTopMedia=includeTopMedia && mediaExtensions.Contains(Path.GetExtension(name)) && !programAssetFiles.Contains(name);
            if(!isCache && !isTopMedia)continue;
            string target=P(dstRoot,name);
            Safe(target);
            if(!File.Exists(target)){
                protect(target);Copy(file,target);count++;
            }else if(isTopMedia && !SameFileContent(file,target)){
                string alt=UniqueConflictPath(target);
                protect(alt);Copy(file,alt);count++;
            }
        }
        return count;
    }
    Dictionary<string,object> ReadJsonDict(string path){
        if(!File.Exists(path)||IsReparsePoint(path))return null;
        try{
            string raw=File.ReadAllText(path,Encoding.UTF8).TrimStart('\uFEFF');
            if(string.IsNullOrWhiteSpace(raw))return null;
            return json.Deserialize<Dictionary<string,object>>(raw);
        }catch(ArgumentException){return null;}
        catch(InvalidOperationException){return null;}
        catch(IOException){return null;}
    }
    Dictionary<string,object> ReadApiDict(string path,out bool wasPlaintext){
        wasPlaintext=false;
        var dict=ReadJsonDict(path);
        if(dict==null)return null;
        object sealedObj;
        if(dict.TryGetValue("dpapiV1",out sealedObj) && sealedObj is string && !string.IsNullOrEmpty((string)sealedObj)){
            try{
                byte[] plain=ProtectedData.Unprotect(Convert.FromBase64String((string)sealedObj),null,DataProtectionScope.CurrentUser);
                string text=Encoding.UTF8.GetString(plain).TrimStart('\uFEFF');
                return json.Deserialize<Dictionary<string,object>>(text);
            }catch{return null;}
        }
        wasPlaintext=true;
        return dict;
    }
    string SealApiDict(Dictionary<string,object> dict){
        string raw=json.Serialize(dict);
        byte[] bytes=Encoding.UTF8.GetBytes(raw);
        byte[] sealedBytes=ProtectedData.Protect(bytes,null,DataProtectionScope.CurrentUser);
        return json.Serialize(new Dictionary<string,object>{{"dpapiV1",Convert.ToBase64String(sealedBytes)}});
    }
    string ItemIdentity(object item){
        var d=item as Dictionary<string,object>;
        if(d!=null){
            object v;
            if(d.TryGetValue("id",out v)&&v!=null&&!string.IsNullOrEmpty(Convert.ToString(v)))return "id:"+Convert.ToString(v);
            if(d.TryGetValue("name",out v)&&v!=null&&!string.IsNullOrEmpty(Convert.ToString(v))){
                object cat;
                if(d.TryGetValue("category",out cat)&&cat!=null)return "cat:"+Convert.ToString(cat)+"|"+Convert.ToString(v);
                return "name:"+Convert.ToString(v);
            }
        }
        return json.Serialize(item);
    }
    bool MergeJsonObjects(Dictionary<string,object> target,Dictionary<string,object> incoming){
        bool changed=false;
        foreach(var kv in incoming){
            if(kv.Value==null)continue;
            object cur;
            if(!target.TryGetValue(kv.Key,out cur) || cur==null || (cur is string && string.IsNullOrEmpty((string)cur))){
                target[kv.Key]=kv.Value;changed=true;continue;
            }
            var curDict=cur as Dictionary<string,object>;
            var incDict=kv.Value as Dictionary<string,object>;
            if(curDict!=null && incDict!=null){
                if(MergeJsonObjects(curDict,incDict))changed=true;
                continue;
            }
            var curList=cur as ArrayList;
            var incList=kv.Value as ArrayList;
            if(curList!=null && incList!=null){
                var seen=new HashSet<string>(StringComparer.Ordinal);
                foreach(var x in curList)seen.Add(ItemIdentity(x));
                foreach(var x in incList){
                    if(seen.Add(ItemIdentity(x))){curList.Add(x);changed=true;}
                }
            }
        }
        return changed;
    }
    bool MergePanelSettingsDict(Dictionary<string,object> target,Dictionary<string,object> incoming){
        bool changed=false;
        foreach(var kv in incoming){
            if(!kv.Key.StartsWith("ps-gpt-",StringComparison.Ordinal))continue;
            string incVal=kv.Value as string;
            if(incVal==null)continue;
            object curObj;
            string curVal=target.TryGetValue(kv.Key,out curObj)?curObj as string:null;
            if(string.IsNullOrEmpty(curVal)){
                if(!string.IsNullOrEmpty(incVal)){target[kv.Key]=incVal;changed=true;}
                continue;
            }
            if(kv.Key=="ps-gpt-presets-v1" || kv.Key=="ps-gpt-hidden-presets-v1"){
                try{
                    var curArr=json.Deserialize<ArrayList>(curVal);
                    var incArr=json.Deserialize<ArrayList>(incVal);
                    if(curArr!=null && incArr!=null){
                        var seen=new HashSet<string>(StringComparer.Ordinal);
                        foreach(var x in curArr)seen.Add(ItemIdentity(x));
                        bool added=false;
                        foreach(var x in incArr)if(seen.Add(ItemIdentity(x))){curArr.Add(x);added=true;}
                        if(added){target[kv.Key]=json.Serialize(curArr);changed=true;}
                    }
                }catch{}
            }else if(kv.Key=="ps-gpt-preset-categories-v1"){
                try{
                    var curCat=json.Deserialize<Dictionary<string,object>>(curVal);
                    var incCat=json.Deserialize<Dictionary<string,object>>(incVal);
                    if(curCat!=null && incCat!=null && MergeJsonObjects(curCat,incCat)){
                        target[kv.Key]=json.Serialize(curCat);changed=true;
                    }
                }catch{}
            }
        }
        return changed;
    }
    void WriteUtf8(string path,string content,Action<string> protect){
        Safe(path);
        protect(path);
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        File.WriteAllText(path,content,new UTF8Encoding(false));
    }
    int MergeConfigs(List<string> candidateDirs,string dstRoot,string prevExchange,Action<string> protect){
        int merged=0;
        // 1. Merge api.json (DPAPI-protected in Local)
        string apiDest=P(Local,"api.json");
        bool destPlain=false;
        var apiTarget=ReadApiDict(apiDest,out destPlain);
        bool apiChanged=false;
        foreach(var dir in candidateDirs){
            string src=P(dir,"api.json");
            if(!File.Exists(src)||BridgeDirectory.Same(dir,Local))continue;
            bool srcPlain;
            var inc=ReadApiDict(src,out srcPlain);
            if(inc==null||inc.Count==0)continue;
            if(apiTarget==null){apiTarget=inc;apiChanged=true;merged++;}
            else if(MergeJsonObjects(apiTarget,inc)){apiChanged=true;merged++;}
        }
        if(apiTarget!=null && (apiChanged || destPlain))
            WriteUtf8(apiDest,SealApiDict(apiTarget),protect);

        // 2. Merge panel-settings.json (Profile + backup mirror)
        string panelDest=P(Profile,"panel-settings.json");
        string panelBak=P(Profile,"panel-settings.backup.json");
        var panelTarget=ReadJsonDict(panelDest)??ReadJsonDict(panelBak);
        bool panelChanged=false;
        foreach(var dir in candidateDirs){
            string src=P(dir,"panel-settings.json");
            if(!File.Exists(src)||BridgeDirectory.Same(dir,Profile))continue;
            var inc=ReadJsonDict(src);
            if(inc==null||inc.Count==0)continue;
            if(panelTarget==null){
                panelTarget=new Dictionary<string,object>();
                if(MergePanelSettingsDict(panelTarget,inc)){panelChanged=true;merged++;}
            }else if(MergePanelSettingsDict(panelTarget,inc)){panelChanged=true;merged++;}
        }
        if(panelTarget!=null){
            object existingFolder;
            string oldFolder=panelTarget.TryGetValue("ps-gpt-folder-v1",out existingFolder)?existingFolder as string:null;
            if(string.IsNullOrEmpty(oldFolder)||!string.Equals(oldFolder.Replace('/','\\').TrimEnd('\\'),dstRoot,StringComparison.OrdinalIgnoreCase)){
                panelTarget["ps-gpt-folder-v1"]=dstRoot;
                panelTarget["ps-gpt-browse-subdir"]="";
                panelChanged=true;
            }
            if(panelChanged || !File.Exists(panelDest)){
                string serialized=json.Serialize(panelTarget);
                WriteUtf8(panelDest,serialized,protect);
                WriteUtf8(panelBak,serialized,protect);
            }
            string resetMarker=P(Profile,"reset-panel-once");
            if(File.Exists(resetMarker)){protect(resetMarker);File.Delete(resetMarker);}
        }

        // 3. Merge other JSON configs (Local, Profile, Root)
        var jsonTargets=new[]{
            Tuple.Create("home.json",Local),
            Tuple.Create("layout-order.json",Local),
            Tuple.Create("codex-windows.json",Local),
            Tuple.Create("presets-before-import.json",Profile),
            Tuple.Create("image-cache-settings.json",dstRoot)
        };
        foreach(var entry in jsonTargets){
            string name=entry.Item1,destDir=entry.Item2;
            string dest=P(destDir,name);
            var target=ReadJsonDict(dest);
            bool changed=false;
            foreach(var dir in candidateDirs){
                if(BridgeDirectory.Same(dir,destDir))continue;
                string src=P(dir,name);
                if(!File.Exists(src))continue;
                var inc=ReadJsonDict(src);
                if(inc==null||inc.Count==0)continue;
                if(target==null){target=inc;changed=true;merged++;}
                else if(MergeJsonObjects(target,inc)){changed=true;merged++;}
            }
            if(target!=null && changed)WriteUtf8(dest,json.Serialize(target),protect);
        }

        // 4. Copy non-JSON configs if missing in target
        var plainTargets=new[]{
            Tuple.Create("desktop-design.txt",Local),
            Tuple.Create("appearance.txt",Local),
            Tuple.Create("completion-sound",Profile),
            Tuple.Create("failure-sound",Profile)
        };
        foreach(var entry in plainTargets){
            string name=entry.Item1,destDir=entry.Item2;
            string dest=P(destDir,name);
            if(File.Exists(dest) && new FileInfo(dest).Length>0)continue;
            foreach(var dir in candidateDirs){
                if(BridgeDirectory.Same(dir,destDir))continue;
                string src=P(dir,name);
                if(!File.Exists(src)||IsReparsePoint(src)||new FileInfo(src).Length==0)continue;
                protect(dest);Copy(src,dest);merged++;break;
            }
        }
        return merged;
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
    internal InstallSummary Install(string stage,string selected=null,Action<int,string> onProgress=null){
        Action<int,string> step=(pct,msg)=>{if(onProgress!=null)onProgress(pct,msg);};
        step(12,"正在检查程序占用与运行环境…");
        var saved=Original();
        string prevExchange=PreviousExchange();
        string root=BridgeDirectory.Normalize(selected??Exchange());
        Safe(Home);Safe(root);
        string prior=installedHome;
        bool moving=prior!=null && !BridgeDirectory.Same(prior,Home);
        string[] retired=new string[0];
        if(moving){
            if(prior.StartsWith(Home+"\\",StringComparison.OrdinalIgnoreCase) ||
               Home.StartsWith(prior+"\\",StringComparison.OrdinalIgnoreCase))
                throw new IOException("请选择旧程序目录以外的位置。");
            retired=Previous(prior,true);
        }
        var previous=Previous(Home,true);
        bool hadExisting=Upgrading || previous.Length>0 || File.Exists(P(Home,App));
        var files=Directory.GetFiles(stage,"*",SearchOption.AllDirectories).Select(x=>x.Substring(stage.Length+1)).ToArray();
        if(!files.Contains(App)||!files.Contains(RemoveExe))throw new IOException("程序文件不完整。");
        foreach(var f in panelFiles)CheckReplaceable(Owned(Panel,f),true);
        foreach(var f in files)CheckReplaceable(Owned(Home,f),false);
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
            }else undo.Push(()=>{if(File.Exists(dest))File.Delete(dest);});
        };
        var mode11=Current(11);var mode12=Current(12);
        int mergedMedia=0,mergedConfig=0;
        try{
            Directory.CreateDirectory(Home);
            Directory.CreateDirectory(root);
            BridgeDirectory.Check(root,Home);
            Directory.CreateDirectory(Local);
            Directory.CreateDirectory(Profile);

            // Build deduplicated list of local candidate directories for merging media & configs.
            var candidates=new List<string>();
            Action<string> addCandidate=dir=>{
                if(string.IsNullOrWhiteSpace(dir))return;
                try{
                    string norm=BridgeDirectory.Normalize(dir);
                    if(!Directory.Exists(norm)||IsReparsePoint(norm))return;
                    if(!candidates.Any(x=>BridgeDirectory.Same(x,norm)))candidates.Add(norm);
                }catch(IOException){}
            };
            addCandidate(prevExchange);
            addCandidate(prior);
            if(!string.IsNullOrEmpty(prior))addCandidate(P(prior,"Exchange"));
            addCandidate(Home);
            addCandidate(P(Home,"Exchange"));
            addCandidate(root);
            addCandidate(P(root,"Exchange"));

            step(24,"正在写入桌面助手与核心运行库…");
            int totalFiles=Math.Max(1,files.Length),copied=0;
            foreach(string f in files){
                var to=Owned(Home,f);protect(to);Copy(P(stage,f),to);
                copied++;
                if(copied==totalFiles || copied%18==0)
                    step(24+(int)(28.0*copied/totalFiles),"正在写入桌面助手与核心运行库…");
            }
            foreach(string f in previous.Except(files)){
                if(IsGeneratedSubpath(f))continue;
                string old=Owned(Home,f);
                if(File.Exists(old)){protect(old);File.Delete(old);}
            }
            string list=Owned(Home,Inventory);
            protect(list);File.WriteAllLines(list,files);
            step(58,"正在部署 Photoshop CEP 面板扩展…");
            foreach(string f in panelFiles){
                string to=Owned(Panel,f);protect(to);Copy(P(stage,@"panel\"+f),to);
            }
            var oldHelper=Owned(Panel,"PS-Bridge-Panel.exe");
            if(File.Exists(oldHelper)){protect(oldHelper);File.Delete(oldHelper);}
            var legacy=Owned(Panel,"Hide-ResizeGripper.ps1");
            if(File.Exists(legacy)){protect(legacy);File.Delete(legacy);}
            string record=Owned(Panel,Record);protect(record);
            File.WriteAllText(record,json.Serialize(saved),Encoding.UTF8);

            // Merge generated media images & task directories from previous/local folders into active exchange root.
            step(72,"正在合并本地生成素材与成图缓存…");
            foreach(var srcDir in candidates){
                if(BridgeDirectory.Same(srcDir,root))continue;
                bool isNamedExchange=Path.GetFileName(srcDir).Equals("Exchange",StringComparison.OrdinalIgnoreCase)
                    || (prevExchange!=null && BridgeDirectory.Same(srcDir,prevExchange));
                if(isNamedExchange || HasBridgeMedia(srcDir))
                    mergedMedia+=MergeMediaFrom(srcDir,root,isNamedExchange,protect);
            }

            // Merge local config files into AppData & exchange root so desktop + PS panel read unified settings.
            step(84,"正在合并本地配置文件与加密密钥…");
            mergedConfig=MergeConfigs(candidates,root,prevExchange,protect);

            string exchange=P(Profile,"exchange.txt");
            Safe(exchange);
            if(!File.Exists(exchange)||!String.Equals(File.ReadAllText(exchange).Trim().Replace('/','\\'),root,StringComparison.OrdinalIgnoreCase)){
                protect(exchange);BridgeDirectory.Save(exchange,root);
            }
            step(93,"正在注册快捷方式与 .psbridge 文件关联…");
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
            // Retire only manifest-owned program files. Keep Exchange, results, tasks and user files in place.
            if(retired.Length>0){
                foreach(string f in retired.Concat(new[]{Inventory})){
                    if(IsGeneratedSubpath(f))continue;
                    var old=Owned(prior,f);
                    if(!File.Exists(old))continue;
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
        step(100,"安装完成");
        return new InstallSummary{
            Home=Home,
            Exchange=root,
            OverwroteExisting=hadExisting,
            MergedMediaCount=mergedMedia,
            MergedConfigCount=mergedConfig
        };
    }
    internal static void ClearStage(string dir){
        if(!Directory.Exists(dir))return;
        Safe(dir);
        foreach(var file in Directory.GetFiles(dir)){Safe(file);File.Delete(file);}
        foreach(var child in Directory.GetDirectories(dir))ClearStage(child);
        Empty(dir);
    }
    static void CleanGeneratedMedia(string dir){
        if(string.IsNullOrWhiteSpace(dir)||!Directory.Exists(dir)||IsReparsePoint(dir))return;
        Safe(dir);
        string resultsDir=P(dir,"results");
        if(Directory.Exists(resultsDir)&&!IsReparsePoint(resultsDir))ClearStage(resultsDir);
        string trashDir=P(dir,".ps-bridge-trash");
        if(Directory.Exists(trashDir)&&!IsReparsePoint(trashDir))ClearStage(trashDir);
        foreach(var sub in Directory.GetDirectories(dir)){
            if(IsReparsePoint(sub))continue;
            if(TaskRegex.IsMatch(Path.GetFileName(sub)))ClearStage(sub);
        }
        foreach(var file in Directory.GetFiles(dir,"image-cache-*.json")){
            if(IsReparsePoint(file))continue;
            if(Path.GetFileName(file).Equals("image-cache-settings.json",StringComparison.OrdinalIgnoreCase))continue;
            Safe(file);File.Delete(file);
        }
        foreach(var name in runtimeExchangeFiles){
            string file=P(dir,name);
            if(File.Exists(file)&&!IsReparsePoint(file)){Safe(file);File.Delete(file);}
        }
    }
    static void PruneEmpty(string home,string[] files){
        foreach(string file in files){
            string dir=Path.GetDirectoryName(P(home,file));
            while(dir!=null && dir.Length>home.Length){Empty(dir);dir=Path.GetDirectoryName(dir);}
        }
        Empty(home);
    }
    internal void Uninstall(bool keepConfig){
        Uninstall(keepConfig,true,null);
    }
    internal void Uninstall(bool keepConfig,bool keepMedia,Action<int,string> onProgress=null){
        Action<int,string> step=(pct,msg)=>{if(onProgress!=null)onProgress(pct,msg);};
        step(14,"正在检查程序占用状态…");
        var files=Previous(Home,false);
        if(files.Length==0)throw new IOException("没有找到本应用的安装记录。");
        string activeExchange=null;
        try{activeExchange=Exchange();}catch(IOException){}
        string record=Owned(Panel,Record);
        Mode saved=File.Exists(record)?Original():null;
        var targets=files.Select(f=>Owned(Home,f)).ToList();
        if(saved!=null)targets.AddRange(panelFiles.Select(f=>Owned(Panel,f)));
        if(!keepConfig){
            targets.AddRange(localSettings.Select(f=>Owned(Local,f)));
            targets.AddRange(userSettings.Select(f=>Owned(Profile,f)));
            if(!string.IsNullOrEmpty(activeExchange))targets.Add(P(activeExchange,"image-cache-settings.json"));
            string legacyExchange=P(Home,"Exchange");
            if(Directory.Exists(legacyExchange))targets.Add(P(legacyExchange,"image-cache-settings.json"));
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
        if(!keepConfig){
            Directory.CreateDirectory(Profile);
            File.WriteAllText(P(Profile,"reset-panel-once"),"1");
        }
        step(42,"正在移除桌面助手、面板与快捷方式…");
        foreach(var file in targets){
            if(file.Equals(P(Home,RemoveExe),StringComparison.OrdinalIgnoreCase))continue;
            if(File.Exists(file))File.Delete(file);
        }
        if(!keepMedia){
            step(68,"正在清理生成的素材图片与任务缓存…");
            var mediaDirs=new List<string>();
            if(!string.IsNullOrEmpty(activeExchange))mediaDirs.Add(activeExchange);
            if(!mediaDirs.Any(x=>BridgeDirectory.Same(x,Home)))mediaDirs.Add(Home);
            string subExchange=P(Home,"Exchange");
            if(Directory.Exists(subExchange) && !mediaDirs.Any(x=>BridgeDirectory.Same(x,subExchange)))mediaDirs.Add(subExchange);
            foreach(var dir in mediaDirs){
                CleanGeneratedMedia(dir);
            }
            if(Directory.Exists(subExchange))try{Empty(subExchange);}catch(IOException){}
            if(!string.IsNullOrEmpty(activeExchange) && !BridgeDirectory.Same(activeExchange,Home))
                try{Empty(activeExchange);}catch(IOException){}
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
        }else if(File.Exists(self))File.Delete(self);
        string invPath=P(Home,Inventory);
        if(File.Exists(invPath))File.Delete(invPath);
        step(88,"正在清理注册表与 .psbridge 文件关联…");
        PruneEmpty(Home,files);
        installedHome=null;
        Registry.CurrentUser.DeleteSubKey(Entry,false);
        UnregisterFileAssociation();
        step(100,"卸载完成");
    }
}

internal static class BridgeSetupTheme {
    internal static readonly Color Canvas=Color.FromArgb(245,245,247);
    internal static readonly Color Surface=Color.FromArgb(255,255,255);
    internal static readonly Color MutedSurface=Color.FromArgb(242,242,247);
    internal static readonly Color Border=Color.FromArgb(224,224,230);
    internal static readonly Color BorderStrong=Color.FromArgb(204,204,212);
    internal static readonly Color Ink=Color.FromArgb(29,29,31);
    internal static readonly Color Muted=Color.FromArgb(110,110,115);
    internal static readonly Color Accent=Color.FromArgb(0,122,255);
    internal static readonly Color AccentHover=Color.FromArgb(0,104,220);
    internal static readonly Color AccentPress=Color.FromArgb(0,88,190);
    internal static readonly Color AccentWash=Color.FromArgb(234,244,255);
    internal static readonly Color Danger=Color.FromArgb(215,0,21);
    internal static readonly Color DangerHover=Color.FromArgb(186,0,18);
    internal static readonly Color DangerWash=Color.FromArgb(255,238,239);
    internal static readonly Color Success=Color.FromArgb(36,138,61);
    internal static readonly Color SuccessWash=Color.FromArgb(234,248,238);

    internal static GraphicsPath RoundedRect(RectangleF r,float radius){
        var p=new GraphicsPath();
        float d=Math.Min(Math.Min(r.Width,r.Height),radius*2f);
        if(d<=0.5f){p.AddRectangle(r);return p;}
        p.AddArc(r.X,r.Y,d,d,180,90);
        p.AddArc(r.Right-d,r.Y,d,d,270,90);
        p.AddArc(r.Right-d,r.Bottom-d,d,d,0,90);
        p.AddArc(r.X,r.Bottom-d,d,d,90,90);
        p.CloseFigure();
        return p;
    }
}

internal sealed class SetupCard : Panel {
    public float Radius=14f;
    public Color FillColor=BridgeSetupTheme.Surface;
    public Color StrokeColor=BridgeSetupTheme.Border;
    public SetupCard(){
        SetStyle(ControlStyles.AllPaintingInWmPaint|ControlStyles.UserPaint|ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        BackColor=BridgeSetupTheme.Surface;
    }
    protected override void OnPaintBackground(PaintEventArgs e){
        e.Graphics.SmoothingMode=SmoothingMode.AntiAlias;
        Color parentBg=Parent!=null?Parent.BackColor:BridgeSetupTheme.Canvas;
        e.Graphics.Clear(parentBg);
        var shadow=new RectangleF(1.5f,2.5f,Width-3f,Height-3.5f);
        using(var sp=BridgeSetupTheme.RoundedRect(shadow,Radius))
        using(var sb=new SolidBrush(Color.FromArgb(12,0,0,0)))e.Graphics.FillPath(sb,sp);
        var rect=new RectangleF(0.5f,0.5f,Width-2f,Height-3f);
        using(var path=BridgeSetupTheme.RoundedRect(rect,Radius))
        using(var fill=new SolidBrush(FillColor))
        using(var pen=new Pen(StrokeColor,1f)){
            e.Graphics.FillPath(fill,path);
            e.Graphics.DrawPath(pen,path);
        }
    }
}

internal sealed class SetupBadge : Control {
    public Color PillFill=BridgeSetupTheme.AccentWash;
    public Color PillText=BridgeSetupTheme.Accent;
    public SetupBadge(){
        SetStyle(ControlStyles.AllPaintingInWmPaint|ControlStyles.UserPaint|ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw|ControlStyles.SupportsTransparentBackColor,true);
        BackColor=Color.Transparent;
        Font=new Font("Microsoft YaHei UI",8.5f,FontStyle.Bold);
    }
    protected override void OnPaint(PaintEventArgs e){
        e.Graphics.SmoothingMode=SmoothingMode.AntiAlias;
        e.Graphics.TextRenderingHint=TextRenderingHint.ClearTypeGridFit;
        var rect=new RectangleF(0.5f,0.5f,Width-1.5f,Height-1.5f);
        using(var path=BridgeSetupTheme.RoundedRect(rect,Height/2f))
        using(var br=new SolidBrush(PillFill))
        using(var tb=new SolidBrush(PillText))
        using(var sf=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center}){
            e.Graphics.FillPath(br,path);
            e.Graphics.DrawString(Text,Font,tb,rect,sf);
        }
    }
}

internal sealed class SetupButton : Button {
    public bool Primary { get; set; }
    public bool Danger { get; set; }
    public string IconKind { get; set; }
    bool hover,pressed,rippling;
    float hoverT,pressT,rippleT;
    PointF clickPt;
    readonly System.Windows.Forms.Timer anim=new System.Windows.Forms.Timer{Interval=16};
    public SetupButton(){
        SetStyle(ControlStyles.AllPaintingInWmPaint|ControlStyles.UserPaint|ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        FlatStyle=FlatStyle.Flat;
        FlatAppearance.BorderSize=0;
        Cursor=Cursors.Hand;
        Font=new Font("Microsoft YaHei UI",9.5f,FontStyle.Regular);
        anim.Tick+=(s,e)=>StepAnim();
    }
    static Color Mix(Color a,Color b,float t){
        if(t<=0f)return a;if(t>=1f)return b;
        return Color.FromArgb(
            (int)(a.A+(b.A-a.A)*t),
            (int)(a.R+(b.R-a.R)*t),
            (int)(a.G+(b.G-a.G)*t),
            (int)(a.B+(b.B-a.B)*t));
    }
    void StepAnim(){
        bool keep=false;
        float th=hover?1f:0f,tp=pressed?1f:0f;
        hoverT+=(th-hoverT)*0.28f;
        if(Math.Abs(th-hoverT)<0.015f)hoverT=th;else keep=true;
        pressT+=(tp-pressT)*(pressed?0.50f:0.25f);
        if(Math.Abs(tp-pressT)<0.015f)pressT=tp;else keep=true;
        if(rippling){
            rippleT+=0.055f;
            if(rippleT>=1f){rippling=false;rippleT=0f;}else keep=true;
        }
        if(!keep)anim.Stop();
        Invalidate();
    }
    void Kick(){if(!IsHandleCreated){hoverT=hover?1f:0f;pressT=pressed?1f:0f;return;}if(!anim.Enabled)anim.Start();Invalidate();}
    void Pulse(PointF pt){clickPt=pt;if(Enabled){rippling=true;rippleT=0f;}Kick();}
    protected override bool ShowFocusCues { get { return false; } }
    protected override void OnMouseEnter(EventArgs e){hover=true;Kick();base.OnMouseEnter(e);}
    protected override void OnMouseLeave(EventArgs e){hover=false;pressed=false;Kick();base.OnMouseLeave(e);}
    protected override void OnMouseDown(MouseEventArgs e){if(e.Button==MouseButtons.Left&&Enabled){pressed=true;Pulse(new PointF(e.X,e.Y));}base.OnMouseDown(e);}
    protected override void OnMouseUp(MouseEventArgs e){if(pressed){pressed=false;Kick();}base.OnMouseUp(e);}
    protected override void OnKeyDown(KeyEventArgs e){if((e.KeyCode==Keys.Space||e.KeyCode==Keys.Enter)&&Enabled){pressed=true;Pulse(new PointF(Width*0.5f,Height*0.5f));}base.OnKeyDown(e);}
    protected override void OnKeyUp(KeyEventArgs e){if(pressed){pressed=false;Kick();}base.OnKeyUp(e);}
    protected override void OnGotFocus(EventArgs e){Invalidate();base.OnGotFocus(e);}
    protected override void OnLostFocus(EventArgs e){if(pressed){pressed=false;Kick();}else Invalidate();base.OnLostFocus(e);}
    protected override void OnEnabledChanged(EventArgs e){if(!Enabled){hover=false;pressed=false;rippling=false;hoverT=0f;pressT=0f;anim.Stop();}Invalidate();base.OnEnabledChanged(e);}
    protected override void Dispose(bool disposing){if(disposing)anim.Dispose();base.Dispose(disposing);}
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        g.TextRenderingHint=TextRenderingHint.ClearTypeGridFit;
        g.Clear(Parent!=null?Parent.BackColor:BridgeSetupTheme.Canvas);
        var rect=new RectangleF(0.5f,0.5f,Width-1.5f,Height-1.5f);
        Color bg,fg,border=Color.Transparent,rippleCol=BridgeSetupTheme.Accent;
        if(!Enabled){
            bg=Color.FromArgb(232,232,237);fg=Color.FromArgb(156,156,164);border=Color.FromArgb(218,218,224);
        }else if(Danger){
            bg=Mix(Mix(BridgeSetupTheme.Danger,BridgeSetupTheme.DangerHover,hoverT),Color.FromArgb(156,0,15),pressT);
            fg=Color.White;rippleCol=Color.White;
        }else if(Primary){
            bg=Mix(Mix(BridgeSetupTheme.Accent,BridgeSetupTheme.AccentHover,hoverT),BridgeSetupTheme.AccentPress,pressT);
            fg=Color.White;rippleCol=Color.White;
        }else{
            bg=Mix(Mix(BridgeSetupTheme.Surface,Color.FromArgb(242,244,249),hoverT),Color.FromArgb(228,236,248),pressT);
            fg=BridgeSetupTheme.Ink;
            border=Focused?BridgeSetupTheme.Accent:Mix(BridgeSetupTheme.Border,BridgeSetupTheme.Accent,0.35f*hoverT);
        }
        using(var path=BridgeSetupTheme.RoundedRect(rect,10f))
        using(var fill=new SolidBrush(bg)){
            g.FillPath(fill,path);
            if(Enabled && (rippling || pressT>0.02f)){
                g.SetClip(path);
                if(rippling){
                    float maxR=(float)Math.Sqrt(Width*Width+Height*Height)*0.95f;
                    float r=Math.Max(4f,maxR*(float)Math.Pow(rippleT,0.68));
                    int a=(int)((Primary||Danger?96:72)*(1f-rippleT)*(1f-rippleT));
                    if(a>1)using(var rb=new SolidBrush(Color.FromArgb(a,rippleCol)))g.FillEllipse(rb,clickPt.X-r,clickPt.Y-r,r*2f,r*2f);
                }
                if(pressT>0.02f){
                    using(var inset=new Pen(Color.FromArgb((int)((Primary||Danger?40:24)*pressT),Color.Black),1.4f))
                        g.DrawLine(inset,6f,1f,Math.Max(8f,Width-7f),1f);
                }
                g.ResetClip();
            }
            if(Focused && Enabled){
                using(var halo=new Pen(Color.FromArgb(60,Primary||Danger?Color.White:BridgeSetupTheme.Accent),2.4f))g.DrawPath(halo,path);
            }
            if(border!=Color.Transparent)using(var pen=new Pen(border,Focused?1.4f:1f))g.DrawPath(pen,path);
        }
        float shift=pressT*1.3f;
        var textRect=new RectangleF(rect.X,rect.Y+shift,rect.Width,rect.Height);
        if(!string.IsNullOrEmpty(IconKind)){
            var sz=TextRenderer.MeasureText(Text,Font);
            float iconSize=14f,gap=6f;
            float totalW=iconSize+gap+sz.Width;
            float startX=Math.Max(10f,(Width-totalW)/2f);
            DrawIcon(g,IconKind,startX,(Height-iconSize)/2f+shift,iconSize,fg);
            textRect=new RectangleF(startX+iconSize+gap,shift,Width-(startX+iconSize+gap)-6f,Height);
            using(var tb=new SolidBrush(fg))
            using(var sf=new StringFormat{Alignment=StringAlignment.Near,LineAlignment=StringAlignment.Center,Trimming=StringTrimming.EllipsisCharacter})
                g.DrawString(Text,Font,tb,textRect,sf);
        }else{
            using(var tb=new SolidBrush(fg))
            using(var sf=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center,Trimming=StringTrimming.EllipsisCharacter})
                g.DrawString(Text,Font,tb,textRect,sf);
        }
    }
    static void DrawIcon(Graphics g,string kind,float x,float y,float s,Color c){
        using(var pen=new Pen(c,1.6f){StartCap=LineCap.Round,EndCap=LineCap.Round,LineJoin=LineJoin.Round}){
            if(kind=="folder"){
                g.DrawPath(pen,BridgeSetupTheme.RoundedRect(new RectangleF(x+0.5f,y+3f,s-1f,s-4.5f),2f));
                g.DrawLine(pen,x+1.5f,y+3f,x+5.5f,y+3f);
                g.DrawLine(pen,x+2f,y+1.5f,x+5.5f,y+1.5f);
            }else if(kind=="install"){
                g.DrawLine(pen,x+s/2f,y+1.5f,x+s/2f,y+s-4.5f);
                g.DrawLine(pen,x+s/2f-3.5f,y+s-7.5f,x+s/2f,y+s-4f);
                g.DrawLine(pen,x+s/2f+3.5f,y+s-7.5f,x+s/2f,y+s-4f);
                g.DrawLine(pen,x+2f,y+s-1.5f,x+s-2f,y+s-1.5f);
            }else if(kind=="launch"){
                var pts=new[]{new PointF(x+3f,y+2f),new PointF(x+s-2f,y+s/2f),new PointF(x+3f,y+s-2f)};
                using(var br=new SolidBrush(c))g.FillPolygon(br,pts);
            }else if(kind=="trash"){
                g.DrawLine(pen,x+2f,y+3.5f,x+s-2f,y+3.5f);
                g.DrawLine(pen,x+5f,y+1.5f,x+s-5f,y+1.5f);
                g.DrawPath(pen,BridgeSetupTheme.RoundedRect(new RectangleF(x+3f,y+3.5f,s-6f,s-5f),1.5f));
                g.DrawLine(pen,x+5.5f,y+6f,x+5.5f,y+s-3.5f);
                g.DrawLine(pen,x+s-5.5f,y+6f,x+s-5.5f,y+s-3.5f);
            }
        }
    }
}

internal sealed class SetupCheckRow : Control {
    bool isChecked=true,hover,pressed,pulsing;
    float hoverT,pressT,pulseT;
    readonly System.Windows.Forms.Timer anim=new System.Windows.Forms.Timer{Interval=16};
    public string Title="";
    public string Subtitle="";
    public Color AccentColor=BridgeSetupTheme.Accent;
    public event EventHandler CheckedChanged;
    public bool Checked {
        get { return isChecked; }
        set {
            if(isChecked==value)return;
            isChecked=value;
            if(IsHandleCreated){pulsing=true;pulseT=0f;Kick();}
            else Invalidate();
            if(CheckedChanged!=null)CheckedChanged(this,EventArgs.Empty);
        }
    }
    public SetupCheckRow(){
        SetStyle(ControlStyles.AllPaintingInWmPaint|ControlStyles.UserPaint|ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw|ControlStyles.Selectable,true);
        Cursor=Cursors.Hand;
        BackColor=BridgeSetupTheme.Surface;
        Font=new Font("Microsoft YaHei UI",9.5f,FontStyle.Bold);
        anim.Tick+=(s,e)=>StepAnim();
    }
    void StepAnim(){
        bool keep=false;
        float th=hover?1f:0f,tp=pressed?1f:0f;
        hoverT+=(th-hoverT)*0.26f;
        if(Math.Abs(th-hoverT)<0.015f)hoverT=th;else keep=true;
        pressT+=(tp-pressT)*0.45f;
        if(Math.Abs(tp-pressT)<0.015f)pressT=tp;else keep=true;
        if(pulsing){
            pulseT+=0.065f;
            if(pulseT>=1f){pulsing=false;pulseT=0f;}else keep=true;
        }
        if(!keep)anim.Stop();
        Invalidate();
    }
    void Kick(){if(!IsHandleCreated)return;if(!anim.Enabled)anim.Start();Invalidate();}
    protected override void OnMouseEnter(EventArgs e){hover=true;Kick();base.OnMouseEnter(e);}
    protected override void OnMouseLeave(EventArgs e){hover=false;pressed=false;Kick();base.OnMouseLeave(e);}
    protected override void OnMouseDown(MouseEventArgs e){if(e.Button==MouseButtons.Left&&Enabled){pressed=true;Kick();}base.OnMouseDown(e);}
    protected override void OnMouseUp(MouseEventArgs e){if(pressed){pressed=false;Kick();}base.OnMouseUp(e);}
    protected override void OnClick(EventArgs e){if(Enabled)Checked=!Checked;base.OnClick(e);}
    protected override void OnKeyDown(KeyEventArgs e){
        if(Enabled && (e.KeyCode==Keys.Space || e.KeyCode==Keys.Enter)){Checked=!Checked;e.Handled=true;}
        base.OnKeyDown(e);
    }
    protected override void Dispose(bool disposing){if(disposing)anim.Dispose();base.Dispose(disposing);}
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        g.TextRenderingHint=TextRenderingHint.ClearTypeGridFit;
        Color parentBg=Parent!=null?Parent.BackColor:BridgeSetupTheme.Surface;
        g.Clear(parentBg);
        var bgRect=new RectangleF(0.5f,0.5f,Width-1.5f,Height-1.5f);
        if((hoverT>0.02f || pressT>0.02f) && Enabled){
            int a=(int)(Math.Min(1f,hoverT*0.7f+pressT*0.6f)*255);
            Color tint=pressT>0.1f?Color.FromArgb(Math.Min(255,a),234,242,254):Color.FromArgb(Math.Min(255,a),245,247,252);
            using(var path=BridgeSetupTheme.RoundedRect(bgRect,10f))
            using(var br=new SolidBrush(tint))g.FillPath(br,path);
        }
        float shrink=pressT*1.2f;
        float boxSize=18f-shrink;
        float boxY=(string.IsNullOrEmpty(Subtitle)?(Height-18f)/2f:8f)+shrink*0.5f;
        var box=new RectangleF(8f+shrink*0.5f,boxY,boxSize,boxSize);
        if(pulsing && Enabled){
            float pr=9f+11f*pulseT;
            int pa=(int)(90*(1f-pulseT)*(1f-pulseT));
            if(pa>1)using(var pb=new SolidBrush(Color.FromArgb(pa,AccentColor)))
                g.FillEllipse(pb,box.X+box.Width*0.5f-pr,box.Y+box.Height*0.5f-pr,pr*2f,pr*2f);
        }
        using(var bp=BridgeSetupTheme.RoundedRect(box,5f)){
            if(isChecked){
                using(var br=new SolidBrush(Enabled?AccentColor:Color.FromArgb(170,190,220)))g.FillPath(br,bp);
                using(var pen=new Pen(Color.White,2.1f){StartCap=LineCap.Round,EndCap=LineCap.Round,LineJoin=LineJoin.Round}){
                    g.DrawLines(pen,new[]{
                        new PointF(box.X+box.Width*0.23f,box.Y+box.Height*0.51f),
                        new PointF(box.X+box.Width*0.42f,box.Y+box.Height*0.71f),
                        new PointF(box.X+box.Width*0.77f,box.Y+box.Height*0.31f)
                    });
                }
            }else{
                using(var br=new SolidBrush(Color.White))g.FillPath(br,bp);
                using(var pen=new Pen(hover?AccentColor:BridgeSetupTheme.BorderStrong,1.5f))g.DrawPath(pen,bp);
            }
        }
        float textX=34f;
        Color titleColor=Enabled?BridgeSetupTheme.Ink:BridgeSetupTheme.Muted;
        if(string.IsNullOrEmpty(Subtitle)){
            using(var br=new SolidBrush(titleColor))
            using(var sf=new StringFormat{LineAlignment=StringAlignment.Center,Trimming=StringTrimming.EllipsisCharacter})
                g.DrawString(Title,Font,br,new RectangleF(textX,0,Width-textX-8f,Height),sf);
        }else{
            using(var br=new SolidBrush(titleColor))
            using(var sf=new StringFormat{LineAlignment=StringAlignment.Near,Trimming=StringTrimming.EllipsisCharacter})
                g.DrawString(Title,Font,br,new RectangleF(textX,6f,Width-textX-8f,22f),sf);
            using(var subFont=new Font("Microsoft YaHei UI",8.5f))
            using(var br=new SolidBrush(BridgeSetupTheme.Muted))
            using(var sf=new StringFormat{LineAlignment=StringAlignment.Near,Trimming=StringTrimming.EllipsisCharacter})
                g.DrawString(Subtitle,subFont,br,new RectangleF(textX,27f,Width-textX-8f,Height-29f),sf);
        }
    }
}

internal sealed class SetupPathField : Control {
    public readonly TextBox Input=new TextBox();
    bool focused;
    public override string Text {
        get { return Input.Text; }
        set { Input.Text=value??""; }
    }
    public bool ReadOnlyInput {
        get { return Input.ReadOnly; }
        set {
            Input.ReadOnly=value;
            UpdateColors();
            Invalidate();
        }
    }
    public SetupPathField(){
        SetStyle(ControlStyles.AllPaintingInWmPaint|ControlStyles.UserPaint|ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        BackColor=BridgeSetupTheme.Surface;
        Input.BorderStyle=BorderStyle.None;
        Input.Font=new Font("Microsoft YaHei UI",9.5f);
        Input.GotFocus+=(s,e)=>{focused=true;Invalidate();};
        Input.LostFocus+=(s,e)=>{focused=false;Invalidate();};
        Controls.Add(Input);
        UpdateColors();
    }
    void UpdateColors(){
        bool muted=!Enabled || Input.ReadOnly;
        Input.BackColor=muted?BridgeSetupTheme.MutedSurface:BridgeSetupTheme.Surface;
        Input.ForeColor=muted?BridgeSetupTheme.Muted:BridgeSetupTheme.Ink;
    }
    protected override void OnEnabledChanged(EventArgs e){UpdateColors();Invalidate();base.OnEnabledChanged(e);}
    protected override void OnResize(EventArgs e){
        base.OnResize(e);
        int innerH=Input.PreferredHeight;
        int y=Math.Max(4,(Height-innerH)/2);
        Input.SetBounds(12,y,Math.Max(40,Width-24),innerH);
    }
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        g.Clear(Parent!=null?Parent.BackColor:BridgeSetupTheme.Surface);
        bool muted=!Enabled || Input.ReadOnly;
        var rect=new RectangleF(1f,1f,Width-2.5f,Height-2.5f);
        using(var path=BridgeSetupTheme.RoundedRect(rect,9f))
        using(var fill=new SolidBrush(muted?BridgeSetupTheme.MutedSurface:BridgeSetupTheme.Surface))
        using(var pen=new Pen(focused&&!muted?BridgeSetupTheme.Accent:BridgeSetupTheme.Border,focused&&!muted?1.8f:1f)){
            g.FillPath(fill,path);
            g.DrawPath(pen,path);
        }
    }
}

internal sealed class SetupProgressTrack : Control {
    readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer{Interval=16};
    float shimmer,displayPct,targetPct,doneGlow;
    bool running,completed;
    public event Action<int> ProgressAnimated;
    public SetupProgressTrack(){
        SetStyle(ControlStyles.AllPaintingInWmPaint|ControlStyles.UserPaint|ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        BackColor=BridgeSetupTheme.Canvas;
        timer.Tick+=(s,e)=>Tick();
    }
    void Tick(){
        shimmer=(shimmer+0.022f)%1.45f;
        if(running || completed){
            float ease=completed?0.24f:0.13f;
            float prev=displayPct;
            displayPct+=(targetPct-displayPct)*ease;
            if(Math.Abs(targetPct-displayPct)<0.25f)displayPct=targetPct;
            if(ProgressAnimated!=null && (int)Math.Round(prev)!=(int)Math.Round(displayPct))
                ProgressAnimated((int)Math.Round(displayPct));
            if(completed){
                doneGlow+=0.055f;
                if(displayPct>=99.8f && doneGlow>=1f){displayPct=100f;doneGlow=1f;timer.Stop();}
            }
        }
        Invalidate();
    }
    public void StartBusy(){
        completed=false;running=true;displayPct=2f;targetPct=8f;shimmer=0f;doneGlow=0f;
        Visible=true;timer.Start();Invalidate();
    }
    public void SetProgress(int percent){
        targetPct=Math.Max(targetPct,Math.Max(0f,Math.Min(100f,(float)percent)));
        if(!running && !completed){running=true;Visible=true;timer.Start();}
    }
    public void SetDone(){
        running=false;completed=true;targetPct=100f;doneGlow=0f;
        Visible=true;if(!timer.Enabled)timer.Start();Invalidate();
    }
    public void Reset(){
        running=false;completed=false;displayPct=0f;targetPct=0f;doneGlow=0f;
        timer.Stop();Visible=false;Invalidate();
    }
    protected override void Dispose(bool disposing){if(disposing)timer.Dispose();base.Dispose(disposing);}
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        g.Clear(Parent!=null?Parent.BackColor:BridgeSetupTheme.Canvas);
        var track=new RectangleF(0.5f,0.5f,Width-1.5f,Height-1.5f);
        float r=Height/2f;
        using(var tp=BridgeSetupTheme.RoundedRect(track,r))
        using(var tb=new SolidBrush(Color.FromArgb(228,228,234))){
            g.FillPath(tb,tp);
            g.SetClip(tp);
            float pct=Math.Max(0f,Math.Min(100f,displayPct));
            if(pct>0.5f){
                float fillW=Math.Max(Height,Width*pct/100f);
                var fillRect=new RectangleF(0f,0f,fillW,Height);
                using(var fp=BridgeSetupTheme.RoundedRect(fillRect,r)){
                    Color leftCol=completed?Color.FromArgb(52,175,86):Color.FromArgb(46,154,255);
                    Color rightCol=completed?BridgeSetupTheme.Success:BridgeSetupTheme.Accent;
                    using(var lg=new LinearGradientBrush(fillRect,leftCol,rightCol,0f))
                        g.FillPath(lg,fp);
                    // Animated luminous shimmer beam sweeping across the filled bar
                    if(running || (completed && doneGlow<1f)){
                        float sweepW=Math.Max(46f,fillW*0.36f);
                        float progressPos=completed?doneGlow:shimmer;
                        float sx=-sweepW+progressPos*(fillW+sweepW*1.3f);
                        var sheen=new RectangleF(sx,0f,sweepW,Height);
                        using(var sb=new LinearGradientBrush(sheen,Color.FromArgb(0,255,255,255),Color.FromArgb(0,255,255,255),0f)){
                            var blend=new ColorBlend{
                                Colors=new[]{Color.FromArgb(0,255,255,255),Color.FromArgb(completed?135:110,255,255,255),Color.FromArgb(0,255,255,255)},
                                Positions=new[]{0f,0.5f,1f}
                            };
                            sb.InterpolationColors=blend;
                            g.FillPath(sb,fp);
                        }
                    }
                    // Subtle leading-edge glow pulse while active
                    if(running && fillW<Width-2f){
                        float pulse=0.55f+0.45f*(float)Math.Sin(shimmer*Math.PI*2f);
                        using(var cap=new SolidBrush(Color.FromArgb((int)(140*pulse),255,255,255)))
                            g.FillEllipse(cap,fillW-Height*0.85f,Height*0.18f,Height*0.64f,Height*0.64f);
                    }
                }
            }
            g.ResetClip();
        }
    }
}
