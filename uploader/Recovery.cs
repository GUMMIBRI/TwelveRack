using System;
using System.IO;
using System.Reflection;

namespace Eleven {
internal static class Recovery {
    public const string Resource = "VerifiedStock201";
    public const string Filename = "Eleven Rack 2.0.1 - Stock.dfu";
    public static readonly string Folder = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Twelve Rack", "Flasher");
    public static string Cache { get { return Path.Combine(Folder, Filename); } }
    public static Image Verify(Image img) {
        Check.That(img.Hash == Image.Stock, "Select the original Eleven Rack 2.0.1 stock DFU for recovery.");
        return img;
    }
    public static Image Embedded() {
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(Resource)) {
            if (stream == null) return null;
            using (var reader = new BinaryReader(stream)) {
                Check.That(stream.Length == 5515026, "Incomplete built-in recovery file.");
                return Verify(new Image(reader.ReadBytes((int)stream.Length), Filename));
            }
        }
    }
    public static Image Find(string dir, out string origin) {
        origin = "Built in";
        var stock = Embedded();
        if (stock != null) return stock;
        foreach (string candidate in new [] {
            Cache, Path.Combine(dir, Filename), Path.Combine(dir, "Stock recovery", Filename),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads", Filename)
        }) {
            try {
                if (File.Exists(candidate)) {
                    stock = Verify(Image.Load(candidate));
                    origin = candidate == Cache ? "Saved on this PC" : "Local file";
                    return stock;
                }
            } catch (IOException) {} catch (InvalidDataException) {} catch (UnauthorizedAccessException) {}
        }
        origin = "Missing";
        return null;
    }
    public static Image Save(string path) {
        var img = Verify(Image.Load(path));
        Directory.CreateDirectory(Folder);
        string tmp = Cache + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try {
            File.WriteAllBytes(tmp,img.Data);
            Verify(Image.Load(tmp));
            if (File.Exists(Cache)) File.Replace(tmp,Cache,null);
            else File.Move(tmp,Cache);
        } finally { if (File.Exists(tmp)) File.Delete(tmp); }
        return Verify(Image.Load(Cache));
    }
}
}
