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
            Directory.CreateDirectory(d.Local);Directory.CreateDirectory(d.Profile);
            string api=Path.Combine(d.Local,"api.json"),settings=Path.Combine(d.Profile,"panel-settings.json");
            string foreign=Path.Combine(d.Profile,"foreign.txt"),image=Path.Combine(sandbox,"art","sample.psd");
            Directory.CreateDirectory(Path.GetDirectoryName(image));
            File.WriteAllText(image,"test");
            File.WriteAllText(api,"test");File.WriteAllText(settings,"{}");
            File.WriteAllText(foreign,"unrelated");
            File.WriteAllText(Path.Combine(d.Profile,"exchange.txt"),Path.GetDirectoryName(image));
            using(var k=Registry.CurrentUser.CreateSubKey(d.Adobe+11))k.SetValue("PlayerDebugMode",0);
            d.Install(stage);
            using(var k=Registry.CurrentUser.OpenSubKey(d.Entry)){
                Require((string)k.GetValue("UninstallString")=="\""+Path.Combine(d.Home,"Uninstall.exe")+"\"","uninstall path");
                Require((string)k.GetValue("DisplayVersion")==Deployment.Version,"version");
            }
            Require(File.Exists(Path.Combine(d.Panel,"main.js")),"panel");
            Require(File.Exists(Path.Combine(sandbox,@"desktop\启动 PS 桥接助手.lnk")),"shortcut");
            Console.WriteLine("PASS install, registration, shortcuts, CEP");
            d.Install(stage);
            d.Uninstall(true);
            Require(File.ReadAllText(api)=="test" && File.ReadAllText(settings)=="{}","retention");
            Require(!Directory.Exists(d.Panel) && !Directory.Exists(d.Home) && Registry.CurrentUser.OpenSubKey(d.Entry)==null,"removal");
            Require(!File.Exists(Path.Combine(sandbox,@"desktop\启动 PS 桥接助手.lnk")),"remove shortcut");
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
            Require(!File.Exists(api)&&!File.Exists(settings)&&File.Exists(Path.Combine(d.Profile,"reset-panel-once")),"reset");
            Require(File.ReadAllText(image)=="test" && File.ReadAllText(foreign)=="unrelated","preserve documents");
            Console.WriteLine("PASS reinstall, clear preferences, retain artwork and unrelated files");
            return 0;
        }catch(Exception ex){Console.Error.WriteLine(ex);return 1;}
        finally{Registry.CurrentUser.DeleteSubKeyTree(key,false);Deployment.ClearStage(sandbox);}
    }
}
