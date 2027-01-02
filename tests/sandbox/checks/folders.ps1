# Folders open in Files, never in Explorer (run by run.ps1 inside Windows Sandbox while our core is the shell and Explorer is
# gone). Names start with fo_ so nothing of run.ps1 (its pipe reader $r and writer $w) is overwritten. Leaves the desktop as
# found: every Explorer window and process it caused is closed, and the opener is on again, as the core left it.
Add-Type @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class FO {
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] public static extern bool IsWindow(IntPtr h);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
    [DllImport("user32")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    public static int Left(IntPtr h) { RECT r; GetWindowRect(h, out r); return r.L; }
    /// Explorer folder windows: all of them, or only those a person could see.
    public static IntPtr[] Cabinets(bool seen) {
        var all = new List<IntPtr>();
        EnumWindows((h, l) => { var s = new StringBuilder(64); GetClassName(h, s, 64); if (s.ToString() == "CabinetWClass" && IsWindowVisible(h) && (!seen || Left(h) > -30000)) all.Add(h); return true; }, IntPtr.Zero);
        return all.ToArray();
    }
    [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    public static string Describe(IntPtr h) {
        if (h == IntPtr.Zero) return "(none)"; uint p; GetWindowThreadProcessId(h, out p); var c = new StringBuilder(128); GetClassName(h, c, 128); var t = new StringBuilder(128); GetWindowText(h, t, 128);
        string n = "?"; try { n = System.Diagnostics.Process.GetProcessById((int)p).ProcessName; } catch { }
        return n + " / " + c + " / '" + t + "' / visible " + IsWindowVisible(h) + " / left " + Left(h);
    }
    public static void CloseAll() { foreach (var h in Cabinets(false)) PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); }
    [DllImport("shell32", CharSet = CharSet.Unicode)] static extern int SHParseDisplayName(string n, IntPtr bc, out IntPtr pidl, uint a, out uint o);
    [DllImport("shell32")] static extern int SHOpenFolderAndSelectItems(IntPtr pidl, uint c, IntPtr[] items, uint flags);
    [DllImport("shell32", CharSet = CharSet.Unicode)] static extern IntPtr ShellExecute(IntPtr h, string verb, string file, string args, string dir, int show);
    /// What a double-click or "open" in any app does: Windows looks up how to open it.
    public static long Open(string f) { return ShellExecute(IntPtr.Zero, null, f, null, null, 1).ToInt64(); }
    /// What "Open file location" does in most apps.
    [DllImport("shell32")] static extern uint ILGetSize(IntPtr p);
    [ComImport, Guid("85CB6900-4D95-11CF-960C-0080C7F4EE85"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    interface ISW {
        int Count { get; } [return: MarshalAs(UnmanagedType.IDispatch)] object Item(object i); [return: MarshalAs(UnmanagedType.IUnknown)] object _NewEnum();
        int Register([MarshalAs(UnmanagedType.IDispatch)] object d, int h, int k); int RegisterPending(int t, ref object l, ref object r, int k); void Revoke(int c);
        void OnNavigate(int c, ref object l); void OnActivated(int c, [MarshalAs(UnmanagedType.VariantBool)] bool a);
        [return: MarshalAs(UnmanagedType.IDispatch)] object FindWindowSW(ref object l, ref object r, int k, out int h, int o);
    }
    /// Which kinds of window Windows' list finds for a place (0 Explorer, 1 browser), for the notes.
    public static string Kinds(string place) {
        IntPtr p; uint o; if (SHParseDisplayName(place, IntPtr.Zero, out p, 0, out o) != 0) return "(name not read)";
        var b = new byte[ILGetSize(p)]; Marshal.Copy(p, b, 0, b.Length); var sw = (ISW)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("9BA05972-F6A8-11CF-A442-00A0C90A8F39")));
        var s = ""; foreach (var k in new[] { 0, 1, 2 }) { try { object l = b, r = null; int h; s += k + ":" + (sw.FindWindowSW(ref l, ref r, k, out h, 1) != null) + " "; } catch (Exception x) { s += k + ":" + x.GetType().Name + " "; } }
        return s;
    }
    public static string Reveal(string f) { IntPtr p; uint o; int hr = SHParseDisplayName(f, IntPtr.Zero, out p, 0, out o); if (hr != 0) return "could not read the name: " + hr; return "SHOpenFolderAndSelectItems: " + SHOpenFolderAndSelectItems(p, 0, null, 0); }
}
"@
$fo_undo = "$run\data\shell\folders-undo.json"; $fo_key = 'HKCU:\Software\Classes\Folder\shell\open\command'
function fo_Opened([scriptblock]$fo_filter, [int]$sec = 10) { WaitFor { [void](Ask @{ do = 'hello' }); [bool](@($script:events) | Where-Object { $_.ev -eq 'files.open' } | Where-Object $fo_filter) } $sec }
function fo_Snap { (@('Folder', 'CLSID\{52205fd8-5dfb-447d-801a-d0b52f2e83e1}') | ForEach-Object { if (Test-Path "HKCU:\Software\Classes\$_") { (reg query "HKCU\Software\Classes\$_" /s) -join "`n" } else { "$_ (none)" } }) -join "`n" }
function fo_Fg([string]$when) { Note ("in front $($when): " + [FO]::Describe([FO]::GetForegroundWindow())) }
function fo_Probe([string]$when) {
    $fo_pp = Start-Process "$run\WinPoke.exe" -ArgumentList 'WS-FOP' -PassThru; $script:fo_pw = $null
    [void](WaitFor { $fo_t2 = Ask @{ do = 'windows' }; $script:fo_pw = @($fo_t2.data) | Where-Object { $_.title -eq 'WS-FOP-WIN' } | Select-Object -First 1; [bool]$script:fo_pw } 10)
    if ($script:fo_pw) { [void](Ask @{ do = 'window.focus'; hwnd = $script:fo_pw.hwnd }); Start-Sleep -Milliseconds 500; $script:fo_front = [FO]::GetForegroundWindow() -eq [IntPtr][long]$script:fo_pw.hwnd; Note ("focus probe $($when): " + $script:fo_front + ', front ' + [FO]::Describe([FO]::GetForegroundWindow())); [void](Ask @{ do = 'window.close'; hwnd = $script:fo_pw.hwnd }) }
    [void](WaitFor { $fo_pp.HasExited } 5)
}
function fo_Clear { [void](Ask @{ do = 'hello' }); $script:events.Clear() }
function fo_Tidy { [FO]::CloseAll(); [void](WaitFor { (@([FO]::Cabinets($false))).Count -eq 0 } 5) }
$fo_fg = [FO]::GetForegroundWindow(); Note ('in front before the folder checks: ' + [FO]::Describe($fo_fg))
fo_Probe 'at the start'
$fo_explorers = @(Get-Process explorer -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })

