using System;
using System.IO;
namespace Eleven {
internal static class PersonalizeTests {
    static void Reject(Action act){
        try{act();}catch(InvalidDataException){return;}
        throw new Exception("Expected rejection.");
    }
    static byte[] Reply(string id){
        var b=new byte[35];new byte[]{240,19,11,0,18,121,96,0,1,1,62,3,1,1,0}.CopyTo(b,0);
        b[34]=247;
        var h=id.Replace("-","");
        for(int i=0;i<16;i++){
            int p=15+i/7*8,j=i%7,v=Convert.ToByte(h.Substring(i*2,2),16);
            b[p]|=(byte)((v>>7)<<j);b[p+1+j]=(byte)(v&127);
        }
        return b;
    }
    internal static void Run(string zip,string dfu){
        var template=Image.Load(dfu);
        Check.That(Personalize.IsRelease(template)&&Personalize.HasIdField(template),"Unrecognized release.");
        string folder=Path.Combine(Path.GetTempPath(),"TwelveRack-"+Guid.NewGuid().ToString("N"));
        Func<RigInfo> fail=()=>{throw new Exception("Unexpected MIDI query.");};
        try{
            Check.That(template.Generic,"Test requires a distribution DFU.");
            Reject(()=>new Personalize(0x2001,false,fail,template,folder));
            Reject(()=>new Personalize(0x2003,false,fail,template,folder));
            Reject(()=>new Personalize(0x2002,false,()=>{throw new InvalidDataException();},template,folder));
            var a=new Personalize(0x2001,true,fail,template,folder);
            var b=new Personalize(0x2001,true,fail,template,folder);
            string x=Build.Identity(a.Firmware.Data,true),y=Build.Identity(b.Firmware.Data,true);
            Check.That(x!=y,"ID reused.");
            Reject(()=>Build.Identity(template.Data,true));
            Reject(()=>new Transfer(()=>{throw new Exception("USB opened");},i=>{},(s,p)=>{}).Run(template,null,false));
            if(template.Hash==Build.ShorelineHash){
                var installed=Image.Load(zip);
                var id=Build.Identity(installed.Data,true);
                var exact=new Image(Build.Rebind(template.Data,id),"round trip");
                Check.That(exact.Hash==installed.Hash && Personalize.ReleaseName(exact)=="T14","T14 round trip mismatch.");
                Check.That(Personalize.ReleaseName(a.Firmware)=="T14","Wrong private name.");
            }else Check.That(Convert.ToBase64String(Build.MakeForId(zip,x))==Convert.ToBase64String(a.Firmware.Data),"Builder mismatch.");
            var badImage=(byte[])template.Data.Clone();badImage[200]^=1;
            Reject(()=>new Image(badImage,"corrupt"));
            var r=Reply(x);var info=new RigInfo(r);
            Check.That(info.Id==x && info.Mask==128,"INFO decode failed.");
            foreach(int i in new[]{0,5,6,7,8,10,11,12,13,31,34}){
                var bad=(byte[])r.Clone();bad[i]=127;Reject(()=>new RigInfo(bad));
            }
            Reject(()=>new RigInfo(Reply("eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee")));
            Check.That(RigInfo.IsRig("eleven rack") && RigInfo.IsRig("2- eleven rack rig") &&
                       !RigInfo.IsRig("eleven rack external"),"Port selection failed.");
            var c=new Personalize(0x2002,false,()=>info,template,folder);
            Check.That(c.Firmware.Hash==a.Firmware.Hash,"Rebinding failed.");
            c.Recheck(0x2002,()=>info);
            Reject(()=>c.Recheck(0x2002,()=>new RigInfo(Reply(y))));
            Reject(()=>c.Recheck(0x2001,fail));
            r[14]=1;Reject(()=>c.Recheck(0x2002,()=>new RigInfo(r)));
            File.WriteAllBytes(c.PathOnDisk,b.Firmware.Data);
            Reject(()=>c.Recheck(0x2002,()=>info));
            Check.That(Image.Load(dfu).Hash==template.Hash,"Original modified.");
            Console.WriteLine("PASS: first install, remap, upgrade, ID and directory checks, file integrity, simulated transfers. No hardware access.");
        }finally{
            if(Directory.Exists(folder)){
                foreach(var f in Directory.GetFiles(folder,Personalize.ReleaseName(template)+" - *.dfu"))File.Delete(f);
                Directory.Delete(folder);
            }
        }
    }
}
}
