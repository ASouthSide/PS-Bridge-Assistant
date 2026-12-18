using System;
using System.Diagnostics;
using System.Management;
using System.Threading;
using System.Text.RegularExpressions;

class PanelWatcher {
    static void Main(string[] args) {
        int id;
        if(args.Length!=1 || !int.TryParse(args[0],out id))return;
        try{
            for(int i=0;i<8 && id>0;i++){
                using(var info=new ManagementObject("Win32_Process.Handle='"+id+"'")){
                    if(!string.Equals((string)info["Name"],"CEPHtmlEngine.exe",StringComparison.OrdinalIgnoreCase))return;
                    string cmd=(string)info["CommandLine"]??"";
                    int parent=Convert.ToInt32(info["ParentProcessId"]);
                    if(Regex.IsMatch(cmd,"(?:\\s|\")--type=")){id=parent;continue;}
                    if(!Regex.IsMatch(cmd,@"local\.ps\.gpt\.bridge\.cep(?:\.panel)?(?![\w.\-])"))return;
                    using(var ps=Process.GetProcessById(parent))
                    using(var browser=Process.GetProcessById(id)){
                        if(!ps.ProcessName.Equals("Photoshop",StringComparison.OrdinalIgnoreCase))return;
                        bool first;
                        using(var held=new Mutex(true,@"Local\PSBridge-ResizeGripper-"+id,out first)){
                            if(!first)return;
                            while(!browser.HasExited && !ps.HasExited){
                                PsBridgeResizeGripper.Hide((uint)parent,(uint)id);
                                Thread.Sleep(500);
                            }
                        }
                    }
                    return;
                }
            }
        }catch(ManagementException){}catch(ArgumentException){}catch(InvalidOperationException){}catch(System.ComponentModel.Win32Exception){}
    }
}
