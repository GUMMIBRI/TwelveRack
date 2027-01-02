using System;
using System.IO;
namespace Eleven {
internal sealed class Personalize {
    readonly string id;
    readonly int version;
    readonly RigInfo prior;
    internal readonly Image Firmware;
    internal readonly string PathOnDisk;
    internal string Summary {
        get {return prior==null?"First install. A new rack ID was created.":"Upgrade. Existing rack ID retained.";}
    }
    internal static string ReleaseName(Image img){
        if(img.Generic)return img.Hash==Build.ShorelineHash?"T14":"T13.1";
        bool shoreline;
        Build.Identity(img.Data,true,out shoreline);
        return shoreline?"T14":"T13.1";
    }
    internal static bool IsRelease(Image img){
        if(img.Generic)return true;
        if(img.Revision!=0x2002 || img.Data.Length!=5649186)return false;
        try{Build.Identity(img.Data,true);return true;}
        catch(InvalidDataException){return false;}
    }
    internal static bool HasIdField(Image img){
        // Only for a controller layout with the split UUID at 0x2f2f0.
        int start=0x2f2f0/1024*1032+8+0x2f2f0%1024;
        if(img.Data.Length<start+38 || Check.W(img.Data,0)!=0 ||
            Check.H(img.Data,6)!=0 || Check.W(img.Data,16)!=0x2f368)return false;
        var s=System.Text.Encoding.ASCII.GetString(img.Data,start,38);
        Guid ignored;
        return Guid.TryParseExact(s.Replace("\0",""),"D",out ignored);
    }
    internal Personalize(int revision,bool firstConfirmed,Func<RigInfo> read,Image supplied,string folder){
        version=revision;
        Check.That(supplied!=null && IsRelease(supplied),"Open the verified T14 or T13.1 release file.");
        if(version==0x2001){
            Check.That(firstConfirmed,"Confirm a first install from stock 2.0.1.");
            id=Guid.NewGuid().ToString("D");
        }else{
            Check.That(version==0x2002,"Preparation requires stock 2.0.1 or a supported b190 installation.");
            prior=read();id=prior.Id;
        }
        byte[] data=Build.Rebind(supplied.Data,id);
        Check.That(Build.Identity(data,true)==id,"ID check failed.");
        string release=ReleaseName(supplied);
        var img=new Image(data,release);
        Check.That(ReleaseName(img)==release,"Firmware version changed during preparation.");
        string name=release+" - "+img.Hash.Substring(0,12)+".dfu";
        Directory.CreateDirectory(folder);
        PathOnDisk=Path.Combine(folder,name);
        if(!File.Exists(PathOnDisk)){
            string tmp=PathOnDisk+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{
                File.WriteAllBytes(tmp,data);
                Check.That(Image.Load(tmp).Hash==img.Hash,"Incomplete personal copy.");
                File.Move(tmp,PathOnDisk);
            }finally{if(File.Exists(tmp))File.Delete(tmp);}
        }
        Firmware=Image.Load(PathOnDisk);
        VerifyFile();
        Check.That(Firmware.Hash==img.Hash,"File name occupied. Keep a backup and check My firmware.");
        Bench.Run(Firmware);
    }
    void VerifyFile(){
        Check.That(Image.Load(PathOnDisk).Hash==Firmware.Hash && Build.Identity(Firmware.Data,true)==id,
            "Personal firmware changed. Prepare the file again.");
    }
    internal void Recheck(int revision,Func<RigInfo> read){
        Check.That(version==revision,"Rack revision changed. Prepare the file again.");
        VerifyFile();
        if(prior!=null){
            RigInfo now=read();
            Check.That(id==now.Id && prior.Mask==now.Mask && prior.BuildNumber==now.BuildNumber,
                "Rack or User IR directory changed. Prepare the file again.");
        }
    }
}
}
