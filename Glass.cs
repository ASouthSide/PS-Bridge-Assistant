using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using System.Runtime.InteropServices;

public sealed class BridgeLabel : Label {
    public BridgeLabel() {
        UseCompatibleTextRendering=true;
        UseMnemonic=false;
        SetStyle(ControlStyles.OptimizedDoubleBuffer|ControlStyles.AllPaintingInWmPaint|ControlStyles.ResizeRedraw,true);
    }
    protected override void OnPaint(PaintEventArgs e){
        e.Graphics.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAlias;
        base.OnPaint(e);
    }
    protected override void OnTextChanged(EventArgs e){
        base.OnTextChanged(e);
        Invalidate();
    }
}

// Preserve paste, undo, IME and editing while refusing clipboard export,
// including native shortcut and context menu commands after reveal.
public sealed class BridgeKeyField : TextBox {
    readonly ContextMenuStrip actions=new ContextMenuStrip();
    public BridgeKeyField(){
        actions.Items.Add("粘贴",null,delegate {Paste();});
        actions.Items.Add("全选",null,delegate {SelectAll();});
        BridgeGlass.Menu(actions);
        ContextMenuStrip=actions;
    }
    protected override void Dispose(bool disposing){
        if(disposing)actions.Dispose();
        base.Dispose(disposing);
    }
    protected override bool ProcessCmdKey(ref Message msg, Keys keyData) {
        if(keyData==(Keys.Control|Keys.C) || keyData==(Keys.Control|Keys.X) ||
           keyData==(Keys.Control|Keys.Insert) || keyData==(Keys.Shift|Keys.Delete))return true;
        return base.ProcessCmdKey(ref msg,keyData);
    }
    protected override void WndProc(ref Message m){
        if(m.Msg==0x300 || m.Msg==0x301){m.Result=IntPtr.Zero;return;}
        base.WndProc(ref m);
    }
}

// The dashboard paints live readings in its own buffers. Stacking a second
// WS_EX_COMPOSITED buffer above them can retain part of the last page.
public class BridgePage : Panel {
    public void Reveal(){
        BringToFront();
        Visible=true;
        Invalidate(true);
        Update();
    }
}

public sealed class BridgeImagePage : BridgePage {
    protected override CreateParams CreateParams {
        get { var cp=base.CreateParams;cp.ExStyle|=0x02000000;return cp; }
    }
}

// One HWND and one paint operation for all four lines. No transparent
// children can refresh independently while the previous page is visible.
public sealed class BridgeMeterCard : Control {
    static readonly int[] full={8,26,36,24,62,22,84,22};
    static readonly int[] dense={4,22,27,20,48,20,69,20};
    string[] lines={"","","",""};
    bool missing,compact;
    public Font HeadingFont {get;set;}
    public BridgeMeterCard(){
        SetStyle(ControlStyles.Opaque|ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|
            ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        AccessibleRole=AccessibleRole.StaticText;
        BridgeGlass.Round(this,16,false);
    }
    public void SetLayout(bool small,int height){
        if(compact!=small || Height!=height){compact=small;Height=height;Invalidate();}
    }
    public void Bind(string name,string balance,string totals,string tokens){
        if(lines[0]==name && lines[1]==balance && lines[2]==totals && lines[3]==tokens)return;
        lines=new[]{name,balance,totals,tokens};
        missing=balance=="平台额度未提供";
        AccessibleName=String.Join(Environment.NewLine,lines);
        Invalidate();
    }
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        g.Clear(BridgeGlass.Paper);
        var metrics=compact?dense:full;
        double scale=Height/(compact?94.0:116.0);
        int pad=(int)Math.Round(16*scale);
        var muted=BridgeGlass.Tone("muted","#526278");
        for(int i=0;i<4;i++){
            var area=new Rectangle(pad,(int)Math.Round(metrics[i*2]*scale),Math.Max(1,Width-2*pad),
                (int)Math.Round(metrics[i*2+1]*scale));
            var color=i==0?BridgeGlass.Ink:i==1 && !missing?BridgeGlass.Accent:muted;
            BridgeGlass.DrawLine(g,lines[i],i==0?HeadingFont??Font:Font,area,color);
        }
    }
}

public sealed class BridgeMeterCounter : Control {
    public BridgeMeterCounter(){
        SetStyle(ControlStyles.Opaque|ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|
            ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        AccessibleRole=AccessibleRole.StaticText;
        BridgeGlass.Round(this,10,false);
    }
    protected override void OnTextChanged(EventArgs e){base.OnTextChanged(e);Invalidate();}
    protected override void OnPaint(PaintEventArgs e){
        e.Graphics.Clear(BridgeGlass.Paper);
        BridgeGlass.DrawLine(e.Graphics,Text,Font,ClientRectangle,ForeColor,true);
    }
}

public sealed class BridgeMeterArrow : Button {
    bool hover;
    public BridgeMeterArrow(){
        SetStyle(ControlStyles.Opaque|ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|
            ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        Cursor=Cursors.Hand;
        BridgeGlass.Round(this,10,false);
    }
    protected override void OnMouseEnter(EventArgs e){base.OnMouseEnter(e);hover=true;Invalidate();}
    protected override void OnMouseLeave(EventArgs e){base.OnMouseLeave(e);hover=false;Invalidate();}
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        g.Clear(Enabled && (hover || Focused)?BridgeGlass.Wash:BridgeGlass.Paper);
        g.SmoothingMode=SmoothingMode.AntiAlias;
        float x=Width*.5f,y=Height*.5f,k=Height*.1f,d=Text=="‹"?-k:k;
        using(var p=new Pen(Enabled?BridgeGlass.Accent:BridgeGlass.Tone("muted","#526278"),Math.Max(1,Height*.055f))){
            p.StartCap=p.EndCap=LineCap.Round;
            p.LineJoin=LineJoin.Round;
            g.DrawLines(p,new[]{new PointF(x-d*.5f,y-k),new PointF(x+d*.5f,y),new PointF(x-d*.5f,y+k)});
        }
    }
}

// Eclipse Half: a one-second, linear orbit of an offset circular shadow.
public sealed class BridgeRefreshButton : Button {
    readonly Timer ticker=new Timer{Interval=20};
    readonly System.Diagnostics.Stopwatch clock=new System.Diagnostics.Stopwatch();
    bool hover;
    public bool Busy {
        get{return clock.IsRunning;}
        set{
            if(value==Busy)return;
            if(value)clock.Restart();else clock.Reset();
            AccessibleName=value?"正在刷新额度":"刷新额度";
            SyncClock();Invalidate();
        }
    }
    public BridgeRefreshButton(){
        SetStyle(ControlStyles.SupportsTransparentBackColor|ControlStyles.UserPaint|
            ControlStyles.OptimizedDoubleBuffer|ControlStyles.AllPaintingInWmPaint|ControlStyles.ResizeRedraw,true);
        SetStyle(ControlStyles.Opaque,false);
        FlatStyle=FlatStyle.Flat;FlatAppearance.BorderSize=0;BackColor=Color.Transparent;
        Cursor=Cursors.Hand;AccessibleName="刷新额度";
        ticker.Tick+=delegate{if(!BridgeMotion.Active)ticker.Stop();Invalidate();};
        SizeChanged+=delegate{
            if(Width<3||Height<3)return;
            using(var path=new GraphicsPath()){path.AddEllipse(ClientRectangle);Region=new Region(path);}
        };
        VisibleChanged+=delegate{SyncClock();};
    }
    void SyncClock(){ticker.Enabled=Busy && Visible && BridgeMotion.Active;}
    protected override void OnMouseEnter(EventArgs e){base.OnMouseEnter(e);hover=true;Invalidate();}
    protected override void OnMouseLeave(EventArgs e){base.OnMouseLeave(e);hover=false;Invalidate();}
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        float scale=Math.Min(Width,Height)/44f;
        g.ScaleTransform(scale,scale);
        Color ink=BridgeGlass.Accent;
        Color shade=hover||Focused?BridgeGlass.Wash:BridgeGlass.Paper;
        using(var glass=new LinearGradientBrush(new Rectangle(0,0,44,44),Color.FromArgb(244,BridgeGlass.Paper),
                Color.FromArgb(203,BridgeGlass.Wash),60f))
            g.FillEllipse(glass,1,1,42,42);
        using(var wash=new SolidBrush(Color.FromArgb(hover||Focused?155:56,shade)))g.FillEllipse(wash,2,2,40,40);
        using(var sheen=new Pen(Color.FromArgb(158,Color.White),1.2f))g.DrawArc(sheen,2,2,40,40,195,125);
        g.TranslateTransform(22,22);
        if(Busy){
            if(BridgeMotion.Active)g.RotateTransform((float)(clock.Elapsed.TotalMilliseconds%1000)*.36f);
            using(var crescent=new GraphicsPath())
            using(var brush=new SolidBrush(ink)){
                crescent.AddArc(-14,-12,28,28,-4,188);
                crescent.AddArc(-14,-14,28,28,176,-172);
                crescent.CloseFigure();g.FillPath(brush,crescent);
            }
        }else{
            using(var pen=new Pen(ink,2.2f)){
                pen.StartCap=pen.EndCap=LineCap.Round;pen.LineJoin=LineJoin.Round;
                g.DrawArc(pen,-9,-9,18,18,-3,315);
                g.DrawLines(pen,new[]{new PointF(6,-11),new PointF(6,-6.5f),new PointF(1.5f,-6.5f)});
            }
        }
    }
    protected override void Dispose(bool disposing){if(disposing)ticker.Dispose();base.Dispose(disposing);}
}

public sealed class BridgeButton : Button {
    public BridgeButton(){UseCompatibleTextRendering=true;}
    protected override void OnPaint(PaintEventArgs e){
        e.Graphics.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAlias;
        base.OnPaint(e);
    }
    protected override bool ShowFocusCues { get { return false; } }
}

public sealed class BridgeCombo : ComboBox {
    protected override void WndProc(ref Message m){
        base.WndProc(ref m);
        if((m.Msg!=15 && m.Msg!=0x318) || !IsHandleCreated || Width<30 || Height<6)return;
        using(var g=m.Msg==0x318 && m.WParam!=IntPtr.Zero?Graphics.FromHdc(m.WParam):CreateGraphics())
        using(var bg=new SolidBrush(BackColor))
        using(var pen=new Pen(ForeColor,1.5f)){
            int w=SystemInformation.VerticalScrollBarWidth;
            g.FillRectangle(bg,0,0,Width,2);g.FillRectangle(bg,0,Height-2,Width,2);
            g.FillRectangle(bg,0,0,2,Height);g.FillRectangle(bg,Width-w-1,0,w+1,Height);
            int x=Width-w/2-1,y=Height/2;
            g.SmoothingMode=SmoothingMode.AntiAlias;
            g.DrawLines(pen,new[]{new Point(x-4,y-2),new Point(x,y+2),new Point(x+4,y-2)});
        }
    }
}

