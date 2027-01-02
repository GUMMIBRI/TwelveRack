using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace Eleven {
internal static class Check {
    public static void That(bool ok,string why) { if (!ok) throw new InvalidDataException(why); }
    public static ushort H(byte[] b,int p) { return BitConverter.ToUInt16(b,p); }
    public static uint W(byte[] b,int p) { return BitConverter.ToUInt32(b,p); }
    public static uint Crc(byte[] b,int p,int n,uint seed) {
        for (int i=p;i<p+n;i++) {
            seed ^= b[i];
            for(int k=0;k<8;k++) seed=(seed>>1)^((seed&1)==1 ? 0xedb88320u : 0);
        }
        return seed;
    }
}
internal sealed class Image {
    public bool Generic {get {return Hash==Build.GenericHash||Hash==Build.ShorelineHash;}}
    public const string Stock="6aedddeb98615c3312174559c19d384252c625408461ef1ab4d8ef53f7489473";
    public const string T1="f6ce134f9d5919a6924617e63736720c944212bf9e0c2f3297aa215faa240bed";
    public static string Recovery { get {return Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Stock recovery","Eleven Rack 2.0.1 - Stock.dfu");}}
    public readonly string Name,Hash;
    public readonly byte[] Data;
    public readonly ushort Revision;
    public readonly int Payload,Sections;
    public static Image Load(string path) {
        using(var s=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)){
            Check.That(s.Length>=2082 && s.Length<=16777216,"File size outside supported range.");
            using(var reader=new BinaryReader(s))return new Image(reader.ReadBytes((int)s.Length),Path.GetFileName(path));
        }
    }
    public static Image Rescue(){
        var x=Load(Recovery); Check.That(x.Hash==Stock,"The stock backup does not match the verified 2.0.1 image.");return x;
    }
    public Image(byte[] b,string name) {
        using(var h=SHA256.Create())Hash=BitConverter.ToString(h.ComputeHash(b)).Replace("-","").ToLowerInvariant();
        Name=name; Data=b; int end=Payload=b.Length-18;
        Check.That(end>0 && end%1032==0 && end<16777216,"Expected a complete Eleven Rack DFU image.");
        Check.That(Check.H(b,end)==0xb811 && Check.H(b,end+4)==0xb011 && Check.H(b,end+6)==0xdba &&
            Check.H(b,end+8)==(Generic?272:256) && Check.W(b,end+10)==0x12444655,"Wrong target or suffix format.");
        Revision=Check.H(b,end+2);
        Check.That(Check.Crc(b,0,b.Length,0xffffffff)==0,"DFU file checksum failed.");
        var regions=new[]{new MemoryStream(),new MemoryStream()};
        for(int p=0;p<end;p+=1032) {
            int k=Check.H(b,p+6);
            Check.That(k<2 && Check.H(b,p+4)==1024 && Check.W(b,p)==regions[k].Length,"Invalid, missing or reordered region frame.");
            regions[k].Write(b,p+8,1024);
        }
        byte[] a=regions[0].ToArray(),d=regions[1].ToArray();
        Check.That(a.Length>=1024 && d.Length>=1024 && Check.W(a,0)==0xb0110dba,"Missing regions or unknown controller.");
        int n=(int)Check.W(a,8);
        Check.That(n>=256 && n<=a.Length && (n+1023)/1024*1024==a.Length && !a.Skip(n).Any(t=>t!=0) &&
            Check.Crc(a,0,n,0xffffffff)==0,"Controller length or checksum failed.");
        Check.That(Check.W(d,0)==0 && Check.W(d,4)==0x58535903,"Unexpected DSP image.");
        int q=8;
        while(q+24<=d.Length && Check.W(d,q)==0x58535901){
            uint len=Check.W(d,q+8);
            Check.That(len>0 && len<=d.Length-q-24,"DSP section length failed.");
            int t=q+12+(int)len;
            Check.That(Check.W(d,t)==0x58535902 && BitConverter.ToInt32(d,t+8)==-24-(int)len &&
                Check.Crc(d,q+4,t-q-4,0)==Check.W(d,t+4),"DSP section checksum or trailer failed.");
            q=t+12;Sections++;
        }
        Check.That(Sections>0 && q+8<=d.Length && Check.W(d,q)==0x58535906 && !d.Skip(q+8).Any(x=>x!=0),"Bad DSP ending.");
    }
    public override string ToString(){return Name+"  /  "+Revision.ToString("X4")+"  /  "+Sections+" DSP sections  /  "+Payload.ToString("N0")+" payload bytes";}
}
internal interface ILink : IDisposable {
    byte[] Call(uint code,byte[] input,int size);
    string Port {get;}
    bool Boot {get;}
}
internal sealed class Avid : ILink {
    static Guid iface=new Guid("f75c19a7-9f70-442b-b795-9d21cd16bdd9");
    [StructLayout(LayoutKind.Sequential)] struct Key {public Guid guid;public uint pid;}
    static Key location=new Key{guid=new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"),pid=37};
    [DllImport("cfgmgr32.dll",CharSet=CharSet.Unicode)] static extern int CM_Get_Device_Interface_List_SizeW(out uint n,ref Guid g,string instance,uint flags);
    [DllImport("cfgmgr32.dll",CharSet=CharSet.Unicode)] static extern int CM_Get_Device_Interface_ListW(ref Guid g,string instance,[Out]char[] buf,uint n,uint flags);
    [DllImport("cfgmgr32.dll",CharSet=CharSet.Unicode)] static extern int CM_Locate_DevNodeW(out uint id,string name,uint flags);
    [DllImport("cfgmgr32.dll",CharSet=CharSet.Unicode)] static extern int CM_Get_DevNode_PropertyW(uint id,ref Key k,out uint type,[Out]byte[] data,ref uint n,uint flags);
    [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern SafeFileHandle CreateFileW(string path,uint access,uint share,IntPtr sa,uint how,uint flags,IntPtr template);
    [DllImport("kernel32.dll",SetLastError=true)]static extern bool DeviceIoControl(SafeFileHandle h,uint code,byte[] input,int ilen,[Out]byte[] output,int olen,out int used,IntPtr overlap);
    SafeFileHandle h;
    public string Port{get;private set;}
    public bool Boot{get;private set;}
    public static string PathNow() {
        uint n;Check.That(CM_Get_Device_Interface_List_SizeW(out n,ref iface,null,0)==0 && n<65536,"Cannot enumerate Avid firmware interfaces.");
        var entries=new char[n];
        Check.That(CM_Get_Device_Interface_ListW(ref iface,null,entries,n,0)==0,"Enumeration changed. Refresh USB.");
        string[] paths=new string(entries).Split(new[]{'\0'},StringSplitOptions.RemoveEmptyEntries);
        Check.That(paths.Length<=1,"Connect only one Eleven Rack.");
        return paths.Length==0?null:paths[0];
    }
    public Avid(string path) {
        Check.That(!String.IsNullOrEmpty(path),"Eleven Rack not found. Check cable, power and Avid driver.");
        string[] parts=path.ToUpperInvariant().Split('#');
        Check.That(parts.Length==4 && parts[0]==@"\\?\USB" &&
            (parts[1]=="VID_0DBA&PID_B011&MI_00"||parts[1]=="VID_0DBA&PID_B811") &&
            parts[3]==iface.ToString("B").ToUpperInvariant(),"Unexpected device on Avid driver.");
        Boot=parts[1].EndsWith("B811");
        uint id,n=8192,type;var buf=new byte[n];
        Check.That(CM_Locate_DevNodeW(out id,@"USB\"+parts[1]+@"\"+parts[2],0)==0,"Device is no longer present.");
        Check.That(CM_Get_DevNode_PropertyW(id,ref location,out type,buf,ref n,0)==0 && type==0x2012,"Cannot determine physical USB port.");
        Port=Encoding.Unicode.GetString(buf,0,(int)n).Split('\0')[0].ToUpperInvariant();
        if(Port.EndsWith("#USBMI(0)"))Port=Port.Substring(0,Port.Length-9);
        Check.That(Port.Contains("#USB(") && Port.EndsWith(")"),"Ambiguous USB port.");
        h=CreateFileW(path,0xc0000000,3,IntPtr.Zero,3,0,IntPtr.Zero);
        if(h.IsInvalid)throw new Win32Exception(Marshal.GetLastWin32Error());
    }
    public byte[] Call(uint code,byte[] input,int size){
        var output=size==0?null:new byte[size];int used;
        if(!DeviceIoControl(h,code,input,input==null?0:input.Length,output,size,out used,IntPtr.Zero))throw new Win32Exception(Marshal.GetLastWin32Error());
        Check.That(used>=0 && used<=size,"Unexpected driver response length.");
        if(size>0)Array.Resize(ref output,used);
        return output;
    }
    public void Dispose(){if(h!=null)h.Dispose();}
}
internal sealed class Info {
    public int Timeout,Block,Version;
    public readonly string Port;
    public readonly bool Boot;
    public Info(ILink x){
        var d=x.Call(0x222034,null,18);
        Check.That(d.Length==18 && d[0]==18 && d[1]==1 && Check.H(d,8)==0x0dba &&
            Check.H(d,10)==(x.Boot?0xb811:0xb011),"Device descriptor mismatch.");
        Port=x.Port;Boot=x.Boot;Version=Check.H(d,12);
        var b=x.Call(0x222000,null,1024);
        Check.That(b.Length>=9 && b[1]==2 && Check.H(b,2)<=b.Length && Check.H(b,2)>=9,"Invalid configuration.");
        bool dfu=false;int len=Check.H(b,2);
        for(int p=0;p<len;p+=b[p]){
            Check.That(p+2<=len && b[p]>=2 && p+b[p]<=len,"Malformed USB descriptor.");
            if(b[p+1]==4)dfu=b[p]>=9 && b[p+5]==254 && b[p+6]==1;
            if(dfu && b[p+1]==33){
                Check.That(Block==0 && b[p]>=7 && (b[p+2]&1)==1,"Missing or ambiguous download interface.");
                Timeout=Check.H(b,p+3);Block=Check.H(b,p+5);
            }
        }
        Check.That(Block==1032 || Block==1024,"Unrecognized DFU block size.");
    }
    public override string ToString(){return "Eleven Rack  /  "+(Boot?"B811 update mode":"B011 normal")+"  /  "+Version.ToString("X4")+"  /  "+Block+" B  /  "+Port;}
}
}
