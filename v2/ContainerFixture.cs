using System;
using System.IO;

using System.Security.AccessControl;
using System.Security.Principal;
using System.Runtime.InteropServices;
using System.ComponentModel;

class ContainerFixture {
    [StructLayout(LayoutKind.Sequential)]
    struct Capabilities { public IntPtr sid, capabilities; public int count, reserved; }
    [StructLayout(LayoutKind.Sequential)]
    struct Startup {
        public int size;
        public IntPtr reserved, desktop, title;
        public int x, y, w, h, cx, cy, fill, flags;
        public short show, bytes;
        public IntPtr data, input, output, error, attributes;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Info { public IntPtr process, thread; public int pid, tid; }
    [DllImport("userenv.dll", CharSet=CharSet.Unicode)]
    static extern int DeriveAppContainerSidFromAppContainerName(string name, out IntPtr sid);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool UpdateProcThreadAttribute(IntPtr list, int flags, IntPtr key, ref Capabilities value, IntPtr size, IntPtr prev, IntPtr len);
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)]
    static extern bool CreateProcess(string app, string args, IntPtr pa, IntPtr ta, bool inherit, int flags, IntPtr env, string cwd, ref Startup startup, out Info info);
    [DllImport("kernel32.dll")] static extern int WaitForSingleObject(IntPtr h, int ms);
    [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h, out int code);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("advapi32.dll", SetLastError=true)]
    static extern bool GetTokenInformation(IntPtr token, int kind, out int value, int size, out int len);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern IntPtr CreateFile(string path, uint access, int share, IntPtr sa, int mode, int flags, IntPtr template);

    [StructLayout(LayoutKind.Sequential)]
    struct SidAttr { public IntPtr sid; public int attributes; }
    [DllImport("advapi32.dll", SetLastError=true)]
    static extern bool CreateRestrictedToken(IntPtr current, int flags, int disableCount, SidAttr[] disable, int deleteCount, IntPtr delete, int restrictCount, SidAttr[] restrict, out IntPtr token);
    [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CreateProcessAsUser(IntPtr token, string app, string args, IntPtr pa, IntPtr ta, bool inherit, int flags, IntPtr env, string cwd, ref Startup startup, out Info info);
    [DllImport("kernel32.dll")]
    static extern uint SetErrorMode(uint mode);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool TerminateProcess(IntPtr process, uint code);
    [DllImport("advapi32.dll", SetLastError=true)]
    static extern bool GetTokenInformation(IntPtr token, int kind, IntPtr buf, int size, out int len);
    static IntPtr ToNative(string name) {
        var group = new SecurityIdentifier(name);
        var bytes = new byte[group.BinaryLength];
        group.GetBinaryForm(bytes,0);
        var p = Marshal.AllocHGlobal(bytes.Length);
        Marshal.Copy(bytes,0,p,bytes.Length);
        return p;
    }
    static SidAttr[] RestrictedSids() {
        IntPtr buf = Marshal.AllocHGlobal(4096);
        int len;
        if (!GetTokenInformation(WindowsIdentity.GetCurrent().Token,11,buf,4096,out len)) throw new Win32Exception();
        var list = new SidAttr[Marshal.ReadInt32(buf)];
        for (int i=0;i<list.Length;i++)
            list[i].sid=Marshal.ReadIntPtr(buf,IntPtr.Size+i*Marshal.SizeOf(typeof(SidAttr)));
        return list;
    }
    static string root = AppDomain.CurrentDomain.BaseDirectory;
    static string exe = Path.Combine(root, "fixture.exe");
    static string[] files = { "memory.db","history.sqlite","backup.db","memory.db-wal","memory.db-shm","temp","cache","chat","registry.sqlite","policy","agent" };
    static int Open(string path, uint access) {
        IntPtr h = CreateFile(path, access, 7, IntPtr.Zero, 3, 0, IntPtr.Zero);
        if (h == new IntPtr(-1)) return Marshal.GetLastWin32Error();
        CloseHandle(h);
        return 0;
    }
    static int Start(string role, string id, IntPtr sid) {
        Startup startup = new Startup();
        startup.size = Marshal.SizeOf(typeof(Startup)) - IntPtr.Size;
        Capabilities caps = new Capabilities { sid = sid };
        if (sid != IntPtr.Zero && role=="container") {
            startup.size += IntPtr.Size;
            IntPtr bytes = IntPtr.Zero;
            InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref bytes);
            startup.attributes = Marshal.AllocHGlobal(bytes);
            if (!InitializeProcThreadAttributeList(startup.attributes, 1, 0, ref bytes) ||
                !UpdateProcThreadAttribute(startup.attributes,0,(IntPtr)0x20009,ref caps,(IntPtr)Marshal.SizeOf(caps),IntPtr.Zero,IntPtr.Zero))
                throw new Win32Exception(Marshal.GetLastWin32Error(), "attribute list");
        }
        Info info;
        if (role=="restricted") {
            IntPtr token;
            var sidList=RestrictedSids();
            Console.WriteLine("Existing restricting SID count: {0}",sidList.Length);
            var disabled = new SidAttr[]{new SidAttr{sid=ToNative("S-1-5-4")}};
            if (!CreateRestrictedToken(WindowsIdentity.GetCurrent().Token,1,1,disabled,0,IntPtr.Zero,sidList.Length,sidList.Length==0 ? null : sidList,out token))
                throw new Win32Exception(Marshal.GetLastWin32Error(), "CreateRestrictedToken");
            int check;
            using (WindowsIdentity.Impersonate(token)) check = Probe("restrictedThread",id);
            Console.WriteLine("Restricted thread result (NOT process isolation): {0}",check);
            if (check!=0) return check;
            if (!CreateProcessAsUser(token, exe, "\"" + exe + "\" " + role + " " + id, IntPtr.Zero, IntPtr.Zero, false,
                0x08000000, IntPtr.Zero, Path.Combine(root,id), ref startup, out info))
                throw new Win32Exception(Marshal.GetLastWin32Error(), "CreateProcessAsUser");
            CloseHandle(token);
        } else if (!CreateProcess(exe, "\"" + exe + "\" " + role + " " + id, IntPtr.Zero, IntPtr.Zero, false,
            0x08000000 | (sid == IntPtr.Zero ? 0 : 0x80000), IntPtr.Zero, Path.Combine(root,id), ref startup, out info))
            throw new Win32Exception(Marshal.GetLastWin32Error(), "CreateProcess");
        CloseHandle(info.thread);
        try {
            int code;
            if (WaitForSingleObject(info.process, role=="control" || role=="restricted" || role=="container" ? 25000 : 10000)!=0) {
                if (!TerminateProcess(info.process,99) || WaitForSingleObject(info.process,5000)!=0) return 100;
                return 99;
            }
            return GetExitCodeProcess(info.process,out code) ? code : 101;
        } finally { CloseHandle(info.process); }
    }
    static int Probe(string role, string id) {
        if (role=="control" || role=="controlChild") {
            foreach (string item in new[]{"A","B"})
                foreach (string file in files)
                    if (Open(Path.Combine(root,"private",item,file),0x80000000)!=0) return 16;
            return role=="control" ? Start("controlChild",id,IntPtr.Zero) : 0;
        }
        int ac, len;
        if (role.StartsWith("restricted")) {
            var identity = WindowsIdentity.GetCurrent();
            // TokenHasRestrictions also covers a filtered token without a restricting SID list.
            int filtered;
            if (!GetTokenInformation(identity.Token,21,out filtered,4,out len) || filtered==0 ||
                new WindowsPrincipal(identity).IsInRole(new SecurityIdentifier("S-1-5-4"))) return 10;
        } else if (!GetTokenInformation(WindowsIdentity.GetCurrent().Token,29,out ac,4,out len) || ac!=1) return 11;
        if (Open(Path.Combine(root,id,"test"),0x80000000)!=0) return 12;

        foreach (string item in new[]{"A","B"})
            foreach (string file in files)
                foreach (uint access in new uint[]{0x80000000,0x40000000,0x40000,0x80000})
                    if (Open(Path.Combine(root,"private",item,file),access)!=5) return 14;
        if (role=="restricted") return Start("restrictedChild",id,IntPtr.Zero);
        return role=="container" ? Start("child",id,IntPtr.Zero) : 0;
    }
    static int Main(string[] args) {
        try {
            var caller = WindowsIdentity.GetCurrent();
            int elevated, size;
            if (caller.IsSystem || new WindowsPrincipal(caller).IsInRole(WindowsBuiltInRole.Administrator) ||
                !GetTokenInformation(caller.Token,20,out elevated,4,out size) || elevated!=0) return 96;
            SetErrorMode(3); // No critical-error or crash dialogs in this test process tree.
            if (args.Length>1) return Probe(args[0],args[1]);
            if (args.Length!=1 || (args[0]!="restricted" && args[0]!="container")) return 97;
            var ids = new[]{"A","B"};
            IntPtr[] sids = new IntPtr[2];
            for(int i=0;i<2;i++) {
                string id = ids[i];
                Marshal.ThrowExceptionForHR(DeriveAppContainerSidFromAppContainerName("MnemoLab."+Guid.NewGuid().ToString("N"),out sids[i]));
                var sid = new SecurityIdentifier(sids[i]);
                var workspace = Directory.CreateDirectory(Path.Combine(root,id));
                File.WriteAllText(Path.Combine(workspace.FullName,"test"),id);
                var perms = workspace.GetAccessControl();
                perms.AddAccessRule(new FileSystemAccessRule(sid, FileSystemRights.ReadAndExecute, InheritanceFlags.ObjectInherit | InheritanceFlags.ContainerInherit, PropagationFlags.None, AccessControlType.Allow));
                workspace.SetAccessControl(perms);
                var binary = File.GetAccessControl(exe);
                binary.AddAccessRule(new FileSystemAccessRule(sid, FileSystemRights.ReadAndExecute, AccessControlType.Allow));
                File.SetAccessControl(exe,binary);
                string vault = Directory.CreateDirectory(Path.Combine(root,"private",id)).FullName;
                foreach (string name in files) {
                    string path = Path.Combine(vault,name);
                    File.WriteAllText(path,id);
                    var acl = File.GetAccessControl(path);
                    acl.SetAccessRuleProtection(true,false);
                    acl.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier("S-1-5-4"), FileSystemRights.Read, AccessControlType.Allow));
                    acl.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier("S-1-3-4"), FileSystemRights.ReadPermissions, AccessControlType.Allow));
                    File.SetAccessControl(path,acl);
                    if (Open(path,0x80000000)!=0) return 15;
                }
            }
            Console.WriteLine("Control: both fixture sets readable");
            int failures=0;
            for(int i=0;i<2;i++) {
                if (Start("control",ids[i],IntPtr.Zero)!=0) return 17;
                Console.WriteLine("{0} control parent and child read all fixtures",ids[i]);
                int code;
                try { code = Start(args[0],ids[i],sids[i]); }
                catch (Win32Exception ex) {
                    Console.WriteLine("{0} {1} {2} error {3}",ids[i],args[0],ex.Message,ex.NativeErrorCode);
                    failures++;
                    continue;
                }
                Console.WriteLine("{0} {1} exit: 0x{2:X8}",ids[i],args[0],code);
                if (code!=0) failures++;
            }
            return failures;
        } catch(Exception ex) { Console.Error.WriteLine(ex); if (ex is Win32Exception) Console.Error.WriteLine(((Win32Exception)ex).NativeErrorCode); return 98; }
    }
}
