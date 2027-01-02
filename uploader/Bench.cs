using System;
using System.IO;
using System.Linq;
namespace Eleven {
internal sealed class Bench:ILink {
    public string Port{get;set;}
    public bool Boot{get;set;}
    int size,status,step,number,offset;
    string fault;
    Image expected;
    bool final,reset;
    public Bench(Image image,int bytes,bool inBoot,string test){
        expected=image;size=bytes;fault=test;Port="Bench";Boot=inBoot;status=2;
    }
    public void Dispose(){}
    public byte[] Call(uint op,byte[] b,int n){
        if(op==0x222034)return new byte[]{18,1,0,2,0,0,0,64,0xba,13,0x11,(byte)(Boot?0xb8:0xb0), (byte)(Boot?0:expected.Revision),(byte)(Boot?1:expected.Revision>>8),0,0,0,1};
        if(op==0x222000)return new byte[]{9,2,25,0,1,1,0,128,50,9,4,0,0,0,254,1,(byte)(Boot?2:1),0,7,33,1,208,7,(byte)size,4};
        if(op==0x22200c && !Boot && b.SequenceEqual(new byte[]{1,0,208,7})){
            if(fault=="detach-timeout")return null;
            status=2;step=number=offset=0;final=reset=false;
            Boot=true;
            if(fault=="moved")Port="Other";
            return null;
        }
        if(!Boot)throw new Exception("Command in runtime mode.");
        if(op==0x222018 && n==6){
            byte code=0;
            int value=status;
            if(fault=="nonidle")value=5;
            else if(fault=="short")return new byte[3];
            else if(fault=="busy" && number>0)value=3;
            else if(fault=="status" && number==3)code=7;
            else if(status==6){status=8;if(fault=="final")value=5;}
            else if(status==3 && step++>0)status=5;
            return new byte[]{code,1,0,0,(byte)value,0};
        }
        if(op==0x222010 && (status==2||status==5) && b.Length>=4){
            int len=Check.H(b,2);
            if(Check.H(b,0)!=number || len!=Math.Min(size,expected.Payload-offset) || b.Length!=len+4 || final)
                throw new Exception("Unexpected packet");
            if(fault=="disconnect" && number==7)throw new IOException("Simulated disconnect.");
            if(fault=="disconnect0" && number==0)throw new IOException("First block uncertain.");
            for(int j=0;j<len;j++)if(b[4+j]!=expected.Data[offset+j])throw new Exception("Data mismatch");
            if(len==0){final=true;status=6;}
            else{number++;offset+=len;status=number==1?3:5;step=0;}
            return null;
        }
        if(op==0x222004 && status==8 && final){
            reset=true;Boot=fault=="restart-timeout";return null;
        }
        throw new Exception("Unexpected operation "+op);
    }
    void Test(){
        var info=new Info(this);var tx=new Transfer(()=>this,i=>{},(m,p)=>{});
        try{
            tx.Run(expected,info,expected.Hash==Image.Stock);
            Check.That(fault=="" && reset && final && offset==expected.Payload,"Incorrect success.");
            Check.That(tx.Returned!=null && !tx.Returned.Boot && tx.DataAttempted,"Missing runtime.");
            if(!info.Boot){
                var next=tx.Returned;
                Check.That(Transfer.SameRuntime(info,next),"Runtime changed.");
                tx.Run(expected,next,expected.Hash==Image.Stock);
                Check.That(reset && final && offset==expected.Payload && Transfer.SameRuntime(next,tx.Returned),"Repeat failed.");
            }
        }catch(IOException){
            if(fault=="restart-timeout"){
                Check.That(reset && final && offset==expected.Payload && tx.DataAttempted &&
                    tx.RestartTimedOut && !tx.DetachTimedOut && tx.Returned==null,"Unverified reboot misclassified.");
                return;
            }
            if(fault==""||reset)throw;
            Check.That(tx.Returned==null && tx.DetachTimedOut==(fault=="detach-timeout"),"Wrong retry classification.");
            if(fault=="disconnect0")Check.That(tx.DataAttempted,"Uncertain first block not tracked.");
            if(fault=="detach-timeout"){
                Check.That(!tx.DataAttempted && Transfer.SameRuntime(info,new Info(this)),"Invalid runtime.");
                Port="Elsewhere";Check.That(!Transfer.SameRuntime(info,new Info(this)),"Port mismatch missed.");
                Port="Bench";Boot=true;Check.That(!Transfer.SameRuntime(info,new Info(this)),"Boot mismatch missed.");
            }
            int max=fault=="status"?3:fault=="disconnect"?7:fault=="busy"?1:fault=="final"?10000:0;
            Check.That(number==max || (fault=="final"&&final),"Wrote beyond fault.");
        }
    }
    public static void Simulate(Image x){
        Run(x.Generic?new Image(Build.Rebind(x.Data,Guid.NewGuid().ToString("D")),"Simulation"):x);
    }
    public static void Run(Image x){
        foreach(int n in new[]{1024,1032}){
            new Bench(x,n,false,"").Test();
            if(x.Hash==Image.Stock)new Bench(x,n,true,"").Test();
            foreach(string err in new[]{"detach-timeout","restart-timeout","disconnect0","moved","short","nonidle","busy","status","disconnect","final"})new Bench(x,n,false,err).Test();
        }
        foreach(int p in new[]{0,x.Data.Length-1,512,2048,x.Payload+4,x.Payload+6,255000}){
            var bad=(byte[])x.Data.Clone();bad[p]^=1;
            if(p!=x.Data.Length-1)Buffer.BlockCopy(BitConverter.GetBytes(Check.Crc(bad,0,bad.Length-4,0xffffffff)),0,bad,bad.Length-4,4);
            try{new Image(bad,"bad");}catch(InvalidDataException){continue;}
            throw new Exception("Corruption went unnoticed at "+p);
        }
    }
}
}