public sealed class BridgeLogView : RichTextBox {
    static readonly System.Text.RegularExpressions.Regex Header = new System.Text.RegularExpressions.Regex(
        @"^(?:\[\d{4}-\d\d-\d\d [^\]]+\]\s*)?\[(ERROR|SUCCESS|INFO)\]\s*(?:(?:PSB|ps bridge|psgpt)-\d+-[a-f0-9]+\s*·\s*)?",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    static readonly System.Text.RegularExpressions.Regex Completed = new System.Text.RegularExpressions.Regex(
        @"^(?:Codex 后台桥接已启动|Codex 已用 ChatGPT 登录|Photoshop 插件已连接|成图已保留|已收到成图|提示词优化完成|角色识别完成|角色提示词编写完成|半合成提示词编写完成|Gemini App 提示词已回传|已置入 Photoshop|(?:生成|登录|连接|置入|保存|导出|操作|任务)?成功)(?:$|[（。 ·：:，])");

    public void SetLog(string value) {
        const int WM_SETREDRAW = 0x000B;
        bool redraw = Visible && IsHandleCreated;
        if (redraw) SendMessage(Handle, WM_SETREDRAW, IntPtr.Zero, IntPtr.Zero);
        try {
            Text = value;
            SelectAll();
            SelectionColor = ForeColor;
            // Index the control's own LF-normalized text, independent of visual wrapping.
            string content = Text;
            int start = 0;
            foreach (string line in content.Split('\n')) {
                var header = Header.Match(line);
                if (header.Success) {
                    string level = header.Groups[1].Value.ToUpperInvariant();
                    if (level == "ERROR" || level == "SUCCESS" || Completed.IsMatch(line.Substring(header.Length))) {
                        Select(start, line.Length);
                        SelectionColor = level == "ERROR" ? Color.FromArgb(215, 0, 21) : Color.FromArgb(29, 143, 86);
                    }
                }
                start += line.Length + 1;
            }
            Select(TextLength, 0);
            ScrollToCaret();
        } finally {
            if (redraw) {
                SendMessage(Handle, WM_SETREDRAW, new IntPtr(1), IntPtr.Zero);
                Invalidate();
            }
        }
    }
    const int WM_SETFONT = 0x0030;
    const byte ANTIALIASED_QUALITY = 4;
    IntPtr ownedFont;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    sealed class LogFont {
        public int Height, Width, Escapement, Orientation, Weight;
        public byte Italic, Underline, StrikeOut, CharSetId, OutPrecision, ClipPrecision, Quality, PitchAndFamily;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string FaceName;
    }
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateFontIndirect([In] LogFont font);
    [DllImport("gdi32.dll")]
    static extern bool DeleteObject(IntPtr handle);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessage(IntPtr window, int message, IntPtr wParam, IntPtr lParam);

    public BridgeLogView() {
        Multiline = true;
        ReadOnly = true;
        WordWrap = true;
        MaxLength = int.MaxValue;
        DetectUrls = false;
        ScrollBars = RichTextBoxScrollBars.Vertical;
        BorderStyle = BorderStyle.None;
        Font = new Font("Microsoft YaHei UI", 10f, FontStyle.Regular, GraphicsUnit.Point);
        BackColor = Color.White;
        ForeColor = Color.FromArgb(23, 34, 56);
        Dock = DockStyle.Fill;
    }
    protected override void OnHandleCreated(EventArgs e) {
        base.OnHandleCreated(e);
        var spec = new LogFont();
        Font.ToLogFont(spec);
        spec.Quality = ANTIALIASED_QUALITY;
        ownedFont = CreateFontIndirect(spec);
        if (ownedFont != IntPtr.Zero) SendMessage(Handle, WM_SETFONT, ownedFont, new IntPtr(1));
    }
    protected override void OnHandleDestroyed(EventArgs e) {
        base.OnHandleDestroyed(e);
        if (ownedFont != IntPtr.Zero) {
            DeleteObject(ownedFont);
            ownedFont = IntPtr.Zero;
        }
    }
}

public static class BridgeMotion {
    public static bool Enabled=true;
    public static bool Active { get{return Enabled && SystemInformation.IsMenuAnimationEnabled && !SystemInformation.HighContrast;} }
    static double Curve(double t,double a,double b){
        double u=1-t;
        return 3*t*u*u*a+3*t*t*u*b+t*t*t;
    }
    // Same cubic-bezier curves, delays and durations as panel/themes.css.
    public static float Ease(double x,double a,double b,double c,double d){
        if(x<=0)return 0;if(x>=1)return 1;
        double low=0,high=1;
        for(int i=0;i<16;i++){
            double mid=(low+high)/2;
            if(Curve(mid,a,c)<x)low=mid;else high=mid;
        }
        return (float)Curve((low+high)/2,b,d);
    }
    public static float Lead(double t,double duration){return Ease(t/duration,.5,0,.2,1);}
    public static float Spring(double t,double duration){return Ease(t/duration,.34,1.56,.64,1);}
    public static float Slide(double t){return Ease(t/245,.22,1,.36,1);}
}

public sealed class BridgeLeaf : Control {
    static readonly int[][] Patterns={new[]{10,7,7,14,24,32,38},new[]{34,38,30,22,8,6,6},new[]{14,8,6,16,26,34,40}};
    readonly float[] from=new float[7],current=new float[7];
    readonly Timer timer=new Timer{Interval=16};
    readonly System.Diagnostics.Stopwatch elapsed=new System.Diagnostics.Stopwatch();
    int index;
    public BridgeLeaf(){
        DoubleBuffered=true;TabStop=false;Size=new Size(30,20);
        SetStyle(ControlStyles.SupportsTransparentBackColor,true);BackColor=Color.Transparent;
        timer.Tick+=delegate{
            double t=elapsed.Elapsed.TotalMilliseconds;
            for(int i=0;i<7;i++)current[i]=from[i]+(Patterns[index][i]-from[i])*(BridgeMotion.Active?BridgeMotion.Spring(t-35*i,550):1);
            Invalidate();if(t>=760||!BridgeMotion.Active)timer.Stop();
        };
    }
    public void Attach(Control target,int pattern){
        timer.Stop();index=pattern;
        target.Controls.Add(this);
        SetBounds(target.ClientSize.Width-38,(target.Height-20)/2,30,20);
        Anchor=AnchorStyles.Right|AnchorStyles.Top;
        bool animate=target.Visible&&target.IsHandleCreated&&BridgeMotion.Active;
        for(int i=0;i<7;i++)from[i]=current[i]=animate?current[i]:Patterns[index][i];
        if(animate){elapsed.Restart();timer.Start();}
        Invalidate();
    }
    protected override void OnPaint(PaintEventArgs e){
        using(var pen=new Pen(BridgeGlass.Accent,2.5f)){
            for(int i=0;i<7;i++)e.Graphics.DrawLine(pen,3+i*4,19,3+i*4,19-current[i]*.42f);
        }
    }
    protected override void Dispose(bool disposing){if(disposing)timer.Dispose();base.Dispose(disposing);}
}

// Keep the native keyboard and checked-item model for reordering and saving.
public sealed class BridgeEye : Button {
    readonly TextBox field;
    readonly Timer timer=new Timer{Interval=16};
    readonly System.Diagnostics.Stopwatch time=new System.Diagnostics.Stopwatch();
    readonly Form dialog;
    bool reveal;
    float blink=1,slash=1,start=1;
    public static void Conceal(TextBox input){
        if(input==null||input.Parent==null)return;
        foreach(Control c in input.Parent.Controls){
            var eye=c as BridgeEye;
            if(eye!=null && eye.field==input)eye.Mask();
        }
    }
    public BridgeEye(TextBox input,Panel frame){
        DoubleBuffered=true;field=input;dialog=frame.FindForm();
        SetBounds(frame.Width-38,1,36,frame.Height-2);
        Anchor=AnchorStyles.Top|AnchorStyles.Bottom|AnchorStyles.Right;
        Cursor=Cursors.Hand;FlatStyle=FlatStyle.Flat;FlatAppearance.BorderSize=0;
        BackColor=frame.BackColor;ForeColor=Color.FromArgb(63,73,91);
        frame.Controls.Add(this);
        BridgeGlass.Round(this,10,false);
        frame.Leave+=delegate{Mask();};
        if(dialog!=null)dialog.Deactivate+=Deactivate;
        field.VisibleChanged+=delegate{if(!field.Visible)Mask();};
        timer.Tick+=delegate{
            double t=time.Elapsed.TotalMilliseconds;
            if(t>=130 && reveal && ContainsFocus && frame.ContainsFocus)SetMask(false);
            blink=(float)Math.Min(1,.1+.9*Math.Abs(t-130)/130);
            slash=start+((reveal?0:1)-start)*BridgeMotion.Ease(t/350,.25,.1,.25,1);
            if(t>=350)timer.Stop();
            Invalidate();
        };
        Mask();
    }
    void Deactivate(object sender,EventArgs args){Mask();}
    void SetMask(bool hide){
        if(field.IsDisposed || field.UseSystemPasswordChar==hide)return;
        int pos=field.SelectionStart,len=field.SelectionLength;
        field.UseSystemPasswordChar=hide;
        field.Select(pos,len);
    }
    void Mask(){
        if(IsDisposed)return;
        timer.Stop();reveal=false;blink=slash=1;SetMask(true);AccessibleName="显示密钥";Invalidate();
    }
    protected override void OnClick(EventArgs e){
        Focus();reveal=!reveal;start=slash;
        AccessibleName=reveal?"隐藏密钥":"显示密钥";
        if(!reveal)SetMask(true);
        if(BridgeMotion.Active){time.Restart();timer.Start();}
        else{timer.Stop();SetMask(!reveal);blink=1;slash=reveal?0:1;Invalidate();}
        base.OnClick(e);
    }
    protected override void Dispose(bool disposing){
        if(disposing){timer.Dispose();if(dialog!=null)dialog.Deactivate-=Deactivate;}
        base.Dispose(disposing);
    }
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;g.Clear(BackColor);g.SmoothingMode=SmoothingMode.AntiAlias;
        if(Focused && ShowFocusCues)using(var focus=new SolidBrush(BridgeGlass.Accent))g.FillRectangle(focus,4,Height-2,Math.Max(1,Width-8),2);
        g.TranslateTransform(Width/2f,Height/2f);g.ScaleTransform(1,blink);
        using(var pen=new Pen(ForeColor,1.65f)){
            pen.StartCap=pen.EndCap=LineCap.Round;
            g.DrawBezier(pen,-9,0,-3,-8.7f,3,-8.7f,9,0);
            g.DrawBezier(pen,-9,0,-3,8.7f,3,8.7f,9,0);
            g.DrawEllipse(pen,-2.7f,-2.7f,5.4f,5.4f);
            if(slash>.01f)g.DrawLine(pen,-8,-8,16*slash-8,16*slash-8);
        }
    }
}

