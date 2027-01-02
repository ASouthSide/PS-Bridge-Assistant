using System;
using System.IO;
using System.Text;

// The only authoritative directory pointer. Do not store the API vault here.
public static class BridgeDirectory {
    public static string Shared {
        get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),@"PS-GPT-Bridge\exchange.txt"); }
    }
    public static string Normalize(string value) {
        string p=(value??"").Trim().Replace('/','\\');
        if(p.Length<3 || p[1]!=':' || !Char.IsLetter(p[0]) || p[2]!='\\' || p.IndexOf(':',2)>=0
           || p.IndexOfAny(new[]{'"','*','?','<','>','|'})>=0)
            throw new IOException("请选择本机磁盘上的专用文件夹。");
        p=Path.GetFullPath(p).TrimEnd('\\');
        if(p.Length<=2)throw new IOException("不能使用磁盘根目录。");
        return p;
    }
    public static string Read(string file) {
        using(var fs=File.Open(file,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete))
        using(var reader=new StreamReader(fs))return Normalize(reader.ReadToEnd());
    }
    public static bool Same(string a,string b) {
        return String.Equals(Normalize(a),Normalize(b),StringComparison.OrdinalIgnoreCase);
    }
    public static void Check(string path,string home) {
        path=Normalize(path);
        home=Normalize(home);
        bool insideHome=path.StartsWith(home+"\\",StringComparison.OrdinalIgnoreCase);
        bool underExchange=Same(path,Path.Combine(home,"Exchange"))
            || path.StartsWith(home+@"\Exchange\",StringComparison.OrdinalIgnoreCase);
        if(home.StartsWith(path+"\\",StringComparison.OrdinalIgnoreCase)
            || (insideHome && !underExchange))
            throw new IOException("交接目录不能位于程序上级目录或程序内部子目录中，可与安装目录一致、使用 Exchange 文件夹或选择其他单独目录。");
        if(!Directory.Exists(path))throw new DirectoryNotFoundException("交接目录暂不可用，请检查磁盘。");
        var probe=Path.Combine(path,".ps-bridge-"+Guid.NewGuid().ToString("N"));
        using(var stream=new FileStream(probe,FileMode.CreateNew,FileAccess.Write,FileShare.None,1,FileOptions.DeleteOnClose))
            stream.WriteByte(1);
    }
    public static void Save(string file,string path) {
        path=Normalize(path);
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        var tmp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
        try {
            File.WriteAllText(tmp,path,new UTF8Encoding(false));
            if(File.Exists(file))File.Replace(tmp,file,null);
            else File.Move(tmp,file);
        }finally { if(File.Exists(tmp))File.Delete(tmp); }
    }
    public static void Choose(string path) {
        Check(path,AppDomain.CurrentDomain.BaseDirectory);
        Save(Shared,path);
    }
    public static bool Changed(string root) {
        try { var next=Read(Shared);return !Same(next,root) && Directory.Exists(next); }
        catch(IOException){return false;}catch(UnauthorizedAccessException){return false;}
    }
}