# 1. The opener is in place, for this account only.
$a = Ask @{ do = 'files.status' }
Check 'the folder opener is on in the real shell' ($a.data.opener -eq $true); Check 'and the catcher watches for Explorer windows' ($a.data.catcher -eq $true)
$fo_v = Get-ItemProperty $fo_key -ErrorAction SilentlyContinue
Check 'folders open with WorkstationShell.exe --open "%1" (your account only)' ($fo_v.'(default)' -like '*WorkstationShell.exe" --open "%1"' -and $fo_v.DelegateExecute -eq '')
Check 'the PC-wide setting is untouched' ((Get-ItemProperty 'HKLM:\SOFTWARE\Classes\Folder\shell\open\command').DelegateExecute -eq '{11dbb47c-a525-400b-9e80-a54615a090c0}')
Check 'what was there before is written down first' (Test-Path $fo_undo)

# 2. Opening a folder the normal way (ShellExecute, as a double-click or "open" in any app does).
fo_Clear; [void][FO]::Open('C:\Windows')
Check 'opening a folder asks Files to show it' (fo_Opened { $_.data.path -eq 'C:\Windows' -and $_.data.from -eq 'open' -and $_.data.kind -eq 'folder' })
Start-Sleep 1; Check 'and no Explorer window or Explorer opened at all' ((@([FO]::Cabinets($false))).Count -eq 0 -and -not (Get-Process explorer -ErrorAction SilentlyContinue))
 