// Read-only native preview. Keep a single shared pixel scale and translation
// for both panels; neither image is modified or sent over the network.
public sealed class BridgeCompareView : Control {
    readonly Bitmap result,reference;
    readonly Size resultSize,referenceSize;
    readonly string referenceLabel;
    double zoom=1;
    PointF shift;
    Point start;
    PointF startShift;
    bool panning;
    public BridgeCompareView(string resultPath,string referencePath,string label){
        Size a,b;
        result=LoadPreview(resultPath,out a);
        try {reference=LoadPreview(referencePath,out b);}
        catch {result.Dispose();throw;}
        resultSize=a;referenceSize=b;referenceLabel=label;
        SetStyle(ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw|ControlStyles.Selectable,true);
        TabStop=true;Cursor=Cursors.Hand;AccessibleName="成图与任务参考图同步缩放和拖动";
    }
    static Bitmap LoadPreview(string path,out Size original){
        original=Size.Empty;
        if(String.IsNullOrEmpty(path))return null;
        using(var image=Image.FromFile(path)){
            original=image.Size;
            double factor=Math.Min(1,4096.0/Math.Max(image.Width,image.Height));
            return new Bitmap(image,Math.Max(1,(int)(image.Width*factor)),Math.Max(1,(int)(image.Height*factor)));
        }
    }
    public double Zoom {get{return zoom;}}
    public void ResetView(){zoom=1;shift=PointF.Empty;Invalidate();}
    public void ZoomBy(double factor){
        if(factor<=0 || Double.IsNaN(factor) || Double.IsInfinity(factor))return;
        zoom=Math.Max(.25,Math.Min(12,zoom*factor));Invalidate();
    }
    protected override void OnMouseDown(MouseEventArgs e){
        base.OnMouseDown(e);if(e.Button!=MouseButtons.Left)return;
        Focus();panning=true;start=e.Location;startShift=shift;Capture=true;
    }
    protected override void OnMouseMove(MouseEventArgs e){
        base.OnMouseMove(e);
        if(panning){shift=new PointF(startShift.X+e.X-start.X,startShift.Y+e.Y-start.Y);Invalidate();}
    }
    protected override void OnMouseUp(MouseEventArgs e){
        if(e.Button==MouseButtons.Left){panning=false;Capture=false;}
        base.OnMouseUp(e);
    }
    protected override void OnMouseCaptureChanged(EventArgs e){if(!Capture)panning=false;base.OnMouseCaptureChanged(e);}
    protected override void OnMouseWheel(MouseEventArgs e){ZoomBy(Math.Pow(1.18,e.Delta/120.0));base.OnMouseWheel(e);}
    protected override void OnDoubleClick(EventArgs e){ResetView();base.OnDoubleClick(e);}
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;g.Clear(BridgeGlass.Paper);
        int gap=8,head=28,half=reference==null?Width:(Width-gap)/2;
        if(half<1 || Height<=head+2)return;
        var left=new Rectangle(0,head,half,Height-head);
        var right=new Rectangle(half+gap,head,Width-half-gap,Height-head);
        int maxWidth=Math.Max(resultSize.Width,referenceSize.Width),maxHeight=Math.Max(resultSize.Height,referenceSize.Height);
        double fit=Math.Min((double)half/Math.Max(1,maxWidth),(double)left.Height/Math.Max(1,maxHeight))*zoom;
        BridgeGlass.DrawLine(g,reference==null?"成图 · 任务参考图未保存或已清理": "成图",Font,new Rectangle(0,0,half,head),BridgeGlass.Ink,true);
        PaintImage(g,result,resultSize,left,fit);
        if(reference!=null){
            BridgeGlass.DrawLine(g,referenceLabel,Font,new Rectangle(right.X,0,right.Width,head),BridgeGlass.Ink,true);
            PaintImage(g,reference,referenceSize,right,fit);
        }
    }
    void PaintImage(Graphics g,Bitmap image,Size size,Rectangle area,double scale){
        using(var background=new SolidBrush(BridgeGlass.Inset))g.FillRectangle(background,area);
        if(image==null){
            BridgeGlass.DrawLine(g,"未保存或已清理，不能进行原图对比",Font,area,BridgeGlass.Ink,true);return;
        }
        var state=g.Save();
        try {
            g.SetClip(area);g.InterpolationMode=InterpolationMode.HighQualityBicubic;
            float w=(float)(size.Width*scale),h=(float)(size.Height*scale);
            g.DrawImage(image,new RectangleF(area.X+(area.Width-w)/2+shift.X,area.Y+(area.Height-h)/2+shift.Y,w,h));
        }finally{g.Restore(state);}
    }
    protected override void Dispose(bool disposing){
        if(disposing){if(result!=null)result.Dispose();if(reference!=null)reference.Dispose();}
        base.Dispose(disposing);
    }
}

// An independent, non-activating tool window. Hiding the main form must not
// hide this shortcut or stop the bridge worker. Dragging never triggers a click.
public sealed class BridgeFloatBall : Form {
    readonly Bitmap logo;
    Point startPointer,startLocation;
    bool pressed,dragged;
    public event EventHandler ToggleRequested; public ContextMenuStrip ShortcutMenu {get;set;}
    public BridgeFloatBall(string iconPath) {
        using(var source=new Bitmap(iconPath))logo=new Bitmap(source);
        AutoScaleMode=AutoScaleMode.None;
        int size=Math.Max(42,(int)Math.Round(54*BridgeGlass.Density));
        ClientSize=new Size(size,size);
        FormBorderStyle=FormBorderStyle.None; StartPosition=FormStartPosition.Manual;
        ShowInTaskbar=false; TopMost=true; Cursor=Cursors.Hand; Text="PS Bridge 悬浮球";
        AccessibleName="PS Bridge 悬浮球：点击切换桌面窗口，拖动移动，右键显示菜单";
        DoubleBuffered=true;
        var work=Screen.FromPoint(System.Windows.Forms.Cursor.Position).WorkingArea;
        Location=ClampToScreen(new Point(work.Right-Width-18,work.Top+work.Height/2),work,Size);

    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams {
        get { var p=base.CreateParams;p.ExStyle|=0x08000000|0x80|0x80000;return p; }
    }
    public static Point ClampToScreen(Point p,Rectangle work,Size size) {
        return new Point(Math.Max(work.Left,Math.Min(p.X,Math.Max(work.Left,work.Right-size.Width))),
            Math.Max(work.Top,Math.Min(p.Y,Math.Max(work.Top,work.Bottom-size.Height))));
    }
    [StructLayout(LayoutKind.Sequential)] struct NativePoint { public int X,Y; public NativePoint(int x,int y){X=x;Y=y;} }
    [StructLayout(LayoutKind.Sequential)] struct NativeSize { public int W,H; public NativeSize(int w,int h){W=w;H=h;} }
    [StructLayout(LayoutKind.Sequential,Pack=1)] struct Blend {public byte Op,Flags,Alpha,Format;}
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hwnd);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr hwnd,IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc,IntPtr obj);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
    [DllImport("user32.dll",SetLastError=true)] static extern bool UpdateLayeredWindow(IntPtr hwnd,IntPtr dst,ref NativePoint position,ref NativeSize size,IntPtr src,ref NativePoint origin,int key,ref Blend blend,int flags);
    public Bitmap RenderBall(){
        var image=new Bitmap(Width,Height,System.Drawing.Imaging.PixelFormat.Format32bppPArgb);
        using(var g=Graphics.FromImage(image)){
            g.Clear(Color.Transparent);g.SmoothingMode=SmoothingMode.AntiAlias;
            g.PixelOffsetMode=PixelOffsetMode.HighQuality;
            float inset=Math.Max(1.5f,Width/54f);
            var circle=new RectangleF(inset,inset,Width-2*inset,Height-2*inset);
            using(var fill=new LinearGradientBrush(circle,BridgeGlass.Paper,BridgeGlass.Wash,90f))
                g.FillEllipse(fill,circle);
            using(var pen=new Pen(Color.FromArgb(145,BridgeGlass.Accent),Math.Max(1f,Width/64f)))
                g.DrawEllipse(pen,circle);
            int d=(int)(Width*.65);
                        // A PNG-backed icon avoids the WinForms/GDI+ ICO-to-PArgb corruption.
            g.InterpolationMode=InterpolationMode.HighQualityBicubic;
            g.DrawImage(logo,new Rectangle((Width-d)/2,(Height-d)/2,d,d));
        }
        return image;
    }
    void RefreshBall(){
        if(!IsHandleCreated || IsDisposed)return;
        using(var image=RenderBall()){
            IntPtr screen=GetDC(IntPtr.Zero),memory=IntPtr.Zero,bmp=IntPtr.Zero,previous=IntPtr.Zero;
            try{
                memory=CreateCompatibleDC(screen);
                bmp=image.GetHbitmap(Color.FromArgb(0));
                previous=SelectObject(memory,bmp);
                var pos=new NativePoint(Left,Top);var origin=new NativePoint(0,0);var size=new NativeSize(Width,Height);
                var blend=new Blend{Alpha=255,Format=1};
                if(!UpdateLayeredWindow(Handle,screen,ref pos,ref size,memory,ref origin,0,ref blend,2))
                    throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
            }finally{
                if(previous!=IntPtr.Zero)SelectObject(memory,previous);
                if(bmp!=IntPtr.Zero)DeleteObject(bmp);
                if(memory!=IntPtr.Zero)DeleteDC(memory);
                if(screen!=IntPtr.Zero)ReleaseDC(IntPtr.Zero,screen);
            }
        }
    }
    protected override void OnShown(EventArgs e){base.OnShown(e);RefreshBall();}
    protected override void OnPaint(PaintEventArgs e){RefreshBall();}
    protected override void OnMouseDown(MouseEventArgs e) {
        base.OnMouseDown(e);if(e.Button!=MouseButtons.Left)return;
        pressed=true;dragged=false;startPointer=System.Windows.Forms.Cursor.Position;startLocation=Location;Capture=true;
    }
    protected override void OnMouseMove(MouseEventArgs e) {
        base.OnMouseMove(e);if(!pressed)return;
        var position=System.Windows.Forms.Cursor.Position;
        int dx=position.X-startPointer.X,dy=position.Y-startPointer.Y;
        var threshold=SystemInformation.DragSize;
        if(Math.Abs(dx)>=Math.Max(4,threshold.Width/2)||Math.Abs(dy)>=Math.Max(4,threshold.Height/2))dragged=true;
        if(dragged)Location=ClampToScreen(new Point(startLocation.X+dx,startLocation.Y+dy),Screen.FromPoint(position).WorkingArea,Size);
    }
    protected override void OnMouseUp(MouseEventArgs e) {
        if(e.Button==MouseButtons.Right && ShortcutMenu!=null){ShortcutMenu.Show(System.Windows.Forms.Cursor.Position);return;}
        if(e.Button==MouseButtons.Left && pressed){
            OnMouseMove(e);
            bool toggle=!dragged && ClientRectangle.Contains(e.Location);
            pressed=false;Capture=false;
            if(toggle && ToggleRequested!=null)ToggleRequested(this,EventArgs.Empty);
        }
        base.OnMouseUp(e);
    }
    protected override void OnMouseCaptureChanged(EventArgs e){if(!Capture)pressed=false;base.OnMouseCaptureChanged(e);}
    protected override void Dispose(bool disposing){if(disposing)logo.Dispose();base.Dispose(disposing);}
}

// Search must not repeatedly resize the native Edit HWND or clear text while
// a Chinese IME has an unfinished composition.
public sealed class BridgeCompositionField : TextBox {
    public bool Composing {get;private set;}
    public event EventHandler CompositionChanged;
    protected override void WndProc(ref Message m){
        bool started=m.Msg==0x10D, ended=m.Msg==0x10E;
        if(started)SetComposing(true);
        base.WndProc(ref m);
        if(ended)SetComposing(false);
    }
    void SetComposing(bool value){
        if(Composing==value)return;
        Composing=value;
        if(CompositionChanged!=null)CompositionChanged(this,EventArgs.Empty);
    }
    protected override void OnLostFocus(EventArgs e){base.OnLostFocus(e);SetComposing(false);}
    protected override void OnKeyDown(KeyEventArgs e){
        // Leave Escape and Return to the native IME candidate UI.
        if(!Composing)base.OnKeyDown(e);
    }
}

