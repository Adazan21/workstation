// How fast the Wi-Fi list refreshes: Workstation's way (the core's QuickWifi: Windows' Native Wifi, wlanapi) against Windows' own ways
// (Windows.Devices.WiFi, what Settings and the Wi-Fi flyout use; and netsh wlan). Read-only: it looks at the networks around, asks the
// adapter to look again (as Windows does by itself every minute or so) and changes nothing; no window. It runs on a PC with Wi-Fi
// (the Sandbox has none). Build with the core's references (see build-shell.cmd) and run: WifiRefresh.exe [rounds]
//   cached:  the list as Windows last saw it          scan: ask for a new look, until the new list is in hand
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

static class WifiRefresh {
    delegate void Notify(IntPtr data, IntPtr ctx);
    [DllImport("wlanapi")] static extern uint WlanOpenHandle(uint version, IntPtr r, out uint negotiated, out IntPtr h);
    [DllImport("wlanapi")] static extern uint WlanCloseHandle(IntPtr h, IntPtr r);
    [DllImport("wlanapi")] static extern void WlanFreeMemory(IntPtr p);
    [DllImport("wlanapi")] static extern uint WlanEnumInterfaces(IntPtr h, IntPtr r, out IntPtr list);
    [DllImport("wlanapi")] static extern uint WlanGetAvailableNetworkList(IntPtr h, ref Guid g, uint flags, IntPtr r, out IntPtr list);
    [DllImport("wlanapi")] static extern uint WlanScan(IntPtr h, ref Guid g, IntPtr ssid, IntPtr ie, IntPtr r);
    [DllImport("wlanapi")] static extern uint WlanRegisterNotification(IntPtr h, uint source, bool ignoreDuplicate, Notify fn, IntPtr ctx, IntPtr r, out uint prev);
    static readonly ManualResetEventSlim scanned = new ManualResetEventSlim(false); static Notify keep; static Stopwatch since = Stopwatch.StartNew(); static readonly List<string> heard = new List<string>();

    static List<string> Names(IntPtr h, Guid g) { var r = new List<string>(); IntPtr l; if (WlanGetAvailableNetworkList(h, ref g, 0, IntPtr.Zero, out l) != 0) return r; int n = Marshal.ReadInt32(l, 0); for (int i = 0; i < n; i++) { var p = l + 8 + i * 628; int len = Marshal.ReadInt32(p, 512); var b = new byte[Math.Min(32, len)]; Marshal.Copy(p + 516, b, 0, b.Length); r.Add(System.Text.Encoding.UTF8.GetString(b) + "/" + Marshal.ReadInt32(p, 604)); } WlanFreeMemory(l); return r; }
    static double Med(List<double> l) { var s = l.OrderBy(x => x).ToList(); return s[s.Count / 2]; }
    static string Show(List<double> l) { return "median " + Med(l).ToString("0.0") + " ms (" + string.Join(", ", l.Select(x => x.ToString("0"))) + ")"; }

