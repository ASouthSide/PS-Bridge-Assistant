using System;

using System.IO;
using System.Windows.Forms;
using System.Drawing;
using System.Threading;
[assembly:System.Reflection.AssemblyProduct("PS Bridge")]
[assembly:System.Reflection.AssemblyInformationalVersion("1.0.0.7beta")]
[assembly:System.Reflection.AssemblyTitle("卸载 PS Bridge")]
[assembly:System.Reflection.AssemblyCompany("南城pp")]
[assembly:System.Reflection.AssemblyVersion("1.0.0.7")]
[assembly:System.Reflection.AssemblyFileVersion("1.0.0.7")]

sealed class Uninstall : Form {
    readonly CheckBox keep=new CheckBox{Text="保留本机设置（建议）",Checked=true};
    readonly Label hint=new Label();
    readonly Button remove=new Button{Text="卸载"};
    readonly Button cancel=new Button{Text="取消",DialogResult=DialogResult.Cancel};
    readonly Deployment app;
    public Uninstall(Deployment deployment){
        Deployment.Style(this);
        app=deployment;
        Text="卸载 PS Bridge";Font=new Font("Microsoft YaHei UI",10);
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleMode=AutoScaleMode.Dpi;StartPosition=FormStartPosition.CenterScreen;
        ClientSize=new Size(526,339);FormBorderStyle=FormBorderStyle.FixedDialog;MinimizeBox=MaximizeBox=false;
        BackColor=Color.FromArgb(245,246,250);ForeColor=Color.FromArgb(29,29,31);
        Label title=new Label{Text="卸载 PS Bridge？",Font=new Font("Microsoft YaHei UI",16,FontStyle.Bold)};
        Label message=new Label{Text="将移除桌面助手、Photoshop 面板和快捷方式。\r\n交接目录、成图、PSD 和任务记录都会保留。"};
        title.SetBounds(26,24,470,42);message.SetBounds(28,76,470,60);
        keep.SetBounds(30,143,458,34);hint.SetBounds(29,184,465,70);
        cancel.SetBounds(242,269,112,43);remove.SetBounds(367,269,127,43);
        remove.BackColor=Color.FromArgb(190,46,47);remove.ForeColor=Color.White;remove.FlatStyle=FlatStyle.Flat;
        Controls.AddRange(new Control[]{title,message,keep,hint,cancel,remove});
        AcceptButton=CancelButton=cancel;
        keep.CheckedChanged+=(s,e)=>Explain();Explain();
        remove.Click+=Remove;
    }
    void Explain(){
        hint.ForeColor=keep.Checked?Color.DimGray:Color.Firebrick;
        hint.Text=keep.Checked?"重新安装后可沿用 API 配置、面板偏好、自定义预设和提示音。":
            "将清除本机保存的 API 密钥、偏好、自定义预设及提示音。此操作无法撤销。";
    }
    async void Remove(object sender, EventArgs args){
        if(!keep.Checked && MessageBox.Show(this,"确定同时清除本机设置和 API 密钥？","确认清除设置",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
        bool preserve=keep.Checked;
        try{
            Deployment.CheckRunning();
            Directory.SetCurrentDirectory(Path.GetTempPath());
            keep.Enabled=remove.Enabled=cancel.Enabled=ControlBox=false;hint.Text="正在卸载…";
            await System.Threading.Tasks.Task.Run(()=>app.Uninstall(preserve));
            MessageBox.Show(this,preserve?"卸载完成。本机设置已保留。":"卸载完成。本机设置已清除。",Text);
            Close();
        }catch(Exception ex){
            keep.Enabled=remove.Enabled=cancel.Enabled=ControlBox=true;Explain();
            MessageBox.Show(this,"卸载未完成。请退出助手并关闭 Photoshop 后重试。\r\n"+ex.Message,Text);
        }
    }
    [STAThread] static void Main(){
        // Moving a running executable to TEMP is not possible across volumes.
        // Run the same uninstaller from TEMP in that case, before showing any UI.
        string current=Application.ExecutablePath;
        if(!String.Equals(Path.GetPathRoot(current),Path.GetPathRoot(Path.GetTempPath()),StringComparison.OrdinalIgnoreCase)){
            try{
                var temp=Path.Combine(Path.GetTempPath(),"PSBridge-Uninstall-"+Guid.NewGuid().ToString("N")+".exe");
                File.Copy(current,temp,false);
                System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(temp){
                    UseShellExecute=false,WorkingDirectory=Path.GetTempPath()
                });
            }catch(Exception error){MessageBox.Show(error.Message,"PS Bridge");}
            return;
        }
        Application.EnableVisualStyles();
        using(var mutex=new Mutex(false,@"Local\PSBridge.Setup")){
            try{if(!mutex.WaitOne(0))return;}catch(AbandonedMutexException){}
            Application.Run(new Uninstall(new Deployment()));
        }
    }
}
