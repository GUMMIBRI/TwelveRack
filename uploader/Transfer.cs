using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Threading;
namespace Eleven {
internal sealed class Transfer {
    readonly Func<ILink> connect;
    readonly Action<int> delay;
    readonly Action<string,int> log;
    readonly Stopwatch clock=new Stopwatch();
    ILink link;
    public bool Started;
    public bool DataAttempted {get;private set;}
    public bool DetachTimedOut {get;private set;}
    public bool RestartTimedOut {get;private set;}
    public Info Returned {get;private set;}
    public static bool SameRuntime(Info a,Info b){
        return a!=null && b!=null && !a.Boot && !b.Boot && a.Port==b.Port &&
            a.Version==b.Version && a.Block==b.Block && a.Timeout==b.Timeout;
    }
    public static ILink Open(){string p=Avid.PathNow();return p==null?null:new Avid(p);}
    public static Info Probe(){using(var h=Open()){Check.That(h!=null,"No rack detected.");return new Info(h);}}
    public Transfer(Func<ILink> open,Action<int> wait,Action<string,int> tell){connect=open;delay=wait;log=tell;}
    void Close(){if(link!=null){link.Dispose();link=null;}}
    Info WaitFor(bool boot,string port){
        Close();
        for(int i=0;i<300;i++){
            delay(100);
            try{
                link=connect();
                if(link==null)continue;
                Check.That(link.Port==port,"USB port changed. Stopped.");
                if(link.Boot==boot)return new Info(link);
                Close();
            }catch(Win32Exception e){ Close();if(e.NativeErrorCode!=2 && e.NativeErrorCode!=433 && e.NativeErrorCode!=1167)throw; }
        }
        DetachTimedOut=boot && !DataAttempted;
        RestartTimedOut=!boot && DataAttempted;
        throw new IOException("Expected "+(boot?"update":"runtime")+" interface did not return. Keep the log. Do not assume completion.");
    }
    byte[] Status(){
        byte[] s=link.Call(0x222018,null,6);
        Check.That(s.Length==6,"Short GETSTATUS response.");return s;
    }
    static void Ok(byte[] s){
        Check.That(s[0]==0,"USB update failed, status "+s[0]+", state "+s[4]+".");
    }
    void Ready(){
        var s=Status();Ok(s);
        Check.That(s[4]==2,"Bootloader is not idle. No further data sent.");
    }
    void Block(int number,byte[] data,int offset,int count){
        var b=new byte[count+4];
        b[0]=(byte)number;b[1]=(byte)(number>>8);b[2]=(byte)count;b[3]=(byte)(count>>8);
        if(count>0)Buffer.BlockCopy(data,offset,b,4,count);
        link.Call(0x222010,b,0);
    }
    void Accepted(){
        long start=clock.ElapsedMilliseconds;
        int sync=0;
        for(int k=0;k<30000;k++){
            var s=Status();Ok(s);
            if(s[4]==5)return;
            Check.That(s[4]==4 || (s[4]==3 && ++sync<5),"Unexpected download state "+s[4]);
            int p=s[1]+s[2]*256+s[3]*65536;
            int ms=p==0?2:(6*p+2)/5;
            Check.That(clock.ElapsedMilliseconds-start+ms<=60000,"Block acknowledgement timeout.");
            delay(ms);
        }
        throw new IOException("No block acknowledgement.");
    }
    public void Run(Image image,Info expected,bool restore) {
        Check.That(!image.Generic,"Prepare a rack-specific image before transfer.");
        Check.That(restore==(image.Hash==Image.Stock),"Wrong upload operation.");
        Check.That(restore || !expected.Boot,"In update mode use verified stock recovery only.");
        Started=DataAttempted=DetachTimedOut=RestartTimedOut=false;Returned=null;clock.Restart();int number=0;
        try {
            link=connect();Check.That(link!=null,"No Eleven Rack detected.");
            var first=new Info(link);
            Check.That(first.Port==expected.Port && first.Boot==expected.Boot && first.Version==expected.Version && first.Block==expected.Block,"Device changed since confirmation.");
            Info boot=first;
            if(!first.Boot){
                Check.That(first.Timeout>0,"No detach timeout.");
                log("Requesting update mode on the same port.",0);
                Started=true;
                link.Call(0x22200c,new byte[]{1,0,(byte)first.Timeout,(byte)(first.Timeout>>8)},0);
                Close();
                delay(Math.Min(2000,first.Timeout));
                boot=WaitFor(true,first.Port);
            } else Ready();
            Check.That(boot.Boot && boot.Port==first.Port,"Update mode identity failed.");
            int total=(image.Payload+boot.Block-1)/boot.Block;
            Check.That(total>0 && total<=65535,"Unsupported frame count.");
            log("Bootloader detected. "+total+" data blocks of up to "+boot.Block+" bytes.",0);
            Ready();
            Started=true;
            for(int pos=0;pos<image.Payload;pos+=boot.Block,number++){
                Check.That(clock.Elapsed.TotalHours<1,"Overall transfer timeout.");
                DataAttempted=true;
                Block(number,image.Data,pos,Math.Min(boot.Block,image.Payload-pos));
                Accepted();
                if(number%64==0 || number==total-1)log("Accepted block "+(number+1)+" of "+total,(number+1)*97/total);
            }
            log("Waiting for the rack to finish writing.",98);
            Block(number,null,0,0);
            var last=Status();
            if(last[0]==11) {
                log("Completion status 0x0B. Waiting for automatic restart. Result uncertain.",98);
                Close();delay(15000);
            } else {
                Ok(last);Check.That(last[4]>=6 && last[4]<=8,"Unexpected manifestation state "+last[4]);
                var done=Status();Ok(done);
                Check.That(done[4]==2 || done[4]==8,"Final state uncertain. No reset sent.");
                try{link.Call(0x222004,null,0);}catch(Win32Exception e){if(e.NativeErrorCode!=433)throw;}
            }
            log("Waiting for normal USB mode.",99);
            var current=WaitFor(false,first.Port);
            Check.That(current.Version==image.Revision,"Rack returned a different firmware revision. Check the display.");
            Check.That(last[0]==0,"Rack returned after status 0x0B. Check the display and log before any further action.");
            log("Rack returned in normal mode. Check the actual Amp Type menu. USB cannot confirm same-version content.",100);
            Returned=current;
        }catch(Exception err){
            throw new IOException("At block "+number+". "+err.Message,err);
        }finally{Close();}
    }
}
}