    static int Main(string[] a) {
        int rounds = a.Length > 0 ? int.Parse(a[0]) : 5; bool windows = !(a.Length > 1 && a[1] == "ours");
        IntPtr h; uint v; if (WlanOpenHandle(2, IntPtr.Zero, out v, out h) != 0) { Console.WriteLine("no Wi-Fi service"); return 1; }
        IntPtr il; WlanEnumInterfaces(h, IntPtr.Zero, out il); if (Marshal.ReadInt32(il, 0) == 0) { Console.WriteLine("no Wi-Fi adapter"); return 1; }
        var g = (Guid)Marshal.PtrToStructure(il + 8, typeof(Guid)); WlanFreeMemory(il);
        keep = (d, c) => { int src = Marshal.ReadInt32(d, 0), code = Marshal.ReadInt32(d, 4); lock (heard) heard.Add(src.ToString("x") + ":" + code + "@" + since.ElapsedMilliseconds); if (src == 0x8 && (code == 7 || code == 8)) scanned.Set(); }; uint prev;
        WlanRegisterNotification(h, 0x8, true, keep, IntPtr.Zero, IntPtr.Zero, out prev);
        Func<int> list = () => { IntPtr l; if (WlanGetAvailableNetworkList(h, ref g, 0, IntPtr.Zero, out l) != 0) return -1; var n = Marshal.ReadInt32(l, 0); WlanFreeMemory(l); return n; };
        list(); /* warm */

        var oursCached = new List<double>(); int n0 = 0;
        for (int i = 0; i < 20; i++) { var t = Stopwatch.StartNew(); n0 = list(); oursCached.Add(t.Elapsed.TotalMilliseconds); }
        var oursScan = new List<double>();
        for (int i = 0; i < rounds; i++) {
            Thread.Sleep(4000); scanned.Reset(); var t = Stopwatch.StartNew();
            if (WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero) != 0) { Console.WriteLine("scan refused"); break; }
            lock (heard) heard.Clear(); since = Stopwatch.StartNew();
            scanned.Wait(15000); list(); oursScan.Add(t.Elapsed.TotalMilliseconds);
            if (i == 0) { Console.WriteLine("what Windows said during the look (source:code@ms): " + string.Join(" ", heard)); }
        }
        /* a list read every 250 ms during a look: when do the networks first change? */
        { Thread.Sleep(4000); var before = new HashSet<string>(Names(h, g)); scanned.Reset(); var t = Stopwatch.StartNew(); WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero); var seen = new List<string>();
          while (!scanned.IsSet && t.ElapsedMilliseconds < 15000) { Thread.Sleep(250); var now = Names(h, g); seen.Add(t.ElapsedMilliseconds + ":" + now.Count); }
          Console.WriteLine("networks in the list during a look (ms:count), before " + before.Count + ": " + string.Join(" ", seen)); }
        Console.WriteLine("networks seen: " + n0);
        Console.WriteLine("ours (Native Wifi, as the core) cached list: " + Show(oursCached));
        Console.WriteLine("ours (Native Wifi, as the core) look again to new list: " + Show(oursScan));

        /* Windows' own: Windows.Devices.WiFi (Settings, the Wi-Fi flyout) */
        if (windows) try {
            var t0 = Stopwatch.StartNew();
            var ads = System.WindowsRuntimeSystemExtensions.AsTask(Windows.Devices.WiFi.WiFiAdapter.FindAllAdaptersAsync()).Result; var ad = ads.First();
            var first = t0.Elapsed.TotalMilliseconds;
            var winCached = new List<double>();
            for (int i = 0; i < 20; i++) { var t = Stopwatch.StartNew(); var c = ad.NetworkReport.AvailableNetworks.Count; winCached.Add(t.Elapsed.TotalMilliseconds); }
            var winScan = new List<double>();
            for (int i = 0; i < rounds; i++) { Thread.Sleep(4000); var t = Stopwatch.StartNew(); System.WindowsRuntimeSystemExtensions.AsTask(ad.ScanAsync()).Wait(20000); var c = ad.NetworkReport.AvailableNetworks.Count; winScan.Add(t.Elapsed.TotalMilliseconds); }
            Console.WriteLine("Windows (Windows.Devices.WiFi) finding the adapter: " + first.ToString("0") + " ms");
            Console.WriteLine("Windows (Windows.Devices.WiFi) cached list: " + Show(winCached));
            Console.WriteLine("Windows (Windows.Devices.WiFi) look again to new list: " + Show(winScan));
        } catch (Exception x) { Console.WriteLine("Windows.Devices.WiFi: " + x.GetBaseException().Message); }

        /* netsh wlan show networks: Windows' own command line, the cached list */
        var ns = new List<double>();
        for (int i = 0; i < 5; i++) { var t = Stopwatch.StartNew(); var p = Process.Start(new ProcessStartInfo("netsh", "wlan show networks mode=bssid") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true }); p.StandardOutput.ReadToEnd(); p.WaitForExit(); ns.Add(t.Elapsed.TotalMilliseconds); }
        Console.WriteLine("Windows (netsh wlan show networks) cached list: " + Show(ns));
        WlanCloseHandle(h, IntPtr.Zero); return 0;
    }
}