public sealed class BridgeSearch : Panel {
    public readonly BridgeCompositionField Field=new BridgeCompositionField();
    readonly Timer timer=new Timer{Interval=16};
    readonly System.Diagnostics.Stopwatch time=new System.Diagnostics.Stopwatch();
    bool expanded;
    float stretch=.76f,sy=1;
    Rectangle pill;
    public BridgeSearch(){
        DoubleBuffered=true;BackColor=Color.Transparent;
        Field.BorderStyle=BorderStyle.None;Field.AccessibleName="搜索分组或选项";
        Controls.Add(Field);Field.GotFocus+=delegate{Expand(true);};
        Field.LostFocus+=delegate{if(Field.TextLength==0)Expand(false);};
        Field.KeyDown+=delegate(object o,KeyEventArgs e){
            if(e.KeyCode==Keys.Escape && Field.TextLength>0){Field.Clear();e.SuppressKeyPress=true;}
        };
        MouseClick+=delegate(object o,MouseEventArgs e){
            if(e.X>pill.Right-30 && Field.TextLength!=0)Field.Clear();
            Field.Focus();
        };
        Field.TextChanged+=delegate{Invalidate();};
        Field.CompositionChanged+=delegate{
            if(Field.Composing){timer.Stop();}
            else {stretch=expanded?1:.76f;sy=1;Arrange();}
        };
        timer.Tick+=delegate{
            double t=time.Elapsed.TotalMilliseconds/(expanded?680:480);
            stretch=expanded?Sample(t,.76,1.055,.96,1.015,1):Sample(t,1,.69,.79,.76);
            sy=expanded?Sample(t,1,.90,1.06,1,1):Sample(t,1,1.06,.96,1);
            if(t>=1 || !BridgeMotion.Active){timer.Stop();stretch=expanded?1:.76f;sy=1;}
            Arrange();
        };
        SizeChanged+=delegate{Arrange();};
        Arrange();
    }
    void Expand(bool on){
        if(expanded==on)return;expanded=on;
        if(BridgeMotion.Active){time.Restart();timer.Start();}
        else{stretch=on?1:.76f;sy=1;Arrange();}
    }
    static float Sample(double t,params double[] values){
        double[] at=values.Length==5?new[]{0,.35,.59,.79,1}:new[]{0,.42,.71,1};
        for(int i=1;i<at.Length;i++)if(t<at[i])
            return (float)(values[i-1]+(values[i]-values[i-1])*BridgeMotion.Ease((t-at[i-1])/(at[i]-at[i-1]),.42,0,.58,1));
        return (float)values[values.Length-1];
    }
    void Arrange(){
        if(Field.Composing)return;
        int h=(int)((Height-5)*sy);
        pill=new Rectangle(1,(Height-h)/2,(int)((Width-4)*.94*stretch),h);
        Field.BackColor=expanded?BridgeGlass.Wash:BridgeGlass.Paper;
        Field.SetBounds(34,(Height-Field.PreferredHeight)/2,Math.Max(1,pill.Width-66),Field.PreferredHeight);
        Invalidate();
    }
    protected override void OnPaint(PaintEventArgs e){
        if(pill.Height<1)return;
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        using(var p=BridgeGlass.Shape(pill,pill.Height/2))
        using(var b=new SolidBrush(Field.BackColor))
        using(var edge=new Pen(expanded?BridgeGlass.Accent:Color.LightGray)){
            g.FillPath(b,p);
        }
        int cy=Height/2;
        using(var pen=new Pen(BridgeGlass.Accent,1.8f)){
            g.DrawEllipse(pen,13,cy-7,11,11);g.DrawLine(pen,22,cy+2,27,cy+7);
            if(Field.TextLength>0){
                int x=pill.Right-16;
                g.DrawLine(pen,x-4,cy-4,x+4,cy+4);g.DrawLine(pen,x+4,cy-4,x-4,cy+4);
            }
        }
    }
    [DllImport("user32.dll",CharSet=CharSet.Unicode)]
    static extern IntPtr SendMessage(IntPtr hwnd,int msg,IntPtr focus,string text);
    protected override void OnCreateControl(){
        base.OnCreateControl();SendMessage(Field.Handle,0x1501,(IntPtr)1,"搜索分组或选项");
    }
    protected override void Dispose(bool disposing){if(disposing)timer.Dispose();base.Dispose(disposing);}
}

public sealed class BridgeOrderList : ListBox {
    public Action<int,int> MoveRow;
    int pressed=-1;
    IntPtr origin;
    protected override void WndProc(ref Message m){
        // React on press. Only allocate a drag overlay once the pointer actually travels.
        if((m.Msg==0x201 || m.Msg==0x203) && MoveRow!=null){
            int point=unchecked((int)m.LParam.ToInt64());
            int index=IndexFromPoint((short)point,(short)(point>>16));
            if(index>=0 && index<Items.Count){
                Focus();
                if(SelectedIndex!=index)SelectedIndex=index;
                if(IsDisposed || SelectedIndex!=index)return;
                origin=m.LParam;pressed=index;Capture=true;
                return;
            }
        }
        if(pressed>=0){
            if(m.Msg==0x202){pressed=-1;Capture=false;return;}
            if(m.Msg==0x200){
                int y=(short)(m.LParam.ToInt64()>>16);
                if((m.WParam.ToInt32()&1)==0){pressed=-1;Capture=false;return;}
                if(Math.Abs(y-(short)(origin.ToInt32()>>16))>=Math.Max(4,SystemInformation.DragSize.Height)){
                    int start=pressed;
                    pressed=-1;Capture=false;
                    if(start==SelectedIndex && MoveRow!=null && IndexFromPoint((short)origin.ToInt32(),(short)(origin.ToInt32()>>16))==start)
                        BridgeDrag.Start(this,MoveRow,origin,y);
                }
                return;
            }
        }
        base.WndProc(ref m);
    }
    protected override void OnMouseCaptureChanged(EventArgs e){
        if(!Capture)pressed=-1;
        base.OnMouseCaptureChanged(e);
    }
    protected override bool ProcessCmdKey(ref Message m,Keys key){
        if(pressed>=0 && key==Keys.Escape){pressed=-1;Capture=false;return true;}
        return base.ProcessCmdKey(ref m,key);
    }
}

// The list stays intact until release, so cancelling a gesture cannot change saved order.
public sealed class BridgeDrag : Control {
    readonly ListBox list;
    readonly Action<int,int> move;
    readonly int from,origin,h;
    readonly float[] pos,velocity,pressure;
    readonly Timer timer=new Timer{Interval=16};
    readonly System.Diagnostics.Stopwatch elapsed=new System.Diagnostics.Stopwatch();
    int to,delta,top;
    bool lifted,finished;
    public static bool Start(ListBox box,Action<int,int> action,IntPtr point,int? pointerY=null){
        var pt=new Point((short)point.ToInt32(),(short)(point.ToInt32()>>16));
        int index=box.IndexFromPoint(pt);
        if(index<0 || index>=box.Items.Count || pt.X>=box.ClientSize.Width)return false;
        if(box is CheckedListBox && pt.X<32)return false;
        box.Focus();
        var drag=new BridgeDrag(box,action,index,pt.Y);
        box.Parent.Controls.Add(drag);drag.BringToFront();drag.Focus();drag.Capture=true;
        if(pointerY.HasValue)drag.UpdateTarget(pointerY.Value);
        return true;
    }
    BridgeDrag(ListBox owner,Action<int,int> action,int start,int y){
        list=owner;move=action;from=to=start;origin=y;h=list.ItemHeight;top=list.TopIndex;
        pos=new float[list.Items.Count];velocity=new float[pos.Length];pressure=new float[pos.Length];
        DoubleBuffered=true;SetStyle(ControlStyles.Selectable,true);Bounds=owner.Bounds;
        BackColor=owner.BackColor;Font=owner.Font;Cursor=Cursors.Hand;
        timer.Tick+=delegate{Advance();};
    }
    void UpdateTarget(int y){
        if(!lifted && Math.Abs(y-origin)<4)return;
        if(!lifted){lifted=true;timer.Start();elapsed.Restart();}
        delta=y-origin;
        to=Math.Max(0,Math.Min(pos.Length-1,top+(int)Math.Floor((double)y/h)));
    }
    protected override void OnMouseMove(MouseEventArgs e){UpdateTarget(e.Y);}
    protected override void OnMouseUp(MouseEventArgs e){UpdateTarget(e.Y);Finish(ClientRectangle.Contains(e.Location));}
    protected override void OnMouseCaptureChanged(EventArgs e){if(!Capture)Finish(false);}
    protected override bool ProcessCmdKey(ref Message m,Keys key){
        if(key==Keys.Escape){Finish(false);return true;}
        return base.ProcessCmdKey(ref m,key);
    }
    void Finish(bool save){
        if(finished)return;finished=true;timer.Stop();Capture=false;
        if(!list.IsDisposed && list.Items.Count==pos.Length){
            list.Focus();
            if(save){
                if(list.SelectedIndex!=from)list.SelectedIndex=from;
                if(lifted && from!=to)move(from,to);
                else if(!lifted && list is CheckedListBox){
                    var choices=(CheckedListBox)list;
                    choices.SetItemChecked(from,!choices.GetItemChecked(from));
                }
            }
        }
        Dispose();
    }
    void Advance(){
        if(list.IsDisposed||list.Items.Count!=pos.Length){Finish(false);return;}
        double dt=Math.Min(.05,elapsed.Elapsed.TotalSeconds);elapsed.Restart();
        int y=origin+delta;
        if(y<15 && top>0){top--;UpdateTarget(y);}
        if(y>Height-15 && top<pos.Length-Height/h){top++;UpdateTarget(y);}
        int steps=Math.Max(1,(int)Math.Ceiling(dt*240));double tick=dt/steps,w=2*Math.PI/.3;
        for(int i=0;i<pos.Length;i++){
            float goal=i>from&&i<=to?-h:i<from&&i>=to?h:0;
            if(!BridgeMotion.Active){pos[i]=goal;pressure[i]=0;continue;}
            for(int j=0;j<steps;j++){
                velocity[i]+=(float)(((goal-pos[i])*w*w-2*.72*w*velocity[i])*tick);
                pos[i]+=(float)(velocity[i]*tick);
                float overlap=Math.Max(0,1-Math.Abs(y-((i-top+.5f)*h+pos[i]))/h);
                pressure[i]+=(float)((overlap-pressure[i])*Math.Min(1,30*tick));
            }
        }
        Invalidate();
    }
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        for(int j=0;j<=pos.Length;j++){
            bool up=j==pos.Length;int i=up?from:j;if(i==from&&!up)continue;
            float y=up?list.GetItemRectangle(from).Top+delta:(i-top)*h+pos[i];
            if(y+h<0 || y>Height)continue;
            int shrink=up?0:(int)(pressure[i]*h*.24);
            var r=new Rectangle(4,(int)y+1+shrink/2,Width-10,h-shrink-2);
            using(var shape=BridgeGlass.Shape(r,Math.Min(12,r.Height/2)))
            using(var b=new SolidBrush(up?BridgeGlass.Wash:list.BackColor)){
                g.FillPath(b,shape);
                if(up)using(var mark=new SolidBrush(BridgeGlass.Accent))g.FillRectangle(mark,r.Left+2,r.Top+6,3,r.Height-12);
            }
            r.Inflate(-10,0);
            BridgeGlass.DrawLine(g,list.GetItemText(list.Items[i]),Font,r,up?BridgeGlass.Accent:BridgeGlass.Ink);
        }
    }
    protected override void Dispose(bool disposing){if(disposing)timer.Dispose();base.Dispose(disposing);}
}

