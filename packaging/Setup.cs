using System;
using System.IO;
using System.Reflection;
using System.Diagnostics;
using System.IO.Compression;
using System.Windows.Forms;
using System.Drawing;

[assembly: AssemblyProduct("PS Bridge")]
[assembly: AssemblyTitle("PS Bridge 安装程序")]
[assembly: AssemblyCompany("南城pp")]
[assembly: AssemblyVersion("1.0.0.8")]
[assembly: AssemblyFileVersion("1.0.0.8")]
[assembly: AssemblyInformationalVersion("1.0.0.8")]

class Setup : Form {
    readonly Deployment deploy=new Deployment();
    readonly SetupPathField location=new SetupPathField(), exchange=new SetupPathField();
    readonly SetupButton programBrowse=new SetupButton{Text="浏览…",IconKind="folder"};
    readonly SetupButton exchangeBrowse=new SetupButton{Text="浏览…",IconKind="folder"};
    readonly SetupCheckRow sameFolder=new SetupCheckRow{
        Title="交接目录与安装目录在同一位置（推荐）",
        Subtitle="默认合并存放，取消勾选后可指定其他目录；安装时自动合并读取本地已有配置与生成素材。",
        Checked=true
    };
    readonly SetupCheckRow guide=new SetupCheckRow{
        Title="安装完成后打开使用教程",
        Subtitle="将为当前用户自动启用 Photoshop CEP 11 / 12 扩展加载，并保留合并本地配置与成图。"
    };
    readonly Label exchangeState=new Label();
    readonly Label statusText=new Label();
    readonly Label percentText=new Label();
    readonly SetupProgressTrack progress=new SetupProgressTrack{Visible=false};
    readonly SetupButton install=new SetupButton{Primary=true,IconKind="install"};
    readonly SetupButton exit=new SetupButton{Text="取消"};
    string home;
    string customExchangeFallback;

    static string[] required={"PS Bridge.exe","Settings-Archive.js","runtime/node.exe","runtime/LICENSE","Uninstall.exe","Bridge-API.js","CodexWorker.js","Image-Cache.js","panel/main.js","panel/index.html","panel/photoshop.jsx","panel/elements.js","panel/studio.js","panel/pixels.js","panel/PS Bridge Panel.exe","panel/CSXS/manifest.xml","panel/panel-small.png","panel/panel-small_x2.png","panel/panel-small@2X.png","bridge.ico","vendor/playwright-core/index.js","Quota.js"};

