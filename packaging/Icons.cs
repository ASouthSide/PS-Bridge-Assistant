using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
public static class Icons {
 static byte[] Draw(int size,bool dock) {
  using(var b=new Bitmap(size,size)) using(var g=Graphics.FromImage(b)) using(var p=new GraphicsPath()) using(var mem=new MemoryStream()) {
   g.SmoothingMode=SmoothingMode.AntiAlias;
   float inset=dock?size/23f:0;
   if(dock)g.PixelOffsetMode=PixelOffsetMode.HighQuality;
   g.TranslateTransform(inset,inset);
   g.ScaleTransform((size-2*inset)/256f,(size-2*inset)/256f);
   p.AddArc(4,4,112,112,180,90);p.AddArc(140,4,112,112,270,90);p.AddArc(140,140,112,112,0,90);p.AddArc(4,140,112,112,90,90);p.CloseFigure();
   using(var bg=new LinearGradientBrush(new Point(28,4),new Point(209,245),Color.FromArgb(42,151,244),Color.FromArgb(39,45,179)))g.FillPath(bg,p);
   using(var pen=new Pen(Color.White,19)) {
    pen.StartCap=pen.EndCap=LineCap.Round;
    g.DrawLine(pen,47,178,209,178);
    g.DrawBezier(pen,66,176,76,70,176,70,190,176);
    g.DrawLine(pen,67,166,67,197);g.DrawLine(pen,189,166,189,197);
    g.DrawLine(pen,128,135,128,171);
   }
   g.FillEllipse(Brushes.White,109,38,38,38);
   using(var c=new SolidBrush(Color.FromArgb(124,247,251))) {g.FillEllipse(c,52,67,27,27);g.FillEllipse(c,177,67,27,27);}
   b.Save(mem,ImageFormat.Png);return mem.ToArray();
  }
 }
 public static void DrawPanel(string folder){
  File.WriteAllBytes(Path.Combine(folder,"panel-icon.png"),Draw(64,false));
  File.WriteAllBytes(Path.Combine(folder,"panel-small.png"),Draw(23,true));
  var high=Draw(46,true);
  File.WriteAllBytes(Path.Combine(folder,"panel-small_x2.png"),high);
  File.WriteAllBytes(Path.Combine(folder,"panel-small@2X.png"),high);
 }
 static void Main(){
  DrawPanel("panel");
  var sizes=new[]{16,24,32,48,64,128,256};
  using(var w=new BinaryWriter(File.Create("bridge.ico"))){
   w.Write((short)0);w.Write((short)1);w.Write((short)sizes.Length);
   int offset=6+sizes.Length*16;var images=new byte[sizes.Length][];
   for(int i=0;i<sizes.Length;i++){int n=sizes[i];var bytes=images[i]=Draw(n,false);w.Write((byte)n);w.Write((byte)n);w.Write((short)0);w.Write((short)1);w.Write((short)32);w.Write(bytes.Length);w.Write(offset);offset+=bytes.Length;}
   foreach(var data in images)w.Write(data);
  }
 }
}