public sealed class BridgeChecklist : CheckedListBox {
    public Action<int,int> MoveRow;
    protected override void WndProc(ref Message m){
        if(m.Msg==0x201 && MoveRow!=null && BridgeDrag.Start(this,MoveRow,m.LParam))return;
        base.WndProc(ref m);
    }
    readonly Timer timer=new Timer{Interval=16};
    readonly System.Diagnostics.Stopwatch elapsed=new System.Diagnostics.Stopwatch();
    int changing=-1;
    public BridgeChecklist(){
        timer.Tick+=delegate{if(elapsed.ElapsedMilliseconds>=450||!BridgeMotion.Active){timer.Stop();changing=-1;}Invalidate();};
    }
    protected override void OnItemCheck(ItemCheckEventArgs e){
        base.OnItemCheck(e);
        if(IsHandleCreated && Visible && BridgeMotion.Active){
            changing=e.Index;elapsed.Restart();timer.Start();
        }
    }
    protected override void OnDrawItem(DrawItemEventArgs e){
        if(e.Index<0||e.Index>=Items.Count||SystemInformation.HighContrast){base.OnDrawItem(e);return;}
        var g=e.Graphics;var r=e.Bounds;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        using(var bg=new SolidBrush(BackColor))g.FillRectangle(bg,r);
        if((e.State&DrawItemState.Selected)!=0){
            using(var band=BridgeGlass.Shape(r,7))
            using(var b=new SolidBrush(Color.FromArgb(25,BridgeGlass.Accent)))g.FillPath(b,band);
        }
        double t=e.Index==changing?elapsed.Elapsed.TotalMilliseconds:450;
        float phase=BridgeMotion.Ease(t/450,0,0,.58,1)*3;
        int dx=(int)Math.Round(phase<1?5*phase:phase<2?5-(phase-1)*7:-2+(phase-2)*2);
        int h=Math.Min(17,r.Height-4),x=r.X+6+dx,y=r.Y+(r.Height-h)/2;
        bool on=GetItemChecked(e.Index);
        float progress=BridgeMotion.Spring(t,350);
        float scale=on?progress:1-progress;
        using(var check=BridgeGlass.Shape(new Rectangle(x,y,h,h),4))
        using(var edge=new Pen(BridgeGlass.Accent))
        using(var fill=new SolidBrush(BridgeGlass.Accent)){
            if(on)g.FillPath(fill,check);else g.DrawPath(edge,check);
        }
        if(scale>0){
            var state=g.Save();g.TranslateTransform(x+h/2f,y+h/2f);g.ScaleTransform(scale,scale);
            using(var p=new Pen(on?Color.White:BridgeGlass.Accent,1.7f))g.DrawLines(p,new[]{new Point(-4,0),new Point(-1,3),new Point(5,-3)});
            g.Restore(state);
        }
        r.X=x+h+8;r.Width=Width-r.X-12;
        BridgeGlass.DrawLine(g,GetItemText(Items[e.Index]),Font,r,ForeColor);
        if(Focused && (e.State&DrawItemState.Focus)!=0)e.DrawFocusRectangle();
    }
    protected override void Dispose(bool disposing){if(disposing)timer.Dispose();base.Dispose(disposing);}
}

public sealed class BridgeChip : CheckBox {
    readonly Timer clock=new Timer{Interval=16};
    readonly System.Diagnostics.Stopwatch elapsed=new System.Diagnostics.Stopwatch();
    float amount,start,scale=1;
    public BridgeChip(){
        DoubleBuffered=true;Cursor=Cursors.Hand;
        clock.Tick+=delegate{
            double ms=elapsed.Elapsed.TotalMilliseconds;
            float goal=Checked?1:0;
            amount=start+(goal-start)*BridgeMotion.Spring(ms,350);
            scale=1-.1f*(float)Math.Max(0,1-Math.Abs(ms-150)/150);
            if(ms>=350 || !BridgeMotion.Active){amount=goal;scale=1;clock.Stop();}
            Invalidate();
        };
    }
    protected override void OnCheckedChanged(EventArgs e){
        if(IsHandleCreated && Visible && BridgeMotion.Active){
            start=amount;elapsed.Restart();clock.Start();
        }else{amount=Checked?1:0;scale=1;clock.Stop();}
        base.OnCheckedChanged(e);
    }
    protected override void OnPaint(PaintEventArgs e){
        if(SystemInformation.HighContrast){base.OnPaint(e);return;}
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        if(Parent!=null && Parent.BackColor.A==255)g.Clear(Parent.BackColor);
        else base.OnPaintBackground(e);
        int width=(int)(Width*scale),height=(int)(Height*scale);
        var r=new Rectangle((Width-width)/2,(Height-height)/2,width-1,height-1);
        Color ink=Checked?BridgeGlass.Accent:BridgeGlass.Ink;
        using(var p=BridgeGlass.Shape(r,14))
        using(var b=new SolidBrush(Checked?BridgeGlass.Wash:BridgeGlass.Paper)){
            g.FillPath(b,p);
        }
        int pad=Math.Max(0,(int)(amount*18)),x=r.X+12,y=Height/2;
        if(pad>0){
            var s=g.Save();g.SetClip(new Rectangle(x,0,pad,Height));
            using(var p=new Pen(ink,2))g.DrawLines(p,new[]{new Point(x,y),new Point(x+4,y+4),new Point(x+11,y-4)});
            g.Restore(s);
        }
        r.X+=12+pad;r.Width-=22+pad;
        BridgeGlass.DrawLine(g,Text,Font,r,ink);
    }
    protected override void Dispose(bool disposing){if(disposing)clock.Dispose();base.Dispose(disposing);}
}

public sealed class BridgeToggle : CheckBox {
    readonly Timer timer=new Timer { Interval=16 };
    readonly System.Diagnostics.Stopwatch elapsed=new System.Diagnostics.Stopwatch();
    float left,right,startL,startR;
    public BridgeToggle() {
        SetStyle(ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        DoubleBuffered=true;Cursor=Cursors.Hand;
        timer.Tick+=delegate {
            double t=elapsed.Elapsed.TotalMilliseconds;
            float end=Checked?1f:0f;
            left=startL+(end-startL)*BridgeMotion.Ease(t/550,.5,1.4,.5,1);
            right=startR+(end-startR)*BridgeMotion.Ease(t/600,.6,0,.3,1);
            if(t>=600 || !BridgeMotion.Active){timer.Stop();left=right=end;}
            Invalidate();
        };
    }
    protected override void OnCheckedChanged(EventArgs e){
        if(IsHandleCreated && Visible && BridgeMotion.Active){
            startL=left;startR=right;elapsed.Restart();timer.Start();
        }else{timer.Stop();left=right=Checked?1:0;}
        base.OnCheckedChanged(e);
    }
    protected override void Dispose(bool disposing){if(disposing)timer.Dispose();base.Dispose(disposing);}
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        // CheckBox uses custom painting. Erase its entire buffer before every animation frame.
        base.OnPaintBackground(e);
        float z=Math.Min(g.DpiX/96f,Height/24f);
        int w=(int)(53*z),h=(int)(24*z),y=(Height-h)/2;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        using(var track=BridgeGlass.Shape(new Rectangle(0,y,w,h),h/2))
        {
            var state=g.Save();g.SetClip(track,CombineMode.Intersect);
            Color muted=BridgeGlass.Tone("muted","#57667A");
            using(var b=new SolidBrush(BridgeGlass.Tone("line","#D4DBE6")))g.FillPath(b,track);
            float x=h/2f+left*(w-h),cy=y+h/2f,r=60*z*right;
            if(r>0)using(var b=new SolidBrush(BridgeGlass.Wash))g.FillEllipse(b,x-r,cy-r,2*r,2*r);
            using(var b=new SolidBrush(Checked&&Enabled?BridgeGlass.Accent:muted)){
                g.FillEllipse(b,w-x-1.25f*z,cy-1.25f*z,2.5f*z,2.5f*z);
                r=9.5f*z;g.FillEllipse(b,x-r,cy-r,2*r,2*r);
            }
            r=3.25f*z;using(var b=new SolidBrush(BridgeGlass.Paper))g.FillEllipse(b,x-r,cy-r,2*r,2*r);
            g.Restore(state);
        }
        int inset=w+(int)(7*z);
        BridgeGlass.DrawLine(g,Text,Font,new Rectangle(inset,0,Width-inset,Height),Enabled?ForeColor:SystemColors.GrayText);
        if(Focused && ShowFocusCues)using(var focus=new SolidBrush(BridgeGlass.Accent))g.FillRectangle(focus,4,Height-2,Math.Max(1,Width-8),2);
    }
}

public sealed class BridgeSlider : TrackBar {
    readonly Timer clock=new Timer{Interval=16};
    readonly System.Diagnostics.Stopwatch elapsed=new System.Diagnostics.Stopwatch();
    double x,v;
    public double Tilt {get{return Math.Max(-28,Math.Min(28,-v*36));}}
    double Position {get{return (double)(Value-Minimum)/Math.Max(1,Maximum-Minimum);}}
    public BridgeSlider(){
        AutoSize=false;
        SetStyle(ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|ControlStyles.OptimizedDoubleBuffer,true);
        Cursor=Cursors.Hand;
        clock.Tick+=delegate{
            double dt=Math.Min(.05,elapsed.Elapsed.TotalSeconds);elapsed.Restart();
            v+=((Position-x)*120-v*14)*dt;x+=v*dt;
            if(!BridgeMotion.Active||!Visible||(Math.Abs(v)<.002&&Math.Abs(Position-x)<.0005)){
                v=0;x=Position;clock.Stop();
            }
            Invalidate();
        };
    }
    protected override void OnValueChanged(EventArgs e){
        if(IsHandleCreated && Visible && BridgeMotion.Active){
            if(!clock.Enabled){elapsed.Restart();clock.Start();}
        }else{x=Position;v=0;}
        Invalidate();base.OnValueChanged(e);
    }
    void FromPoint(int px){
        int pad=Math.Max(18,Height/3);
        Value=Minimum+(int)Math.Round((Maximum-Minimum)*Math.Max(0,Math.Min(1,(px-pad)/(double)Math.Max(1,Width-pad*2))));
    }
    protected override void WndProc(ref Message m){
        if(m.Msg==0x201){Focus();Capture=true;FromPoint((short)m.LParam.ToInt32());return;}
        if(m.Msg==0x200 && Capture){FromPoint((short)m.LParam.ToInt32());return;}
        if(m.Msg==0x202){Capture=false;return;}
        base.WndProc(ref m);
    }
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        float scale=Height/56f;g.ScaleTransform(scale,scale);
        int pad=(int)(Math.Max(18,Height/3)/scale),w=(int)(Width/scale)-2*pad;
        int dx=(int)Math.Round(Position*w);
        using(var rail=BridgeGlass.Shape(new Rectangle(pad,39,w,6),3)){
            using(var railBg=new SolidBrush(BridgeGlass.Wash))g.FillPath(railBg,rail);
            if(dx>0)using(var ink=new SolidBrush(BridgeGlass.Accent))g.FillRectangle(ink,pad,39,dx,6);
        }
        g.TranslateTransform(pad+dx,42);
        g.FillEllipse(Brushes.White,-10,-10,20,20);g.DrawEllipse(Focused?Pens.DimGray:Pens.Silver,-10,-10,20,20);
        g.RotateTransform((float)Tilt);
        using(var b=new SolidBrush(BridgeGlass.Accent))
        using(var bubble=BridgeGlass.Shape(new Rectangle(-17,-40,34,20),7)){
            g.FillPath(b,bubble);g.FillPolygon(b,new[]{new Point(-4,-21),new Point(4,-21),new Point(0,-16)});
        }
        g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        using(var f=new Font("Microsoft YaHei UI",11,FontStyle.Bold,GraphicsUnit.Pixel))
        using(var fmt=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center})
            g.DrawString(Value.ToString(),f,Brushes.White,new RectangleF(-17,-40,34,20),fmt);
    }
    protected override void Dispose(bool disposing){if(disposing)clock.Dispose();base.Dispose(disposing);}
}

