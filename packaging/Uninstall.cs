using System;
using System.IO;
using System.Windows.Forms;
using System.Drawing;
using System.Threading;

[assembly: System.Reflection.AssemblyProduct("PS Bridge")]
[assembly: System.Reflection.AssemblyInformationalVersion("1.0.0.8")]
[assembly: System.Reflection.AssemblyTitle("卸载 PS Bridge")]
[assembly: System.Reflection.AssemblyCompany("南城pp")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.8")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.0.8")]

sealed class Uninstall : Form {
    readonly SetupCheckRow keepMedia=new SetupCheckRow{
        Title="保留已有生成素材与图片（推荐）",
        Subtitle="保留成图（results）、任务目录与图片缓存；重装新版本时自动合并读取。",
        Checked=true
    };
    readonly SetupCheckRow keepConfig=new SetupCheckRow{
        Title="保留配置文件（推荐）",
        Subtitle="保留 API 密钥、面板偏好、自定义预设与提示音；重装后无需重新配置。",
        Checked=true
    };
    readonly SetupCard noticeCard=new SetupCard{Radius=12f};
    readonly Label hint=new Label();
    readonly SetupProgressTrack progress=new SetupProgressTrack{Visible=false};
    readonly SetupButton remove=new SetupButton{Text="确认卸载",Danger=true,IconKind="trash"};
    readonly SetupButton cancel=new SetupButton{Text="取消",DialogResult=DialogResult.Cancel};
    readonly Deployment app;

    public Uninstall(Deployment deployment){
        Deployment.ApplyWindowChrome(this);
        app=deployment;
        Text="卸载 PS Bridge";
        Font=new Font("Microsoft YaHei UI",9.5f);
        try{Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);}catch{}
        AutoScaleMode=AutoScaleMode.Dpi;
        StartPosition=FormStartPosition.CenterScreen;
        ClientSize=new Size(560,468);
        FormBorderStyle=FormBorderStyle.FixedDialog;
        MinimizeBox=MaximizeBox=false;
        BackColor=BridgeSetupTheme.Canvas;
        ForeColor=BridgeSetupTheme.Ink;

        // Top hero header
        var header=new Panel{BackColor=BridgeSetupTheme.Surface};
        header.SetBounds(0,0,560,98);
        header.Paint+=(s,e)=>{
            using(var pen=new Pen(BridgeSetupTheme.Border,1f))e.Graphics.DrawLine(pen,0,header.Height-1,header.Width,header.Height-1);
        };
        var iconHost=new SetupCard{Radius=12f,FillColor=BridgeSetupTheme.DangerWash,StrokeColor=Color.FromArgb(248,202,202)};
        iconHost.SetBounds(24,20,52,52);
        var brand=new PictureBox{SizeMode=PictureBoxSizeMode.Zoom,BackColor=Color.Transparent};
        if(Icon!=null)brand.Image=Icon.ToBitmap();
        brand.SetBounds(7,7,38,38);
        iconHost.Controls.Add(brand);

        var title=new Label{Text="卸载 PS Bridge",Font=new Font("Microsoft YaHei UI",16f,FontStyle.Bold),ForeColor=BridgeSetupTheme.Ink,AutoSize=true,BackColor=Color.Transparent};
        title.Location=new Point(88,20);
        int badgeX=title.Left+TextRenderer.MeasureText(title.Text,title.Font).Width+10;

        var badge=new SetupBadge{Text="移除程序",PillFill=BridgeSetupTheme.DangerWash,PillText=BridgeSetupTheme.Danger};
        badge.SetBounds(badgeX,25,74,23);

        var message=new Label{
            Text="将移除桌面助手、Photoshop 面板与快捷方式，可自选保留素材与配置。",
            Font=new Font("Microsoft YaHei UI",9f),
            ForeColor=BridgeSetupTheme.Muted,
            BackColor=Color.Transparent
        };
        message.SetBounds(90,54,446,24);
        header.Controls.AddRange(new Control[]{iconHost,title,badge,message});
        Controls.Add(header);

        // Card 1: Retention checkboxes
        var card=new SetupCard{Radius=14f};
        card.SetBounds(24,114,512,172);

        var sec=new Label{Text="保留本地数据选项（默认勾选）",Font=new Font("Microsoft YaHei UI",10f,FontStyle.Bold),ForeColor=BridgeSetupTheme.Ink,BackColor=Color.Transparent};
        sec.SetBounds(18,14,380,22);

        keepMedia.SetBounds(12,44,488,52);
        var divider=new Panel{BackColor=Color.FromArgb(238,238,243)};
        divider.SetBounds(20,102,472,1);
        keepConfig.SetBounds(12,109,488,52);

        card.Controls.AddRange(new Control[]{sec,keepMedia,divider,keepConfig});
        Controls.Add(card);

        // Notice banner card
        noticeCard.SetBounds(24,298,512,72);
        hint.Font=new Font("Microsoft YaHei UI",9f);
        hint.BackColor=Color.Transparent;
        hint.SetBounds(16,12,480,48);
        noticeCard.Controls.Add(hint);
        Controls.Add(noticeCard);

