// Read-only INFO command documented by Koen de Boevé in elevenrack-community.
// Uses Windows multimedia long messages. No parameter, preset or storage writes.
using System;
using System.IO;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
namespace Eleven {
internal sealed class RigInfo {
    internal readonly string Id;
    internal readonly int BuildNumber,Mask;
    static readonly byte[] Query={240,19,11,0,1,121,96,247};
    static readonly byte[] Prefix={240,19,11,0,18,121,96};
    internal RigInfo(byte[] b){
        const string invalid="Unexpected User IR response. No rack ID selected.";
        Check.That(b.Length==35 && b[34]==247,invalid);
        for(int i=0;i<Prefix.Length;i++)Check.That(b[i]==Prefix[i],invalid);
        for(int i=7;i<34;i++)Check.That(b[i]<128,invalid);
        BuildNumber=128*b[9]+b[10];Mask=128*b[13]+b[14];
        Check.That(b[7]==0 && b[8]==1 && BuildNumber==190 && Mask<256,
            "Expected a b190 User IR response. Check your installed firmware.");
        Check.That((b[11]==3 || b[11]==4) && b[12]==1,
            "User IR storage is unavailable. Wait for startup and try again.");
        byte[] raw=new byte[16];
        int p=15;
        for(int k=0;k<16;k+=7){
            int n=Math.Min(7,16-k),high=b[p++];
            Check.That(high<(1<<n),invalid);
            for(int j=0;j<n;j++)raw[k+j]=(byte)(b[p++]|(((high>>j)&1)<<7));
        }
        Id=Guid.ParseExact(BitConverter.ToString(raw).Replace("-",""),"N").ToString("D");
        Check.That(Id[14]=='4' && "89ab".Contains(Id[19].ToString()) &&
            Id!="eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee",invalid);
    }
    const string Lib="winmm.dll";
    [DllImport(Lib)] static extern uint midiInGetNumDevs();
    [DllImport(Lib)] static extern uint midiOutGetNumDevs();
    [DllImport(Lib)] static extern uint midiInGetDevCapsW(UIntPtr id,byte[] b,uint n);
    [DllImport(Lib)] static extern uint midiOutGetDevCapsW(UIntPtr id,byte[] b,uint n);
    [DllImport(Lib)] static extern uint midiInOpen(out IntPtr h,uint i,IntPtr cb,IntPtr ctx,uint flags);
    [DllImport(Lib)] static extern uint midiOutOpen(out IntPtr h,uint i,IntPtr cb,IntPtr ctx,uint flags);
    [DllImport(Lib)] static extern uint midiInPrepareHeader(IntPtr h,IntPtr p,uint n);
    [DllImport(Lib)] static extern uint midiOutPrepareHeader(IntPtr h,IntPtr p,uint n);
    [DllImport(Lib)] static extern uint midiInUnprepareHeader(IntPtr h,IntPtr p,uint n);
    [DllImport(Lib)] static extern uint midiOutUnprepareHeader(IntPtr h,IntPtr p,uint n);
    [DllImport(Lib)] static extern uint midiInAddBuffer(IntPtr h,IntPtr p,uint n);
    [DllImport(Lib)] static extern uint midiOutLongMsg(IntPtr h,IntPtr p,uint n);
    [DllImport(Lib)] static extern uint midiInStart(IntPtr h);
    [DllImport(Lib)] static extern uint midiInReset(IntPtr h);
    [DllImport(Lib)] static extern uint midiInClose(IntPtr h);
    [DllImport(Lib)] static extern uint midiOutClose(IntPtr h);
    static void Ok(uint code){if(code!=0)throw new IOException("Close all MIDI apps and retry the Rig connection. Windows MIDI error "+code+".");}
    internal static bool IsRig(string name){
        return System.Text.RegularExpressions.Regex.IsMatch(name,@"^(?:\d+- )?eleven rack(?: rig)?(?: \d+)?$");
    }
    static uint Port(bool input){
        uint total=input?midiInGetNumDevs():midiOutGetNumDevs(),found=0;
        int count=0;
        for(uint i=0;i<total;i++){
            byte[] b=new byte[84];
            Ok(input?midiInGetDevCapsW((UIntPtr)i,b,76):midiOutGetDevCapsW((UIntPtr)i,b,84));
            string name=System.Text.Encoding.Unicode.GetString(b,8,64).TrimEnd('\0').ToLowerInvariant();
            if(IsRig(name)){
                found=i;count++;
            }
        }
        Check.That(count==1,"Connect just one Eleven Rack with both Rig MIDI ports available.");
        return found;
    }
    // The Windows x64 MIDIHDR uses pack(1). Allocate extra padding after it.
    const uint Header=112;
    static IntPtr Buffer(int size){
        IntPtr p=Marshal.AllocHGlobal(128+size);
        Marshal.Copy(new byte[128],0,p,128);
        Marshal.WriteIntPtr(p,IntPtr.Add(p,128));
        Marshal.WriteInt32(p,8,size);
        return p;
    }
    internal static RigInfo Read(){
        Check.That(IntPtr.Size==8,"Windows x64 required.");
        uint input=Port(true),output=Port(false);
        IntPtr rx=IntPtr.Zero,tx=IntPtr.Zero,ih=Buffer(1024),oh=Buffer(Query.Length);
        bool ip=false,op=false;
        try{
            Ok(midiInOpen(out rx,input,IntPtr.Zero,IntPtr.Zero,0));
            Ok(midiOutOpen(out tx,output,IntPtr.Zero,IntPtr.Zero,0));
            Marshal.Copy(Query,0,IntPtr.Add(oh,128),Query.Length);
            Ok(midiInPrepareHeader(rx,ih,Header));ip=true;
            Ok(midiOutPrepareHeader(tx,oh,Header));op=true;
            Ok(midiInAddBuffer(rx,ih,Header));Ok(midiInStart(rx));
            Ok(midiOutLongMsg(tx,oh,Header));
            var clock=Stopwatch.StartNew();
            while(clock.ElapsedMilliseconds<3000){
                if((Marshal.ReadInt32(ih,24)&1)==0){Thread.Sleep(5);continue;}
                int n=Marshal.ReadInt32(ih,12);
                Check.That(n>=0 && n<=1024,"Invalid MIDI response length.");
                byte[] b=new byte[n];Marshal.Copy(IntPtr.Add(ih,128),b,0,n);
                bool match=n>=Prefix.Length;
                for(int i=0;match && i<Prefix.Length;i++)match=b[i]==Prefix[i];
                if(match)return new RigInfo(b);
                Marshal.WriteInt32(ih,12,0);Ok(midiInAddBuffer(rx,ih,Header));
            }
            throw new IOException("No rack ID received. Close MIDI apps, wait for startup and retry.");
        }finally{
            if(rx!=IntPtr.Zero)midiInReset(rx);
            // Avoid midiOutReset on a normal completion. It may send All Notes Off.
            if(op)for(int i=0;i<100 && (Marshal.ReadInt32(oh,24)&5)==4;i++)Thread.Sleep(5);
            bool a=!ip || midiInUnprepareHeader(rx,ih,Header)==0;
            bool b=!op || midiOutUnprepareHeader(tx,oh,Header)==0;
            if(rx!=IntPtr.Zero)a=midiInClose(rx)==0 && a;
            if(tx!=IntPtr.Zero)b=midiOutClose(tx)==0 && b;
            if(a)Marshal.FreeHGlobal(ih);
            if(b)Marshal.FreeHGlobal(oh);
            Check.That(a&&b,"Could not release the Rig ports. Close the flasher and check the rack.");
        }
    }
}
}