// Short-lived overlays belong to their window. No timers run once hidden.
public sealed class BridgeFeedback : Control {
    readonly Timer timer=new Timer { Interval=16 };
    readonly System.Diagnostics.Stopwatch time=new System.Diagnostics.Stopwatch();
    readonly bool trash;
    double animationMs;
    BridgeFeedback(bool bin){
        trash=bin;DoubleBuffered=true;TabStop=false;
        BackColor=BridgeGlass.Accent;ForeColor=Color.White;
        timer.Tick+=delegate{
            if(trash){
                // A gallery refresh can block the UI thread. Never skip the entire animation.
                animationMs+=Math.Min(64,time.Elapsed.TotalMilliseconds);
                time.Restart();
                if(animationMs>=3000){Dispose();return;}
            }
            if(!Visible || (!trash&&!BridgeMotion.Active))timer.Stop();
            Invalidate();
        };
        VisibleChanged+=delegate{
            if(!Visible){timer.Stop();if(trash && !IsDisposed && !Disposing && Parent!=null)Dispose();}
            else if(trash || BridgeMotion.Active)timer.Start();
        };
    }
    public static BridgeFeedback Progress(Control parent,Control action){
        var c=new BridgeFeedback(false){Visible=false,AccessibleName="正在检测模型"};
        c.SetBounds(action.Left+action.Width+10,action.Top+4,94,28);
        parent.Controls.Add(c);BridgeGlass.Round(c,8,false);c.BringToFront();return c;
    }
    public void Begin(){animationMs=0;time.Restart();Visible=true;BringToFront();Refresh();}
    public static void Recycled(Control parent,string message){
        if(!parent.Visible)return;
        var prev=parent.Controls["CacheFeedback"];if(prev!=null)prev.Dispose();
        var c=new BridgeFeedback(true){Name="CacheFeedback",Text=message,Visible=false};
        int w=Math.Min(parent.ClientSize.Width,(int)Math.Round(176*parent.Font.Height/17.0)),h=w*136/176;
        c.SetBounds((parent.ClientSize.Width-w)/2,(parent.ClientSize.Height-h)/2,w,h);
        c.Anchor=AnchorStyles.None;
        EventHandler dismiss=delegate{if(!parent.Visible && !c.IsDisposed)c.Dispose();};
        parent.VisibleChanged+=dismiss;
        c.Disposed+=delegate{parent.VisibleChanged-=dismiss;};
        parent.Controls.Add(c);BridgeGlass.Round(c,22,false);c.Begin();
    }
    static float Sample(double t,params double[] keys){
        for(int i=2;i<keys.Length;i+=2)if(t<=keys[i]){
            float a=BridgeMotion.Ease((t-keys[i-2])/(keys[i]-keys[i-2]),.25,.1,.25,1);
            return (float)(keys[i-1]+a*(keys[i+1]-keys[i-1]));
        }
        return (float)keys[keys.Length-1];
    }
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        double ms=time.Elapsed.TotalMilliseconds;
        if(!trash){
            g.ScaleTransform(Width/94f,Height/28f);
            for(int i=0;i<8;i++){
                var state=g.Save();g.TranslateTransform(17+i*8,23);
                int end=22+(7-i)*7;
                double phase=Math.Max(0,ms-90*i)%3200/32;
                if(BridgeMotion.Active)g.RotateTransform(Sample(phase,10,0,24,end+5,28,end-3,32,end,62,end,78,0));
                g.FillRectangle(Brushes.WhiteSmoke,-3,-18,3,18);g.Restore(state);
            }
            return;
        }
        double t=BridgeMotion.Active?animationMs/30:100;
        g.ScaleTransform(Width/176f,Height/136f);
        g.TranslateTransform(88,12);
        if(t<54){
            var state=g.Save();
            g.TranslateTransform(Sample(t,12,-57,36,-1,42,0),Sample(t,12,29,36,21,42,23,54,55));
            g.RotateTransform(Sample(t,12,0,36,12,42,8,54,0));
            float scale=Sample(t,42,1,54,.35);g.ScaleTransform(scale,scale);
            using(var tile=BridgeGlass.Shape(new Rectangle(-14,-17,28,34),5)){
                g.FillPath(Brushes.DimGray,tile);
                g.DrawRectangle(Pens.White,-5,-7,10,14);g.DrawLine(Pens.White,-2,-2,3,-2);g.DrawLine(Pens.White,-2,2,3,2);
            }
            g.Restore(state);
        }
        var bin=g.Save();g.TranslateTransform(0,84);
        g.RotateTransform(Sample(t,56,0,61,-5,67,4,73,-2,79,0));
        using(var body=BridgeGlass.Shape(new Rectangle(-17,-39,34,39),6))
        using(var fill=new LinearGradientBrush(new Rectangle(-17,-39,34,39),Color.Gainsboro,Color.Silver,90f)){
            g.FillPath(fill,body);for(int i=-1;i<=1;i++)g.FillRectangle(Brushes.Gray,i*9-1,-32,2,24);
        }
        g.TranslateTransform(-21,-42);g.RotateTransform(Sample(t,24,0,34,-42,47,-42,55,5,60,0));
        using(var lid=BridgeGlass.Shape(new Rectangle(0,-6,42,6),3))g.FillPath(Brushes.WhiteSmoke,lid);
        g.DrawRectangle(Pens.WhiteSmoke,15,-9,12,4);g.Restore(bin);
        g.ResetTransform();
        BridgeGlass.DrawLine(g,Text,Font,new Rectangle(4,Height*101/136,Width-8,Height*31/136),
            Color.White,true);
    }
    protected override void Dispose(bool disposing){if(disposing)timer.Dispose();base.Dispose(disposing);}
}

public static class BridgeGlass {
    public static bool Native;
    public static bool Frost=true;
    public static bool UseFrost { get { return Frost && !SystemInformation.HighContrast; } }
    public static Color Accent { get { return Tone("accent",Native?"#8C5418":"#105EB3"); } }
    public static Color Paper { get { return Tone("surface","#F6FAFF"); } }
    public static Color Wash { get { return Tone("selected","#D8E9FF"); } }
    public static Color Inset { get { return Tone("inset","#E9F1FC"); } }
    public static Color Ink { get { return Tone("ink","#172238"); } }

