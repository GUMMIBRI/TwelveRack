using System;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Text;
using System.Reflection;
[assembly: AssemblyTitle("Twelve Rack Flasher")]
[assembly: AssemblyProduct("Twelve Rack")]
[assembly: AssemblyVersion("1.2.1.0")]
namespace Eleven {
internal sealed class Window : Form {
    [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
    static readonly Color bg=Color.FromArgb(17,21,26),panel=Color.FromArgb(30,37,44),
        light=Color.FromArgb(241,245,248),muted=Color.FromArgb(180,194,205),
        orange=Color.FromArgb(255,182,94),mint=Color.FromArgb(111,226,198),
        secondary=Color.FromArgb(53,65,76),red=Color.FromArgb(255,148,141);
    readonly string home=AppDomain.CurrentDomain.BaseDirectory;
    readonly StringBuilder log=new StringBuilder();
    readonly bool offline;
    Label device,driver,file,details,stock,origin,msg,percent;
    Button browse,refresh,install,rescue,test,history,prepare;
    Personalize plan;
    // Keep file discovery independent of the temporary permission to write.
    static readonly string Copies=Path.Combine(Recovery.Folder,"My firmware");
    string lastCopy;
    bool ShowCopies { get { return plan!=null || (!release && Directory.Exists(Copies)); } }
    bool release;
    ProgressBar progress;
    Info info;
    Image chosen,backup;
    bool busy,failure,fileError;
    Info retryExpected;
    sealed class ActionButton:Button {
        protected override void OnPaint(PaintEventArgs e){
            if(Enabled){base.OnPaint(e);return;}
            e.Graphics.Clear(panel);
            TextRenderer.DrawText(e.Graphics,Text,Font,ClientRectangle,Color.FromArgb(155,173,188),
                TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter|TextFormatFlags.NoPrefix);
        }
    }
    Label TextAt(string s,int x,int y,int w,int h,float size,Color fg,Color fill,bool bold){
        var l=new Label{Text=s,Bounds=new Rectangle(x,y,w,h),Font=new Font("Segoe UI",size,bold?FontStyle.Bold:FontStyle.Regular),
            ForeColor=fg,BackColor=fill,AutoEllipsis=true,UseMnemonic=false,TextAlign=ContentAlignment.MiddleLeft};
        Controls.Add(l);return l;
    }
    Button Btn(string s,int x,int y,int w,bool primary,EventHandler handler){
        var t=new ActionButton{Text=s,Left=x,Top=y,Width=w,Height=40,FlatStyle=FlatStyle.Flat,Cursor=Cursors.Hand,
            BackColor=primary?orange:secondary,ForeColor=primary?bg:light,Font=new Font("Segoe UI",10,FontStyle.Bold)};
        t.FlatAppearance.BorderSize=0;t.Click+=handler;Controls.Add(t);return t;
    }
    Panel Row(int y,string title,out Label main,out Label desc){
        var row=new Panel{Bounds=new Rectangle(24,y,718,74),BackColor=panel};
        Controls.Add(row);
        row.Controls.Add(TextAt(title,18,6,136,62,9,orange,panel,true));
        row.Controls.Add(main=TextAt("",157,10,353,27,11,light,panel,true));
        row.Controls.Add(desc=TextAt("",157,37,353,25,9.25f,muted,panel,false));
        return row;
    }
    static string VersionLabel(int v){
        return v==0x2001?"2.0.1":"revision "+v.ToString("X4");
    }
    void Log(string s){log.AppendLine(DateTime.Now.ToString("HH:mm:ss")+"   "+s);}
    void Status(string s,int n,Color color){
        msg.Text=s;msg.ForeColor=color;
        progress.Value=n;percent.Text=n+"%";Log(s);
    }
    bool RecoveryOnly { get { return failure || (info!=null && info.Boot); } }
    bool CanWrite(Image img) {
        return !busy && !offline && info!=null && img!=null && backup!=null &&
            (!RecoveryOnly || img.Hash==Image.Stock);
    }
    void State(){
        prepare.Enabled=!busy&&(ShowCopies||(!offline&&!RecoveryOnly&&info!=null&&backup!=null&&release));
        prepare.Text=ShowCopies?"My firmware":"Prepare firmware";
        browse.Enabled=!busy;refresh.Enabled=!busy&&!offline;
        test.Enabled=!busy&&chosen!=null;history.Enabled=!busy;
        rescue.Enabled=!busy && (backup==null || CanWrite(backup));
        rescue.Text=backup==null?"Locate stock…":"Restore stock…";
        install.Text=chosen!=null&&chosen.Hash==Image.Stock?"Write stock…":"Write to rack…";
        install.Enabled=CanWrite(chosen) && (!release || plan!=null);
        if(release && plan==null)install.Text="Prepare first";
        install.BackColor=install.Enabled?orange:secondary;
    }
    void Guide(){
        string text=RecoveryOnly?"Recovery only. Use verified stock if the rack is ready for an update.":
            offline&&chosen==null?"Offline mode. Open a .dfu to simulate a transfer.":
            offline?"Offline mode. Simulate the transfer here. Reopen normally to write.":
            backup==null?"Locate the original stock 2.0.1 file once to keep a recovery copy on this PC.":
            info==null?"Connect one Eleven Rack and click Refresh USB.":
            plan!=null?plan.Summary+" Simulation passed. Keep your firmware copy private.":
            release?"Click Prepare firmware to match the selected file to this rack before writing.":
            chosen==null?"Open T14.dfu or T13.1.dfu or drop it here. No separate builder is needed.":
            "Ready for review. Confirm the file and rack before writing.";
        Status(text,0,light);
    }
    async void Look(){
        if(busy||offline)return;
        plan=null;
        busy=true;info=null;State();
        device.Text="Checking USB…";device.ForeColor=muted;driver.Text="Looking for one Eleven Rack";
        try{
            info=await Task.Run(()=>{
                var first=Transfer.Probe();
                if(Transfer.SameRuntime(retryExpected,first)){
                    Thread.Sleep(500);
                    var second=Transfer.Probe();
                    Check.That(Transfer.SameRuntime(first,second),"USB mode changed during refresh.");
                    return second;
                }
                return first;
            });
            if(Transfer.SameRuntime(retryExpected,info)){
                failure=false;
                Log("No data was attempted. Normal mode confirmed twice on the same port. A new review is required.");
            }
            retryExpected=null;
            device.Text=info.Boot?"●  Update mode":"●  Eleven Rack connected";
            driver.Text=RecoveryOnly?"Stock recovery only":"Normal mode   /   "+VersionLabel(info.Version);
            device.ForeColor=info.Boot?orange:mint;
            Log(info.ToString());
        }catch(Exception e){
            device.Text="●  Offline";device.ForeColor=red;
            driver.Text="Check the cable, power and Avid driver";Log(e.Message);
        }finally{busy=false;State();if(!fileError)Guide();}
    }
    void SetBackup(Image x,string from){
        backup=x;stock.Text=x==null?"Stock image required":"Stock 2.0.1 verified";
        stock.ForeColor=x==null?orange:mint;
        origin.Text=x==null?"Locate your original 2.0.1 DFU once":from;
        if(x!=null)Log("Recovery   "+from+"   "+x.Hash);
    }
    void Pick(bool recovery){
        if(busy)return;
        using(var d=new OpenFileDialog{Filter="Eleven Rack firmware (*.dfu)|*.dfu",InitialDirectory=home,
            Title=recovery?"Choose stock 2.0.1 to save a recovery copy":"Open Eleven Rack firmware",RestoreDirectory=true}){
            if(d.ShowDialog(this)!=DialogResult.OK)return;
            if(!recovery){SelectFile(d.FileName);return;}
            try{SetBackup(Recovery.Save(d.FileName),"Saved on this PC");Guide();}
            catch(Exception e){Status(e.Message,0,red);}
            State();
        }
    }
    void SelectFile(string path){
        if(busy)return;
        plan=null;release=false;
        chosen=null;fileError=false;file.Text="No file selected";details.Text="";State();
        try{
            Check.That(String.Equals(Path.GetExtension(path),".dfu",StringComparison.OrdinalIgnoreCase),"Open one Eleven Rack .dfu file.");
            var x=Image.Load(path);
            if(x.Hash==Image.Stock && backup==null)SetBackup(x,"Selected stock file");
            release=Personalize.IsRelease(x);
            Check.That(release || !Personalize.HasIdField(x),"Unknown rack ID layout. Choose a supported release or verified stock.");
            chosen=x;file.Text=x.Name;file.ForeColor=light;
            details.Text=(release?(x.Generic?"Generic ":"Personal ")+Personalize.ReleaseName(x):x.Hash==Image.Stock?"Stock":x.Hash=="8d2aa672c46db00882cab3f93b78dd5220352ea3fc7ff5c8e76286ec185a3068"?"Native 40 T6":"Custom / unknown")+
                "   ·   "+VersionLabel(x.Revision)+"   ·   "+x.Sections+" DSP sections";
            Log(x.ToString()+"\r\nSHA-256   "+x.Hash);
            Guide();
        }catch(Exception e){fileError=true;file.Text="File rejected";file.ForeColor=red;Status(e.Message,0,red);}
        State();
    }
    async void Prepare(){
        if(busy)return;
        if(ShowCopies){
            string copy=plan==null?lastCopy:plan.PathOnDisk;
            try{System.Diagnostics.Process.Start("explorer.exe",File.Exists(copy)?"/select,\""+copy+"\"":"\""+Copies+"\"");}
            catch(Exception e){Status(e.Message,0,red);}
            return;
        }
        if(offline||RecoveryOnly||info==null||backup==null||!release||chosen==null)return;
        var selected=chosen;
        int rev=info.Version;
        bool first=rev==0x2001;
        if(first && MessageBox.Show(this,"Is this a first install from stock 2.0.1?\n\nChoose Yes to create a new rack ID. If you previously used User IRs on this rack, stop and keep your original private firmware file. A new ID may separate your backups from this rack.",
            "First install",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
        busy=true;State();
        try{
            Status("Preparing a private copy. Your original file stays unchanged.",0,light);
            var next=await Task.Run(()=>new Personalize(rev,first,RigInfo.Read,selected,Copies));
            lastCopy=next.PathOnDisk;
            chosen=next.Firmware;plan=next;release=true;fileError=false;
            file.Text=Personalize.ReleaseName(chosen)+"   /   Ready";file.ForeColor=mint;
            details.Text="Personal copy   /   "+chosen.Hash.Substring(0,12);
            Log("Private copy   "+plan.PathOnDisk+"   "+chosen.Hash);
            Guide();
        }catch(Exception e){
            Log(e.ToString());Status("Preparation stopped. "+e.Message,0,red);
        }finally{busy=false;State();}
    }
    async void Simulate(){
        if(busy||chosen==null)return;
        busy=true;State();var img=chosen;Status("Simulating USB transfer offline…",0,light);
        try{await Task.Run(()=>Bench.Simulate(img));Status("Simulation passed. No USB write. Startup and sound remain untested.",100,mint);}
        catch(Exception e){Status("Simulation stopped. "+e.Message,0,red);plan=null;release=false;chosen=null;file.Text="File failed simulation";details.Text="";}
        finally{busy=false;State();}
    }
    void Progress(string s,int n){
        if(InvokeRequired){BeginInvoke(new Action<string,int>(Progress),s,n);return;}
        Status(s,n,n==100?mint:light);
    }
    async void Send(Image img){
        if(!CanWrite(img))return;
        bool restore=img.Hash==Image.Stock;
        var pending=restore?null:plan;
        if(!restore && (release || Personalize.HasIdField(img)) && (pending==null || pending.Firmware!=img)){
            Status("This file contains a rack ID. Prepare firmware for this rack before writing.",0,red);return;
        }
        var expected=info;
        string what=restore?"Restore stock 2.0.1":"Write experimental firmware";
        string warning=img.Name+"\nSHA-256  "+img.Hash+"\n\n"+expected+"\n\nThis can erase rigs or prevent startup. USB recovery depends on the rack still appearing in Windows. A matching version cannot confirm the sound or models.\n\nBack up rigs and IRs. Close audio and MIDI apps. Mute outputs. Use direct USB and stable power. Keep USB and power connected through the restart.\n\n"+what+" now?";
        if(MessageBox.Show(this,warning,what,MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
        if(!CanWrite(img)||info!=expected)return;
        busy=true;State();
        Transfer tx=null;
        try{
            string dir=Path.Combine(Recovery.Folder,"Logs");Directory.CreateDirectory(dir);
            string filename=Path.Combine(dir,DateTime.Now.ToString("yyyyMMdd-HHmmss-fff")+".log");
            Log("Log   "+filename);
            using(var journal=new StreamWriter(filename,false)){
                journal.AutoFlush=true;
                journal.WriteLine(img.Name+" "+img.Hash+" "+expected);
                Status("Checking the selected file and USB connection…",0,light);
                await Task.Run(()=>{
                    try{
                        if(SetThreadExecutionState(0x80000001)==0)throw new IOException("Cannot prevent system sleep.");
                        if(pending!=null)pending.Recheck(expected.Version,RigInfo.Read);
                        tx=new Transfer(Transfer.Open,Thread.Sleep,(s,n)=>{
                            try{journal.WriteLine(DateTime.Now.ToString("O")+" "+s);}catch(IOException){}
                            Progress(s,n);
                        });
                        tx.Run(img,expected,restore);
                    }catch(Exception ex){try{journal.WriteLine(ex.ToString());}catch(IOException){}throw;}
                    finally{SetThreadExecutionState(0x80000000);}
                });
                failure=false;retryExpected=null;
            }
        }catch(Exception ex){
            retryExpected=!failure && tx!=null && tx.DetachTimedOut && !tx.DataAttempted ? expected : null;
            failure=failure || (tx!=null && tx.Started);
            Log(ex.ToString());
            string reason=tx!=null && tx.RestartTimedOut
                ?"All blocks accepted. Normal USB did not return. Keep power and USB connected. Check the rack display."
                :retryExpected!=null?"No data sent. Once the rig is running normally, click Refresh USB."
                :failure?"Stopped. Keep power and USB connected. Review the log before taking further action."
                :"Stopped before writing. Open the log for details.";
            Status(reason,progress.Value,red);
        }finally{
            plan=null;info=tx==null||failure?null:tx.Returned;
            if(info==null){
                device.Text="Refresh USB to check the rack";device.ForeColor=muted;driver.Text="Check the front panel after restart";
            }else{
                device.Text="●  Eleven Rack connected";device.ForeColor=mint;
                driver.Text="Normal mode   /   "+VersionLabel(info.Version);
                chosen=null;release=false;
                file.Text=pending==null?"Open another firmware file":Path.GetFileName(pending.PathOnDisk);
                details.Text=pending==null?"":"My firmware   /   Open this private file in Twelve Edit";
            }
            busy=false;State();
        }
    }
    void ShowLog(){
        using(var f=new Form{Text="Twelve Rack   /   Session log",StartPosition=FormStartPosition.CenterParent,ClientSize=new Size(710,410),BackColor=bg}){
            var t=new TextBox{Dock=DockStyle.Fill,Multiline=true,ReadOnly=true,ScrollBars=ScrollBars.Vertical,BackColor=panel,
                ForeColor=light,BorderStyle=BorderStyle.None,Font=new Font("Consolas",10),Text=log.ToString()};
            f.Padding=new Padding(12);f.Controls.Add(t);f.Shown+=(s,e)=>{t.SelectionStart=t.Text.Length;t.ScrollToCaret();};
            f.ShowDialog(this);
        }
    }
    Window(string path,bool localOnly){
        offline=localOnly;
        Text="Twelve Rack Flasher 1.2.1   /   Eleven Rack";BackColor=bg;ForeColor=light;
        Icon=System.Drawing.Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
        if(Assembly.GetExecutingAssembly().GetManifestResourceInfo(Recovery.Resource)!=null)Text+="   /   Personal";
        AutoScaleMode=AutoScaleMode.Dpi;AutoScaleDimensions=new SizeF(96,96);ClientSize=new Size(766,494);
        FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;
        TextAt("TWELVE RACK",24,15,214,40,18,orange,bg,true);
        TextAt("Eleven Rack USB flasher",233,18,325,36,12,light,bg,false);
        TextAt(offline?"OFFLINE MODE":"RELEASE   /   1.2.1",580,18,163,36,9,muted,bg,true).TextAlign=ContentAlignment.MiddleRight;
        var usbRow=Row(70,"USB DEVICE",out device,out driver);
        usbRow.Controls.Add(refresh=Btn("Refresh USB",526,17,172,false,(s,e)=>Look()));
        var fileRow=Row(148,"FIRMWARE",out file,out details);
        file.Text="Choose a .dfu file";details.Text="You can also drop it here";
        fileRow.Controls.Add(browse=Btn("Open firmware…",526,17,172,false,(s,e)=>Pick(false)));
        var recoveryRow=Row(226,"RECOVERY",out stock,out origin);
        recoveryRow.Controls.Add(rescue=Btn("Restore stock…",526,17,172,false,(s,e)=>{if(backup==null)Pick(true);else Send(backup);}));
        msg=TextAt("",24,308,652,50,10,light,bg,false);
        percent=TextAt("0%",678,308,64,50,11,mint,bg,true);percent.TextAlign=ContentAlignment.MiddleRight;
        progress=new ProgressBar{Left=24,Top=359,Width=718,Height=9,Maximum=100,Style=ProgressBarStyle.Continuous};Controls.Add(progress);
        history=Btn("View log",24,389,110,false,(s,e)=>ShowLog());
        test=Btn("Simulate transfer",142,389,178,false,(s,e)=>Simulate());
        prepare=Btn("Prepare firmware",328,389,196,false,(s,e)=>Prepare());
        install=Btn("Write to rack…",532,389,210,true,(s,e)=>Send(chosen));
        TextAt("Back up rigs and mute outputs. Keep power and USB connected until the rack restarts.",24,440,722,36,10,orange,bg,false);
        AllowDrop=true;
        DragEnter+=(s,e)=>{if(!busy && e.Data.GetDataPresent(DataFormats.FileDrop))e.Effect=DragDropEffects.Copy;};
        DragDrop+=(s,e)=>{
            if(busy)return;
            var paths=e.Data.GetData(DataFormats.FileDrop) as string[];
            if(paths!=null&&paths.Length==1)SelectFile(paths[0]);
            else{plan=null;release=false;chosen=null;file.Text="Choose one file";details.Text="";Status("Drop one firmware file at a time.",0,red);State();}
        };
        FormClosing+=(s,e)=>{if(busy)e.Cancel=true;};
        Shown+=(s,e)=>{
            try{string from;var x=Recovery.Find(home,out from);SetBackup(x,from);}
            catch(Exception err){SetBackup(null,"");Log(err.Message);}
            if(offline){device.Text="●  Offline mode";driver.Text="USB access disabled";device.ForeColor=orange;}
            if(path!=null)SelectFile(path);else Guide();
            State();if(!offline)Look();
        };
    }
    [STAThread] public static void Main(string[] args){
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        bool offline=args.Length>0&&args[0]=="--offline";
        int first=offline?1:0;
        if(args.Length>first+1){MessageBox.Show("Open one .dfu file at a time.");return;}
        bool firstWindow;
        using(var guard=new Mutex(true,offline?null:@"Local\TwelveRackFlasher.USB",out firstWindow)){
            if(!offline&&!firstWindow){MessageBox.Show("A Twelve Rack Flasher window is already open.");return;}
            Application.Run(new Window(args.Length>first?args[first]:null,offline));
        }
    }
}
}