fo_Clear; [void][FO]::Open('C:\'); Check 'a drive opens in Files too' (fo_Opened { $_.data.path -eq 'C:\' })
fo_Clear; [void][FO]::Open('shell:Downloads'); Check 'shell:Downloads opens the Downloads folder in Files' (fo_Opened { $_.data.path -like '*\Downloads' -and $_.data.kind -eq 'folder' })
fo_Clear; [void][FO]::Open('shell:RecycleBinFolder'); Check 'shell:RecycleBinFolder opens the Recycle Bin place' (fo_Opened { $_.data.place -eq 'recycle-bin' })
fo_Clear; [void][FO]::Open('shell:MyComputerFolder'); Check 'This PC opens the this-pc place' (fo_Opened { $_.data.place -eq 'this-pc' })

$a = Ask @{ do = 'files.place'; path = 'shell:Desktop' }; Check 'files.place turns shell:Desktop into the desktop folder' ($a.data.kind -eq 'folder' -and (Test-Path $a.data.path))

# 3. Programs that start explorer.exe themselves: caught, closed, opened in Files.
fo_Clear; $fo_t = Get-Date; Start-Process explorer.exe 'C:\Windows'
$fo_ok = fo_Opened { $_.data.path -eq 'C:\Windows' -and $_.data.from -eq 'explorer' } 8
Check 'explorer.exe C:\Windows is caught and opened in Files instead' $fo_ok
Check 'and its window is closed within two seconds or so' ((WaitFor { (@([FO]::Cabinets($false))).Count -eq 0 } 3) -and ((Get-Date) - $fo_t).TotalSeconds -lt 6)
Note ('explorer.exe C:\Windows: caught after ' + [math]::Round(((Get-Date) - $fo_t).TotalSeconds, 1) + ' s')
fo_Clear; Start-Process explorer.exe '/select,C:\Windows\win.ini'
Check 'explorer /select,C:\Windows\win.ini opens C:\Windows in Files with win.ini picked' (fo_Opened { $_.data.path -eq 'C:\Windows' -and $_.data.select -eq 'C:\Windows\win.ini' -and $_.data.from -eq 'explorer' } 10)
fo_Clear; Start-Process explorer.exe 'C:\Users'
Check 'a second explorer.exe, handed to the Explorer still running, is caught too' (fo_Opened { $_.data.path -eq 'C:\Users' } 10)
fo_Clear; $fo_hr = [FO]::Reveal('C:\Windows\win.ini')
Check '"Open file location" (SHOpenFolderAndSelectItems) opens the folder in Files' (fo_Opened { $_.data.path -eq 'C:\Windows' } 10)
[void](fo_Opened { $_.data.path -eq 'C:\Windows' -and $_.data.select } 6) <# the pick comes a moment after the folder #>
$fo_e = @($script:events) | Where-Object { $_.ev -eq 'files.open' -and $_.data.path -eq 'C:\Windows' } | Sort-Object { -not $_.data.select } | Select-Object -First 1
Note ('Open file location: ' + $fo_hr + ', from ' + $fo_e.data.from + ', picked ' + $(if ($fo_e.data.select) { $fo_e.data.select } else { '(nothing)' }))
Check 'and the file is picked' ($fo_e.data.select -eq 'C:\Windows\win.ini')
fo_Tidy; Check 'no Explorer window is left anywhere' ((@([FO]::Cabinets($false))).Count -eq 0); fo_Fg 'after the caught windows';  

# 4. What must keep working: Control Panel (only Explorer can show it) and file-open dialogs.
fo_Clear; Start-Process control.exe
Check 'Control Panel still opens, in its own window' (WaitFor { (@([FO]::Cabinets($true))).Count -gt 0 } 12)
Note ('Windows'' window list finds Control Panel as kinds: ' + [FO]::Kinds('shell:::{26EE0668-A00A-44D7-9371-BEB064C98683}'))
Start-Sleep 3; Check 'and is left open, not caught' ((@([FO]::Cabinets($true))).Count -gt 0 -and -not (@($script:events) | Where-Object { $_.ev -eq 'files.open' }))
fo_Tidy; 
$fo_dp = Start-Process powershell -ArgumentList '-NoProfile', '-STA', '-Command', "Add-Type -AssemblyName System.Windows.Forms; `$d = New-Object System.Windows.Forms.OpenFileDialog; `$d.InitialDirectory = 'C:\Windows'; `$d.Title = 'WS-FO-DIALOG'; [void]`$d.ShowDialog()" -PassThru
$fo_dw = [IntPtr]::Zero; Check 'a file-open dialog opens' (WaitFor { $script:fo_dw = [FO]::FindWindow('#32770', 'WS-FO-DIALOG'); $script:fo_dw -ne [IntPtr]::Zero } 15)
Start-Sleep 2; Check 'and stays open where it was: dialogs are never caught' ([FO]::IsWindow($fo_dw) -and [FO]::IsWindowVisible($fo_dw) -and [FO]::Left($fo_dw) -gt -30000)
fo_Fg 'with Control Panel closed and the dialog open'; Stop-Process -Id $fo_dp.Id -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 500; fo_Fg 'after the dialog';  

# 5. Handing back is exact: off puts back what the record says; on and off again lands on the same; then on, as found.
$fo_rec = Get-Content $fo_undo -Raw | ConvertFrom-Json
$a = Ask @{ do = 'files.opener'; on = $false }; $fo_s0 = fo_Snap
Check 'switching the opener off removes every line of ours' ($a.data.opener -eq $false -and $fo_s0 -notmatch 'WorkstationShell' -and -not (Test-Path $fo_undo))
$fo_same = $true
foreach ($fo_en in $fo_rec.entries) {
    $fo_p = "HKCU:\Software\Classes\$($fo_en.key)"
    foreach ($fo_n in '', 'DelegateExecute') {
        $fo_want = $fo_en.before.PSObject.Properties[$fo_n]; $fo_has = $null
        if (Test-Path $fo_p) { $fo_k = Get-Item $fo_p; if ($fo_k.GetValueNames() -contains $fo_n) { $fo_has = $fo_k.GetValue($fo_n, $null, 'DoNotExpandEnvironmentNames') } }
        if ($fo_want) { if ($fo_has -ne $fo_want.Value.data) { $fo_same = $false } } elseif ($null -ne $fo_has) { $fo_same = $false }
    }
}
foreach ($fo_c in $fo_rec.created) { if (Test-Path "HKCU:\Software\Classes\$fo_c") { $fo_same = $false } }
Check 'and puts back exactly what was there before (values, and no keys it made)' $fo_same
fo_Clear; [void][FO]::Open('C:\Windows')
Check 'with the opener off, Windows opens Explorer, and the catcher still brings it to Files' (fo_Opened { $_.data.path -eq 'C:\Windows' -and $_.data.from -eq 'explorer' } 10)
fo_Tidy
[void](Ask @{ do = 'files.opener'; on = $true }); [void](Ask @{ do = 'files.opener'; on = $false })
Check 'on and off again lands exactly on the same settings' ((fo_Snap) -eq $fo_s0)
$a = Ask @{ do = 'files.opener'; on = $true }; Check 'and it is on again, as the core left it' ($a.data.opener -eq $true)


# 6. Leave as found: no Explorer windows or processes we caused.
fo_Tidy
$fo_left = WaitFor { -not (Get-Process explorer -ErrorAction SilentlyContinue | Where-Object { $fo_explorers -notcontains $_.Id }) } 50
Check 'the shell ends the Explorer processes it caught, once they have no window' $fo_left
if (-not $fo_left) { Note ('Explorer processes still running: ' + ((Get-Process explorer -ErrorAction SilentlyContinue | Where-Object { $fo_explorers -notcontains $_.Id } | ForEach-Object { "$($_.Id) started $($_.StartTime.ToString('T'))" }) -join ', ')) }
Get-Process explorer -ErrorAction SilentlyContinue | Where-Object { $fo_explorers -notcontains $_.Id } | Stop-Process -Force -ErrorAction SilentlyContinue
Check 'every Explorer this check caused is gone again' (WaitFor { -not (Get-Process explorer -ErrorAction SilentlyContinue | Where-Object { $fo_explorers -notcontains $_.Id }) } 5)
Note ('in front after the folder checks: ' + [FO]::Describe([FO]::GetForegroundWindow())); fo_Probe 'at the end'; Check 'a window can still be brought forward after the folder checks' ($script:fo_front)

# 7. After the escape key (run.ps1 calls these once Explorer is the desktop again).
$script:afterHandBack += {
    Check 'after the escape key, the folder opener is handed back exactly' ((fo_Snap) -eq $fo_s0 -and -not (Test-Path $fo_undo))
    Check 'and folders open in real Explorer again' ($fo_s0 -notmatch 'WorkstationShell')
    $fo_before = @([FO]::Cabinets($false)); [void][FO]::Open('C:\Windows')
    Check 'a folder opened now shows in a real Explorer window, not caught' (WaitFor { (@([FO]::Cabinets($true)) | Where-Object { $fo_before -notcontains $_ }).Count -gt 0 } 15)
    Start-Sleep 2; Check 'and stays open' ((@([FO]::Cabinets($true)) | Where-Object { $fo_before -notcontains $_ }).Count -gt 0)
    foreach ($fo_h in @([FO]::Cabinets($false)) | Where-Object { $fo_before -notcontains $_ }) { [void][FO]::PostMessage($fo_h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) }
}
