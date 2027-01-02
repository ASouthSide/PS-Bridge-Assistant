using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Collections.Generic;

public sealed class BridgeLabel : Label {
    string iconName;
    public string IconName {
        get { return iconName; }
        set { if(iconName==value)return; iconName=value; Invalidate(); }
    }
    public BridgeLabel() {
        UseCompatibleTextRendering=true;
        UseMnemonic=false;
        SetStyle(ControlStyles.OptimizedDoubleBuffer|ControlStyles.AllPaintingInWmPaint|ControlStyles.ResizeRedraw,true);
    }
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        g.PixelOffsetMode=PixelOffsetMode.HighQuality;
        g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAlias;
        if(!String.IsNullOrEmpty(iconName)){
            float s=Math.Min(Height-4,Math.Max(14f,15.5f*BridgeGlass.Density));
            if(String.IsNullOrEmpty(Text) || Text=="？"){
                var rect=new RectangleF((Width-s)/2f,(Height-s)/2f,s,s);
                BridgeIcons.Draw(g,iconName,rect,ForeColor);
                return;
            }
            var iconRect=new RectangleF(0,(Height-s)/2f,s,s);
            BridgeIcons.Draw(g,iconName,iconRect,iconName=="photo"||iconName=="terminal"||iconName=="folder"||iconName=="grid"?BridgeGlass.Accent:ForeColor);
            int pad=(int)Math.Ceiling(s+6*BridgeGlass.Density);
            BridgeGlass.DrawLine(g,Text,Font,new Rectangle(pad,0,Math.Max(1,Width-pad),Height),ForeColor,false);
            return;
        }
        base.OnPaint(e);
    }
    protected override void OnTextChanged(EventArgs e){
        base.OnTextChanged(e);
        Invalidate();
    }
}