    public static void Menu(ContextMenuStrip menu){
        menu.ShowImageMargin=menu.ShowCheckMargin=false;
        menu.Padding=new Padding(6);
        menu.Renderer=new FrostMenu { RoundedEdges=false };
        menu.SizeChanged+=delegate{
            if(menu.ClientSize.Width>0 && menu.ClientSize.Height>0)
                using(var path=Shape(menu.ClientRectangle,15))menu.Region=new Region(path);
        };
        menu.Opening+=delegate {
            menu.BackColor=SystemInformation.HighContrast?SystemColors.Menu:Paper;
            menu.ForeColor=SystemInformation.HighContrast?SystemColors.MenuText:Ink;
            foreach(ToolStripItem item in menu.Items)item.Padding=new Padding(10,6,10,6);
        };
    }
    sealed class FrostMenu : ToolStripProfessionalRenderer {
        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e){
            var r=e.ToolStrip.ClientRectangle;
            if(r.Width<1 || r.Height<1)return;
            // Keep GDI text on an opaque surface. Native acrylic can composite
            // the glyphs as transparent pixels on a ToolStrip drop-down.
            e.Graphics.Clear(e.ToolStrip.BackColor);
            if(!UseFrost)return;
            FrostBackground(e.Graphics,r);
            using(var b=new LinearGradientBrush(r,Color.FromArgb(196,Paper),Color.FromArgb(147,Inset),55f))e.Graphics.FillRectangle(b,r);
        }
        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e){}
        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e){
            if(!e.Item.Enabled || !e.Item.Selected)return;
            var r=Rectangle.Intersect(e.Item.Bounds,e.ToolStrip.ClientRectangle);
            r.Offset(-e.Item.Bounds.X,-e.Item.Bounds.Y);
            r.Inflate(-3,-1);
            if(r.Width<1 || r.Height<1)return;
            e.Graphics.SmoothingMode=SmoothingMode.AntiAlias;
            using(var b=new SolidBrush(SystemInformation.HighContrast?SystemColors.Highlight:Wash))
            using(var path=Shape(r,9))e.Graphics.FillPath(b,path);
        }
        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e){
            var color=!e.Item.Enabled?Tone("muted","#637083"):e.Item.Selected?Accent:Ink;
            if(SystemInformation.HighContrast)
                color=!e.Item.Enabled?SystemColors.GrayText:e.Item.Selected?SystemColors.HighlightText:SystemColors.MenuText;
            DrawLine(e.Graphics,e.Text,e.TextFont,e.TextRectangle,color);
        }
    }
    static string shaderFolder;
    static Bitmap backdrop;
    static bool warm;
    static void FrostBackground(Graphics g, Rectangle bounds){
        if(backdrop==null || warm!=Native){
            if(backdrop!=null)backdrop.Dispose();
            backdrop=new Bitmap(640,420);
            warm=Native;
            using(var b=Graphics.FromImage(backdrop)){
                b.Clear(Tone("frost","#F3F8FF"));
                Glow(b,new Rectangle(188,-228,790,530),Color.FromArgb(220,Tone("bloom","#ABCFFF")));
                Glow(b,new Rectangle(-330,16,740,562),Color.FromArgb(202,Tone("cool","#A9EAE4")));
                Glow(b,new Rectangle(218,146,674,572),Color.FromArgb(215,Tone("haze","#D6CEFF")));
                // Local ShaderGradient render. WinForms never needs a browser or a WebGL context.
                if(shaderFolder!=null){
                    var file=System.IO.Path.Combine(shaderFolder,Native?"shader-native.png":"shader-atlas.png");
                    try{
                        if(System.IO.File.Exists(file)){
                            using(var shader=new Bitmap(file))b.DrawImageUnscaled(shader,0,0);
                            using(var frost=new SolidBrush(Color.FromArgb(168,Tone("frost","#F3F8FF"))))
                                b.FillRectangle(frost,0,0,640,420);
                        }
                    }catch(System.IO.IOException){}catch(ArgumentException){}catch(OutOfMemoryException){}
                }
            }
        }
        g.DrawImage(backdrop,bounds);
    }
    static readonly System.Collections.Generic.Dictionary<string,Color> tokens=new System.Collections.Generic.Dictionary<string,Color>();
    public static void LoadDesign(string path) {
        shaderFolder=path;
        string palette=System.IO.Path.Combine(path,"tokens.css");
        if(System.IO.File.Exists(palette)){
            foreach(System.Text.RegularExpressions.Match m in System.Text.RegularExpressions.Regex.Matches(
                System.IO.File.ReadAllText(palette),@"--([\w-]+): (#[a-fA-F0-9]{6});"))
                if(!tokens.ContainsKey(m.Groups[1].Value))tokens[m.Groups[1].Value]=ColorTranslator.FromHtml(m.Groups[2].Value);
        }
    }
    public static Color Tone(string name,string fallback){
        Color c;return tokens.TryGetValue((Native?"native-":"atlas-")+name,out c)?c:ColorTranslator.FromHtml(fallback);
    }
    static readonly System.Reflection.PropertyInfo DoubleBufferedProp =
        typeof(Control).GetProperty("DoubleBuffered", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic);

    public static void EnableDoubleBuffer(Control c) {
        if (c == null || DoubleBufferedProp == null || c is ListBox || c is TextBoxBase || c is ComboBox) return;
        try { DoubleBufferedProp.SetValue(c, true, null); } catch {}
    }

    internal static GraphicsPath Shape(Rectangle rect, int radius) {
        var path = new GraphicsPath();
        int d = Math.Min(2 * radius, Math.Min(rect.Width, rect.Height));
        if (d < 2) { path.AddRectangle(rect); return path; }
        path.AddArc(rect.Left, rect.Top, d, d, 180, 90);
        path.AddArc(rect.Right - d, rect.Top, d, d, 270, 90);
        path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
        path.AddArc(rect.Left, rect.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    public static void Round(Control c, int radius, bool line) {
        EnableDoubleBuffer(c);
        EventHandler resize = delegate {
            if (c.Width < 2 || c.Height < 2) return;
            using (var shape = Shape(new Rectangle(0, 0, c.Width, c.Height), radius))
                c.Region = new Region(shape);
            c.Invalidate();
        };
        c.SizeChanged += resize;
        resize(c, EventArgs.Empty);
        if (line && c is Button) c.Paint += delegate(object sender, PaintEventArgs e) {
            if (!c.Focused || c.Height < 14) return;
            using(var b=new SolidBrush(Accent))
            using(var bar=Shape(new Rectangle(3,7,3,c.Height-14),2))e.Graphics.FillPath(b,bar);
        };
    }

    static void Glow(Graphics g, Rectangle rect, Color color) {
        if (rect.Width < 4 || rect.Height < 4) return;
        using (var path = new GraphicsPath()) {
            path.AddEllipse(rect);
            using (var brush = new PathGradientBrush(path)) {
                brush.CenterColor = color;
                brush.SurroundColors = new Color[] { Color.FromArgb(0, color) };
                g.FillEllipse(brush, rect);
            }
        }
    }

    public static void Surface(Control c, bool card) {
        EnableDoubleBuffer(c);
        c.Paint += delegate(object sender, PaintEventArgs e) {
            int w = c.Width, h = c.Height;
            if (w < 2 || h < 2) return;
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            if(!card){
                if(BridgeAppearance.Paint(g,c.ClientRectangle))return;
                if(UseFrost){FrostBackground(g,c.ClientRectangle);return;}
            }
            using(var b=new SolidBrush(card?Paper:Tone("canvas","#EAF3FF")))g.FillRectangle(b,c.ClientRectangle);
            if(!card && Native){
                Glow(g,new Rectangle(-w/2,-h/2,2*w,h),Color.FromArgb(230,Tone("mist","#DCE5EB")));
                Glow(g,new Rectangle(w/2,-h/2,w,h),Color.FromArgb(178,Tone("glow","#F2C97A")));
            }
        };
        c.SizeChanged += delegate { c.Invalidate(); };
        if (card) {c.BackColor=Paper;Round(c, 16, true);}
    }

    // Small vector marks keep the card headings distinct even without colour.
    public static void MetricIcon(Control host, int kind) {
        host.Paint += delegate(object sender, PaintEventArgs e) {
            var g = e.Graphics;
            var state = g.Save();
            try {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.TranslateTransform(15, 11);
                Color ink = kind == 0 ? Color.FromArgb(12,117,103) :
                    kind == 1 ? Color.FromArgb(7,95,197) : Color.FromArgb(109,72,198);
                using(var path = Shape(new Rectangle(0,0,25,25),8))
                using(var bg = new SolidBrush(Color.FromArgb(24,ink))) g.FillPath(bg,path);
                using(var pen = new Pen(ink,1.65f)) {
                    pen.StartCap = pen.EndCap = LineCap.Round;
                    pen.LineJoin = LineJoin.Round;
                    if(kind==0) {
                        g.DrawLines(pen,new Point[]{new Point(5,13),new Point(9,13),new Point(11,6),
                            new Point(14,19),new Point(16,12),new Point(20,12)});
                    } else if(kind==1) {
                        g.DrawArc(pen,6,6,13,13,-70,300);
                        g.DrawLine(pen,13,12,17,8);
                    } else {
                        using(var star=new GraphicsPath()) {
                            star.AddBezier(12.5f,5,13.5f,10,15,11.5f,20,12.5f);
                            star.AddBezier(20,12.5f,15,13.5f,13.5f,15,12.5f,20);
                            star.AddBezier(12.5f,20,11.5f,15,10,13.5f,5,12.5f);
                            star.AddBezier(5,12.5f,10,11.5f,11.5f,10,12.5f,5);
                            g.DrawPath(pen,star);
                        }
                    }
                }
            } finally {g.Restore(state);}
        };
    }

    public static void Indicator(Label label) {
        label.Paint += delegate(object sender, PaintEventArgs e) {
            var g = e.Graphics;
            var size = TextRenderer.MeasureText(label.Text, label.Font);
            int x=label.Width-size.Width-14, y=(label.Height-8)/2;
            if(x<4)return;
            g.SmoothingMode=SmoothingMode.AntiAlias;
            using(var halo=new SolidBrush(Color.FromArgb(28,18,150,95)))g.FillEllipse(halo,x-3,y-3,14,14);
            using(var dot=new SolidBrush(Color.FromArgb(18,130,88)))g.FillEllipse(dot,x,y,8,8);
        };
    }

    public static void EmptyGallery(Label label) {
        label.Paint += delegate(object sender, PaintEventArgs e) {
            var g=e.Graphics;
            int w=label.Width,h=label.Height;
            bool icon=w>=120 && h>=112;
            int baseline=(h-label.Font.Height-4)/2 + (icon?24:0);
            if(icon) {
                g.SmoothingMode=SmoothingMode.AntiAlias;
                int x=w/2-22,y=baseline-54;
                using(var tile=Shape(new Rectangle(x,y,44,44),13))
                using(var bg=new SolidBrush(Color.FromArgb(233,242,254)))g.FillPath(bg,tile);
                using(var p=new Pen(Color.FromArgb(54,103,173),1.6f))
                using(var image=Shape(new Rectangle(x+10,y+12,24,20),4)){
                    g.DrawPath(p,image);
                    g.DrawEllipse(p,x+15,y+16,4,4);
                    g.DrawLines(p,new Point[]{new Point(x+11,y+28),new Point(x+17,y+23),new Point(x+21,y+26),new Point(x+27,y+20),new Point(x+34,y+26)});
                }
            }
            BridgeGlass.DrawLine(g,"生成后在此预览",label.Font,new Rectangle(0,baseline,w,label.Font.Height+4),label.ForeColor,true);
        };
    }

    static void DrawService(object sender, DrawItemEventArgs e) {
        var list = (ListBox)sender;
        if (e.Index < 0 || e.Index >= list.Items.Count) return;
        bool selected = (e.State & DrawItemState.Selected) != 0;
        var r = e.Bounds;
        using (var bg = new SolidBrush(list.BackColor)) e.Graphics.FillRectangle(bg, r);
        r.Inflate(-3, -2);
        if (selected) {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            e.Graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
            using (var path = Shape(r, 10))
            using (var b = new SolidBrush(Wash))
                e.Graphics.FillPath(b, path);
            using (var accent = Shape(new Rectangle(r.Left + 2, r.Top + 8, 3, Math.Max(10, r.Height - 16)), 2))
            using (var ab = new SolidBrush(Accent))
                e.Graphics.FillPath(ab, accent);
        }
        r.Inflate(-11, 0);
        BridgeGlass.DrawLine(e.Graphics, list.GetItemText(list.Items[e.Index]), list.Font, r,
            selected ? Accent : Tone("ink","#172238"));
    }

    public static void DrawLine(Graphics g,string text,Font font,Rectangle bounds,Color color,bool center=false){
        g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        using(var brush=new SolidBrush(color))
        using(var format=new StringFormat(StringFormatFlags.NoWrap)){
            if(center)format.Alignment=StringAlignment.Center;
            format.LineAlignment=StringAlignment.Center;
            format.Trimming=StringTrimming.EllipsisCharacter;
            g.DrawString(text,font,brush,bounds,format);
        }
    }
    // Layout constants are in 96-DPI units. Point fonts already use device DPI.
    public static readonly float Density = ScreenDensity();
    static float ScreenDensity(){
        using(var g=Graphics.FromHwnd(IntPtr.Zero))return g.DpiX/96f;
    }
    public static void Style(Control container) {
        if(container is Form){
            BridgeAppearance.RoundWindow((Form)container);
            if(container.BackColor.ToArgb()==SystemColors.Control.ToArgb())container.BackColor=Tone("canvas","#EAF3FF");
            container.ForeColor=Ink;
        }
        EnableDoubleBuffer(container);
        var children = new Control[container.Controls.Count];
        container.Controls.CopyTo(children, 0);
        foreach (Control c in children) {
            if (c is BridgeRefreshButton || c is BridgeMeterArrow || c is BridgeMeterCard || c is BridgeMeterCounter) continue;
            if (c is BridgeLogView) { c.BackColor=Paper;continue; }
            if (c is BridgeSearch) continue;
            if(c is NumericUpDown || c is ListView){
                c.BackColor=Paper;c.ForeColor=Ink;
                if(c is NumericUpDown)((NumericUpDown)c).BorderStyle=BorderStyle.None;
                else ((ListView)c).BorderStyle=BorderStyle.None;
                continue;
            }
            var button = c as Button;
            if (button != null) {
                if(button.TextImageRelation==TextImageRelation.ImageBeforeText && button.FlatAppearance.BorderSize==0){
                    Round(c,12,false);continue;
                }
                bool primary=button.BackColor.ToArgb()==Accent.ToArgb();
                button.FlatStyle=FlatStyle.Flat;
                button.FlatAppearance.BorderSize = 0;
                if(!primary){
                    if(button.BackColor.ToArgb()==SystemColors.Control.ToArgb() || button.BackColor==Color.White)button.BackColor=Paper;
                    button.FlatAppearance.MouseOverBackColor=Tone("hover","#E4EFFF");
                    button.FlatAppearance.MouseDownBackColor=Wash;
                    Color rest=button.BackColor,ink=button.ForeColor;
                    bool paper=false,themedInk=false;
                    button.GotFocus+=delegate{
                        rest=button.BackColor;ink=button.ForeColor;
                        paper=rest.ToArgb()==Paper.ToArgb();
                        themedInk=ink.ToArgb()==Ink.ToArgb()||ink==SystemColors.ControlText;
                        button.BackColor=Wash;
                        if(themedInk)button.ForeColor=Accent;
                    };
                    button.LostFocus+=delegate{
                        if(button.BackColor.ToArgb()==Wash.ToArgb())button.BackColor=paper?Paper:rest;
                        if(button.ForeColor.ToArgb()==Accent.ToArgb())button.ForeColor=themedInk?Ink:ink;
                    };
                }
                Round(c, 12, !primary);
            } else if (c is Label || c is CheckBox || c is TableLayoutPanel) {
                EnableDoubleBuffer(c);
                c.BackColor = Color.Transparent;
            } else if (c is PictureBox) {
                Round(c, 14, true);
            } else if (c is ListBox) {
                EnableDoubleBuffer(c);
                if(c.BackColor.ToArgb()!=Tone("well","#EFF5FD").ToArgb())c.BackColor=Paper;
                if (!(c is CheckedListBox)) {
                    var list = (ListBox)c;
                    list.HorizontalScrollbar = false;
                    list.DrawMode = DrawMode.OwnerDrawFixed;
                    list.ItemHeight = (int)Math.Round(40*Density);
                    list.DrawItem += DrawService;
                }
                Round(c, 12, false);
            } else if (c is ComboBox || c is TextBox) {
                var box = c as TextBox;
                if (box == null) ((ComboBox)c).FlatStyle = FlatStyle.Flat;
                var frame = new Panel();
                // A native ComboBox can acquire its final font and item height only after reparenting.
                int fieldHeight=box==null ? Math.Max(c.Height,((ComboBox)c).PreferredHeight) : c.Height;
                if(box==null || !box.Multiline)fieldHeight=(int)Math.Round(fieldHeight/Density);
                frame.SetBounds(c.Left, c.Top - 4, c.Width, fieldHeight + 8);
                c.ForeColor=Ink;
                c.BackColor=frame.BackColor=Paper;
                frame.TabIndex = c.TabIndex;
                frame.Anchor = c.Anchor;
                container.Controls.Add(frame);
                if (box != null) box.BorderStyle = BorderStyle.None;
                frame.Controls.Add(c);
                int inset = box == null ? 6 : 9;
                c.SetBounds(inset, (frame.Height - c.Height) / 2, frame.Width - 2 * inset, c.Height);
                c.Anchor = AnchorStyles.Left | AnchorStyles.Top | AnchorStyles.Right;
                if(box==null || !box.Multiline){
                    EventHandler center=delegate {
                        if(frame.IsDisposed || c.IsDisposed)return;
                        if(frame.Height<c.Height+6 && Density==1f)frame.Height=c.Height+6;
                        c.Top=(frame.ClientSize.Height-c.Height)/2;
                    };
                    c.HandleCreated+=center;
                    c.LocationChanged+=center;
                    c.SizeChanged+=center;
                    frame.SizeChanged+=center;
                    center(c,EventArgs.Empty);
                }
                c.GotFocus += delegate { frame.Invalidate(); };
                c.LostFocus += delegate { frame.Invalidate(); };
                if(box!=null && box.UseSystemPasswordChar){
                    box.Width-=35;
                    new BridgeEye(box,frame);
                }
                Round(frame, 10, true);
            }
            if (c.HasChildren && !(c is ComboBox)) Style(c);
        }
        if(container is Form && Density!=1f){
            ((Form)container).AutoScaleMode=AutoScaleMode.None;
            container.Scale(new SizeF(Density,Density));
        }
    }
}

public static class BridgeAppearance {
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window,int attribute,ref int value,int size);
    public static void RoundWindow(Form form){
        if(form==null)return;
        EventHandler apply=delegate{
            if(form.WindowState==FormWindowState.Minimized)return;
            int round=2;
            try{if(DwmSetWindowAttribute(form.Handle,33,ref round,4)==0)return;}catch(DllNotFoundException){}
            if(form.WindowState==FormWindowState.Maximized){form.Region=null;return;}
            int r=12,w=form.Width,h=form.Height;if(w<2*r||h<2*r)return;
            using(var path=new GraphicsPath()){
                path.AddArc(0,0,r*2,r*2,180,90);path.AddArc(w-2*r,0,2*r,2*r,270,90);
                path.AddArc(w-2*r,h-2*r,2*r,2*r,0,90);path.AddArc(0,h-2*r,2*r,2*r,90,90);
                path.CloseFigure();form.Region=new Region(path);
            }
        };
        form.HandleCreated+=apply;form.SizeChanged+=delegate{if(form.IsHandleCreated)apply(null,null);};
        if(form.IsHandleCreated)apply(null,null);
    }
    static readonly string FileName=System.IO.Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA"),@"PS-GPT-Bridge\appearance.txt");
    static Bitmap photo,blurred;
    // Blur a small copy once per image. Painting and window resizing only scale the cached bitmap.
    static Bitmap Blur(Bitmap src) {
        float scale=Math.Min(1f,180f/Math.Max(src.Width,src.Height));
        int w=Math.Max(1,(int)(src.Width*scale)),h=Math.Max(1,(int)(src.Height*scale));
        Bitmap result=new Bitmap(src,w,h);
        var pixels=new int[w*h];var temp=new int[w*h];
        var data=result.LockBits(new Rectangle(0,0,w,h),System.Drawing.Imaging.ImageLockMode.ReadWrite,
            System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        try{
            Marshal.Copy(data.Scan0,pixels,0,pixels.Length);
            for(int k=0;k<6;k++){
                int size=k%2==0?w:h,step=k%2==0?1:w;
                for(int y=0;y<h;y++)for(int x=0;x<w;x++){
                    int pos=k%2==0?x:y,index=y*w+x,r=0,g=0,b=0,a=0;
                    for(int d=-5;d<=5;d++){
                        int p=pixels[index+(Math.Min(size-1,Math.Max(0,pos+d))-pos)*step];
                        a+=(p>>24)&255;r+=(p>>16)&255;g+=(p>>8)&255;b+=p&255;
                    }
                    temp[index]=(a/11<<24)|(r/11<<16)|(g/11<<8)|b/11;
                }
                var swap=pixels;pixels=temp;temp=swap;
            }
            Marshal.Copy(pixels,0,data.Scan0,pixels.Length);
        } finally {result.UnlockBits(data);}
        return result;
    }
    static Color color=Color.FromArgb(228,239,255);
    static int effect=0,strength=38;
    static string source="";
    static BridgeAppearance(){
        try{
            var lines=System.IO.File.ReadAllLines(FileName);
            color=Color.FromArgb(int.Parse(lines[0]));
            effect=Math.Max(0,Math.Min(3,int.Parse(lines[1])));
            strength=Math.Max(0,Math.Min(80,int.Parse(lines[2])));
            source=lines[3];Reload();
        }catch{source="";effect=0;}
    }
    static void Reload(){
        Bitmap next=null;
        if(source.Length>0){
            if(source.StartsWith(@"\\")||!System.IO.Path.IsPathRooted(source))throw new ArgumentException("请选择本机图片。");
            using(var original=Image.FromFile(source)){
                float scale=Math.Min(1f,(effect==3?62f:1920f)/Math.Max(original.Width,original.Height));
                next=new Bitmap(original,Math.Max(1,(int)(original.Width*scale)),Math.Max(1,(int)(original.Height*scale)));
            }
        }
        if(blurred!=null){blurred.Dispose();blurred=null;}
        if(photo!=null)photo.Dispose();photo=next;
    }
    public static bool Paint(Graphics g,Rectangle r){
        if(effect==0)return false;
        g.Clear(color);
        if(photo!=null){
            if(BridgeGlass.UseFrost && blurred==null)blurred=Blur(photo);
            var image=BridgeGlass.UseFrost?blurred:photo;
            float scale=Math.Max((float)r.Width/image.Width,(float)r.Height/image.Height);
            float w=image.Width*scale,h=image.Height*scale;
            g.InterpolationMode=InterpolationMode.HighQualityBicubic;
            g.DrawImage(image,(r.Width-w)/2,(r.Height-h)/2,w,h);
        }
        using(var veil=new SolidBrush(Color.FromArgb(255-strength*(BridgeGlass.UseFrost?160:255)/100,BridgeGlass.UseFrost?BridgeGlass.Tone("frost","#F3F8FF"):BridgeGlass.Paper)))g.FillRectangle(veil,r);
        if(effect==2)using(var b=new LinearGradientBrush(r,Color.FromArgb(108,255,255,255),Color.FromArgb(64,136,184,255),45f))g.FillRectangle(b,r);
        return true;
    }
    public static void Edit(Form owner){
        var saved=source;var oldColor=color;var oldMode=effect;var oldStrength=strength;
        using(var win=new Form{Text="背景与效果",Font=owner.Font,Icon=owner.Icon,ClientSize=new Size(430,370),StartPosition=FormStartPosition.CenterParent,
            MinimizeBox=false,MaximizeBox=false,FormBorderStyle=FormBorderStyle.FixedDialog,AutoScaleMode=AutoScaleMode.None}){
            var preview=new Panel();preview.SetBounds(22,20,386,125);BridgeGlass.Surface(preview,false);BridgeGlass.Round(preview,14,true);
            var pick=new BridgeButton{Text="本地图片"};pick.SetBounds(22,158,117,38);
            var tint=new BridgeButton{Text="选择底色"};tint.SetBounds(149,158,117,38);
            var clear=new BridgeButton{Text="移除背景图"};clear.SetBounds(276,158,132,38);
            var effects=new BridgeCombo{DropDownStyle=ComboBoxStyle.DropDownList};
            effects.Items.AddRange(new object[]{"默认柔光","原色","柔光渐变","磨砂模糊"});effects.SelectedIndex=effect;effects.SetBounds(22,215,145,38);
            var label=new Label();label.SetBounds(181,209,220,26);
            var mix=new BridgeSlider{Maximum=80,Value=strength,TickStyle=TickStyle.None};mix.SetBounds(172,237,233,56);
            var save=new BridgeButton{Text="保存",DialogResult=DialogResult.OK};save.SetBounds(293,300,115,43);
            var cancel=new BridgeButton{Text="取消",DialogResult=DialogResult.Cancel};cancel.SetBounds(173,300,110,43);
            var reset=new BridgeButton{Text="恢复默认"};reset.SetBounds(22,300,115,43);
            win.Controls.AddRange(new Control[]{preview,pick,tint,clear,effects,label,mix,save,cancel,reset});
            Action refresh=()=>{
                effect=effects.SelectedIndex;strength=mix.Value;label.Text="背景浓度   "+strength+"%";
                clear.Enabled=source.Length>0;preview.Invalidate();foreach(Form f in Application.OpenForms)f.Invalidate(true);
            };
            Action load=()=>{try{Reload();}catch{source="";Reload();MessageBox.Show(win,"图片无法读取，请重新选择本机图片。");}refresh();};
            pick.Click+=delegate{using(var p=new OpenFileDialog{Filter="图片|*.png;*.jpg;*.jpeg;*.bmp"}){
                if(p.ShowDialog(win)==DialogResult.OK){source=p.FileName;if(effect==0)effects.SelectedIndex=1;else load();}
            }};
            tint.Click+=delegate{using(var p=new ColorDialog{Color=color,FullOpen=true}){
                if(p.ShowDialog(win)==DialogResult.OK){color=p.Color;source="";if(effect==0)effects.SelectedIndex=1;else load();}
            }};
            clear.Click+=delegate{source="";load();};
            effects.SelectedIndexChanged+=delegate{effect=effects.SelectedIndex;load();};
            mix.ValueChanged+=delegate{if(effect==0)effects.SelectedIndex=1;refresh();};
            reset.Click+=delegate{source="";color=Color.FromArgb(228,239,255);mix.Value=38;effects.SelectedIndex=0;load();};
            refresh();BridgeGlass.Surface(win,false);BridgeGlass.Style(win);win.CancelButton=cancel;
            if(win.ShowDialog(owner)==DialogResult.OK){
                try{
                    System.IO.Directory.CreateDirectory(System.IO.Path.GetDirectoryName(FileName));
                    System.IO.File.WriteAllLines(FileName,new[]{color.ToArgb().ToString(),effect.ToString(),strength.ToString(),source});
                    return;
                }catch(Exception e){MessageBox.Show(owner,e.Message);}
            }
            source=saved;color=oldColor;strength=oldStrength;effect=oldMode;
            try{Reload();}catch{source="";Reload();}
            foreach(Form f in Application.OpenForms)f.Invalidate(true);
        }
    }
}
