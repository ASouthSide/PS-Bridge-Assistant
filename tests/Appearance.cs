using System;
using System.IO;
using System.Windows.Forms;
using System.Drawing;
using System.Linq;
using System.Collections.Generic;

class AppearanceChecks {
    static IEnumerable<Control> All(Control root){
        foreach(Control c in root.Controls){
            yield return c;
            foreach(var child in All(c))yield return child;
        }
    }
    [STAThread] static int Main(){
        Console.OutputEncoding=new System.Text.UTF8Encoding(false);
        string dir=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"PSBridge-Appearance-"+Guid.NewGuid().ToString("N"))).FullName;
        Environment.SetEnvironmentVariable("LOCALAPPDATA",dir);
        string path=Path.Combine(dir,"PS-GPT-Bridge","appearance.txt"), image=Path.Combine(dir,"fixture.png");
        try{
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            using(var bitmap=new Bitmap(600,300)){
                using(var g=Graphics.FromImage(bitmap)){g.Clear(Color.Navy);g.FillEllipse(Brushes.Coral,80,40,360,180);}
                bitmap.Save(image,System.Drawing.Imaging.ImageFormat.Png);
            }
            File.WriteAllLines(path,new[]{"-1","1","54",image});
            Application.EnableVisualStyles();
            using(var owner=new Form{ShowInTaskbar=false,Opacity=0})
            using(var timer=new Timer{Interval=150}){
                owner.Show(); BridgeAppearance.RoundWindow(owner);
                int phase=0;
                var signatures=new HashSet<int>();
                Exception failure=null;
                timer.Tick+=(sender,args)=>{
                    var editor=Application.OpenForms.Cast<Form>().FirstOrDefault(f=>f.Text=="背景与效果");
                    if(editor==null)return;
                    try{
                        var menu=All(editor).OfType<ComboBox>().Single();
                        var preview=editor.Controls.OfType<Panel>().OrderByDescending(p=>p.Width).First();
                        if(phase<4){
                            menu.SelectedIndex=phase++;
                            using(var b=new Bitmap(preview.Width,preview.Height)){
                                preview.DrawToBitmap(b,preview.ClientRectangle);
                                int hash=17;
                                for(int x=5;x<b.Width-3;x+=5)hash=unchecked(hash*31+b.GetPixel(x,b.Height/2).ToArgb());
                                signatures.Add(hash);
                            }
                        }else{
                            editor.Controls.OfType<TrackBar>().First().Value=43;
                            timer.Stop();editor.Controls.OfType<Button>().First(b=>b.Text=="保存").PerformClick();
                        }
                    }catch(Exception e){failure=e;timer.Stop();editor.Close();}
                };
                timer.Start();BridgeAppearance.Edit(owner);
                if(failure!=null)throw failure;
                var lines=File.ReadAllLines(path);
                if(signatures.Count!=4||lines[1]!="3"||lines[2]!="43"||lines[3]!=image)throw new Exception("preview or save failed: "+signatures.Count);
                Console.WriteLine("PASS four backgrounds, custom photo, effect strength and save");
                owner.Close();
            }
            return 0;
        }catch(Exception e){Console.Error.WriteLine(e);return 1;}
        finally{File.Delete(path);File.Delete(image);Directory.Delete(Path.GetDirectoryName(path));Directory.Delete(dir);}
    }
}