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
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern uint GetClipboardSequenceNumber();
    static void CheckKey(Form owner){
        using(var frame=new Panel{Width=240,Height=40})
        using(var field=new BridgeKeyField{UseSystemPasswordChar=true,Text="synthetic-test",Width=160}){
            owner.Controls.Add(frame);frame.Controls.Add(field);
            var eye=new BridgeEye(field,frame);
            BridgeMotion.Enabled=false;
            foreach(bool hide in new[]{true,false}){
                if(!hide)eye.PerformClick();
                if(field.UseSystemPasswordChar!=hide)throw new Exception("Reveal test failed");
                field.SelectAll();
                uint before=GetClipboardSequenceNumber();
                field.Copy();field.Cut();
                if(field.Text!="synthetic-test" || GetClipboardSequenceNumber()!=before)throw new Exception("Clipboard export");
                foreach(var keys in new[]{Keys.Control|Keys.C,Keys.Control|Keys.X,Keys.Control|Keys.Insert,Keys.Shift|Keys.Delete}){
                    var msg=Message.Create(field.Handle,0x100,IntPtr.Zero,IntPtr.Zero);
                    var method=typeof(BridgeKeyField).GetMethod("ProcessCmdKey",System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic);
                    if(!(bool)method.Invoke(field,new object[]{msg,keys}))throw new Exception("Shortcut allowed");
                }
            }
            BridgeMotion.Enabled=true;
            Console.WriteLine("PASS masked and visible key, native copy/cut and 4 shortcuts, clipboard unchanged");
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
                CheckKey(owner);
                using(var gallery=new Panel{Size=new Size(280,200)}){
                    owner.Controls.Add(gallery);
                    BridgeFeedback.Recycled(gallery,"已提交清理请求");
                    var first=gallery.Controls["CacheFeedback"];
                    if(first==null||!first.Visible)throw new Exception("No cache feedback");
                    BridgeFeedback.Recycled(gallery,"已提交清理请求");
                    var current=gallery.Controls["CacheFeedback"];
                    if(!first.IsDisposed||gallery.Controls.Count!=1||!current.Visible)throw new Exception("Feedback overlap");
                    System.Threading.Thread.Sleep(250);
                    Application.DoEvents();
                    if(current.IsDisposed||!current.Visible)throw new Exception("Lost feedback after refresh");
                    var frames=new HashSet<int>();
                    for(int tick=0;tick<50;tick++){
                        Application.DoEvents();
                        using(var img=new Bitmap(current.Width,current.Height)){
                            current.DrawToBitmap(img,current.ClientRectangle);
                            int hash=1;
                            for(int y=5;y<img.Height*3/4;y+=3)for(int x=5;x<img.Width;x+=3)
                                hash=unchecked(hash*31+img.GetPixel(x,y).ToArgb());
                            frames.Add(hash);
                        }
                        System.Threading.Thread.Sleep(22);
                    }
                    if(BridgeMotion.Active && frames.Count<4)throw new Exception("Static feedback");
                    gallery.Hide();
                    if(!current.IsDisposed)throw new Exception("Leaked feedback");
                    Console.WriteLine("PASS centered cleanup feedback, restart, hide and "+frames.Count+" frames");
                }
                BridgeGlass.LoadDesign(Path.GetFullPath("panel"));
                using(var font=new Font("Microsoft YaHei UI",10))
                using(var menu=new ContextMenuStrip{Font=font}){
                    BridgeGlass.Menu(menu);
                    foreach(var title in new[]{"打开 PS Bridge","打开交接目录","问题反馈","重启 PS Bridge","退出"})menu.Items.Add(title);
                    foreach(bool native in new[]{false,true}){
                        BridgeGlass.Native=native;
                        menu.Items[2].Enabled=false;
                        menu.Show(new Point(-2000,-2000));Application.DoEvents();
                        menu.Items[1].Select();menu.Refresh();
                        if(menu.Region==null || menu.Region.IsVisible(0,0)||!menu.Region.IsVisible(menu.Width/2,menu.Height/2))throw new Exception("Menu shape");
                        if(!menu.Items[1].Selected)throw new Exception("Menu selection");
                        using(var imageMenu=new Bitmap(menu.Width,menu.Height)){
                            menu.DrawToBitmap(imageMenu,menu.ClientRectangle);
                            foreach(ToolStripItem item in menu.Items){
                                Color ink=!item.Enabled?BridgeGlass.Tone("muted","#637083"):item.Selected?BridgeGlass.Accent:BridgeGlass.Ink;
                                int pixels=0;
                                for(int x=item.Bounds.Left+8;x<Math.Min(imageMenu.Width,item.Bounds.Right-8);x++)
                                for(int y=item.Bounds.Top+3;y<Math.Min(imageMenu.Height,item.Bounds.Bottom-3);y++){
                                    var p=imageMenu.GetPixel(x,y);
                                    if(Math.Abs(p.R-ink.R)+Math.Abs(p.G-ink.G)+Math.Abs(p.B-ink.B)<60)pixels++;
                                }
                                if(!SystemInformation.HighContrast && pixels<12)throw new Exception("Missing menu ink: "+item.Text);
                            }
                            var shots=Environment.GetEnvironmentVariable("PSBRIDGE_TEST_SHOTS");
                            if(shots!=null)imageMenu.Save(Path.Combine(shots,native?"warm-menu.png":"uniform-menu.png"));
                        }
                        menu.Close();
                    }
                    BridgeGlass.Native=false;
                    Console.WriteLine("PASS rounded 5-item tray menu, both themes, normal / selected / disabled text");
                }
                using(var panel=new Panel{Width=260,Height=44,BackColor=Color.White})
                using(var toggle=new BridgeToggle{Text="在概览和插件中显示用量",Width=230,Height=36}){
                    owner.Controls.Add(panel);panel.Controls.Add(toggle);
                    BridgeGlass.Style(panel);BridgeMotion.Enabled=false;
                    using(var bitmap=new Bitmap(toggle.Width,toggle.Height)){
                        for(int i=0;i<10;i++){
                            toggle.Checked=!toggle.Checked;
                            using(var g=Graphics.FromImage(bitmap))g.Clear(Color.Magenta);
                            toggle.DrawToBitmap(bitmap,toggle.ClientRectangle);
                            if(bitmap.GetPixel(100,2).ToArgb()!=Color.White.ToArgb())throw new Exception("Toggle background not cleared");
                        }
                    }
                    BridgeMotion.Enabled=true;
                }
                int phase=0;
                var signatures=new HashSet<int>();
                Exception failure=null;
                timer.Tick+=(sender,args)=>{
                    var editor=Application.OpenForms.Cast<Form>().FirstOrDefault(f=>f.Text=="背景与效果");
                    if(editor==null)return;
                    try{
                        var controls=editor.Controls.Cast<Control>().Where(c=>c.Visible).ToArray();
                        foreach(var a in controls){
                            if(!editor.ClientRectangle.Contains(a.Bounds))throw new Exception("Outside background editor: "+a.Name);
                            foreach(var b in controls)if(a!=b && a.Bounds.IntersectsWith(b.Bounds))
                                throw new Exception("Overlapping background controls: "+a.GetType()+" / "+b.GetType());
                        }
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