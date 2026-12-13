using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
class Icons {
 static byte[] Draw(int size,bool panel) {
  using(var b=new Bitmap(size,size)) using(var g=Graphics.FromImage(b)) using(var p=new GraphicsPath()) using(var mem=new MemoryStream()) {
   g.SmoothingMode=SmoothingMode.AntiAlias;g.ScaleTransform(size/256f,size/256f);
   p.AddArc(4,4,112,112,180,90);p.AddArc(140,4,112,112,270,90);p.AddArc(140,140,112,112,0,90);p.AddArc(4,140,112,112,90,90);p.CloseFigure();
   using(var bg=new LinearGradientBrush(new Point(28,4),new Point(209,245),Color.FromArgb(panel?20:42, panel?204:151,244),Color.FromArgb(39,45,179)))g.FillPath(bg,p);
   using(var pen=new Pen(Color.White,19)) {
    pen.StartCap=pen.EndCap=LineCap.Round;
    g.DrawLine(pen,47,178,209,178);
    g.DrawBezier(pen,66,176,76,70,176,70,190,176);
    g.DrawLine(pen,67,166,67,197);g.DrawLine(pen,189,166,189,197);
    g.DrawLine(pen,128,135,128,171);
   }
   if(panel) {
    g.FillPolygon(Brushes.White,new[]{new Point(180,25),new Point(190,54),new Point(218,64),new Point(190,74),new Point(180,102),new Point(170,74),new Point(142,64),new Point(170,54)});
   } else {
    g.FillEllipse(Brushes.White,109,38,38,38);
    using(var c=new SolidBrush(Color.FromArgb(124,247,251))) {g.FillEllipse(c,52,67,27,27);g.FillEllipse(c,177,67,27,27);}
   }
   b.Save(mem,ImageFormat.Png);return mem.ToArray();
  }
 }
 static void Main(){
  File.WriteAllBytes("panel/panel-icon.png",Draw(64,true));
  File.WriteAllBytes("panel/panel-small.png",Draw(23,true));
  var sizes=new[]{16,24,32,48,64,128,256};
  using(var w=new BinaryWriter(File.Create("bridge.ico"))){
   w.Write((short)0);w.Write((short)1);w.Write((short)sizes.Length);
   int offset=6+sizes.Length*16;var images=new byte[sizes.Length][];
   for(int i=0;i<sizes.Length;i++){int n=sizes[i];var bytes=images[i]=Draw(n,false);w.Write((byte)n);w.Write((byte)n);w.Write((short)0);w.Write((short)1);w.Write((short)32);w.Write(bytes.Length);w.Write(offset);offset+=bytes.Length;}
   foreach(var data in images)w.Write(data);
  }
 }
}