// Apple SF Symbols inspired crisp anti-aliased vector icon renderer (16x16 coordinate space).
public static class BridgeIcons {
    public static void Draw(Graphics g, string name, RectangleF bounds, Color color){
        if(String.IsNullOrEmpty(name) || bounds.Width<4 || bounds.Height<4)return;
        var state=g.Save();
        try{
            g.SmoothingMode=SmoothingMode.AntiAlias;
            g.PixelOffsetMode=PixelOffsetMode.HighQuality;
            float size=Math.Min(bounds.Width,bounds.Height);
            g.TranslateTransform(bounds.X+(bounds.Width-size)/2f,bounds.Y+(bounds.Height-size)/2f);
            g.ScaleTransform(size/16f,size/16f);
            using(var pen=new Pen(color,1.45f)){
                pen.StartCap=pen.EndCap=LineCap.Round;
                pen.LineJoin=LineJoin.Round;
                using(var brush=new SolidBrush(color)){
                    switch(name){
                        case "home":
                            g.DrawLines(pen,new[]{new PointF(2.2f,7.6f),new PointF(8f,2.6f),new PointF(13.8f,7.6f)});
                            g.DrawLines(pen,new[]{new PointF(4f,6.8f),new PointF(4f,13.4f),new PointF(12f,13.4f),new PointF(12f,6.8f)});
                            g.DrawLines(pen,new[]{new PointF(6.8f,13.4f),new PointF(6.8f,9.6f),new PointF(9.2f,9.6f),new PointF(9.2f,13.4f)});
                            break;
                        case "photo":
                            using(var r=BridgeGlass.Shape(new Rectangle(2,3,12,10),2))g.DrawPath(pen,r);
                            g.FillEllipse(brush,4.5f,5.2f,2f,2f);
                            g.DrawLines(pen,new[]{new PointF(2.8f,11.6f),new PointF(6.2f,8.4f),new PointF(8.6f,10.4f),new PointF(11.1f,7.6f),new PointF(13.6f,10.6f)});
                            break;
                        case "folder":
                            g.DrawLines(pen,new[]{new PointF(2f,4.5f),new PointF(2f,12.8f),new PointF(14f,12.8f),new PointF(14f,5.4f),new PointF(8.1f,5.4f),new PointF(6.6f,3.6f),new PointF(2.6f,3.6f),new PointF(2f,4.5f)});
                            break;
                        case "folderFill":
                            using(var fp=new GraphicsPath()){
                                fp.AddLines(new[]{new PointF(1.8f,4.3f),new PointF(2.4f,3.4f),new PointF(6.5f,3.4f),new PointF(8f,5.1f),new PointF(13.8f,5.1f),new PointF(14.3f,5.8f),new PointF(14.3f,12.5f),new PointF(13.6f,13.2f),new PointF(2.4f,13.2f),new PointF(1.8f,12.5f)});
                                fp.CloseFigure();
                                using(var fill=new SolidBrush(Color.FromArgb(BridgeGlass.IsDark?175:145,color)))g.FillPath(fill,fp);
                                g.DrawPath(pen,fp);
                            }
                            break;
                        case "book":
                            g.DrawLines(pen,new[]{new PointF(8f,4.2f),new PointF(8f,13f)});
                            g.DrawBezier(pen,8f,4.2f,6.2f,3.1f,3.8f,3.1f,2.2f,4f);
                            g.DrawBezier(pen,8f,13f,6.2f,12f,3.8f,12f,2.2f,12.8f);
                            g.DrawLine(pen,2.2f,4f,2.2f,12.8f);
                            g.DrawBezier(pen,8f,4.2f,9.8f,3.1f,12.2f,3.1f,13.8f,4f);
                            g.DrawBezier(pen,8f,13f,9.8f,12f,12.2f,12f,13.8f,12.8f);
                            g.DrawLine(pen,13.8f,4f,13.8f,12.8f);
                            break;
                        case "chat":
                            using(var r=BridgeGlass.Shape(new Rectangle(2,2,12,9),3))g.DrawPath(pen,r);
                            g.DrawLines(pen,new[]{new PointF(5f,11f),new PointF(4.4f,13.6f),new PointF(7.6f,11f)});
                            g.FillEllipse(brush,5.2f,5.8f,1.4f,1.4f);g.FillEllipse(brush,7.4f,5.8f,1.4f,1.4f);g.FillEllipse(brush,9.6f,5.8f,1.4f,1.4f);
                            break;
                        case "link":
                            g.DrawArc(pen,2.2f,5.2f,5.6f,5.6f,90,180);
                            g.DrawLine(pen,5f,5.2f,7f,5.2f);g.DrawLine(pen,5f,10.8f,7f,10.8f);
                            g.DrawArc(pen,8.2f,5.2f,5.6f,5.6f,270,180);
                            g.DrawLine(pen,9f,5.2f,11f,5.2f);g.DrawLine(pen,9f,10.8f,11f,10.8f);
                            g.DrawLine(pen,6.2f,8f,9.8f,8f);
                            break;
                        case "sliders":
                            g.DrawLine(pen,2.4f,4.5f,13.6f,4.5f);g.DrawLine(pen,2.4f,8f,13.6f,8f);g.DrawLine(pen,2.4f,11.5f,13.6f,11.5f);
                            g.FillEllipse(brush,4.5f,3.1f,2.8f,2.8f);g.FillEllipse(brush,9.2f,6.6f,2.8f,2.8f);g.FillEllipse(brush,5.6f,10.1f,2.8f,2.8f);
                            break;
                        case "gear":
                            g.DrawEllipse(pen,5.8f,5.8f,4.4f,4.4f);
                            g.DrawEllipse(pen,3.3f,3.3f,9.4f,9.4f);
                            for(int k=0;k<8;k++){
                                double a=k*Math.PI/4.0;
                                g.DrawLine(pen,(float)(8+4.6*Math.Cos(a)),(float)(8+4.6*Math.Sin(a)),(float)(8+6.4*Math.Cos(a)),(float)(8+6.4*Math.Sin(a)));
                            }
                            break;
                        case "moon":
                            using(var mp=new GraphicsPath()){
                                mp.AddArc(2.8f,2.5f,10.4f,10.4f,42,252);
                                mp.AddArc(6.2f,1.6f,8.2f,8.2f,225,-145);
                                mp.CloseFigure();
                                g.DrawPath(pen,mp);
                            }
                            break;
                        case "sun":
                            g.DrawEllipse(pen,5.4f,5.4f,5.2f,5.2f);
                            for(int k=0;k<8;k++){
                                double a=k*Math.PI/4.0;
                                g.DrawLine(pen,(float)(8+4.2*Math.Cos(a)),(float)(8+4.2*Math.Sin(a)),(float)(8+6.1*Math.Cos(a)),(float)(8+6.1*Math.Sin(a)));
                            }
                            break;
                        case "play":
                            g.FillPolygon(brush,new[]{new PointF(4.4f,3.2f),new PointF(13.2f,8f),new PointF(4.4f,12.8f)});
                            break;
                        case "terminal":
                            using(var r=BridgeGlass.Shape(new Rectangle(2,3,12,10),2))g.DrawPath(pen,r);
                            g.DrawLines(pen,new[]{new PointF(4.5f,6.2f),new PointF(6.8f,8f),new PointF(4.5f,9.8f)});
                            g.DrawLine(pen,8.2f,10f,11.2f,10f);
                            break;
                        case "copy":
                            using(var r1=BridgeGlass.Shape(new Rectangle(5,5,8,9),2))g.DrawPath(pen,r1);
                            g.DrawLines(pen,new[]{new PointF(10.5f,4.5f),new PointF(10.5f,2.8f),new PointF(3.5f,2.8f),new PointF(3.5f,11f),new PointF(4.8f,11f)});
                            break;
                        case "compare":
                            using(var r=BridgeGlass.Shape(new Rectangle(2,3,12,10),2))g.DrawPath(pen,r);
                            g.DrawLine(pen,8f,1.8f,8f,14.2f);
                            g.DrawLine(pen,4.5f,8f,6.3f,8f);g.DrawLine(pen,9.7f,8f,11.5f,8f);
                            break;
                        case "prev":
                            g.DrawLines(pen,new[]{new PointF(10f,3.6f),new PointF(5.5f,8f),new PointF(10f,12.4f)});
                            break;
                        case "next":
                            g.DrawLines(pen,new[]{new PointF(6f,3.6f),new PointF(10.5f,8f),new PointF(6f,12.4f)});
                            break;
                        case "eye":
                            g.DrawBezier(pen,2f,8f,5f,3.4f,11f,3.4f,14f,8f);
                            g.DrawBezier(pen,2f,8f,5f,12.6f,11f,12.6f,14f,8f);
                            g.DrawEllipse(pen,6.3f,6.3f,3.4f,3.4f);
                            break;
                        case "trash":
                            g.DrawLine(pen,2.6f,4.5f,13.4f,4.5f);
                            g.DrawLines(pen,new[]{new PointF(5.8f,4.5f),new PointF(6.2f,2.6f),new PointF(9.8f,2.6f),new PointF(10.2f,4.5f)});
                            g.DrawLines(pen,new[]{new PointF(4f,4.5f),new PointF(4.7f,13.2f),new PointF(11.3f,13.2f),new PointF(12f,4.5f)});
                            g.DrawLine(pen,6.7f,7f,6.9f,11f);g.DrawLine(pen,9.3f,7f,9.1f,11f);
                            break;
                        case "refresh":
                            g.DrawArc(pen,3f,3f,10f,10f,-25,295);
                            g.DrawLines(pen,new[]{new PointF(11.5f,2.5f),new PointF(12.2f,5.6f),new PointF(9.1f,5.8f)});
                            break;
                        case "layers":
                            g.DrawPolygon(pen,new[]{new PointF(8f,2.5f),new PointF(13.6f,5.6f),new PointF(8f,8.7f),new PointF(2.4f,5.6f)});
                            g.DrawLines(pen,new[]{new PointF(2.4f,8.4f),new PointF(8f,11.5f),new PointF(13.6f,8.4f)});
                            g.DrawLines(pen,new[]{new PointF(2.4f,11.1f),new PointF(8f,14f),new PointF(13.6f,11.1f)});
                            break;
                        case "board":
                            using(var r=BridgeGlass.Shape(new Rectangle(2,2,12,12),2))g.DrawPath(pen,r);
                            g.DrawLine(pen,5f,5.5f,11f,5.5f);g.DrawLine(pen,5f,8.5f,11f,8.5f);g.DrawLine(pen,5f,11.5f,8.6f,11.5f);
                            break;
                        case "up":
                            g.DrawLine(pen,8f,12.8f,8f,3.6f);
                            g.DrawLines(pen,new[]{new PointF(4.4f,7.2f),new PointF(8f,3.4f),new PointF(11.6f,7.2f)});
                            break;
                        case "down":
                            g.DrawLine(pen,8f,3.2f,8f,12.4f);
                            g.DrawLines(pen,new[]{new PointF(4.4f,8.8f),new PointF(8f,12.6f),new PointF(11.6f,8.8f)});
                            break;
                        case "external":
                            g.DrawLines(pen,new[]{new PointF(9.4f,2.8f),new PointF(13.2f,2.8f),new PointF(13.2f,6.6f)});
                            g.DrawLine(pen,7.2f,8.8f,13f,3f);
                            g.DrawLines(pen,new[]{new PointF(11.8f,9.2f),new PointF(11.8f,13.2f),new PointF(2.8f,13.2f),new PointF(2.8f,4.2f),new PointF(6.8f,4.2f)});
                            break;
                        case "spark":
                            using(var sp=new GraphicsPath()){
                                sp.AddBezier(8f,2f,8.7f,6.2f,9.8f,7.3f,14f,8f);
                                sp.AddBezier(14f,8f,9.8f,8.7f,8.7f,9.8f,8f,14f);
                                sp.AddBezier(8f,14f,7.3f,9.8f,6.2f,8.7f,2f,8f);
                                sp.AddBezier(2f,8f,6.2f,7.3f,7.3f,6.2f,8f,2f);
                                g.DrawPath(pen,sp);
                            }
                            break;
                        case "check":
                            g.DrawLines(pen,new[]{new PointF(3f,8.4f),new PointF(6.4f,11.8f),new PointF(13.2f,4.4f)});
                            break;
                        case "plus":
                            g.DrawLine(pen,8f,3.2f,8f,12.8f);g.DrawLine(pen,3.2f,8f,12.8f,8f);
                            break;
                        case "gauge":
                            g.DrawArc(pen,2.6f,3.2f,10.8f,10.8f,140,260);
                            g.DrawLine(pen,8f,8.8f,11.2f,5.6f);
                            g.FillEllipse(brush,6.9f,7.7f,2.2f,2.2f);
                            break;
                        case "help":
                            g.DrawEllipse(pen,2.2f,2.2f,11.6f,11.6f);
                            g.DrawArc(pen,5.9f,4.7f,4.2f,3.6f,180,225);
                            g.DrawLine(pen,8f,8.5f,8f,9.4f);
                            g.FillEllipse(brush,7.2f,10.7f,1.6f,1.6f);
                            break;
                        case "grid":
                            using(var r1=BridgeGlass.Shape(new Rectangle(2,2,5,5),1))g.DrawPath(pen,r1);
                            using(var r2=BridgeGlass.Shape(new Rectangle(9,2,5,5),1))g.DrawPath(pen,r2);
                            using(var r3=BridgeGlass.Shape(new Rectangle(2,9,5,5),1))g.DrawPath(pen,r3);
                            using(var r4=BridgeGlass.Shape(new Rectangle(9,9,5,5),1))g.DrawPath(pen,r4);
                            break;
                        case "file":
                            g.DrawLines(pen,new[]{new PointF(4f,2.4f),new PointF(9.6f,2.4f),new PointF(12.6f,5.4f),new PointF(12.6f,13.6f),new PointF(4f,13.6f),new PointF(4f,2.4f)});
                            g.DrawLines(pen,new[]{new PointF(9.4f,2.4f),new PointF(9.4f,5.6f),new PointF(12.6f,5.6f)});
                            break;
                        case "close":
                            g.DrawLine(pen,4.2f,4.2f,11.8f,11.8f);g.DrawLine(pen,11.8f,4.2f,4.2f,11.8f);
                            break;
                    }
                }
            }
        } finally { g.Restore(state); }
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

// macOS-style smooth capsule progress bar for quota cards.
public sealed class BridgeProgressBar : Control {
    double pct;
    Color fillColor=Color.Empty;
    public double Percent {
        get { return pct; }
        set {
            double clamped=Math.Max(0,Math.Min(100,value));
            if(Math.Abs(pct-clamped)<0.01)return;
            pct=clamped; Invalidate();
        }
    }
    public Color FillColor {
        get { return fillColor; }
        set { if(fillColor==value)return; fillColor=value; Invalidate(); }
    }
    public BridgeProgressBar(){
        SetStyle(ControlStyles.SupportsTransparentBackColor|ControlStyles.UserPaint|
            ControlStyles.AllPaintingInWmPaint|ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        BackColor=Color.Transparent;
        TabStop=false;
    }
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        g.PixelOffsetMode=PixelOffsetMode.HighQuality;
        int w=Width,h=Height;
        if(w<4 || h<2)return;
        int r=Math.Max(2,h/2);
        var trackRect=new Rectangle(0,0,w-1,h-1);
        using(var track=BridgeGlass.Shape(trackRect,r))
        using(var bg=new SolidBrush(BridgeGlass.IsDark?Color.FromArgb(62,62,68):Color.FromArgb(229,229,234))){
            g.FillPath(bg,track);
            int fillW=(int)Math.Round(w*pct/100.0);
            if(fillW>=2){
                fillW=Math.Max(h,Math.Min(w,fillW));
                var c=fillColor.IsEmpty?BridgeGlass.Accent:fillColor;
                var fillRect=new Rectangle(0,0,Math.Max(2,fillW-1),h-1);
                using(var fillPath=BridgeGlass.Shape(fillRect,r))
                using(var br=new LinearGradientBrush(fillRect,BridgeGlass.Tint(c,18),c,0f)){
                    g.FillPath(br,fillPath);
                }
            }
        }
    }
}

// One HWND and one paint operation for all four lines. No transparent
// children can refresh independently while the previous page is visible.
public sealed class BridgeMeterCard : Control {
    static readonly int[] full={10,26,38,24,64,20,86,20};
    static readonly int[] dense={6,22,28,20,49,19,70,19};
    string[] lines={"","","",""};
    bool missing,compact;
    public Font HeadingFont {get;set;}
    public BridgeMeterCard(){
        SetStyle(ControlStyles.Opaque|ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|
            ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        AccessibleRole=AccessibleRole.StaticText;
        BridgeGlass.Round(this,14,false);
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
        g.SmoothingMode=SmoothingMode.AntiAlias;
        g.PixelOffsetMode=PixelOffsetMode.HighQuality;
        g.Clear(BridgeGlass.Paper);
        var rect=new Rectangle(0,0,Width-1,Height-1);
        using(var path=BridgeGlass.Shape(rect,14)){
            using(var fill=new SolidBrush(BridgeGlass.Paper))g.FillPath(fill,path);
            using(var rim=new Pen(BridgeGlass.Hairline,1f))g.DrawPath(rim,path);
        }
        using(var topLight=new Pen(BridgeGlass.IsDark?Color.FromArgb(24,255,255,255):Color.FromArgb(220,255,255,255),1f)){
            g.DrawLine(topLight,14,1,Math.Max(15,Width-15),1);
        }
        var metrics=compact?dense:full;
        double scale=Height/(compact?94.0:116.0);
        int pad=(int)Math.Round(16*scale);
        int dotSize=Math.Max(6,(int)Math.Round(7*scale));
        var muted=BridgeGlass.Tone("muted","#6E6E73");
        int dotY=(int)Math.Round((metrics[0]+metrics[1]*0.5)*scale)-dotSize/2;
        using(var dot=new SolidBrush(missing?muted:BridgeGlass.Accent))g.FillEllipse(dot,pad,dotY,dotSize,dotSize);
        for(int i=0;i<4;i++){
            int left=i==0?pad+dotSize+(int)Math.Round(8*scale):pad;
            var area=new Rectangle(left,(int)Math.Round(metrics[i*2]*scale),Math.Max(1,Width-left-pad),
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
        var g=e.Graphics;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        g.Clear(BridgeGlass.Paper);
        using(var path=BridgeGlass.Shape(new Rectangle(0,0,Width-1,Height-1),10))
        using(var pen=new Pen(BridgeGlass.Hairline,1f))g.DrawPath(pen,path);
        BridgeGlass.DrawLine(g,Text,Font,ClientRectangle,ForeColor,true);
    }
}

public sealed class BridgeMeterArrow : Button {
    bool hover,down;
    float hoverT,pressT,rippleT;
    bool rippling;
    readonly Timer anim=new Timer{Interval=16};
    public BridgeMeterArrow(){
        SetStyle(ControlStyles.Opaque|ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|
            ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        Cursor=Cursors.Hand;
        BridgeGlass.Round(this,10,false);
        anim.Tick+=delegate{ StepAnim(); };
    }
    void StepAnim(){
        bool active=false;
        float th=hover?1f:0f,tp=down?1f:0f;
        if(!BridgeMotion.Active){hoverT=th;pressT=tp;rippling=false;rippleT=0f;anim.Stop();Invalidate();return;}
        hoverT+=(th-hoverT)*0.28f;
        if(Math.Abs(th-hoverT)<0.015f)hoverT=th; else active=true;
        pressT+=(tp-pressT)*(down?0.45f:0.26f);
        if(Math.Abs(tp-pressT)<0.015f)pressT=tp; else active=true;
        if(rippling){
            rippleT+=0.075f;
            if(rippleT>=1f){rippling=false;rippleT=0f;} else active=true;
        }
        if(!active)anim.Stop();
        Invalidate();
    }
    void Kick(){ if(!BridgeMotion.Active){hoverT=hover?1f:0f;pressT=down?1f:0f;rippling=false;Invalidate();return;} if(!anim.Enabled)anim.Start(); }
    protected override void OnMouseEnter(EventArgs e){base.OnMouseEnter(e);hover=true;Kick();}
    protected override void OnMouseLeave(EventArgs e){base.OnMouseLeave(e);hover=false;down=false;Kick();}
    protected override void OnMouseDown(MouseEventArgs e){base.OnMouseDown(e);if(e.Button==MouseButtons.Left&&Enabled){down=true;rippling=true;rippleT=0f;Kick();}}
    protected override void OnMouseUp(MouseEventArgs e){base.OnMouseUp(e);if(down){down=false;Kick();}}
    protected override void Dispose(bool disposing){if(disposing)anim.Dispose();base.Dispose(disposing);}
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        Color rest=BridgeGlass.Paper,wash=BridgeGlass.Wash;
        float mix=Enabled?Math.Max(Focused?0.65f:0f,Math.Max(hoverT*0.75f,pressT)):0f;
        Color bg=Color.FromArgb(
            (int)(rest.R+(wash.R-rest.R)*mix),
            (int)(rest.G+(wash.G-rest.G)*mix),
            (int)(rest.B+(wash.B-rest.B)*mix));
        g.Clear(bg);
        using(var path=BridgeGlass.Shape(new Rectangle(0,0,Width-1,Height-1),10)){
            if(rippling && Enabled){
                float rr=Math.Max(Width,Height)*0.75f*rippleT;
                int a=(int)(78*(1f-rippleT)*(1f-rippleT));
                if(a>1 && rr>1f){
                    g.SetClip(path);
                    using(var rb=new SolidBrush(Color.FromArgb(a,BridgeGlass.Accent)))
                        g.FillEllipse(rb,Width*0.5f-rr,Height*0.5f-rr,rr*2f,rr*2f);
                    g.ResetClip();
                }
            }
            Color rim=hoverT>0.05f||Focused?Color.FromArgb((int)(120+100*hoverT),BridgeGlass.Accent):BridgeGlass.Hairline;
            using(var pen=new Pen(Enabled?rim:BridgeGlass.Hairline,1f))g.DrawPath(pen,path);
        }
        float shift=pressT*1.1f*BridgeGlass.Density;
        float x=Width*.5f,y=Height*.5f+shift,k=Height*.11f,d=Text=="‹"?-k:k;
        using(var p=new Pen(Enabled?BridgeGlass.Accent:BridgeGlass.Tone("muted","#6E6E73"),Math.Max(1.2f,Height*.055f))){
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
        g.PixelOffsetMode=PixelOffsetMode.HighQuality;
        float scale=Math.Min(Width,Height)/44f;
        g.ScaleTransform(scale,scale);
        Color ink=BridgeGlass.Accent;
        Color top=hover||Focused?BridgeGlass.Wash:BridgeGlass.Paper;
        Color bot=hover||Focused?BridgeGlass.Tint(BridgeGlass.Wash,-8):BridgeGlass.Inset;
        using(var glass=new LinearGradientBrush(new Rectangle(0,0,44,44),top,bot,90f))
            g.FillEllipse(glass,1,1,42,42);
        using(var border=new Pen(BridgeGlass.Hairline,1.1f))g.DrawEllipse(border,1.2f,1.2f,41.6f,41.6f);
        using(var sheen=new Pen(Color.FromArgb(BridgeGlass.IsDark?42:180,Color.White),1.1f))g.DrawArc(sheen,2.5f,2.5f,39,39,200,140);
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
                g.DrawArc(pen,-8.5f,-8.5f,17,17,-3,315);
                g.DrawLines(pen,new[]{new PointF(5.5f,-10.5f),new PointF(5.5f,-6f),new PointF(1f,-6f)});
            }
        }
    }
    protected override void Dispose(bool disposing){if(disposing)ticker.Dispose();base.Dispose(disposing);}
}

// Apple macOS custom-rendered button with crisp anti-aliased chrome & tactile interactive feedback.
public sealed class BridgeButton : Button {
    bool hover,down,rippling;
    float hoverT,pressT,rippleT;
    PointF clickPt;
    readonly Timer anim=new Timer{Interval=16};
    public bool IsPrimary { get; set; }
    public bool IsNav { get; set; }
    public bool IsDanger { get; set; }
    public bool IsPill { get; set; }
    public bool IsActive { get; set; }
    public bool IsGalleryTile { get; set; }
    public string IconName { get; set; }
    public BridgeButton(){
        UseCompatibleTextRendering=true;
        SetStyle(ControlStyles.SupportsTransparentBackColor|ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|
            ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        FlatStyle=FlatStyle.Flat;
        FlatAppearance.BorderSize=0;
        anim.Tick+=delegate{ StepAnimation(); };
    }
    static Color Mix(Color a,Color b,float t){
        if(t<=0f)return a;if(t>=1f)return b;
        return Color.FromArgb(
            (int)(a.A+(b.A-a.A)*t),
            (int)(a.R+(b.R-a.R)*t),
            (int)(a.G+(b.G-a.G)*t),
            (int)(a.B+(b.B-a.B)*t));
    }
    void StepAnimation(){
        if(!BridgeMotion.Active){
            hoverT=hover?1f:0f;pressT=down?1f:0f;rippling=false;rippleT=0f;
            anim.Stop();Invalidate();return;
        }
        bool keep=false;
        float th=hover?1f:0f,tp=down?1f:0f;
        hoverT+=(th-hoverT)*0.26f;
        if(Math.Abs(th-hoverT)<0.015f)hoverT=th; else keep=true;
        pressT+=(tp-pressT)*(down?0.48f:0.24f);
        if(Math.Abs(tp-pressT)<0.015f)pressT=tp; else keep=true;
        if(rippling){
            rippleT+=0.055f;
            if(rippleT>=1f){rippling=false;rippleT=0f;} else keep=true;
        }
        if(!keep)anim.Stop();
        Invalidate();
    }
    void Kick(){
        if(!IsHandleCreated || !Visible){hoverT=hover?1f:0f;pressT=down?1f:0f;rippling=false;return;}
        if(!BridgeMotion.Active){hoverT=hover?1f:0f;pressT=down?1f:0f;rippling=false;Invalidate();return;}
        if(!anim.Enabled)anim.Start();
        Invalidate();
    }
    void TriggerRipple(PointF pt){
        clickPt=pt;
        if(BridgeMotion.Active && Enabled){rippling=true;rippleT=0f;}
        Kick();
    }
    protected override bool ShowFocusCues { get { return false; } }
    protected override void OnMouseEnter(EventArgs e){base.OnMouseEnter(e);hover=true;Kick();}
    protected override void OnMouseLeave(EventArgs e){base.OnMouseLeave(e);hover=false;down=false;Kick();}
    protected override void OnMouseDown(MouseEventArgs e){
        base.OnMouseDown(e);
        if(e.Button==MouseButtons.Left && Enabled){
            down=true;
            TriggerRipple(new PointF(e.X,e.Y));
        }
    }
    protected override void OnMouseUp(MouseEventArgs e){base.OnMouseUp(e);if(down){down=false;Kick();}}
    protected override void OnKeyDown(KeyEventArgs e){
        base.OnKeyDown(e);
        if((e.KeyCode==Keys.Space || e.KeyCode==Keys.Enter) && Enabled){
            down=true;
            TriggerRipple(new PointF(Width*0.5f,Height*0.5f));
        }
    }
    protected override void OnKeyUp(KeyEventArgs e){base.OnKeyUp(e);if(down){down=false;Kick();}}
    protected override void OnClick(EventArgs e){
        if(!rippling && Enabled && BridgeMotion.Active)TriggerRipple(new PointF(Width*0.5f,Height*0.5f));
        base.OnClick(e);
    }
    protected override void OnEnabledChanged(EventArgs e){base.OnEnabledChanged(e);if(!Enabled){hover=false;down=false;rippling=false;hoverT=0f;pressT=0f;anim.Stop();}Invalidate();}
    protected override void OnGotFocus(EventArgs e){base.OnGotFocus(e);Invalidate();}
    protected override void OnLostFocus(EventArgs e){base.OnLostFocus(e);if(down){down=false;Kick();}else Invalidate();}
    protected override void Dispose(bool disposing){if(disposing)anim.Dispose();base.Dispose(disposing);}
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        g.PixelOffsetMode=PixelOffsetMode.HighQuality;
        g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        int w=Width,h=Height;
        if(w<2 || h<2)return;
        bool primary=IsPrimary || BackColor.ToArgb()==BridgeGlass.Accent.ToArgb();
        bool danger=IsDanger || ForeColor.ToArgb()==BridgeGlass.Tone("error","#D70015").ToArgb();
        bool nav=IsNav || (TextImageRelation==TextImageRelation.ImageBeforeText && Parent!=null && Parent.Width<260*BridgeGlass.Density && !primary);
        bool tile=IsGalleryTile || TextImageRelation==TextImageRelation.ImageAboveText;
        int radius=IsPill?Math.Max(10,h/2):tile?12:nav?10:10;
        var rect=new Rectangle(0,0,w-1,h-1);
        Color canvasBg=Parent!=null && Parent.BackColor.A==255?Parent.BackColor:BridgeGlass.Tone("canvas",BridgeGlass.IsDark?"#1C1C1E":"#F5F5F7");
        if(Parent!=null && Parent.BackColor.A<255) base.OnPaintBackground(e);
        else g.Clear(canvasBg);
        Color topFill,botFill,borderCol,textCol,rippleCol=BridgeGlass.Accent;
        if(!Enabled){
            topFill=botFill=BridgeGlass.IsDark?Color.FromArgb(46,46,50):Color.FromArgb(240,240,244);
            borderCol=BridgeGlass.Hairline;
            textCol=BridgeGlass.Tone("tertiary","#8E8E93");
        } else if(primary){
            Color baseAcc=BridgeGlass.Accent;
            Color darkAcc=BridgeGlass.Tone("accent-dark",BridgeGlass.IsDark?"#0066D6":"#0062D6");
            Color restTop=BridgeGlass.Tint(baseAcc,6),restBot=darkAcc;
            Color hovTop=BridgeGlass.Tint(baseAcc,16),hovBot=baseAcc;
            Color dnTop=BridgeGlass.Tint(darkAcc,-10),dnBot=BridgeGlass.Tint(darkAcc,-20);
            topFill=Mix(Mix(restTop,hovTop,hoverT),dnTop,pressT);
            botFill=Mix(Mix(restBot,hovBot,hoverT),dnBot,pressT);
            borderCol=Color.FromArgb(BridgeGlass.IsDark?70:45,Color.Black);
            textCol=Color.White;
            rippleCol=Color.White;
        } else if(nav){
            bool active=IsActive || BackColor.ToArgb()==BridgeGlass.Wash.ToArgb();
            Color hovFill=BridgeGlass.Tone("hover",BridgeGlass.IsDark?"#3A3A3F":"#E5E5EA");
            if(active){
                topFill=botFill=Mix(BridgeGlass.Wash,BridgeGlass.Tint(BridgeGlass.Wash,BridgeGlass.IsDark?10:-8),pressT);
                borderCol=Color.FromArgb(BridgeGlass.IsDark?56:36,BridgeGlass.Accent);
                textCol=BridgeGlass.Accent;
            } else {
                topFill=botFill=Mix(Mix(canvasBg,hovFill,hoverT),BridgeGlass.Wash,pressT);
                borderCol=pressT>0.1f?Color.FromArgb((int)(40*pressT),BridgeGlass.Accent):Color.Transparent;
                textCol=Mix(BridgeGlass.Tone("muted","#6E6E73"),BridgeGlass.Ink,Math.Max(hoverT,pressT));
            }
        } else if(danger){
            Color err=BridgeGlass.Tone("error","#D70015");
            Color errBg=BridgeGlass.Tone("error-bg",BridgeGlass.IsDark?"#3D1F21":"#FFEBEA");
            Color hovBg=BridgeGlass.Tint(errBg,BridgeGlass.IsDark?12:-8);
            Color dnBg=BridgeGlass.Tint(errBg,BridgeGlass.IsDark?22:-18);
            topFill=botFill=Mix(Mix(errBg,hovBg,hoverT),dnBg,pressT);
            borderCol=Color.FromArgb((int)((BridgeGlass.IsDark?72:56)+45*hoverT),err);
            textCol=err;
            rippleCol=err;
        } else {
            Color baseSurf=BackColor==Color.Transparent?BridgeGlass.Paper:BackColor;
            Color restTop=BridgeGlass.IsDark?BridgeGlass.Tint(baseSurf,4):baseSurf;
            Color restBot=BridgeGlass.IsDark?baseSurf:BridgeGlass.Tint(baseSurf,-3);
            Color hovFill=BridgeGlass.Tone("hover",BridgeGlass.IsDark?"#3A3A3F":"#E7E7EC");
            topFill=Mix(Mix(restTop,hovFill,hoverT),BridgeGlass.Wash,pressT);
            botFill=Mix(Mix(restBot,hovFill,hoverT),BridgeGlass.Wash,pressT);
            Color hoverRim=Mix(BridgeGlass.Hairline,BridgeGlass.Accent,0.32f*hoverT);
            borderCol=Focused?BridgeGlass.Accent:hoverRim;
            textCol=ForeColor.ToArgb()==BridgeGlass.Accent.ToArgb()?BridgeGlass.Accent:
                ForeColor.ToArgb()==BridgeGlass.Tone("muted","#6E6E73").ToArgb()?ForeColor:BridgeGlass.Ink;
        }
        using(var path=BridgeGlass.Shape(rect,radius)){
            if(topFill==botFill){
                using(var br=new SolidBrush(topFill))g.FillPath(br,path);
            } else {
                using(var br=new LinearGradientBrush(rect,topFill,botFill,90f))g.FillPath(br,path);
            }
            // Clipped tactile click ripple wave + press depth inset
            if(Enabled && (rippling || pressT>0.02f)){
                g.SetClip(path);
                if(rippling){
                    float maxR=(float)Math.Sqrt(w*w+h*h)*0.95f;
                    float curR=Math.Max(4f,maxR*(float)Math.Pow(rippleT,0.68));
                    float fade=(1f-rippleT)*(1f-rippleT);
                    int alpha=(int)((primary?92:74)*fade);
                    if(alpha>1){
                        using(var rb=new SolidBrush(Color.FromArgb(alpha,rippleCol)))
                            g.FillEllipse(rb,clickPt.X-curR,clickPt.Y-curR,curR*2f,curR*2f);
                    }
                }
                if(pressT>0.02f){
                    using(var inset=new Pen(Color.FromArgb((int)((primary?42:26)*pressT),Color.Black),1.5f))
                        g.DrawLine(inset,radius*0.6f,1,Math.Max(radius,w-radius*0.6f),1);
                }
                g.ResetClip();
            }
            if(primary && Enabled){
                using(var sheen=new Pen(Color.FromArgb((int)((72+32*hoverT)*(1f-0.6f*pressT)),Color.White),1f))
                    g.DrawLine(sheen,radius,1,Math.Max(radius+1,w-radius-1),1);
            } else if(!nav && Enabled && !BridgeGlass.IsDark){
                using(var sheen=new Pen(Color.FromArgb((int)(190*(1f-0.55f*pressT)),Color.White),1f))
                    g.DrawLine(sheen,radius,1,Math.Max(radius+1,w-radius-1),1);
            }
            if(Focused && Enabled && !nav){
                using(var halo=new Pen(Color.FromArgb(58,primary?Color.White:BridgeGlass.Accent),2.6f))g.DrawPath(halo,path);
            }
            if(rippling && Enabled){
                int pulseA=(int)(110*(1f-rippleT));
                if(pulseA>2)using(var pp=new Pen(Color.FromArgb(pulseA,primary?Color.White:rippleCol),1.4f))g.DrawPath(pp,path);
            }
            if(borderCol!=Color.Transparent){
                using(var pen=new Pen(borderCol,Focused && !nav && !primary?1.5f:1f))g.DrawPath(pen,path);
            }
        }
        int pressShift=(int)Math.Round(pressT*1.35f*BridgeGlass.Density);
        if(tile && Image!=null){
            int imgPad=Math.Max(6,(int)Math.Round(8*BridgeGlass.Density));
            int textH=Math.Max(20,(int)Math.Round(24*BridgeGlass.Density));
            var imgBox=new Rectangle(imgPad,imgPad+pressShift,Math.Max(1,w-2*imgPad),Math.Max(1,h-textH-imgPad-2));
            int iw=Image.Width,ih=Image.Height;
            float sc=Math.Min((float)imgBox.Width/Math.Max(1,iw),(float)imgBox.Height/Math.Max(1,ih));
            int dw=Math.Max(1,(int)Math.Round(iw*sc)),dh=Math.Max(1,(int)Math.Round(ih*sc));
            int dx=imgBox.X+(imgBox.Width-dw)/2,dy=imgBox.Y+(imgBox.Height-dh)/2;
            using(var well=BridgeGlass.Shape(imgBox,8))
            using(var wb=new SolidBrush(BridgeGlass.Inset))g.FillPath(wb,well);
            g.InterpolationMode=InterpolationMode.HighQualityBicubic;
            g.DrawImage(Image,new Rectangle(dx,dy,dw,dh));
            var textRect=new Rectangle(6,h-textH-2+pressShift,Math.Max(1,w-12),textH);
            BridgeGlass.DrawLine(g,Text,Font,textRect,textCol,true);
            return;
        }
        int padL=Math.Max(Padding.Left,nav?14:(w<84*BridgeGlass.Density?5:10));
        int padR=Math.Max(Padding.Right,nav?10:(w<84*BridgeGlass.Density?5:10));
        bool hasVector=!String.IsNullOrEmpty(IconName);
        if(hasVector){
            bool tight=!nav && w<84*BridgeGlass.Density;
            float iconSize=Math.Min(h-10,Math.Max(11.5f,(nav?15.5f:(tight?12f:14f))*BridgeGlass.Density));
            float gap=Math.Max(3f,(tight?3.5f:6f)*BridgeGlass.Density);
            bool center=!nav && (TextAlign==ContentAlignment.MiddleCenter || TextAlign==ContentAlignment.TopCenter || TextAlign==ContentAlignment.BottomCenter);
            Color iconCol=primary?Color.White:textCol;
            if(!nav && !primary && !danger && IconName=="folder")iconCol=BridgeGlass.Accent;
            if(center){
                Size textSize=TextRenderer.MeasureText(Text,Font);
                float total=iconSize+gap+Math.Min(textSize.Width,Math.Max(0,w-padL-padR-iconSize-gap));
                float sx=Math.Max(padL,(w-total)/2f);
                BridgeIcons.Draw(g,IconName,new RectangleF(sx,(h-iconSize)/2f+pressShift,iconSize,iconSize),iconCol);
                int tx=(int)Math.Ceiling(sx+iconSize+gap);
                BridgeGlass.DrawLine(g,Text,Font,new Rectangle(tx,pressShift,Math.Max(1,w-tx-padR),h),textCol,false);
            } else {
                BridgeIcons.Draw(g,IconName,new RectangleF(padL,(h-iconSize)/2f+pressShift,iconSize,iconSize),iconCol);
                int tx=(int)Math.Ceiling(padL+iconSize+gap+2);
                BridgeGlass.DrawLine(g,Text,Font,new Rectangle(tx,pressShift,Math.Max(1,w-tx-padR),h),textCol,false);
            }
            return;
        }
        if(Image!=null && TextImageRelation==TextImageRelation.ImageBeforeText){
            int iy=(h-Image.Height)/2+pressShift;
            g.DrawImage(Image,padL,iy,Image.Width,Image.Height);
            int tx=padL+Image.Width+4;
            var textRect=new Rectangle(tx,pressShift,Math.Max(1,w-tx-padR),h);
            BridgeGlass.DrawLine(g,Text,Font,textRect,textCol,false);
        } else {
            bool center=TextAlign==ContentAlignment.MiddleCenter || TextAlign==ContentAlignment.TopCenter || TextAlign==ContentAlignment.BottomCenter;
            var textRect=new Rectangle(padL,pressShift,Math.Max(1,w-padL-padR),h);
            BridgeGlass.DrawLine(g,Text,Font,textRect,textCol,center);
        }
    }
}

// macOS Photos-style horizontal thumbnail filmstrip for fast gallery scrubbing.
public sealed class BridgeFilmstrip : Control {
    readonly List<string> paths=new List<string>();
    readonly List<string> labels=new List<string>();
    readonly Dictionary<string,Bitmap> thumbs=new Dictionary<string,Bitmap>(StringComparer.OrdinalIgnoreCase);
    int selected=-1,hovered=-1,scrollX=0;
    public event EventHandler SelectedIndexChanged;
    public int SelectedIndex {
        get { return selected; }
        set {
            int next=value<0||value>=paths.Count?-1:value;
            if(selected==next)return;
            selected=next;
            EnsureVisible(selected);
            Invalidate();
        }
    }
    public BridgeFilmstrip(){
        SetStyle(ControlStyles.Opaque|ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|
            ControlStyles.OptimizedDoubleBuffer|ControlStyles.ResizeRedraw,true);
        Cursor=Cursors.Hand;
        AccessibleName="成图缩略图胶片条";
    }
    int TileWidth { get { return Math.Max(64,(int)Math.Round(76*BridgeGlass.Density)); } }
    int TileGap { get { return Math.Max(6,(int)Math.Round(8*BridgeGlass.Density)); } }
    int Pad { get { return Math.Max(8,(int)Math.Round(10*BridgeGlass.Density)); } }
    int MaxScroll {
        get {
            int total=Pad*2+paths.Count*TileWidth+Math.Max(0,paths.Count-1)*TileGap;
            return Math.Max(0,total-ClientSize.Width);
        }
    }
    public void SetEntries(string[] filePaths,string[] captions,int current){
        paths.Clear();labels.Clear();
        if(filePaths!=null){
            for(int i=0;i<filePaths.Length;i++){
                paths.Add(filePaths[i]);
                labels.Add(captions!=null && i<captions.Length?captions[i]:"");
            }
        }
        var keep=new HashSet<string>(paths,StringComparer.OrdinalIgnoreCase);
        var stale=new List<string>();
        foreach(var kv in thumbs)if(!keep.Contains(kv.Key))stale.Add(kv.Key);
        foreach(var k in stale){thumbs[k].Dispose();thumbs.Remove(k);}
        selected=current>=0 && current<paths.Count?current:(paths.Count>0?0:-1);
        scrollX=Math.Max(0,Math.Min(scrollX,MaxScroll));
        EnsureVisible(selected);
        Invalidate();
    }
    void EnsureVisible(int index){
        if(index<0||index>=paths.Count)return;
        int stride=TileWidth+TileGap;
        int left=Pad+index*stride;
        int right=left+TileWidth;
        if(left<scrollX+Pad)scrollX=Math.Max(0,left-Pad);
        else if(right>scrollX+ClientSize.Width-Pad)scrollX=Math.Min(MaxScroll,right-ClientSize.Width+Pad);
    }
    Bitmap GetThumb(string file){
        Bitmap bmp;
        if(thumbs.TryGetValue(file,out bmp))return bmp;
        try {
            using(var src=Image.FromFile(file)){
                int lim=Math.Max(96,(int)Math.Round(120*BridgeGlass.Density));
                double sc=Math.Min(1.0,(double)lim/Math.Max(src.Width,src.Height));
                bmp=new Bitmap(src,Math.Max(1,(int)Math.Round(src.Width*sc)),Math.Max(1,(int)Math.Round(src.Height*sc)));
                thumbs[file]=bmp;
                return bmp;
            }
        } catch { return null; }
    }
    int HitIndex(int x){
        int stride=TileWidth+TileGap;
        int rel=x+scrollX-Pad;
        if(rel<0)return -1;
        int idx=rel/stride;
        if(idx<0||idx>=paths.Count)return -1;
        return (rel%stride)<=TileWidth?idx:-1;
    }
    protected override void OnMouseMove(MouseEventArgs e){
        base.OnMouseMove(e);
        int idx=HitIndex(e.X);
        if(idx!=hovered){hovered=idx;Invalidate();}
    }
    protected override void OnMouseLeave(EventArgs e){
        base.OnMouseLeave(e);
        if(hovered!=-1){hovered=-1;Invalidate();}
    }
    protected override void OnMouseDown(MouseEventArgs e){
        base.OnMouseDown(e);
        if(e.Button!=MouseButtons.Left)return;
        int idx=HitIndex(e.X);
        if(idx>=0 && idx!=selected){
            selected=idx;
            EnsureVisible(selected);
            Invalidate();
            if(SelectedIndexChanged!=null)SelectedIndexChanged(this,EventArgs.Empty);
        }
    }
    protected override void OnMouseWheel(MouseEventArgs e){
        base.OnMouseWheel(e);
        int step=(TileWidth+TileGap)*2;
        int next=Math.Max(0,Math.Min(MaxScroll,scrollX-(e.Delta>0?step:-step)));
        if(next!=scrollX){scrollX=next;Invalidate();}
    }
    protected override void OnSizeChanged(EventArgs e){
        base.OnSizeChanged(e);
        scrollX=Math.Max(0,Math.Min(scrollX,MaxScroll));
        EnsureVisible(selected);
    }
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        g.PixelOffsetMode=PixelOffsetMode.HighQuality;
        g.Clear(BridgeGlass.Paper);
        using(var frame=BridgeGlass.Shape(new Rectangle(0,0,Width-1,Height-1),12))
        using(var pen=new Pen(BridgeGlass.Hairline,1f))g.DrawPath(pen,frame);
        if(paths.Count==0){
            BridgeGlass.DrawLine(g,"生成后的作品将按时间顺序排列在此",Font,ClientRectangle,BridgeGlass.Tone("muted","#6E6E73"),true);
            return;
        }
        int tw=TileWidth,gap=TileGap,pad=Pad,stride=tw+gap;
        int th=Math.Max(28,Height-pad*2);
        int first=Math.Max(0,(scrollX-pad)/stride);
        int last=Math.Min(paths.Count-1,(scrollX+Width)/stride+1);
        for(int i=first;i<=last;i++){
            int x=pad+i*stride-scrollX;
            var rect=new Rectangle(x,pad,tw,th);
            bool isSel=i==selected,isHov=i==hovered;
            using(var card=BridgeGlass.Shape(rect,9)){
                using(var bg=new SolidBrush(BridgeGlass.Inset))g.FillPath(bg,card);
                var bmp=GetThumb(paths[i]);
                if(bmp!=null){
                    var state=g.Save();
                    g.SetClip(card,CombineMode.Intersect);
                    float sc=Math.Max((float)rect.Width/bmp.Width,(float)rect.Height/bmp.Height);
                    float dw=bmp.Width*sc,dh=bmp.Height*sc;
                    g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                    g.DrawImage(bmp,rect.X+(rect.Width-dw)/2f,rect.Y+(rect.Height-dh)/2f,dw,dh);
                    g.Restore(state);
                }
                if(isSel){
                    using(var ring=new Pen(BridgeGlass.Accent,2.5f))g.DrawPath(ring,card);
                } else if(isHov){
                    using(var ring=new Pen(Color.FromArgb(140,BridgeGlass.Accent),1.5f))g.DrawPath(ring,card);
                } else {
                    using(var ring=new Pen(BridgeGlass.Hairline,1f))g.DrawPath(ring,card);
                }
            }
        }
    }
    protected override void Dispose(bool disposing){
        if(disposing){
            foreach(var kv in thumbs)kv.Value.Dispose();
            thumbs.Clear();
        }
        base.Dispose(disposing);
    }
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
            Color errCol = BridgeGlass.Tone("error", BridgeGlass.IsDark ? "#FF453A" : "#D70015");
            Color okCol = BridgeGlass.Tone("live", BridgeGlass.IsDark ? "#30D158" : "#248A3D");
            foreach (string line in content.Split('\n')) {
                var header = Header.Match(line);
                if (header.Success) {
                    string level = header.Groups[1].Value.ToUpperInvariant();
                    if (level == "ERROR" || level == "SUCCESS" || Completed.IsMatch(line.Substring(header.Length))) {
                        Select(start, line.Length);
                        SelectionColor = level == "ERROR" ? errCol : okCol;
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
        Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Regular, GraphicsUnit.Point);
        BackColor = BridgeGlass.Paper;
        ForeColor = BridgeGlass.Ink;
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
        e.Graphics.SmoothingMode=SmoothingMode.AntiAlias;
        using(var pen=new Pen(BridgeGlass.Accent,2.5f)){
            pen.StartCap=pen.EndCap=LineCap.Round;
            for(int i=0;i<7;i++)e.Graphics.DrawLine(pen,3+i*4,18,3+i*4,18-current[i]*.38f);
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
        BackColor=frame.BackColor;ForeColor=BridgeGlass.Tone("muted","#6E6E73");
        frame.Controls.Add(this);
        BridgeGlass.Round(this,8,false);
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
        var g=e.Graphics;g.Clear(BridgeGlass.Paper);g.SmoothingMode=SmoothingMode.AntiAlias;
        if(Focused && ShowFocusCues)using(var focus=new SolidBrush(BridgeGlass.Accent))g.FillRectangle(focus,4,Height-2,Math.Max(1,Width-8),2);
        g.TranslateTransform(Width/2f,Height/2f);g.ScaleTransform(1,blink);
        using(var pen=new Pen(BridgeGlass.Tone("muted","#6E6E73"),1.65f)){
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
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        g.Clear(BridgeGlass.Paper);
        int gap=10,head=32,half=reference==null?Width:(Width-gap)/2;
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
        using(var background=new SolidBrush(BridgeGlass.IsDark?Color.FromArgb(24,24,26):BridgeGlass.Inset))g.FillRectangle(background,area);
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
            using(var fill=new LinearGradientBrush(circle,BridgeGlass.Paper,BridgeGlass.Inset,90f))
                g.FillEllipse(fill,circle);
            using(var pen=new Pen(Color.FromArgb(160,BridgeGlass.Accent),Math.Max(1.2f,Width/50f)))
                g.DrawEllipse(pen,circle);
            int d=(int)(Width*.65);
            g.InterpolationMode=InterpolationMode.HighQualityBicubic;
            g.DrawImage(logo,new Rectangle((Width-d)/2,(Height-d)/2,d,d));
        }
        return image;
    }
    public void RefreshBall(){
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
        Field.BackColor=expanded?BridgeGlass.Paper:BridgeGlass.Inset;
        Field.ForeColor=BridgeGlass.Ink;
        Field.SetBounds(34,(Height-Field.PreferredHeight)/2,Math.Max(1,pill.Width-66),Field.PreferredHeight);
        Invalidate();
    }
    protected override void OnPaint(PaintEventArgs e){
        if(pill.Height<1)return;
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        using(var p=BridgeGlass.Shape(pill,pill.Height/2))
        using(var b=new SolidBrush(Field.BackColor))
        using(var edge=new Pen(expanded?BridgeGlass.Accent:BridgeGlass.Hairline,expanded?1.5f:1f)){
            g.FillPath(b,p);
            g.DrawPath(edge,p);
        }
        int cy=Height/2;
        using(var pen=new Pen(expanded?BridgeGlass.Accent:BridgeGlass.Tone("muted","#6E6E73"),1.8f)){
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
            using(var shape=BridgeGlass.Shape(r,Math.Min(10,r.Height/2)))
            using(var b=new SolidBrush(up?BridgeGlass.Wash:list.BackColor)){
                g.FillPath(b,shape);
                if(up){
                    using(var rim=new Pen(Color.FromArgb(90,BridgeGlass.Accent),1f))g.DrawPath(rim,shape);
                    using(var mark=new SolidBrush(BridgeGlass.Accent))g.FillRectangle(mark,r.Left+2,r.Top+6,3,r.Height-12);
                }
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
            using(var b=new SolidBrush(Color.FromArgb(30,BridgeGlass.Accent)))g.FillPath(b,band);
        }
        double t=e.Index==changing?elapsed.Elapsed.TotalMilliseconds:450;
        float phase=BridgeMotion.Ease(t/450,0,0,.58,1)*3;
        int dx=(int)Math.Round(phase<1?5*phase:phase<2?5-(phase-1)*7:-2+(phase-2)*2);
        int h=Math.Min(17,r.Height-4),x=r.X+8+dx,y=r.Y+(r.Height-h)/2;
        bool on=GetItemChecked(e.Index);
        float progress=BridgeMotion.Spring(t,350);
        float scale=on?progress:1-progress;
        using(var check=BridgeGlass.Shape(new Rectangle(x,y,h,h),5))
        using(var edge=new Pen(BridgeGlass.Accent,1.3f))
        using(var fill=new SolidBrush(BridgeGlass.Accent)){
            if(on)g.FillPath(fill,check);else g.DrawPath(edge,check);
        }
        if(scale>0){
            var state=g.Save();g.TranslateTransform(x+h/2f,y+h/2f);g.ScaleTransform(scale,scale);
            using(var p=new Pen(on?Color.White:BridgeGlass.Accent,1.8f)){
                p.StartCap=p.EndCap=LineCap.Round;
                g.DrawLines(p,new[]{new Point(-4,0),new Point(-1,3),new Point(5,-3)});
            }
            g.Restore(state);
        }
        r.X=x+h+10;r.Width=Width-r.X-12;
        BridgeGlass.DrawLine(g,GetItemText(Items[e.Index]),Font,r,BridgeGlass.Ink);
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
        using(var p=BridgeGlass.Shape(r,Math.Max(10,height/2)))
        using(var b=new SolidBrush(Checked?BridgeGlass.Wash:BridgeGlass.Inset))
        using(var rim=new Pen(Checked?Color.FromArgb(110,BridgeGlass.Accent):BridgeGlass.Hairline,1f)){
            g.FillPath(b,p);
            g.DrawPath(rim,p);
        }
        int pad=Math.Max(0,(int)(amount*18)),x=r.X+12,y=Height/2;
        if(pad>0){
            var s=g.Save();g.SetClip(new Rectangle(x,0,pad,Height));
            using(var p=new Pen(ink,2)){
                p.StartCap=p.EndCap=LineCap.Round;
                g.DrawLines(p,new[]{new Point(x,y),new Point(x+4,y+4),new Point(x+11,y-4)});
            }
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
            Color muted=BridgeGlass.Tone("muted","#6E6E73");
            using(var b=new SolidBrush(BridgeGlass.Tone("line",BridgeGlass.IsDark?"#3D3D42":"#DDDDE3")))g.FillPath(b,track);
            float x=h/2f+left*(w-h),cy=y+h/2f,r=60*z*right;
            if(r>0)using(var b=new SolidBrush(BridgeGlass.Wash))g.FillEllipse(b,x-r,cy-r,2*r,2*r);
            using(var b=new SolidBrush(Checked&&Enabled?BridgeGlass.Accent:muted)){
                g.FillEllipse(b,w-x-1.25f*z,cy-1.25f*z,2.5f*z,2.5f*z);
                r=9.5f*z;g.FillEllipse(b,x-r,cy-r,2*r,2*r);
            }
            r=3.25f*z;using(var b=new SolidBrush(Color.White))g.FillEllipse(b,x-r,cy-r,2*r,2*r);
            g.Restore(state);
        }
        int inset=w+(int)(8*z);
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
            using(var railBg=new SolidBrush(BridgeGlass.Tone("line","#DDDDE3")))g.FillPath(railBg,rail);
            if(dx>0)using(var ink=new SolidBrush(BridgeGlass.Accent))g.FillRectangle(ink,pad,39,dx,6);
        }
        g.TranslateTransform(pad+dx,42);
        g.FillEllipse(Brushes.White,-10,-10,20,20);
        using(var rim=new Pen(Focused?BridgeGlass.Accent:BridgeGlass.Hairline,1.3f))g.DrawEllipse(rim,-10,-10,20,20);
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
    static string themeId = "mac-light";
    public static string ThemeId {
        get { return themeId; }
        set {
            string v = (value ?? "mac-light").Trim().ToLowerInvariant();
            if (v != "mac-light" && v != "mac-dark" && v != "atlas" && v != "native") v = "mac-light";
            themeId = v;
        }
    }
    public static bool Native {
        get { return themeId == "native"; }
        set { themeId = value ? "native" : "atlas"; }
    }
    public static bool IsDark { get { return themeId == "mac-dark"; } }
    public static bool Frost=true;
    public static bool UseFrost { get { return Frost && !SystemInformation.HighContrast; } }
    public static Color Accent { get { return Tone("accent",IsDark?"#0A84FF":(themeId=="native"?"#8C5418":themeId=="atlas"?"#105EB3":"#007AFF")); } }
    public static Color Paper { get { return Tone("surface",IsDark?"#2C2C2E":(themeId=="native"?"#FFF9F2":themeId=="atlas"?"#F6FAFF":"#FFFFFF")); } }
    public static Color Wash { get { return Tone("selected",IsDark?"#1C3A5E":(themeId=="native"?"#F6E3C7":themeId=="atlas"?"#D8E9FF":"#DCEBFF")); } }
    public static Color Inset { get { return Tone("inset",IsDark?"#36363A":(themeId=="native"?"#F7EDE0":themeId=="atlas"?"#E9F1FC":"#F2F2F7")); } }
    public static Color Ink { get { return Tone("ink",IsDark?"#F5F5F7":"#1D1D1F"); } }
    public static Color Hairline { get { return Tone("line",IsDark?"#3D3D42":"#DDDDE3"); } }

    public static Color Tint(Color c, int delta){
        return Color.FromArgb(c.A,
            Math.Max(0,Math.Min(255,c.R+delta)),
            Math.Max(0,Math.Min(255,c.G+delta)),
            Math.Max(0,Math.Min(255,c.B+delta)));
    }

    public static void Menu(ContextMenuStrip menu){
        menu.ShowImageMargin=menu.ShowCheckMargin=false;
        menu.Padding=new Padding(6);
        menu.Renderer=new FrostMenu { RoundedEdges=false };
        menu.SizeChanged+=delegate{
            if(menu.ClientSize.Width>0 && menu.ClientSize.Height>0)
                using(var path=Shape(menu.ClientRectangle,14))menu.Region=new Region(path);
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
            e.Graphics.Clear(e.ToolStrip.BackColor);
            if(UseFrost){
                FrostBackground(e.Graphics,r);
                using(var b=new LinearGradientBrush(r,Color.FromArgb(IsDark?228:220,Paper),Color.FromArgb(IsDark?210:196,Inset),90f))
                    e.Graphics.FillRectangle(b,r);
            }
            e.Graphics.SmoothingMode=SmoothingMode.AntiAlias;
            using(var path=Shape(new Rectangle(0,0,r.Width-1,r.Height-1),14))
            using(var pen=new Pen(Hairline,1f))e.Graphics.DrawPath(pen,path);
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
            using(var path=Shape(r,8))e.Graphics.FillPath(b,path);
        }
        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e){
            var color=!e.Item.Enabled?Tone("muted","#6E6E73"):e.Item.Selected?Accent:Ink;
            if(SystemInformation.HighContrast)
                color=!e.Item.Enabled?SystemColors.GrayText:e.Item.Selected?SystemColors.HighlightText:SystemColors.MenuText;
            DrawLine(e.Graphics,e.Text,e.TextFont,e.TextRectangle,color);
        }
    }
    static string shaderFolder;
    static Bitmap backdrop;
    static string backdropTheme;
    static void FrostBackground(Graphics g, Rectangle bounds){
        if(backdrop==null || backdropTheme!=themeId){
            if(backdrop!=null)backdrop.Dispose();
            backdrop=new Bitmap(640,420);
            backdropTheme=themeId;
            using(var b=Graphics.FromImage(backdrop)){
                if(themeId=="atlas" || themeId=="native"){
                    b.Clear(Tone("frost",themeId=="native"?"#FFF8F1":"#F3F8FF"));
                    Glow(b,new Rectangle(188,-228,790,530),Color.FromArgb(220,Tone("bloom",themeId=="native"?"#F8CC99":"#ABCFFF")));
                    Glow(b,new Rectangle(-330,16,740,562),Color.FromArgb(202,Tone("cool",themeId=="native"?"#BFE3DF":"#A9EAE4")));
                    Glow(b,new Rectangle(218,146,674,572),Color.FromArgb(215,Tone("haze",themeId=="native"?"#E9DDFD":"#D6CEFF")));
                    if(shaderFolder!=null){
                        var file=System.IO.Path.Combine(shaderFolder,themeId=="native"?"shader-native.png":"shader-atlas.png");
                        try{
                            if(System.IO.File.Exists(file)){
                                using(var shader=new Bitmap(file))b.DrawImageUnscaled(shader,0,0);
                                using(var frost=new SolidBrush(Color.FromArgb(168,Tone("frost","#F3F8FF"))))
                                    b.FillRectangle(frost,0,0,640,420);
                            }
                        }catch(System.IO.IOException){}catch(ArgumentException){}catch(OutOfMemoryException){}
                    }
                } else if(IsDark){
                    b.Clear(Tone("canvas","#1C1C1E"));
                    Glow(b,new Rectangle(220,-180,680,460),Color.FromArgb(62,Tone("bloom","#1B365D")));
                    Glow(b,new Rectangle(-240,80,580,480),Color.FromArgb(46,Tone("cool","#183B3E")));
                    Glow(b,new Rectangle(180,190,620,440),Color.FromArgb(42,Tone("haze","#2B2445")));
                } else {
                    b.Clear(Tone("canvas","#F5F5F7"));
                    Glow(b,new Rectangle(210,-220,760,500),Color.FromArgb(115,Tone("bloom","#C7E0FF")));
                    Glow(b,new Rectangle(-280,40,660,500),Color.FromArgb(72,Tone("cool","#C6ECE8")));
                    Glow(b,new Rectangle(240,170,620,480),Color.FromArgb(78,Tone("haze","#DFDAFF")));
                }
            }
        }
        g.DrawImage(backdrop,bounds);
    }
    static readonly Dictionary<string,Color> tokens=new Dictionary<string,Color>();
    public static void LoadDesign(string path) {
        shaderFolder=path;
        string palette=System.IO.Path.Combine(path,"tokens.css");
        if(System.IO.File.Exists(palette)){
            string content=System.IO.File.ReadAllText(palette);
            int darkBlock=content.IndexOf("@media(prefers-color-scheme:dark)");
            if(darkBlock>0)content=content.Substring(0,darkBlock);
            foreach(System.Text.RegularExpressions.Match m in System.Text.RegularExpressions.Regex.Matches(
                content,@"--([\w-]+):\s*(#[a-fA-F0-9]{6});"))
                tokens[m.Groups[1].Value]=ColorTranslator.FromHtml(m.Groups[2].Value);
        }
    }
    public static Color Tone(string name,string fallback){
        Color c;return tokens.TryGetValue(themeId+"-"+name,out c)?c:ColorTranslator.FromHtml(fallback);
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
        if (line && !(c is Button)) {
            c.Paint += delegate(object sender, PaintEventArgs e) {
                if (c.Width < 4 || c.Height < 4) return;
                bool activeFocus = c.ContainsFocus;
                var g = e.Graphics;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                var r = new Rectangle(0, 0, c.Width - 1, c.Height - 1);
                using (var path = Shape(r, radius))
                using (var pen = new Pen(activeFocus ? Accent : Hairline, activeFocus ? 1.8f : 1f))
                    g.DrawPath(pen, path);
            };
        }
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
                using(var b=new SolidBrush(Tone("canvas",IsDark?"#1C1C1E":"#F5F5F7")))g.FillRectangle(b,c.ClientRectangle);
                if(themeId=="native"){
                    Glow(g,new Rectangle(-w/2,-h/2,2*w,h),Color.FromArgb(230,Tone("mist","#DCE5EB")));
                    Glow(g,new Rectangle(w/2,-h/2,w,h),Color.FromArgb(178,Tone("glow","#F2C97A")));
                }
                return;
            }
            var rect=new Rectangle(0,0,w-1,h-1);
            using(var path=Shape(rect,14)){
                using(var b=new SolidBrush(Paper))g.FillPath(b,path);
                using(var topLight=new Pen(IsDark?Color.FromArgb(24,255,255,255):Color.FromArgb(230,255,255,255),1f))
                    g.DrawLine(topLight,14,1,Math.Max(15,w-15),1);
                using(var rim=new Pen(Hairline,1f))g.DrawPath(rim,path);
            }
        };
        c.SizeChanged += delegate { c.Invalidate(); };
        if (card) {c.BackColor=Paper;Round(c, 14, false);}
    }

    // Small vector marks keep the card headings distinct even without colour.
    public static void MetricIcon(Control host, int kind) {
        host.Paint += delegate(object sender, PaintEventArgs e) {
            var g = e.Graphics;
            var state = g.Save();
            try {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.TranslateTransform(16, 12);
                Color ink = kind == 0 ? Tone("live", IsDark ? "#30D158" : "#248A3D") :
                    kind == 1 ? Accent : (IsDark ? Color.FromArgb(191,90,242) : Color.FromArgb(143,72,216));
                using(var path = Shape(new Rectangle(0,0,26,26),8))
                using(var bg = new SolidBrush(Color.FromArgb(IsDark?44:24,ink))) g.FillPath(bg,path);
                using(var pen = new Pen(ink,1.7f)) {
                    pen.StartCap = pen.EndCap = LineCap.Round;
                    pen.LineJoin = LineJoin.Round;
                    if(kind==0) {
                        g.DrawLines(pen,new Point[]{new Point(5,13),new Point(9,13),new Point(11,6),
                            new Point(14,20),new Point(17,12),new Point(21,12)});
                    } else if(kind==1) {
                        g.DrawArc(pen,6,6,14,14,-70,300);
                        g.DrawLine(pen,13,13,18,8);
                    } else {
                        using(var star=new GraphicsPath()) {
                            star.AddBezier(13f,5,14f,10.5f,15.5f,12,21,13f);
                            star.AddBezier(21,13f,15.5f,14,14f,15.5f,13f,21);
                            star.AddBezier(13f,21,12f,15.5f,10.5f,14,5,13f);
                            star.AddBezier(5,13f,10.5f,12,12f,10.5f,13f,5);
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
            int x=label.Width-size.Width-16, y=(label.Height-8)/2;
            if(x<4)return;
            g.SmoothingMode=SmoothingMode.AntiAlias;
            Color live=Tone("live",IsDark?"#30D158":"#248A3D");
            using(var halo=new SolidBrush(Color.FromArgb(42,live)))g.FillEllipse(halo,x-3,y-3,14,14);
            using(var dot=new SolidBrush(live))g.FillEllipse(dot,x,y,8,8);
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
                using(var bg=new SolidBrush(Wash))g.FillPath(bg,tile);
                using(var p=new Pen(Accent,1.6f))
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
        r.Inflate(-4, -2);
        if (selected) {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            e.Graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
            using (var path = Shape(r, 9))
            using (var b = new SolidBrush(Wash))
                e.Graphics.FillPath(b, path);
            using (var accent = Shape(new Rectangle(r.Left + 2, r.Top + 8, 3, Math.Max(10, r.Height - 16)), 2))
            using (var ab = new SolidBrush(Accent))
                e.Graphics.FillPath(ab, accent);
        }
        string raw = list.GetItemText(list.Items[e.Index]);
        bool isDir = raw.StartsWith("›  ");
        bool isFileEntry = !isDir && raw.StartsWith("   ");
        if (isDir || isFileEntry) {
            string clean = raw.Substring(3);
            float sz = Math.Min(r.Height - 8, 15f * Density);
            string kind = isDir ? "folderFill" : (clean.EndsWith(".png", StringComparison.OrdinalIgnoreCase) || clean.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase) || clean.EndsWith(".jpeg", StringComparison.OrdinalIgnoreCase) ? "photo" : "file");
            Color icoCol = isDir ? Accent : (selected ? Accent : Tone("muted", "#6E6E73"));
            BridgeIcons.Draw(e.Graphics, kind, new RectangleF(r.Left + 10, r.Top + (r.Height - sz) / 2f, sz, sz), icoCol);
            int tx = r.Left + 10 + (int)Math.Ceiling(sz + 7 * Density);
            BridgeGlass.DrawLine(e.Graphics, clean, list.Font, new Rectangle(tx, r.Top, Math.Max(1, r.Right - tx - 8), r.Height), selected ? Accent : Ink);
            return;
        }
        r.Inflate(-11, 0);
        BridgeGlass.DrawLine(e.Graphics, raw, list.Font, r,
            selected ? Accent : Ink);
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
            BridgeAppearance.SyncWindowTheme((Form)container, IsDark);
            if(container.BackColor.ToArgb()==SystemColors.Control.ToArgb())container.BackColor=Tone("canvas",IsDark?"#1C1C1E":"#F5F5F7");
            container.ForeColor=Ink;
        }
        EnableDoubleBuffer(container);
        var children = new Control[container.Controls.Count];
        container.Controls.CopyTo(children, 0);
        foreach (Control c in children) {
            if (c is BridgeRefreshButton || c is BridgeMeterArrow || c is BridgeMeterCard || c is BridgeMeterCounter || c is BridgeProgressBar || c is BridgeFilmstrip) continue;
            if (c is BridgeLogView) { c.BackColor=Paper; c.ForeColor=Ink; continue; }
            if (c is BridgeSearch) continue;
            if(c is NumericUpDown || c is ListView){
                c.BackColor=Paper;c.ForeColor=Ink;
                if(c is NumericUpDown)((NumericUpDown)c).BorderStyle=BorderStyle.None;
                else ((ListView)c).BorderStyle=BorderStyle.None;
                continue;
            }
            var button = c as Button;
            if (button != null) {
                var bb = button as BridgeButton;
                bool isNav = (bb != null && bb.IsNav) || (button.TextImageRelation==TextImageRelation.ImageBeforeText && button.FlatAppearance.BorderSize==0);
                if(isNav){
                    Round(c,10,false);continue;
                }
                bool primary = (bb != null && bb.IsPrimary) || button.BackColor.ToArgb()==Accent.ToArgb();
                button.FlatStyle=FlatStyle.Flat;
                button.FlatAppearance.BorderSize = 0;
                if(!primary){
                    if(button.BackColor.ToArgb()==SystemColors.Control.ToArgb() || button.BackColor==Color.White)button.BackColor=Paper;
                    button.FlatAppearance.MouseOverBackColor=Tone("hover",IsDark?"#3A3A3F":"#E7E7EC");
                    button.FlatAppearance.MouseDownBackColor=Wash;
                }
                Round(c, (bb != null && bb.IsPill) ? Math.Max(10, c.Height/2) : 10, false);
            } else if (c is Label || c is CheckBox || c is TableLayoutPanel) {
                EnableDoubleBuffer(c);
                c.BackColor = Color.Transparent;
            } else if (c is PictureBox) {
                Round(c, 12, true);
            } else if (c is ListBox) {
                EnableDoubleBuffer(c);
                if(c.BackColor.ToArgb()!=Tone("well",IsDark?"#242426":"#EBEBF0").ToArgb())c.BackColor=Paper;
                c.ForeColor=Ink;
                if (!(c is CheckedListBox)) {
                    var list = (ListBox)c;
                    list.HorizontalScrollbar = false;
                    list.DrawMode = DrawMode.OwnerDrawFixed;
                    list.ItemHeight = (int)Math.Round(38*Density);
                    list.DrawItem += DrawService;
                }
                Round(c, 12, false);
            } else if (c is ComboBox || c is TextBox) {
                var box = c as TextBox;
                if (box == null) ((ComboBox)c).FlatStyle = FlatStyle.Flat;
                var frame = new Panel();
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
                int inset = box == null ? 6 : 10;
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
    public static void SyncWindowTheme(Form form, bool dark){
        if(form==null)return;
        EventHandler apply=delegate{
            if(!form.IsHandleCreated)return;
            int flag=dark?1:0;
            try {
                if(DwmSetWindowAttribute(form.Handle,20,ref flag,4)!=0)
                    DwmSetWindowAttribute(form.Handle,19,ref flag,4);
            } catch(DllNotFoundException){}
        };
        if(form.IsHandleCreated)apply(null,null);
        else form.HandleCreated+=apply;
    }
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
                    temp[index]=(a/11<<24)|(r/11<<16)|(g/11<<8)|(b/11);
                }
                var swap=pixels;pixels=temp;temp=swap;
            }
            Marshal.Copy(pixels,0,data.Scan0,pixels.Length);
        } finally {result.UnlockBits(data);}
        return result;
    }
    static Color color=Color.FromArgb(245,245,247);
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
        using(var veil=new SolidBrush(Color.FromArgb(255-strength*(BridgeGlass.UseFrost?160:255)/100,BridgeGlass.UseFrost?BridgeGlass.Tone("frost","#F5F6F9"):BridgeGlass.Paper)))g.FillRectangle(veil,r);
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
            var save=new BridgeButton{Text="保存",DialogResult=DialogResult.OK,IsPrimary=true};save.SetBounds(293,300,115,43);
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
            reset.Click+=delegate{source="";color=Color.FromArgb(245,245,247);mix.Value=38;effects.SelectedIndex=0;load();};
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
