using System;
using Microsoft.Win32;
using System.IO;
using System.Text;
using System.Collections;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Web.Script.Serialization;

class DeploymentChecks {
    static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
    static void Require(bool v,string detail){if(!v)throw new Exception(detail);}
    static Dictionary<string,object> UnsealApi(string file){
        var env=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(file,Encoding.UTF8));
        Require(env.ContainsKey("dpapiV1"),"api.json must remain DPAPI protected");
        var bytes=ProtectedData.Unprotect(Convert.FromBase64String((string)env["dpapiV1"]),null,DataProtectionScope.CurrentUser);
        return Json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(bytes));
    }
    [STAThread] static int Main(string[] args){
        if(args.Length==2 && args[0]=="--child"){
            var dir=Path.GetFullPath(args[1]);
            if(!System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(dir),"^PSBridge-Test-[a-f0-9]{32}$"))return 2;
            var install=new Deployment(dir);
            if(Path.Combine(install.Home,"Uninstall.exe")!=System.Windows.Forms.Application.ExecutablePath)return 3;
            Directory.SetCurrentDirectory(dir);
            Environment.SetEnvironmentVariable("TEMP",dir);Environment.SetEnvironmentVariable("TMP",dir);
            install.Uninstall(false,false);return 0;
        }
        string sandbox=Path.Combine(args.Length>1?args[1]:Path.GetTempPath(),"PSBridge-Test-"+Guid.NewGuid().ToString("N"));
        Console.WriteLine(sandbox);string key=@"Software\PSBridgeTests\"+Path.GetFileName(sandbox);
        try{
            var d=new Deployment(sandbox);
            string stage=Path.Combine(sandbox,"stage");
            foreach(var file in Directory.GetFiles(args[0],"*",SearchOption.AllDirectories)){
                var output=Path.Combine(stage,file.Substring(args[0].Length+1));
                Directory.CreateDirectory(Path.GetDirectoryName(output));
                File.Copy(file,output);
            }
            // 1. Default exchange is the same folder as install directory + .psbridge association + progress callback
            Require(d.Home.EndsWith(@"Program Files\PS Bridge") && d.Exchange()==d.Home,"default exchange should match install folder");
            int progressCalls=0,lastPct=0;
            var sum1=d.Install(stage,null,(pct,msg)=>{progressCalls++;Require(pct>=lastPct,"monotonic progress");lastPct=pct;});
            Require(sum1.Home==d.Home && sum1.Exchange==d.Home && !sum1.OverwroteExisting,"initial unified install");
            Require(progressCalls>=6 && lastPct==100,"progress stages reported: "+progressCalls+"/"+lastPct);
            using(var ext=Registry.CurrentUser.OpenSubKey(d.ClassesRoot+@"\.psbridge"))
                Require(ext!=null && (string)ext.GetValue("")=="PSBridge.Config","psbridge ext registered");
            using(var cmd=Registry.CurrentUser.OpenSubKey(d.ClassesRoot+@"\PSBridge.Config\shell\open\command"))
                Require(cmd!=null && ((string)cmd.GetValue("")).Contains("--import") && ((string)cmd.GetValue("")).Contains(Path.Combine(d.Home,"PS Bridge.exe")),"psbridge command registered");
            BridgeDirectory.Check(d.Home,d.Home);
            bool badRuntime=false;
            try{BridgeDirectory.Check(Path.Combine(d.Home,"runtime"),d.Home);}catch(IOException){badRuntime=true;}
            Require(badRuntime,"runtime subdirectory must still be rejected as exchange");
            Console.WriteLine("PASS default unified install & exchange directory validation");

            // 2. Generated media inside unified dir + lock protection on direct overwrite
            string resultsDir=Path.Combine(d.Home,"results");
            Directory.CreateDirectory(resultsDir);
            string art=Path.Combine(resultsDir,"PSB-1735000000001-a1b2c3.png");
            File.WriteAllText(art,"original-image");
            string taskDir=Path.Combine(d.Home,"PSB-1735000000001-a1b2c3");
            Directory.CreateDirectory(taskDir);
            File.WriteAllText(Path.Combine(taskDir,"task.json"),"{\"id\":\"PSB-1735000000001-a1b2c3\"}");

            var upgrade=new Deployment(sandbox);
            Require(upgrade.Upgrading && upgrade.Home==d.Home && upgrade.Exchange()==d.Home,"upgrade detection");
            string panelHelper=Path.Combine(d.Panel,"PS Bridge Panel.exe");
            string mainExe=Path.Combine(d.Home,Deployment.App);
            string inventory=Path.Combine(d.Home,Deployment.Inventory);
            var originalTime=File.GetLastWriteTimeUtc(inventory);
            foreach(string locked in new[]{panelHelper,mainExe}){
                bool warned=false;
                using(var running=File.Open(locked,FileMode.Open,FileAccess.Read,FileShare.Read)){
                    try{upgrade.Install(stage);}
                    catch(IOException ex){warned=ex.Message.Contains(Path.GetFileName(locked))&&
                        ex.Message.Contains(locked==panelHelper?"Photoshop":"PS Bridge");}
                }
                Require(warned&&!Directory.Exists(stage+".rollback")&&
                    File.GetLastWriteTimeUtc(inventory)==originalTime&&File.ReadAllText(art)=="original-image",
                    "locked application must stop upgrade before first write");
            }
            Console.WriteLine("PASS panel and desktop locks prevent partial upgrades before file replacement");

            // 3. Direct overwrite on existing/unlisted directory + media & config merge across directories
            var legacyExchange=Path.Combine(d.Home,"Exchange");
            Directory.CreateDirectory(Path.Combine(legacyExchange,"results"));
            File.WriteAllText(Path.Combine(legacyExchange,"results","PSB-1735000000002-d4e5f6.png"),"legacy-image");
            File.WriteAllText(Path.Combine(legacyExchange,"art.psd"),"psd-data");
            File.WriteAllText(Path.Combine(legacyExchange,"api.json"),"{\"openai\":{\"apiKey\":\"sk-local-only\"},\"gemini\":{\"apiKey\":\"from-local\"}}");
            File.WriteAllText(Path.Combine(legacyExchange,"panel-settings.json"),
                "{\"ps-gpt-presets-v1\":\"[{\\\"name\\\":\\\"本地预设\\\",\\\"category\\\":\\\"人像\\\",\\\"prompt\\\":\\\"local\\\"}]\",\"ps-gpt-tab\":\"connection\",\"ps-gpt-folder-v1\":\"D:/stale\"}");
            File.WriteAllText(Path.Combine(legacyExchange,"desktop-design.txt"),"mac-dark\non");
            File.WriteAllText(Path.Combine(legacyExchange,"home.json"),"{\"localOnly\":true}");

            // Pre-existing active AppData settings (must merge with local, not wipe)
            Directory.CreateDirectory(d.Local);Directory.CreateDirectory(d.Profile);
            File.WriteAllText(Path.Combine(d.Local,"api.json"),"{\"gemini\":{\"apiKey\":\"existing-active\"}}");
            File.WriteAllText(Path.Combine(d.Profile,"panel-settings.json"),
                "{\"ps-gpt-presets-v1\":\"[{\\\"name\\\":\\\"已有预设\\\",\\\"category\\\":\\\"人像\\\",\\\"prompt\\\":\\\"active\\\"}]\",\"ps-gpt-theme-v1\":\"mac-dark\"}");
            File.WriteAllText(Path.Combine(d.Profile,"reset-panel-once"),"1");

            // Move to a new target that already contains an unlisted old PS Bridge.exe -> should overwrite directly & merge
            var original=upgrade.Home;
            var target=upgrade.ProgramFolder(Path.Combine(sandbox,"新程序 目录"));
            Require(target==Path.Combine(sandbox,@"新程序 目录\PS Bridge") && upgrade.ProgramFolder(target)==target,"choose parent or app folder");
            var unrelated=Path.Combine(original,"保留.txt");File.WriteAllText(unrelated,"ok");
            upgrade.Home=target;
            Directory.CreateDirectory(target);
            File.WriteAllText(Path.Combine(target,"PS Bridge.exe"),"old-unlisted-binary");

            var sum2=upgrade.Install(stage,target);
            Require(sum2.OverwroteExisting,"should report overwrite");
            Require(sum2.MergedMediaCount>=3,"should merge results, task dir and legacy Exchange media: "+sum2.MergedMediaCount);
            Require(sum2.MergedConfigCount>=4,"should merge api, panel-settings, home and desktop-design: "+sum2.MergedConfigCount);
            Require(File.ReadAllText(Path.Combine(target,"results","PSB-1735000000001-a1b2c3.png"))=="original-image","merged image 1");
            Require(File.ReadAllText(Path.Combine(target,"results","PSB-1735000000002-d4e5f6.png"))=="legacy-image","merged image 2");
            Require(File.ReadAllText(Path.Combine(target,"PSB-1735000000001-a1b2c3","task.json")).Contains("PSB-1735000000001-a1b2c3"),"merged task dir");
            Require(File.ReadAllText(Path.Combine(target,"art.psd"))=="psd-data","merged psd");
            Require(!File.Exists(Path.Combine(original,"PS Bridge.exe")) && File.ReadAllText(unrelated)=="ok","retire only old payload");

            // Verify merged configs & DPAPI seal
            var mergedApi=UnsealApi(Path.Combine(d.Local,"api.json"));
            Require(((Dictionary<string,object>)mergedApi["gemini"])["apiKey"].ToString()=="existing-active","active api preserved");
            Require(((Dictionary<string,object>)mergedApi["openai"])["apiKey"].ToString()=="sk-local-only","local api merged in");
            var mergedPanel=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(Path.Combine(d.Profile,"panel-settings.json"),Encoding.UTF8));
            Require(mergedPanel["ps-gpt-folder-v1"].ToString()==target,"panel folder synced to new root");
            Require(mergedPanel["ps-gpt-tab"].ToString()=="connection" && mergedPanel["ps-gpt-theme-v1"].ToString()=="mac-dark","panel keys merged");
            var mergedPresets=Json.Deserialize<ArrayList>(mergedPanel["ps-gpt-presets-v1"].ToString());
            Require(mergedPresets.Count==2,"custom presets from both active and local merged: "+mergedPresets.Count);
            Require(!File.Exists(Path.Combine(d.Profile,"reset-panel-once")),"reset-panel-once cleared after config merge");
            Require(File.ReadAllText(Path.Combine(d.Local,"desktop-design.txt")).StartsWith("mac-dark"),"desktop-design merged");
            Require(File.ReadAllText(Path.Combine(d.Local,"home.json")).Contains("localOnly"),"home.json merged");
            Console.WriteLine("PASS direct overwrite, media merge, config/preset merge & DPAPI protection");

            // Verify shortcuts & registry
            dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            foreach(string dir in new[]{"desktop","start"}){
                dynamic link=shell.CreateShortcut(Path.Combine(sandbox,dir,"PS Bridge.lnk"));
                Require((string)link.TargetPath==Path.Combine(target,"PS Bridge.exe"),"new shortcut");
            }
            using(var reg=Registry.CurrentUser.OpenSubKey(upgrade.Entry))
                Require((string)reg.GetValue("UninstallString")=="\""+Path.Combine(target,"Uninstall.exe")+"\"","moved uninstall path");
            using(var cmd=Registry.CurrentUser.OpenSubKey(upgrade.ClassesRoot+@"\PSBridge.Config\shell\open\command"))
                Require(cmd!=null && ((string)cmd.GetValue("")).Contains(Path.Combine(target,"PS Bridge.exe")),"moved psbridge association updated");

            // 4. Uninstall with default (keepConfig=true, keepMedia=true) -> keeps both media & configs
            upgrade.Uninstall(true,true);
            Require(!File.Exists(Path.Combine(target,"PS Bridge.exe")),"program removed");
            Require(File.ReadAllText(Path.Combine(target,"results","PSB-1735000000001-a1b2c3.png"))=="original-image","media retained on default uninstall");
            Require(File.Exists(Path.Combine(d.Local,"api.json")) && File.Exists(Path.Combine(d.Profile,"panel-settings.json")),"config retained on default uninstall");
            Console.WriteLine("PASS default uninstall retains both generated media and configs");

            // 5. Reinstall over retained folder & test uninstall with keepConfig=true, keepMedia=false
            var reinstall=new Deployment(sandbox);
            reinstall.Home=target;
            File.WriteAllText(Path.Combine(target,"personal-note.txt"),"keep-me");
            reinstall.Install(stage,target);
            Require(File.ReadAllText(Path.Combine(target,"results","PSB-1735000000001-a1b2c3.png"))=="original-image","reinstall keeps retained media");
            reinstall.Uninstall(true,false);
            Require(!Directory.Exists(Path.Combine(target,"results")) && !Directory.Exists(Path.Combine(target,"PSB-1735000000001-a1b2c3")),"generated media removed when unchecked");
            Require(File.ReadAllText(Path.Combine(target,"personal-note.txt"))=="keep-me","unrelated personal file untouched");
            Require(File.Exists(Path.Combine(d.Local,"api.json")) && File.Exists(Path.Combine(d.Profile,"panel-settings.json")),"configs still kept when keepConfig=true");
            Console.WriteLine("PASS selective uninstall (keepConfig=true, keepMedia=false)");

            // 6. Custom separate exchange dir + self-uninstall clearing both config & media
            string chosen=Path.Combine(sandbox,"工作室 图片");
            Directory.CreateDirectory(Path.Combine(chosen,"results"));
            File.WriteAllText(Path.Combine(chosen,"results","PSB-1735000000003-abcdef.png"),"gen3");
            File.WriteAllText(Path.Combine(chosen,"foreign.txt"),"unrelated");
            var sep=new Deployment(sandbox);
            sep.Home=Path.Combine(sandbox,@"自定义程序\PS Bridge");
            using(var k=Registry.CurrentUser.CreateSubKey(sep.Adobe+11))k.SetValue("PlayerDebugMode",0);
            sep.Install(stage,chosen);
            var verifySep=new Deployment(sandbox);
            Require(verifySep.Home==sep.Home && verifySep.Exchange()==chosen,"custom separate exchange persisted");
            string exe=Path.Combine(sep.Home,"Uninstall.exe");
            File.Copy(System.Windows.Forms.Application.ExecutablePath,exe,true);
            using(var proc=System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(exe,"--child \""+sandbox+"\""){WorkingDirectory=sandbox,UseShellExecute=false,CreateNoWindow=true})){
                Require(proc.WaitForExit(20000)&&proc.ExitCode==0,"self-uninstall");
            }
            Require(!Directory.Exists(sep.Home),"remove running uninstaller");
            Require(!File.Exists(Path.Combine(sep.Local,"api.json")) && !File.Exists(Path.Combine(sep.Profile,"panel-settings.json")) && File.Exists(Path.Combine(sep.Profile,"reset-panel-once")),"config cleared");
            Require(!Directory.Exists(Path.Combine(chosen,"results")),"generated results cleared when keepMedia=false");
            Require(File.ReadAllText(Path.Combine(chosen,"foreign.txt"))=="unrelated","preserve unrelated user files");
            using(var k=Registry.CurrentUser.OpenSubKey(sep.Adobe+11))Require((int)k.GetValue("PlayerDebugMode")==0,"restore CEP");
            Require(Registry.CurrentUser.OpenSubKey(sep.ClassesRoot+@"\PSBridge.Config")==null,"psbridge progid cleaned on uninstall");
            Require(Registry.CurrentUser.OpenSubKey(sep.ClassesRoot+@"\.psbridge")==null,"psbridge ext cleaned on uninstall");
            Console.WriteLine("PASS separate exchange, self-uninstall clearing config+media, CEP & .psbridge association cleaned, personal files safe");
            return 0;
        }catch(Exception ex){Console.Error.WriteLine(ex);return 1;}
        finally{Registry.CurrentUser.DeleteSubKeyTree(key,false);Deployment.ClearStage(sandbox);}
    }
}