    static void Unpack(string path) {
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
        using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)) {
            foreach(var file in required) if(zip.GetEntry(file)==null)throw new IOException("缺少文件 "+file);
            foreach(var e in zip.Entries) {
                if(e.FullName.IndexOf(':')>=0 || e.FullName.Contains("..") || Path.IsPathRooted(e.FullName))throw new IOException("安装文件路径无效");
                if(path==null){using(var read=e.Open())read.CopyTo(Stream.Null);continue;}
                var dest=Path.GetFullPath(Path.Combine(path,e.FullName));
                if(!dest.StartsWith(path+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new IOException();
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                if(e.Name!="")e.ExtractToFile(dest,false);
            }
        }
    }

    void SyncLocation(){
        string destination=deploy.ProgramFolder(location.Text);
        location.Text=destination;
        if(sameFolder.Checked){
            exchange.Text=destination;
        }
    }

    void UpdateExchangeMode(){
        if(sameFolder.Checked){
            string current=(exchange.Text??"").Trim();
            if(!string.IsNullOrEmpty(current) && !string.Equals(current,location.Text,StringComparison.OrdinalIgnoreCase))
                customExchangeFallback=current;
            exchange.Text=location.Text;
            exchange.ReadOnlyInput=true;
            exchangeBrowse.Enabled=false;
            exchangeState.Text="已与安装目录同步";
            exchangeState.ForeColor=BridgeSetupTheme.Accent;
        }else{
            exchange.ReadOnlyInput=false;
            exchangeBrowse.Enabled=true;
            if(string.IsNullOrWhiteSpace(exchange.Text) || string.Equals(exchange.Text.Trim(),location.Text.Trim(),StringComparison.OrdinalIgnoreCase)){
                if(!string.IsNullOrWhiteSpace(customExchangeFallback) && !string.Equals(customExchangeFallback,location.Text,StringComparison.OrdinalIgnoreCase))
                    exchange.Text=customExchangeFallback;
                else
                    exchange.Text=Path.Combine(location.Text,"Exchange");
            }
            exchangeState.Text="可自定义独立目录";
            exchangeState.ForeColor=BridgeSetupTheme.Muted;
        }
    }

    void BrowseFolder(bool program){
        using(var dialog=new FolderBrowserDialog()){
            dialog.Description=program?"选择安装位置，程序将放在 PS Bridge 子文件夹内。":"选择桌面与 Photoshop 共用的交接目录。";
            string cur=program?location.Text:exchange.Text;
            if(Directory.Exists(cur))dialog.SelectedPath=cur;
            if(dialog.ShowDialog(this)!=DialogResult.OK)return;
            var picked=dialog.SelectedPath;
            if(program){
                location.Text=deploy.ProgramFolder(picked);
                SyncLocation();
            }else{
                exchange.Text=picked;
                customExchangeFallback=picked;
            }
        }
    }

    internal Setup(){
        Deployment.ApplyWindowChrome(this);
        Text="PS Bridge · 安装向导";
        try{Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);}catch{}
        Font=new Font("Microsoft YaHei UI",9.5f);
        AutoScaleMode=AutoScaleMode.Dpi;
        ClientSize=new Size(680,572);
        FormBorderStyle=FormBorderStyle.FixedDialog;
        MaximizeBox=false;
        StartPosition=FormStartPosition.CenterScreen;
        BackColor=BridgeSetupTheme.Canvas;
        ForeColor=BridgeSetupTheme.Ink;

        // Top hero header bar
        var header=new Panel{BackColor=BridgeSetupTheme.Surface};
        header.SetBounds(0,0,680,108);
        header.Paint+=(s,e)=>{
            using(var pen=new Pen(BridgeSetupTheme.Border,1f))e.Graphics.DrawLine(pen,0,header.Height-1,header.Width,header.Height-1);
        };
        var iconHost=new SetupCard{Radius=12f,FillColor=BridgeSetupTheme.Canvas,StrokeColor=BridgeSetupTheme.Border};
        iconHost.SetBounds(24,24,56,56);
        var brand=new PictureBox{SizeMode=PictureBoxSizeMode.Zoom,BackColor=Color.Transparent};
        if(Icon!=null)brand.Image=Icon.ToBitmap();
        brand.SetBounds(8,8,40,40);
        iconHost.Controls.Add(brand);

        var title=new Label{Text="PS Bridge",Font=new Font("Microsoft YaHei UI",17f,FontStyle.Bold),ForeColor=BridgeSetupTheme.Ink,AutoSize=true,BackColor=Color.Transparent};
        title.Location=new Point(94,22);
        int badgeX=title.Left+TextRenderer.MeasureText(title.Text,title.Font).Width+10;

        var verBadge=new SetupBadge{
            Text="v"+Deployment.Version,
            PillFill=BridgeSetupTheme.MutedSurface,
            PillText=BridgeSetupTheme.Muted
        };
        verBadge.SetBounds(badgeX,27,72,24);

        var modeBadge=new SetupBadge{
            Text=deploy.Upgrading?"直接覆盖升级":"全新安装",
            PillFill=deploy.Upgrading?BridgeSetupTheme.AccentWash:BridgeSetupTheme.SuccessWash,
            PillText=deploy.Upgrading?BridgeSetupTheme.Accent:BridgeSetupTheme.Success
        };
        modeBadge.SetBounds(badgeX+80,27,deploy.Upgrading?100:78,24);

        var subtitle=new Label{
            Text="桌面助手与 Photoshop CEP 面板一体安装 · 支持 Windows x64 与 Photoshop 2022–2026",
            Font=new Font("Microsoft YaHei UI",9f),
            ForeColor=BridgeSetupTheme.Muted,
            BackColor=Color.Transparent
        };
        subtitle.SetBounds(96,58,556,24);
        header.Controls.AddRange(new Control[]{iconHost,title,verBadge,modeBadge,subtitle});
        Controls.Add(header);

        // Card 1: Directory Configuration
        var dirCard=new SetupCard{Radius=14f};
        dirCard.SetBounds(24,124,632,248);

        var sec1=new Label{Text="安装与交接目录",Font=new Font("Microsoft YaHei UI",10.5f,FontStyle.Bold),ForeColor=BridgeSetupTheme.Ink,BackColor=Color.Transparent};
        sec1.SetBounds(20,16,260,24);

        var locLabel=new Label{
            Text=deploy.Upgrading?"程序安装位置（检测到已有安装，将直接覆盖）":"程序安装位置",
            Font=new Font("Microsoft YaHei UI",9f),
            ForeColor=BridgeSetupTheme.Muted,
            BackColor=Color.Transparent
        };
        locLabel.SetBounds(20,44,490,20);

        location.Text=deploy.Home;
        location.SetBounds(20,66,488,36);
        location.Input.AccessibleName="程序安装位置";
        location.Input.Leave+=(s,e)=>{try{SyncLocation();}catch(ArgumentException){}catch(IOException){}};
        programBrowse.SetBounds(518,66,94,36);
        programBrowse.Click+=(s,e)=>BrowseFolder(true);

        string prevEx=deploy.PreviousExchange();
        if(!string.IsNullOrWhiteSpace(prevEx) && !BridgeDirectory.Same(prevEx,deploy.Home))
            customExchangeFallback=prevEx;

        sameFolder.SetBounds(14,112,604,48);
        sameFolder.CheckedChanged+=(s,e)=>UpdateExchangeMode();

        var exLabel=new Label{
            Text="交接目录（桌面端与 Photoshop 共用）",
            Font=new Font("Microsoft YaHei UI",9f),
            ForeColor=BridgeSetupTheme.Muted,
            BackColor=Color.Transparent
        };
        exLabel.SetBounds(20,170,340,20);

        exchangeState.Font=new Font("Microsoft YaHei UI",8.5f,FontStyle.Bold);
        exchangeState.TextAlign=ContentAlignment.MiddleRight;
        exchangeState.BackColor=Color.Transparent;
        exchangeState.SetBounds(430,169,182,20);

        exchange.SetBounds(20,192,488,36);
        exchange.Input.AccessibleName="交接目录";
        exchangeBrowse.SetBounds(518,192,94,36);
        exchangeBrowse.Click+=(s,e)=>BrowseFolder(false);

        dirCard.Controls.AddRange(new Control[]{sec1,locLabel,location,programBrowse,sameFolder,exLabel,exchangeState,exchange,exchangeBrowse});
        Controls.Add(dirCard);

        // Card 2: Options & Notice
        var optCard=new SetupCard{Radius=14f};
        optCard.SetBounds(24,386,632,76);
        guide.Checked=!deploy.Upgrading;
        guide.SetBounds(14,14,604,48);
        optCard.Controls.Add(guide);
        Controls.Add(optCard);

        // Status + smooth progress track
        statusText.Font=new Font("Microsoft YaHei UI",8.8f);
        statusText.ForeColor=BridgeSetupTheme.Muted;
        statusText.BackColor=Color.Transparent;
        statusText.Text=deploy.Upgrading?"将直接覆盖已有程序文件，自动合并本地配置与生成素材，并关联 .psbridge 配置文件。":"选择上级目录时自动补全 PS Bridge 子目录；自动关联 .psbridge 配置文件并合并已有素材。";
        statusText.SetBounds(26,472,566,22);

        percentText.Font=new Font("Microsoft YaHei UI",8.8f,FontStyle.Bold);
        percentText.ForeColor=BridgeSetupTheme.Accent;
        percentText.TextAlign=ContentAlignment.MiddleRight;
        percentText.BackColor=Color.Transparent;
        percentText.Visible=false;
        percentText.SetBounds(596,472,60,22);

        progress.SetBounds(24,497,632,10);
        progress.ProgressAnimated+=p=>{if(!IsDisposed){percentText.Text=p+"%";}};

        // Action bar
        exit.SetBounds(408,518,108,40);
        install.Text=deploy.Upgrading?"覆盖安装":"立即安装";
        install.SetBounds(526,518,130,40);

        Controls.AddRange(new Control[]{statusText,percentText,progress,exit,install});
        exit.Click+=(s,e)=>Close();
        install.Click+=Install;
        AcceptButton=install;
        CancelButton=exit;

        UpdateExchangeMode();
    }

    async void Install(object sender,EventArgs ev){
        if(home!=null){
            Process.Start(Path.Combine(home,"PS Bridge.exe"),guide.Checked?"--tutorial":"");
            Close();
            return;
        }
        install.Enabled=exit.Enabled=ControlBox=false;
        sameFolder.Enabled=guide.Enabled=false;
        location.Enabled=programBrowse.Enabled=exchangeBrowse.Enabled=exchange.Enabled=false;
        progress.StartBusy();
        percentText.ForeColor=BridgeSetupTheme.Accent;
        percentText.Text="5%";
        percentText.Visible=true;
        statusText.ForeColor=BridgeSetupTheme.Accent;
        statusText.Text="正在解压安装包资源…";
        try{
            Deployment.CheckRunning();
            SyncLocation();
            deploy.Home=location.Text;
            string selected=BridgeDirectory.Normalize(sameFolder.Checked?location.Text:exchange.Text);
            var dest=deploy.Home;
            Action<int,string> report=(pct,msg)=>{
                if(IsDisposed||!IsHandleCreated)return;
                try{BeginInvoke((Action)(()=>{
                    progress.SetProgress(pct);
                    if(!string.IsNullOrEmpty(msg))statusText.Text=msg;
                }));}catch{}
            };
            InstallSummary summary=await System.Threading.Tasks.Task.Run(()=>{
                var stage=Path.Combine(Path.GetTempPath(),"PSBridge-Setup-"+Guid.NewGuid().ToString("N"));
                try{
                    report(8,"正在校验并解压安装文件…");
                    Unpack(stage);
                    return deploy.Install(stage,selected,report);
                }finally{ Deployment.ClearStage(stage); }
            });
            home=dest;
            progress.SetDone();
            percentText.ForeColor=BridgeSetupTheme.Success;
            percentText.Text="100%";
            statusText.ForeColor=BridgeSetupTheme.Success;
            string mergeDetail="";
            if(summary.MergedMediaCount>0 || summary.MergedConfigCount>0)
                mergeDetail="（已自动合并 "+summary.MergedMediaCount+" 个素材文件、"+summary.MergedConfigCount+" 项本地配置）";
            statusText.Text=(summary.OverwroteExisting?"覆盖安装完成":"安装完成")+mergeDetail+"，已关联 .psbridge 配置文件。";
            install.IconKind="launch";
            install.Text="启动助手";
            exit.Text="完成";
            guide.Enabled=true;
        }catch(Exception ex){
            progress.Reset();
            percentText.Visible=false;
            location.Enabled=programBrowse.Enabled=sameFolder.Enabled=guide.Enabled=true;
            exchange.Enabled=true;
            UpdateExchangeMode();
            statusText.ForeColor=BridgeSetupTheme.Danger;
            statusText.Text="安装未完成：请确认目录可写，且 PS Bridge 与 Photoshop 均已关闭。";
            MessageBox.Show(this,ex.Message,Text,MessageBoxButtons.OK,MessageBoxIcon.Warning);
        }finally{
            install.Enabled=exit.Enabled=ControlBox=true;
        }
    }

    [STAThread] static int Main(string[] args){
        if(args.Length==1 && args[0]=="--verify"){try{Unpack(null);return 0;}catch{return 1;}}
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using(var mutex=new System.Threading.Mutex(false,@"Local\PSBridge.Setup")){
            try{if(!mutex.WaitOne(0))return 2;}catch(System.Threading.AbandonedMutexException){}
            try{Application.Run(new Setup());}catch(Exception ex){MessageBox.Show(ex.Message,Deployment.Name);return 1;}
        }
        return 0;
    }
}
