# Tunes.exe's quiet start, with a stand-in: a small program named AppleMusic.exe whose window opens off-screen and without the focus
# (so nothing shows on this PC). Passes when Tunes hides it within 250 ms and shows nothing itself. No real Apple Music is needed.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent; $tunes = Join-Path $root 'app\Tunes.exe'
$dir = Join-Path $env:TEMP ('tunes-quiet-' + [guid]::NewGuid().ToString('n').Substring(0, 8)); New-Item -ItemType Directory $dir | Out-Null
$src = @'
using System; using System.Diagnostics; using System.Drawing; using System.Runtime.InteropServices; using System.Windows.Forms;
class F : Form { protected override bool ShowWithoutActivation { get { return true; } } }
static class P { [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  static void Main() { var f = new F { StartPosition = FormStartPosition.Manual, Location = new Point(-30000, -30000), Size = new Size(200, 100), ShowInTaskbar = false };
    var w = new Stopwatch(); f.Shown += (s, e) => { w.Start(); var t = new Timer { Interval = 5 }; t.Tick += (a, b) => { if (!IsWindowVisible(f.Handle)) { Console.WriteLine("hidden " + w.ElapsedMilliseconds); Environment.Exit(0); } if (w.ElapsedMilliseconds > 3000) { Console.WriteLine("still visible"); Environment.Exit(1); } }; t.Start(); };
    Application.Run(f); } }
'@
$cs = Join-Path $dir 'AppleMusic.cs'; $exe = Join-Path $dir 'AppleMusic.exe'; Set-Content $cs $src -Encoding utf8
& 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe' -nologo -target:winexe -out:$exe -r:System.Windows.Forms.dll -r:System.Drawing.dll $cs | Out-Null
$q = Start-Process $tunes -ArgumentList 'launch', 'Test!App', '--watch' -PassThru -WindowStyle Hidden
Start-Sleep -Milliseconds 600
$si = New-Object System.Diagnostics.ProcessStartInfo $exe; $si.UseShellExecute = $false; $si.RedirectStandardOutput = $true
$p = [System.Diagnostics.Process]::Start($si); $out = $p.StandardOutput.ReadToEnd().Trim(); $p.WaitForExit()
try { Stop-Process -Id $q.Id -Force } catch { }
Remove-Item $dir -Recurse -Force
if ($out -match '^hidden (\d+)$' -and [int]$Matches[1] -le 250) { "tunes-quiet-test: all passed (hidden after $($Matches[1]) ms)"; exit 0 }
"tunes-quiet-test: FAILED ($out)"; exit 1
