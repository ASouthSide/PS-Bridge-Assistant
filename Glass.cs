using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using System.Runtime.InteropServices;

public sealed class BridgeLabel : Label {
    public BridgeLabel() { UseCompatibleTextRendering = true; }
    protected override void OnPaint(PaintEventArgs e) {
        var state = e.Graphics.Save();
        try {
            e.Graphics.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
            base.OnPaint(e);
        } finally { e.Graphics.Restore(state); }
    }
}

// Use the standard selectable edit control with a grayscale GDI font. Keeping this
// local avoids changing the system's ClearType preference or the form's DPI mode.
public sealed class BridgeLogView : RichTextBox {
    static readonly System.Text.RegularExpressions.Regex Header = new System.Text.RegularExpressions.Regex(
        @"^(?:\[\d{4}-\d\d-\d\d [^\]]+\]\s*)?\[(ERROR|SUCCESS|INFO)\]\s*(?:(?:ps bridge|psgpt)-\d+-[a-f0-9]+\s*·\s*)?",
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
        ForeColor = Color.FromArgb(29, 29, 31);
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

// Lightweight, locally painted Apple-inspired surfaces with smooth anti-aliased rendering.
public static class BridgeGlass {
    static readonly System.Reflection.PropertyInfo DoubleBufferedProp =
        typeof(Control).GetProperty("DoubleBuffered", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic);

    public static void EnableDoubleBuffer(Control c) {
        if (c == null || DoubleBufferedProp == null) return;
        try { DoubleBufferedProp.SetValue(c, true, null); } catch {}
    }

    static GraphicsPath Shape(Rectangle rect, int radius) {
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
        if (line) c.Paint += delegate(object sender, PaintEventArgs e) {
            if (c.Width < 3 || c.Height < 3) return;
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            bool focused = c.ContainsFocus;
            using (var outline = Shape(new Rectangle(0, 0, c.Width - 1, c.Height - 1), radius))
            using (var pen = new Pen(focused ? Color.FromArgb(0, 122, 255) : Color.FromArgb(212, 219, 230), focused ? 1.6f : 1.0f))
                g.DrawPath(pen, outline);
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
            if(!card && BridgeAppearance.Paint(g,c.ClientRectangle))return;
            using (var b = new LinearGradientBrush(c.ClientRectangle,
                card ? Color.White : Color.FromArgb(244, 246, 251),
                card ? Color.FromArgb(250, 251, 254) : Color.FromArgb(238, 242, 249), 135f))
                g.FillRectangle(b, c.ClientRectangle);
            if (!card) {
                Glow(g, new Rectangle(w / 2, -h / 2, w, h), Color.FromArgb(88, 178, 216, 255));
                Glow(g, new Rectangle(-w / 3, h / 3, w, h), Color.FromArgb(68, 186, 234, 242));
                Glow(g, new Rectangle(w / 2, h / 2, w, h), Color.FromArgb(72, 214, 206, 255));
            } else if (w > 8 && h > 8) {
                using (var sheen = new LinearGradientBrush(new Rectangle(0, 0, w, Math.Min(36, h)),
                    Color.FromArgb(22, 255, 255, 255), Color.Transparent, 90f))
                    g.FillRectangle(sheen, 0, 0, w, Math.Min(36, h));
            }
        };
        c.SizeChanged += delegate { c.Invalidate(); };
        if (card) Round(c, 16, true);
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
            using (var b = new SolidBrush(Color.FromArgb(220, 235, 255)))
                e.Graphics.FillPath(b, path);
            using (var accent = Shape(new Rectangle(r.Left + 2, r.Top + 8, 3, Math.Max(10, r.Height - 16)), 2))
            using (var ab = new SolidBrush(Color.FromArgb(0, 122, 255)))
                e.Graphics.FillPath(ab, accent);
        }
        r.Inflate(-11, 0);
        TextRenderer.DrawText(e.Graphics, list.GetItemText(list.Items[e.Index]), list.Font, r,
            selected ? Color.FromArgb(0, 102, 214) : Color.FromArgb(29, 29, 31),
            TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix);
    }

    public static void Style(Control container) {
        if(container is Form)BridgeAppearance.RoundWindow((Form)container);
        EnableDoubleBuffer(container);
        var children = new Control[container.Controls.Count];
        container.Controls.CopyTo(children, 0);
        foreach (Control c in children) {
            if (c is BridgeLogView) continue;
            var button = c as Button;
            if (button != null) {
                bool outline = button.FlatAppearance.BorderSize > 0;
                button.FlatAppearance.BorderSize = 0;
                Round(c, 10, outline);
                c.Paint += delegate(object sender, PaintEventArgs e) {
                    if (c.Width < 5 || c.Height < 5) return;
                    var g = e.Graphics;
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    var r = new Rectangle(1, 1, c.Width - 2, Math.Max(4, c.Height / 2));
                    using (var b = new LinearGradientBrush(r, Color.FromArgb(36, 255, 255, 255), Color.Transparent, 90f))
                    using (var path = Shape(r, 9)) g.FillPath(b, path);
                };
            } else if (c is Label || c is CheckBox || c is TableLayoutPanel) {
                EnableDoubleBuffer(c);
                c.BackColor = Color.Transparent;
            } else if (c is PictureBox) {
                Round(c, 14, true);
            } else if (c is ListBox) {
                EnableDoubleBuffer(c);
                if (!(c is CheckedListBox)) {
                    var list = (ListBox)c;
                    list.HorizontalScrollbar = false;
                    list.DrawMode = DrawMode.OwnerDrawFixed;
                    list.ItemHeight = 40;
                    list.DrawItem += DrawService;
                }
                Round(c, 12, false);
            } else if (c is ComboBox || c is TextBox) {
                var box = c as TextBox;
                if (box == null) ((ComboBox)c).FlatStyle = FlatStyle.Flat;
                var frame = new Panel();
                frame.SetBounds(c.Left, c.Top - 4, c.Width, c.Height + 8);
                frame.BackColor = Color.White;
                frame.TabIndex = c.TabIndex;
                frame.Anchor = c.Anchor;
                container.Controls.Add(frame);
                if (box != null) box.BorderStyle = BorderStyle.None;
                frame.Controls.Add(c);
                int inset = box == null ? 6 : 9;
                c.SetBounds(inset, (frame.Height - c.Height) / 2, frame.Width - 2 * inset, c.Height);
                c.Anchor = AnchorStyles.Left | AnchorStyles.Top | AnchorStyles.Right;
                c.GotFocus += delegate { frame.Invalidate(); };
                c.LostFocus += delegate { frame.Invalidate(); };
                Round(frame, 10, true);
            }
            if (c.HasChildren && !(c is ComboBox)) Style(c);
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
    static Bitmap photo;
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
        if(photo!=null)photo.Dispose();photo=next;
    }
    public static bool Paint(Graphics g,Rectangle r){
        if(effect==0)return false;
        g.Clear(color);
        if(photo!=null){
            float scale=Math.Max((float)r.Width/photo.Width,(float)r.Height/photo.Height);
            float w=photo.Width*scale,h=photo.Height*scale;
            g.InterpolationMode=InterpolationMode.HighQualityBicubic;
            g.DrawImage(photo,(r.Width-w)/2,(r.Height-h)/2,w,h);
        }
        using(var veil=new SolidBrush(Color.FromArgb(255-strength*255/100,Color.White)))g.FillRectangle(veil,r);
        if(effect==2)using(var b=new LinearGradientBrush(r,Color.FromArgb(108,255,255,255),Color.FromArgb(64,136,184,255),45f))g.FillRectangle(b,r);
        return true;
    }
    public static void Edit(Form owner){
        var saved=source;var oldColor=color;var oldMode=effect;var oldStrength=strength;
        using(var win=new Form{Text="背景与效果",Font=owner.Font,Icon=owner.Icon,ClientSize=new Size(430,370),StartPosition=FormStartPosition.CenterParent,
            MinimizeBox=false,MaximizeBox=false,FormBorderStyle=FormBorderStyle.FixedDialog,AutoScaleMode=AutoScaleMode.Dpi}){
            var preview=new Panel();preview.SetBounds(22,20,386,125);BridgeGlass.Surface(preview,false);BridgeGlass.Round(preview,14,true);
            var pick=new Button{Text="本地图片"};pick.SetBounds(22,158,117,38);
            var tint=new Button{Text="选择底色"};tint.SetBounds(149,158,117,38);
            var clear=new Button{Text="移除背景图"};clear.SetBounds(276,158,132,38);
            var effects=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList};
            effects.Items.AddRange(new object[]{"默认柔光","原色","柔光渐变","磨砂模糊"});effects.SelectedIndex=effect;effects.SetBounds(22,215,145,38);
            var label=new Label();label.SetBounds(181,215,220,28);
            var mix=new TrackBar{Maximum=80,Value=strength,TickStyle=TickStyle.None};mix.SetBounds(172,241,233,35);
            var save=new Button{Text="保存",DialogResult=DialogResult.OK};save.SetBounds(293,300,115,43);
            var cancel=new Button{Text="取消",DialogResult=DialogResult.Cancel};cancel.SetBounds(173,300,110,43);
            var reset=new Button{Text="恢复默认"};reset.SetBounds(22,300,115,43);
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
            refresh();BridgeGlass.Style(win);win.CancelButton=cancel;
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
