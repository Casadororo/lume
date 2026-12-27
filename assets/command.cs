// lume.exe, the command of the installed app for PowerShell and cmd. A .cmd file would do, but Windows reads the words of its caller a second
// time: a title with a quote and a "&" in it ran what came after, and a text was cut at its first line. This one hands them on untouched.
// Which program to start stands in the .cmd of the same name beside it, which still works where this file was taken away.
using System; using System.ComponentModel; using System.IO; using System.Reflection; using System.Runtime.InteropServices; using System.Text; using System.Text.RegularExpressions;

// the uninstaller knows the file by this number (see installer.nsh)
[assembly: AssemblyTitle("The lume command")] [assembly: AssemblyProduct("Lume")] [assembly: AssemblyFileVersion("7.6.85.77")]

static class Command {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Start { public int size; public string a, desktop, title; public int x, y, w, h, cw, ch, fill, flags; public short show, b; public IntPtr c, input, output, error; }
  [StructLayout(LayoutKind.Sequential)] struct Made { public IntPtr process, thread; public int id, tid; }
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CreateProcessW(string app, StringBuilder line, IntPtr a, IntPtr b, bool inherit, int flags, IntPtr env, string dir, ref Start s, out Made m);
  [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int which);
  [DllImport("kernel32.dll")] static extern bool SetHandleInformation(IntPtr h, int mask, int flags);
  [DllImport("kernel32.dll")] static extern int WaitForSingleObject(IntPtr h, int ms);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h, out int code);

  static int Main() {
    try {
      Match m = Regex.Match(File.ReadAllText(Path.ChangeExtension(Assembly.GetExecutingAssembly().Location, ".cmd")), "^\"([^\"]+)\" \"([^\"]+)\" %\\*", RegexOptions.Multiline); if (!m.Success) throw new Exception("the file lume.cmd beside this one is not the one of the app. Open Lume once");
      string exe = Environment.ExpandEnvironmentVariables(m.Groups[1].Value), cli = Environment.ExpandEnvironmentVariables(m.Groups[2].Value), words = Regex.Replace(Environment.CommandLine, "^\\s*(\"[^\"]*\"|[^\\s\"]+)+", "");
      Environment.SetEnvironmentVariable("ELECTRON_RUN_AS_NODE", "1"); Console.CancelKeyPress += delegate(object o, ConsoleCancelEventArgs e) { e.Cancel = true; };
      Start s = new Start(); s.size = Marshal.SizeOf(typeof(Start)); s.flags = 0x100; s.input = GetStdHandle(-10); s.output = GetStdHandle(-11); s.error = GetStdHandle(-12); foreach (IntPtr h in new IntPtr[] { s.input, s.output, s.error }) SetHandleInformation(h, 1, 1);
      Made p; if (!CreateProcessW(exe, new StringBuilder("\"" + exe + "\" \"" + cli + "\"" + words), IntPtr.Zero, IntPtr.Zero, true, 0, IntPtr.Zero, null, ref s, out p)) throw new Win32Exception();
      int code; WaitForSingleObject(p.process, -1); GetExitCodeProcess(p.process, out code); return code;
    } catch (Exception e) { Console.Error.WriteLine("lume: " + e.Message); return 1; }
  }
}