        progress.SetBounds(24,382,512,10);

        cancel.SetBounds(292,406,108,40);
        remove.SetBounds(410,406,126,40);
        Controls.AddRange(new Control[]{progress,cancel,remove});
        AcceptButton=CancelButton=cancel;

        keepMedia.CheckedChanged+=(s,e)=>Explain();
        keepConfig.CheckedChanged+=(s,e)=>Explain();
        Explain();
        remove.Click+=Remove;
    }

    void Explain(){
        bool m=keepMedia.Checked,c=keepConfig.Checked;
        if(m && c){
            noticeCard.FillColor=BridgeSetupTheme.AccentWash;
            noticeCard.StrokeColor=Color.FromArgb(202,226,252);
            hint.ForeColor=Color.FromArgb(24,78,148);
            hint.Text="将完整保留已有生成素材图片和全部本机配置文件。后续安装新版本时，会自动合并并读取所有素材与设置。";
        }else if(m && !c){
            noticeCard.FillColor=BridgeSetupTheme.DangerWash;
            noticeCard.StrokeColor=Color.FromArgb(248,200,202);
            hint.ForeColor=BridgeSetupTheme.Danger;
            hint.Text="将保留生成素材与成图，但会永久清除本机保存的 API 密钥、面板偏好、自定义预设及提示音。此操作无法撤销。";
        }else if(!m && c){
            noticeCard.FillColor=BridgeSetupTheme.DangerWash;
            noticeCard.StrokeColor=Color.FromArgb(248,200,202);
            hint.ForeColor=BridgeSetupTheme.Danger;
            hint.Text="将保留配置文件，但会删除交接目录中由 PS Bridge 生成的成图（results）、任务目录和缓存回收站（不影响无关个人文件）。";
        }else{
            noticeCard.FillColor=BridgeSetupTheme.DangerWash;
            noticeCard.StrokeColor=Color.FromArgb(248,200,202);
            hint.ForeColor=BridgeSetupTheme.Danger;
            hint.Text="将同时清除本机配置文件（含 API 密钥、预设）以及 PS Bridge 生成的成图、任务素材与缓存。此操作无法撤销。";
        }
        noticeCard.Invalidate();
    }

    async void Remove(object sender, EventArgs args){
        bool preserveConfig=keepConfig.Checked;
        bool preserveMedia=keepMedia.Checked;
        if(!preserveConfig || !preserveMedia){
            string what=(!preserveMedia && !preserveConfig)
                ?"本机配置文件（含 API 密钥、预设）与已有生成素材图片"
                :(!preserveMedia?"已有生成素材与成图":"本机配置文件（含 API 密钥与预设）");
            if(MessageBox.Show(this,"确定在卸载时同时清除"+what+"？\r\n此操作无法撤销。","确认清除数据",
                MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
        }
        try{
            Deployment.CheckRunning();
            Directory.SetCurrentDirectory(Path.GetTempPath());
            keepMedia.Enabled=keepConfig.Enabled=remove.Enabled=cancel.Enabled=ControlBox=false;
            progress.StartBusy();
            hint.Text="正在卸载桌面助手与 Photoshop 面板…";
            Action<int,string> report=(pct,msg)=>{
                if(IsDisposed||!IsHandleCreated)return;
                try{BeginInvoke((Action)(()=>{
                    progress.SetProgress(pct);
                    if(!string.IsNullOrEmpty(msg))hint.Text=msg+" ("+pct+"%)";
                }));}catch{}
            };
            await System.Threading.Tasks.Task.Run(()=>app.Uninstall(preserveConfig,preserveMedia,report));
            progress.SetDone();
            string done=preserveMedia && preserveConfig?"卸载完成。已保留生成素材图片和配置文件。"
                :(preserveMedia?"卸载完成。已保留生成素材图片，已清除配置文件。"
                :(preserveConfig?"卸载完成。已保留配置文件，已清理生成素材图片。":"卸载完成。已清除配置文件和生成素材图片。"));
            MessageBox.Show(this,done,Text,MessageBoxButtons.OK,MessageBoxIcon.Information);
            Close();
        }catch(Exception ex){
            progress.Reset();
            keepMedia.Enabled=keepConfig.Enabled=remove.Enabled=cancel.Enabled=ControlBox=true;
            Explain();
            MessageBox.Show(this,"卸载未完成。请退出助手并关闭 Photoshop 后重试。\r\n"+ex.Message,Text,MessageBoxButtons.OK,MessageBoxIcon.Warning);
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
        Application.SetCompatibleTextRenderingDefault(false);
        using(var mutex=new Mutex(false,@"Local\PSBridge.Setup")){
            try{if(!mutex.WaitOne(0))return;}catch(AbandonedMutexException){}
            Application.Run(new Uninstall(new Deployment()));
        }
    }
}
