using System;
using Microsoft.Win32;
using System.IO;

class DeploymentChecks {
    static void Require(bool v,string detail){if(!v)throw new Exception(detail);}
    [STAThread] static int Main(string[] args){
        if(args.Length==2 && args[0]=="--child"){
            var dir=Path.GetFullPath(args[1]);
            if(!System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(dir),"^PSBridge-Test-[a-f0-9]{32}$"))return 2;
            var install=new Deployment(dir);
            if(Path.Combine(install.Home,"Uninstall.exe")!=System.Windows.Forms.Application.ExecutablePath)return 3;
            Directory.SetCurrentDirectory(dir);
            Environment.SetEnvironmentVariable("TEMP",dir);Environment.SetEnvironmentVariable("TMP",dir);
            install.Uninstall(false);return 0;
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
            Require(d.Home.EndsWith(@"Program Files\PS Bridge")&&d.Exchange()==Path.Combine(d.Home,"Exchange"),"default");
            d.Install(stage);
            var defaultExchange=d.Exchange();
            var art=Path.Combine(defaultExchange,"art.psd");File.WriteAllText(art,"original");
            var upgrade=new Deployment(sandbox);
            Require(upgrade.Upgrading&&upgrade.Home==d.Home&&upgrade.Exchange()==defaultExchange,"upgrade detection");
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
                    File.GetLastWriteTimeUtc(inventory)==originalTime&&File.ReadAllText(art)=="original",
                    "locked application must stop upgrade before first write");
            }
            Console.WriteLine("PASS panel and desktop locks prevent partial upgrades before file replacement");
            var original=upgrade.Home;
            var target=upgrade.ProgramFolder(Path.Combine(sandbox,"新程序 目录"));
            Require(target==Path.Combine(sandbox,@"新程序 目录\PS Bridge") && upgrade.ProgramFolder(target)==target,"choose parent or app folder");
            var unrelated=Path.Combine(original,"保留.txt");File.WriteAllText(unrelated,"ok");
            upgrade.Home=target;
            Directory.CreateDirectory(target);
            var conflict=Path.Combine(target,"PS Bridge.exe");File.WriteAllText(conflict,"foreign");
            bool blocked=false;
            try{upgrade.Install(stage);}catch(IOException){blocked=true;}
            Require(blocked && File.ReadAllText(conflict)=="foreign" && File.Exists(Path.Combine(original,"PS Bridge.exe")),"conflict");
            File.Delete(conflict);
            blocked=false;
            using(var running=File.Open(mainExe,FileMode.Open,FileAccess.Read,FileShare.Read)){
                try{upgrade.Install(stage);}catch(IOException){blocked=true;}
            }
            Require(blocked&&!File.Exists(conflict)&&!Directory.Exists(stage+".rollback"),"locked relocation");
            upgrade.Install(stage);
            upgrade=new Deployment(sandbox);
            Require(upgrade.Home==target && upgrade.Exchange()==defaultExchange && File.ReadAllText(art)=="original","move and keep artwork");
            Require(!File.Exists(Path.Combine(original,"PS Bridge.exe")) && File.ReadAllText(unrelated)=="ok","remove only previous payload");
            dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            foreach(string dir in new[]{"desktop","start"}){
                dynamic link=shell.CreateShortcut(Path.Combine(sandbox,dir,"PS Bridge.lnk"));
                Require((string)link.TargetPath==Path.Combine(target,"PS Bridge.exe"),"new shortcut");
            }
            using(var reg=Registry.CurrentUser.OpenSubKey(upgrade.Entry))
                Require((string)reg.GetValue("UninstallString")=="\""+Path.Combine(target,"Uninstall.exe")+"\"","moved uninstall path");
            File.Delete(unrelated);
            Console.WriteLine("PASS relocation, conflict protection, original Exchange, shortcut and uninstall targets");
            upgrade.Uninstall(true);
            Require(File.ReadAllText(art)=="original","keep exchange inside app");
            d=new Deployment(sandbox);
            d.Install(stage);
            Require(File.ReadAllText(art)=="original","reinstall alongside retained work");
            d.Uninstall(false);
            File.Delete(art);Directory.Delete(defaultExchange);Directory.Delete(d.Home);
            Console.WriteLine("PASS default installation, uninstall and reinstall with artwork under Exchange");
            Directory.CreateDirectory(d.Local);Directory.CreateDirectory(d.Profile);
            string api=Path.Combine(d.Local,"api.json"),settings=Path.Combine(d.Profile,"panel-settings.json");
            string foreign=Path.Combine(d.Profile,"foreign.txt"),image=Path.Combine(sandbox,"art","sample.psd");
            Directory.CreateDirectory(Path.GetDirectoryName(image));
            File.WriteAllText(image,"test");
            const string sample="{\"ps-gpt-panel-draft-v2\":\"{\\\"prompt\\\":\\\"保留中文\\\"}\",\"ps-gpt-tab\":\"connection\",\"ps-gpt-folder-v1\":\"D:/stale\"}";
            string backup=Path.Combine(d.Profile,"panel-settings.backup.json");
            File.WriteAllText(api,"test");File.WriteAllText(settings,sample);File.WriteAllText(backup,sample);
            File.WriteAllText(foreign,"unrelated");
            File.WriteAllText(Path.Combine(d.Profile,"exchange.txt"),Path.GetDirectoryName(image));
            using(var k=Registry.CurrentUser.CreateSubKey(d.Adobe+11))k.SetValue("PlayerDebugMode",0);
            Require(d.Exchange()==Path.GetDirectoryName(image),"shared pointer takes priority");
            string chosen=Path.Combine(sandbox,"工作室 图片");
            d.Home=Path.Combine(sandbox,@"自定义程序\PS Bridge");
            d.Install(stage,chosen);
            var next=new Deployment(sandbox);
            Require(next.Home==d.Home && next.Exchange()==chosen,"custom directories persisted");
            bool invalid=false;
            try{BridgeDirectory.Check(d.Home,d.Home);}catch(IOException){invalid=true;}
            Require(invalid&&next.Exchange()==chosen,"app directory rejected");
            using(var k=Registry.CurrentUser.OpenSubKey(d.Entry)){
                Require((string)k.GetValue("UninstallString")=="\""+Path.Combine(d.Home,"Uninstall.exe")+"\"","uninstall path");
                Require((string)k.GetValue("DisplayName")=="PS Bridge","branding");
                Require((string)k.GetValue("DisplayVersion")==Deployment.Version,"version");
            }
            Require(File.Exists(Path.Combine(d.Panel,"main.js")),"panel");
            Require(File.Exists(Path.Combine(sandbox,@"desktop\PS Bridge.lnk")),"shortcut");
            Console.WriteLine("PASS install, registration, shortcuts, CEP");
            d.Install(stage);
            Require(d.Exchange()==chosen&&File.Exists(Path.Combine(d.Home,"PS Bridge.exe")),"unchanged after upgrade");
            d.Uninstall(true);
            Require(File.ReadAllText(api)=="test" && File.ReadAllText(settings)==sample && File.ReadAllText(backup)==sample && d.Exchange()==chosen,"retention");
            Require(!Directory.Exists(d.Panel) && !Directory.Exists(d.Home) && Registry.CurrentUser.OpenSubKey(d.Entry)==null,"removal");
            Require(!File.Exists(Path.Combine(sandbox,@"desktop\PS Bridge.lnk")),"remove shortcut");
            using(var k=Registry.CurrentUser.OpenSubKey(d.Adobe+11))Require((int)k.GetValue("PlayerDebugMode")==0,"restore CEP");
            Console.WriteLine("PASS upgrade, uninstall with preferences, restore CEP");
            d.Install(stage);
            Require(File.ReadAllText(api)=="test","reinstall");
            string exe=Path.Combine(d.Home,"Uninstall.exe");
            File.Copy(System.Windows.Forms.Application.ExecutablePath,exe,true);
            using(var proc=System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(exe,"--child \""+sandbox+"\""){WorkingDirectory=sandbox,UseShellExecute=false,CreateNoWindow=true})){
                Require(proc.WaitForExit(20000)&&proc.ExitCode==0,"self-uninstall");
            }
            Require(!Directory.Exists(d.Home),"remove running uninstaller");
            Require(!File.Exists(api)&&!File.Exists(settings)&&!File.Exists(backup)&&File.Exists(Path.Combine(d.Profile,"reset-panel-once")),"reset");
            Require(File.ReadAllText(image)=="test" && File.ReadAllText(foreign)=="unrelated","preserve documents");
            Console.WriteLine("PASS reinstall, clear preferences, retain artwork and unrelated files");
            return 0;
        }catch(Exception ex){Console.Error.WriteLine(ex);return 1;}
        finally{Registry.CurrentUser.DeleteSubKeyTree(key,false);Deployment.ClearStage(sandbox);}
    }
}
