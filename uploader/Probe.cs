using System;
using System.IO;
namespace Eleven{
internal class Probe {
    static int Main(string[] args) {
        try{
            if(args.Length==1 && args[0]=="--probe"){
                Console.WriteLine(Transfer.Probe());return 0;
            }
            if(args.Length==3 && args[0]=="--test-id"){
                PersonalizeTests.Run(args[1],args[2]);return 0;
            }
            foreach(string arg in args){
                Image x=Image.Load(arg);
                Console.WriteLine(x.ToString()+"  "+x.Hash);
                Bench.Simulate(x);
                Console.WriteLine("Simulation passed with both block sizes and fault handling.");
            }
            return 0;
        }catch(Exception e){Console.Error.WriteLine(e);return 1;}
    }
}
}
