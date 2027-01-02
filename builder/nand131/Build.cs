// Twelve Rack T13.1. No driver, MIDI or device access. No firmware bundled.
// b190 User IR implementation by Koen de Boevé, elevenrack-community.
using System;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Security.Cryptography;
using System.Net;
using System.Windows.Forms;

class Build {
    const string ZipName="ElevenRack-firmware-v2.0.2-b190-Linux-x86_64.zip";
    const string Url="https://github.com/kdbo/elevenrack-community/releases/download/firmware-v2.0.2-b190/"+ZipName;
    const string ZipHash="4b861b10dd8a58b4053556e9b441093fb50f2460c1c0e234a30de05f57bdfb83";
    const string BaseHash="9dcfe5b02a351ee33110140e3c74ea075fe52de82ec34db0a61a0372a2cd6855";
    internal const string ShorelineHash="b67bc82d73b2915304a370bce73bc632a5c13a791e96c8ebc24986b7f8eeac32";
    const string ShorelineLayout="5e8cd3bb213a719fa6f08d8777fb71eb6dfbd11ea2dc6fba49178ec08cc45df6";
    const string Layout="6520ba34a13a8c5c27c8ccbe72dd8e4287ab7fa0a874c68defa6c0182dce5320";
    const int Panel=193536, Raw=Panel+5411840, Size=5649186;
    static void Check(bool ok,string why){if(!ok)throw new InvalidDataException(why);}
    static string Hash(byte[] b){
        using(var h=SHA256.Create())return BitConverter.ToString(h.ComputeHash(b)).Replace("-","").ToLowerInvariant();
    }
    static byte[] Read(Stream input,int count){
        using(input){
            var b=new byte[count];
            for(int p=0;p<count;){
                int n=input.Read(b,p,count-p);
                Check(n>0,"Incomplete input.");p+=n;
            }
            Check(input.ReadByte()==-1,"Unexpected input length.");return b;
        }
    }
    static byte[] Source(string path){
        byte[] blob;
        if(path=="--download"){
            ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
            var request=WebRequest.CreateHttp(Url);
            request.UserAgent="TwelveRack-T13.1";request.Timeout=60000;
            using(var response=request.GetResponse())blob=Read(response.GetResponseStream(),6823041);
        }else blob=Read(File.OpenRead(path),6823041);
        Check(Hash(blob)==ZipHash,"Wrong b190 ZIP. Use the unmodified Linux x86_64 archive.");
        using(var z=new ZipArchive(new MemoryStream(blob),ZipArchiveMode.Read)){
            var entry=z.GetEntry("Eleven Rack v2.0.2 b190 Updater");
            var container=Read(entry.Open(),checked((int)entry.Length));
            var image=new byte[Size];
            Array.Copy(container,527603,image,0,Size);
            Check(Hash(image)==BaseHash,"Unexpected b190 firmware.");return image;
        }
    }
    static uint Crc(byte[] b,int p,int end,uint value){
        for(;p<end;p++){
            value^=b[p];
            for(int i=0;i<8;i++)value=(value>>1)^((value&1)==1?0xedb88320u:0);
        }return value;
    }
    static void Put(byte[] b,int p,uint v){BitConverter.GetBytes(v).CopyTo(b,p);}
    static void Frames(byte[] image,byte[] data,bool write){
        int[] next={0,Panel};
        for(int at=0;at<Size-18;at+=1032){
            int region=BitConverter.ToUInt16(image,at+6);
            int offset=BitConverter.ToInt32(image,at)+(region==0?0:Panel);
            Check(region<2&&offset==next[region]&&BitConverter.ToUInt16(image,at+4)==1024,"Invalid frame.");
            if(write)Array.Copy(data,offset,image,at+8,1024);
            else Array.Copy(image,at+8,data,offset,1024);
            next[region]+=1024;
        }
        Check(next[0]==Panel&&next[1]==Raw,"Wrong region sizes.");
    }
    static string PriorId(string path){
        return Identity(Read(File.OpenRead(path),Size),false);
    }
    internal static string Identity(byte[] image,bool currentOnly){
        bool shoreline;
        return Identity(image,currentOnly,out shoreline);
    }
    internal static string Identity(byte[] image,bool currentOnly,out bool shoreline){
        Check(image.Length==Size,"Unexpected firmware size.");
        Check(Crc(image,0,Size,uint.MaxValue)==0,"Invalid prior DFU checksum.");
        var data=new byte[Raw];
        Frames(image,data,false);
        string id=Encoding.ASCII.GetString(data,0x2f2f0,38);
        string uuid=id.Replace("\0","");
        Guid guid;
        Check(Guid.TryParseExact(uuid,"D",out guid)&&guid.ToString("D")==uuid&&
              uuid[14]=='4'&&"89ab".Contains(uuid[19].ToString())&&
              id==uuid.Insert(19,"\0")+"\0","Invalid prior ID.");
        const string marker="eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee";
        Check(uuid!=marker,"Placeholder ID.");
        string hex=uuid.Replace("-",""), mh=marker.Replace("-","");
        Check(Crc(data,0,0x2f368,uint.MaxValue)==0 &&
              Crc(data,Panel+5326608,Panel+5332824,0)==BitConverter.ToUInt32(data,Panel+5332828),"Invalid prior sections.");
        for(int i=0;i<16;i++){
            Check(data[Panel+5332808+i]==Convert.ToByte(hex.Substring(2*i,2),16),"Mismatched prior ID.");
            data[Panel+5332808+i]=Convert.ToByte(mh.Substring(2*i,2),16);
        }
        Encoding.ASCII.GetBytes(marker.Insert(19,"\0")+"\0").CopyTo(data,0x2f2f0);
        Put(data,0x2f364,Crc(data,0,0x2f364,uint.MaxValue));
        Put(data,Panel+5332828,Crc(data,Panel+5326608,Panel+5332824,0));
        var hash=Hash(data);
        shoreline=hash==ShorelineLayout;
        Check(shoreline||hash==Layout||!currentOnly&&hash=="7a194ba147f20c2da6876d031a7df0271751bec22d79b023af01be37f9efbacc","Choose the matching T13.1 or T14 release file for this rack.");
        return uuid;
    }
    static byte[] Make(string source,string prior){
        return MakeForId(source,prior==null?Guid.NewGuid().ToString("D"):PriorId(prior));
    }
    internal static byte[] MakeForId(string source,string id){
        var image=Source(source);
        var data=new byte[Raw];
        Frames(image,data,false);
        var patch=Read(new GZipStream(typeof(Build).Assembly.GetManifestResourceStream("delta"),CompressionMode.Decompress),Raw);
        for(int i=0;i<Raw;i++)data[i]^=patch[i];
        Check(Hash(data)==Layout,"Unexpected T13.1 layout.");
        return Bind(image,data,id);
    }
    // Only the pinned release template can arrive without a rack identity.
    internal const string GenericHash="12ef50a93d1c728307a47f908c750e590b291e73dac210b787123a77856d19b4";
    internal static byte[] Rebind(byte[] source,string id){
        string digest=Hash(source);
        bool generic=digest==GenericHash||digest==ShorelineHash;
        if(!generic)Identity(source,true);
        var image=(byte[])source.Clone();
        var data=new byte[Raw];
        Frames(image,data,false);
        if(generic){
            Check(Hash(data)==(digest==ShorelineHash?ShorelineLayout:Layout),"Wrong distribution layout.");
            image[Size-10]=0; // Distribution 0x0110 to installed 0x0100.
        }
        return Bind(image,data,id);
    }
    static byte[] Bind(byte[] image,byte[] data,string id){
        Guid guid;
        Check(Guid.TryParseExact(id,"D",out guid)&&guid.ToString("D")==id&&id[14]=='4'&&
              "89ab".Contains(id[19].ToString())&&id!="eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee","Invalid rack ID.");
        Encoding.ASCII.GetBytes(id.Insert(19,"\0")+"\0").CopyTo(data,0x2f2f0);
        string hex=id.Replace("-","");
        for(int i=0;i<16;i++)data[Panel+5332808+i]=Convert.ToByte(hex.Substring(i*2,2),16);
        Put(data,0x2f364,Crc(data,0,0x2f364,uint.MaxValue));
        Put(data,Panel+5332828,Crc(data,Panel+5326608,Panel+5332824,0));
        Check(Crc(data,0,0x2f368,uint.MaxValue)==0,"Invalid panel checksum.");
        int k=Panel+8;
        for(int i=0;i<33;i++){
            int q=k+12+BitConverter.ToInt32(data,k+8);
            Check(BitConverter.ToUInt32(data,k)==0x58535901&&BitConverter.ToUInt32(data,q)==0x58535902&&
                Crc(data,k+4,q,0)==BitConverter.ToUInt32(data,q+4),"Invalid DSP section.");
            k=q+12;
        }
        Check(BitConverter.ToUInt32(data,k)==0x58535906,"Invalid DSP end.");
        Frames(image,data,true);
        Put(image,Size-4,Crc(image,0,Size-4,uint.MaxValue));
        Check(Crc(image,0,Size,uint.MaxValue)==0,"DFU checksum error.");
        return image;
    }
    static string Save(string input,string output,string prior){
        Check(output.EndsWith(".dfu",StringComparison.OrdinalIgnoreCase),"Choose a new .dfu filename.");
        var image=Make(input,prior);
        using(var f=new FileStream(output,FileMode.CreateNew,FileAccess.Write))f.Write(image,0,image.Length);
        string h=Hash(image);Check(Hash(File.ReadAllBytes(output))==h,"Disk verification failed.");return h;
    }
    [STAThread] public static int Main(string[] args){
        bool gui=args.Length==0;
        try{
            if(!gui){
                Check(args.Length==2||args.Length==3,"Supply ZIP or --download, new DFU path, and optionally the previous T13.1 NAND DFU.");
                Console.WriteLine(Save(args[0],args[1],args.Length==3?args[2]:null));return 0;
            }
            Application.EnableVisualStyles();
            string title="Twelve Rack  ·  T13.1 Six Bass Chain";
            var action=MessageBox.Show("Already running Twelve Rack T13.1 NAND?\n\nYes   Select the private DFU installed on this rack to keep its IR bank ID.\nNo   First install from stock 2.0.1 only. Generates a new ID.\nCancel   All other firmware or missing prior file.",title,MessageBoxButtons.YesNoCancel,MessageBoxIcon.Question,MessageBoxDefaultButton.Button3);
            if(action==DialogResult.Cancel)return 0;
            string prior=null;
            if(action==DialogResult.Yes)using(var pick=new OpenFileDialog{Title="Installed T13.1 NAND DFU for this rack",Filter="Private DFU|*.dfu"}){
                if(pick.ShowDialog()!=DialogResult.OK)return 0;
                prior=pick.FileName;
                PriorId(prior);
            }
            var answer=MessageBox.Show(""+(prior==null?"First install from stock 2.0.1. A new rack ID will be generated. Cancel if you already have a user bank.":"Upgrade using the selected rack ID. Keep both DFUs private.")+"\n\nThis program only builds a file. Back up your rigs and IRs before flashing. A failed flash could prevent startup.\n\nDownload Koen de Boevé’s b190 Linux archive from GitHub? It is a data source on Windows and will never run. Choose No to select the ZIP yourself.",title,MessageBoxButtons.YesNoCancel,MessageBoxIcon.Information);
            if(answer==DialogResult.Cancel)return 0;
            string source="--download";
            if(answer==DialogResult.No)using(var pick=new OpenFileDialog{Filter="b190 Linux x86_64 ZIP|*.zip"}){
                if(pick.ShowDialog()!=DialogResult.OK)return 0;source=pick.FileName;
            }
            using(var save=new SaveFileDialog{FileName="Twelve Rack T13.1 Six Bass Chain.dfu",Filter="Eleven Rack firmware|*.dfu"}){
                if(save.ShowDialog()!=DialogResult.OK)return 0;
                string h=Save(source,save.FileName,prior);
                MessageBox.Show("Built and verified\n"+save.FileName+"\n\nSHA-256\n"+h+"\n\nNothing was written to the rack. Read the installation guide before using Twelve Rack Flasher.",title);
            }
            return 0;
        }catch(Exception e){if(gui)MessageBox.Show(e.Message,"Build stopped");else Console.Error.WriteLine(e.Message);return 1;}
    }
}
