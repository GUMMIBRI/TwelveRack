using System;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Runtime.InteropServices;
namespace Eleven {
internal sealed class Window : Form {
    [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
    readonly Color bg=Color.FromArgb(21,25,30),panel=Color.FromArgb(35,42,49),light=Color.FromArgb(225,232,237),orange=Color.FromArgb(253,171,83);
    Label device,file,stock,msg;
    Button browse,refresh,install,rescue,test;
    ProgressBar progress;
    RichTextBox log;
    Info info;
    Image chosen;
    bool busy,backup,failure;
    StreamWriter journal;
    string home=AppDomain.CurrentDomain.BaseDirectory;
    Label Write(string s,int x,int y,int w,int h,float size,Color fg){
        var l=new Label{Text=s,Left=x,Top=y,Width=w,Height=h,Font=new Font("Segoe UI",size,FontStyle.Regular),ForeColor=fg,AutoEllipsis=true,UseMnemonic=false};
        Controls.Add(l);return l;
    }
    Button Btn(string s,int x,int y,int w,bool primary,EventHandler handler){
        var t=new Button{Text=s,Left=x,Top=y,Width=w,Height=39,FlatStyle=FlatStyle.Flat,Cursor=Cursors.Hand,
            BackColor=primary?orange:panel,ForeColor=primary?bg:light,Font=new Font("Segoe UI",10,FontStyle.Bold)};
        t.FlatAppearance.BorderSize=0;t.Click+=handler;Controls.Add(t);return t;
    }
    void State(){
        browse.Enabled=refresh.Enabled=!busy;
        test.Enabled=!busy && chosen!=null;
        rescue.Enabled=!busy && info!=null && backup;
        install.Enabled=!busy && !failure && chosen!=null && chosen.Hash!=Image.Stock && info!=null && !info.Boot && backup;
    }
    void Tell(string s,int pct){
        if(InvokeRequired){BeginInvoke(new Action<string,int>(Tell),s,pct);return;}
        string line=DateTime.Now.ToString("HH:mm:ss")+"   "+s;
        log.AppendText(line+Environment.NewLine);log.ScrollToCaret();
        if(pct>=0){progress.Value=pct;msg.Text=s;}
    }
    void Look(){
        info=null;backup=false;
        try{var x=Image.Rescue();backup=true;stock.Text="Stock 2.0.1   /   Backup verified";stock.ForeColor=Color.Aquamarine;}
        catch(Exception e){stock.Text="Backup unavailable";stock.ForeColor=Color.Salmon;Tell(e.Message,-1);}
        try{info=Transfer.Probe();device.Text=info.Boot?"Update mode    /    Stock recovery only":"Connected    /    Revision "+info.Version.ToString("X4")+"    /    "+info.Block+" bytes";device.ForeColor=Color.Aquamarine;Tell(info.ToString(),-1);}
        catch(Exception e){device.Text="Offline    /    Check USB or test a file";device.ForeColor=Color.Salmon;Tell(e.Message,-1);}
        State();
    }
    void SelectFile(string path){
        chosen=null;file.Text="No file selected";State();
        try{
            var x=Image.Load(path);chosen=x;
            file.Text=x.ToString();Tell("Verified file structure and checksums. SHA-256 "+x.Hash,-1);
            if(x.Hash==Image.Stock)Tell("Use Restore stock for this image.",-1);
            if(x.Hash==Image.T1)Tell("T1 has 36 distinct models and four repeat slots. Boot and audio untested.",-1);
            if(x.Hash!=Image.Stock && x.Hash!=Image.T1)Tell("Custom file. Its code and compatibility have not been verified.",-1);
        }catch(Exception e){Tell(e.Message,-1);}
        State();
    }
    async void Simulate(){
        if(busy||chosen==null)return;
        busy=true;State();var img=chosen;Tell("Testing transfer without USB...",0);
        try{await Task.Run(()=>Bench.Run(img));Tell("Simulation passed. No device write. Boot and sound remain untested.",100);}
        catch(Exception e){Tell(e.Message,0);chosen=null;file.Text="File failed offline checks";}
        finally{busy=false;State();}
    }
    async void Send(bool restore){
        if(busy||info==null)return;
        Image img;
        try{var original=Image.Rescue();img=restore?original:chosen;}
        catch(Exception e){Tell(e.Message,-1);return;}
        if(img==null||(!restore&&(info.Boot||failure)))return;
        var expected=info;
        string what=restore?"Restore stock 2.0.1":"Install experimental firmware";
        string warning=img.Name+"\nSHA-256  "+img.Hash+"\n\n"+expected+"\n\nThis can erase rigs or prevent startup. USB recovery depends on the rack still appearing in Windows. A version match cannot verify the model list.\n\nBack up rigs and IRs. Close audio and MIDI apps. Mute outputs. Use direct USB, stable power and keep the PC awake. Do not unplug during the transfer or restart.\n\n"+what+" now?";
        if(MessageBox.Show(this,warning,what,MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
        busy=true;State();
        Transfer tx=null;
        try{
            string dir=Path.Combine(home,"Logs");Directory.CreateDirectory(dir);
            using(journal=new StreamWriter(Path.Combine(dir,DateTime.Now.ToString("yyyyMMdd-HHmmss-fff")+".log"),false)){
                journal.AutoFlush=true;
                journal.WriteLine(img.Name+" "+img.Hash+" "+expected);
                Tell("Checking USB and preparing transfer...",0);
                await Task.Run(()=>{
                    try{
                        if(SetThreadExecutionState(0x80000001)==0)throw new IOException("Cannot prevent system sleep.");
                        tx=new Transfer(Transfer.Open,Thread.Sleep,(s,n)=>{
                            try{journal.WriteLine(DateTime.Now.ToString("O")+" "+s);}catch(IOException){}
                            Tell(s,n);
                        });
                        tx.Run(img,expected,restore);
                    }catch(Exception ex){try{journal.WriteLine(ex.ToString());}catch(IOException){}throw;}
                    finally{SetThreadExecutionState(0x80000000);}
                });
                failure=false;
            }
        }catch(Exception ex){
            failure=tx!=null && tx.Started;
            Tell(ex.Message,-1);
            msg.Text=failure?"Stopped. Keep power and USB connected. Check the log and refresh USB.":"Stopped before writing. Check the log.";
        }finally{info=null;device.Text="Refresh USB to check the rack";busy=false;State();}
    }
    Window(string path){
        Text="Eleven Rack   /   USB Uploader     ·     Experimental";BackColor=bg;ForeColor=light;
        AutoScaleMode=AutoScaleMode.Dpi;ClientSize=new Size(790,556);
        FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;
        Write("ELEVEN RACK    /    USB UPLOADER",22,17,480,33,16,orange);
        stock=Write("",490,23,286,26,10,light);
        device=Write("Checking USB...",24,74,572,29,12,light);
        refresh=Btn("Refresh USB",600,63,164,false,(s,e)=>Look());
        file=Write("Choose an Eleven Rack .dfu file",24,132,568,48,11,light);
        browse=Btn("Choose firmware",600,122,164,false,(s,e)=>{
            using(var d=new OpenFileDialog{Filter="Eleven Rack firmware (*.dfu)|*.dfu|All files|*.*",InitialDirectory=home}){
                if(d.ShowDialog(this)==DialogResult.OK)SelectFile(d.FileName);
            }
        });
        Write("Hardware untested. Recovery requires a working USB interface. Back up rigs first.",24,188,740,29,11,orange);
        test=Btn("Simulate transfer",24,228,176,false,(s,e)=>Simulate());
        rescue=Btn("Restore stock",390,228,166,false,(s,e)=>Send(true));
        install=Btn("Install firmware...",568,228,196,true,(s,e)=>Send(false));
        progress=new ProgressBar{Left=24,Top=291,Width=740,Height=10,Maximum=100};Controls.Add(progress);
        msg=Write("Choose a file and simulate its transfer before installing.",24,314,746,42,10,light);
        log=new RichTextBox{Left=24,Top=357,Width=740,Height=176,ReadOnly=true,BackColor=panel,ForeColor=light,BorderStyle=BorderStyle.None,Font=new Font("Consolas",10),DetectUrls=false};
        Controls.Add(log);
        FormClosing+=(s,e)=>{if(busy)e.Cancel=true;};
        Shown+=(s,e)=>{Look();if(path!=null)SelectFile(path);};
    }
    [STAThread] public static void Main(string[] args){
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Window(args.Length==1?args[0]:null));
    }
}
}
