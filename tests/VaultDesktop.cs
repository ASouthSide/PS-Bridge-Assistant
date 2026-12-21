using System;
using System.IO;
using System.Reflection;
using System.Management.Automation;
using System.Management.Automation.Runspaces;
using System.Threading;
using System.Windows.Forms;

// Exercise the actual embedded view in a clean .NET Framework process.
// Do not preload System.Security here. A dev shell can mask a missing import.
class VaultDesktop {
    [STAThread] static int Main(string[] args) {
        Console.OutputEncoding=new System.Text.UTF8Encoding(false);
        string root=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"PSBridge-ApiTest-"+Guid.NewGuid().ToString("N"))).FullName;
        try {
            foreach(var variable in new[]{"APPDATA","LOCALAPPDATA","CODEX_HOME"})
                Environment.SetEnvironmentVariable(variable,root);
            string exe=Path.GetFullPath(args[0]);
            var app=Assembly.LoadFrom(exe);
            string view;
            using(var reader=new StreamReader(app.GetManifestResourceStream("winforms")))view=reader.ReadToEnd();
            view=view.Substring(0,view.IndexOf("$apiButton.Add_Click(",StringComparison.Ordinal));
            const string show="try { [void]$dialog.ShowDialog($owner) }";
            if(!view.Contains(show))throw new Exception("Missing settings dialog");
            view=view.Replace(show,@"
                $dialog.Opacity=0
                $dialog.ShowInTaskbar=$false
                $dialog.Add_Shown({
                    try {
                        if($state.provider -ne 'openai' -or $key.Text -cne $expected){throw 'Incorrect restored fixture'}
                        $key.Text=$replacement
                        $save.PerformClick()
                        $script:saved=$hint.Text
                    }finally{$dialog.Close()}
                })
                "+show);
            view+=@"
                $file=Join-Path $Directory 'PS-GPT-Bridge\api.json'
                if($env:LOCALAPPDATA -ne $Directory){throw 'Profile not isolated'}
                [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file))
                $expected='fixture-one'
                [IO.File]::WriteAllText($file,'{""openai"":{""apiKey"":""fixture-one""}}')
                foreach($replacement in 'fixture-two','fixture-three'){
                    $script:saved=''
                    Show-ApiSettings $form
                    $raw=[IO.File]::ReadAllText($file)
                    if($raw.Contains('fixture-') -or !($raw|ConvertFrom-Json).dpapiV1){throw 'Unprotected config'}
                    if(!$script:saved.StartsWith('设置已保存')){throw ('Save failed: '+$script:saved)}
                    [Console]::WriteLine('PASS save and encrypted file check')
                    $expected=$replacement
                }
                $q=@{action='export';password=[guid]::NewGuid().ToString();file=(Join-Path $Directory 'settings.psbridge')}
                [void](Invoke-SettingsTransfer $q $BridgeHome $Directory)
                $q.Remove('api')
                $q.action='inspect'
                $preview=Invoke-SettingsTransfer $q $BridgeHome $Directory
                $q.api=$preview.api
                $q.hash=$preview.hash
                $q.action='apply'
                [void](Invoke-SettingsTransfer $q $BridgeHome $Directory)
                if(![Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($preview.api)).Contains($expected) -or !([IO.File]::ReadAllText($file)|ConvertFrom-Json).dpapiV1){throw 'Restore failed'}
                [Console]::WriteLine('PASS embedded encrypted transfer')
                $form.Dispose()
                $script:verified=$true
            ";
            using(var window=(Form)Activator.CreateInstance(app.GetType("BridgeApplication")))
            using(var ui=RunspaceFactory.CreateRunspace())
            using(var shell=PowerShell.Create()) {
                ui.ApartmentState=ApartmentState.STA;
                ui.ThreadOptions=PSThreadOptions.UseCurrentThread;
                ui.Open();
                ui.SessionStateProxy.SetVariable("BridgeHome",Path.GetDirectoryName(exe));
                ui.SessionStateProxy.SetVariable("BridgeWindow",window);
                ui.SessionStateProxy.SetVariable("BridgeTest",true);
                shell.Runspace=ui;
                shell.AddScript(view).AddParameter("Directory",root).AddParameter("Check",true).Invoke();
                foreach(var err in shell.Streams.Error)Console.Error.WriteLine(err.Exception.Message+" "+err.ScriptStackTrace);
                if(shell.Streams.Error.Count!=0 || !Object.Equals(ui.SessionStateProxy.GetVariable("verified"),true))return 1;
            }
            Console.WriteLine("PASS embedded settings dialog, migrate, save, reopen encrypted config, save again");
            return 0;
        }catch(Exception ex){Console.Error.WriteLine(ex.Message);return 1;}
        finally{
            var file=Path.Combine(root,@"PS-GPT-Bridge\api.json");
            if(File.Exists(file))File.Delete(file);
            foreach(var dir in Directory.GetDirectories(root))
                if(Directory.GetFileSystemEntries(dir).Length==0)Directory.Delete(dir);
            if(Directory.GetFileSystemEntries(root).Length==0)Directory.Delete(root);
        }
    }
}
