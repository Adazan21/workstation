# Names start with l2r (functions L2r..., variables $l2r_...) so nothing of real-run.ps1 is overwritten.
# Dot-sourced by real-run.ps1 inside Windows Sandbox (tests\sandbox\real.wsb), with the REAL Workstation screen as the whole desktop and no
# Explorer: Tiffany opens an app by voice (the engine's own way: her listener hears "Tiffany, open ...", the engine asks the screen, the screen
# asks the shell core), and the same through the screen's shell.launch alone; then the typing helpers pressed for real: Win+V pastes from
# Workstation's clipboard history into a stand-in app, Win+. types an emoji there, Win+H shows voice typing without taking the keyboard,
# and a snip's note shows on the bar's window, in front of apps. Times are taken from the key press, for comparison with Windows' own
# (checks\inputs.ps1 times those with Explorer).
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing @"
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class L2R {
    [DllImport("user32")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32")] static extern bool BitBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, int rop);
    [DllImport("user32")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    static Bitmap Grab(int x, int y, int w, int h) {
        var b = new Bitmap(w, h, PixelFormat.Format32bppRgb); using (var g = Graphics.FromImage(b)) { var src = GetDC(IntPtr.Zero); var dst = g.GetHdc(); try { BitBlt(dst, 0, 0, w, h, src, x, y, 0x00CC0020 | 0x40000000); } finally { g.ReleaseHdc(dst); ReleaseDC(IntPtr.Zero, src); } } return b;
    }
    static double Diff(Bitmap a, Bitmap b) {
        int n = 0, d = 0; for (int y = 0; y < a.Height; y += 6) for (int x = 0; x < a.Width; x += 6) { var p = a.GetPixel(x, y); var q = b.GetPixel(x, y); n++; if (Math.Abs(p.R - q.R) + Math.Abs(p.G - q.G) + Math.Abs(p.B - q.B) > 60) d++; } return n == 0 ? 0 : (double)d / n;
    }
    /// Presses keys (all down, then up after 80 ms, as a hand does) and says how many ms after the last key went down the screen in the box
    /// x, y, w, h changed (a panel came): -1 if it did not within ms.
    public static int Press(byte[] keys, int x, int y, int w, int h, int ms) {
        using (var a = Grab(x, y, w, h)) {
            foreach (var k in keys) keybd_event(k, 0, 0, UIntPtr.Zero); var sw = System.Diagnostics.Stopwatch.StartNew(); bool up = false; int got = -1;
            while (sw.ElapsedMilliseconds < ms) {
                if (!up && sw.ElapsedMilliseconds >= 80) { for (int i = keys.Length - 1; i >= 0; i--) keybd_event(keys[i], 0, 2, UIntPtr.Zero); up = true; }
                using (var b = Grab(x, y, w, h)) if (Diff(a, b) > 0.04) { got = (int)sw.ElapsedMilliseconds; break; }
            }
            if (!up) for (int i = keys.Length - 1; i >= 0; i--) keybd_event(keys[i], 0, 2, UIntPtr.Zero);
            return got;
        }
    }
}
"@
$l2r_link = "import(new URL('../shared/link.js', location.href))"
function L2rTiff([string]$l2r_title) { [RS]::Find($l2r_title) }
Note '-- Tiffany opens apps, and the typing helpers (real-checks\typing.ps1)'

# ---- 1. Tiffany opens an app by voice: a Start Menu app, her listener fed the words her ears would give
$l2r_sh = New-Object -ComObject WScript.Shell
foreach ($l2r_x in @(@('Poke Tester', 'WS-TIFF'), @('Poke Second', 'WS-TIFF2'))) { $l2r_l = $l2r_sh.CreateShortcut("$env:APPDATA\Microsoft\Windows\Start Menu\Programs\$($l2r_x[0]).lnk"); $l2r_l.TargetPath = "$run\WinPoke.exe"; $l2r_l.Arguments = $l2r_x[1]; $l2r_l.Save() }
Start-Sleep 4
$l2r_ids = @(Get-StartApps | Where-Object { $_.Name -like 'Poke *' } | ForEach-Object { "$($_.Name)=$($_.AppID)" }); Note "Windows' Start list (Get-StartApps, what the engine reads) has: $($l2r_ids -join '; ')"
[void](Dev "(() => { $l2r_link.then(l => l.engine({ t: 'ear.on', on: true, places: [], shapes: [] })); return 1 })()"); Start-Sleep 12 <# the engine reads the app list (Get-StartApps) once her ears are on #>
$l2r_t0 = Get-Date; [void](Dev "(() => { $l2r_link.then(l => l.engine({ t: 'ear', w: 'end', text: 'Tiffany, open Poke Tester' })); return 1 })()")
$l2r_ok = WaitFor { (L2rTiff 'WS-TIFF-WIN') -ne 0 } 25; $l2r_ms = [int]((Get-Date) - $l2r_t0).TotalMilliseconds
Check 'Tiffany opens an app by voice with no Explorer ("Tiffany, open Poke Tester": her listener, the engine, the screen, the shell core)' $l2r_ok
Note ("voice: the core's own account: " + ((Select-String -Path "$data\shell\shell.log" -Pattern 'Poke Tester' -SimpleMatch -ErrorAction SilentlyContinue | Select-Object -Last 3 | ForEach-Object { $_.Line }) -join ' | ') + "; pages: " + ((Dev "//top`n(() => ({ asleep: !!window.__asleep, live: window.__live === window }))()") | ConvertTo-Json -Compress))
Note "voice: the words to the app's window $l2r_ms ms (about 1 s of it is the test's own way of passing the words in); Explorer running: $([bool](Get-Process explorer -ErrorAction SilentlyContinue))"
Check 'and no Explorer was started for it' (-not (Get-Process explorer -ErrorAction SilentlyContinue))
$f = Shot 'tiffany-opened-app'
[void](Dev "(() => { $l2r_link.then(l => l.engine({ t: 'ear.on', on: false })); return 1 })()")
$l2r_id = (Get-StartApps | Where-Object { $_.Name -eq 'Poke Second' } | Select-Object -First 1).AppID
if (-not $l2r_id) { $l2r_id = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Poke Second.lnk"; Note "Windows' Start list has no Poke Second yet (with no Explorer it lags behind new shortcuts): its shortcut's own path is used, as Tiffany's list does then" }
if ($l2r_id) {
    $l2r_t0 = Get-Date; [void](Bar "(() => { $l2r_link.then(l => l.emit({ t: 'shell.launch', app: $(ConvertTo-Json $l2r_id), name: 'Poke Second' })); return 1 })()")
    Check 'the screen''s shell.launch (what the engine sends) opens an app on its own too' (WaitFor { (L2rTiff 'WS-TIFF2-WIN') -ne 0 } 15); Note "shell.launch to the window: $([int]((Get-Date) - $l2r_t0).TotalMilliseconds) ms; the core's own account: $((Select-String -Path "$data\shell\shell.log" -Pattern 'Poke Second' -SimpleMatch -ErrorAction SilentlyContinue | Select-Object -Last 2 | ForEach-Object { $_.Line }) -join ' | ')"
} else { Check 'Windows'' Start list has the second test app' $false }
Get-Process WinPoke -ErrorAction SilentlyContinue | Where-Object { (Cmdline $_.Id) -match 'WS-TIFF' } | Stop-Process -Force

# ---- 2. the typing helpers, pressed for real, into a stand-in app with a text box
New-Item 'HKCU:\Software\Microsoft\Clipboard' -Force | Out-Null; Set-ItemProperty 'HKCU:\Software\Microsoft\Clipboard' EnableClipboardHistory 1 -Type DWord
$l2r_tf = "$out\typed-real.txt"; Remove-Item $l2r_tf -ErrorAction SilentlyContinue
$l2r_tp = Start-Process "$kit\TypeTarget.exe" -ArgumentList 'WS-TYPE', $l2r_tf -PassThru; $l2r_tw = 0; [void](WaitFor { $script:l2r_tw = [RS]::Find('WS-TYPE'); $script:l2r_tw -ne 0 } 10)
function L2rFront { [void][RS]::SetWindowPos([IntPtr]$l2r_tw, [IntPtr]::Zero, 160, 140, 520, 260, 0x4); [RS]::Click(400, 260); [void](WaitFor { (Fg) -eq $l2r_tw } 3) }
function L2rText { if (Test-Path $l2r_tf) { Get-Content $l2r_tf -Raw -Encoding utf8 } else { '' } }
[void](Bar "(() => { window.__l2 = []; window.chrome.webview.addEventListener('message', e => { if (e.data?.ev === 'keys') window.__l2k = performance.now() }); $l2r_link.then(l => l.on('typing.open', () => requestAnimationFrame(() => requestAnimationFrame(() => window.__l2.push(Math.round(performance.now() - window.__l2k)))))); return 1 })()")
if ($l2r_tw) {
    L2rFront; Check 'the stand-in app has the keyboard' ((Fg) -eq $l2r_tw)
    Set-Clipboard -Value 'first thing copied'; Start-Sleep -Milliseconds 600; Set-Clipboard -Value 'ws real clip'; Start-Sleep -Milliseconds 800
    $l2r_px = [L2R]::Press([byte[]](0x5B, 0x56), 160, 400, 540, 240, 4000) <# the screen under the stand-in app changing: the panel came (as checks\inputs.ps1 times Windows' own) #>
    $l2r_kb = WaitFor { (Fg) -eq $barWin } 5
    $l2r_o = $null; [void](WaitFor { $script:l2r_o = Bar '(() => ({ open: window.__typing?.open(), cards: [...document.querySelectorAll("#type3d .tycard .tytext")].map(n => n.textContent).slice(0, 4), drawn: window.__l2 }))()' 'clipboard'; $script:l2r_o -and $script:l2r_o.open -eq 'clip' -and @($script:l2r_o.cards).Count -ge 2 } 8)
    Check 'Win+V opens Workstation''s clipboard history on the bar''s window, with what was copied, newest first' ($l2r_o -and $l2r_o.open -eq 'clip' -and @($l2r_o.cards)[0] -eq 'ws real clip' -and @($l2r_o.cards)[1] -eq 'first thing copied')
    Check 'it has the keyboard' $l2r_kb; Note "OURS  Win+V: the panel on the screen $l2r_px ms after the key went down; the page drew it $(@($l2r_o.drawn) -join ', ') ms after the key's message reached it"
    $f = Shot 'win-v-clipboard'
    [RS]::Keys([byte[]](0x28)); Start-Sleep -Milliseconds 300; $l2r_t0 = Get-Date; [RS]::Keys([byte[]](0x0D)) <# the second one: "first thing copied" #>
    Check 'picking one with the keyboard pastes it into the app you were in' (WaitFor { (L2rText) -match 'first thing copied' } 6); Note "Enter to the text in the app: $([int]((Get-Date) - $l2r_t0).TotalMilliseconds) ms"
    Check 'and the app has the keyboard back' ((Fg) -eq $l2r_tw)
    $f = Shot 'win-v-pasted'
    L2rFront; $l2r_px = [L2R]::Press([byte[]](0x5B, 0xBE), 160, 400, 540, 240, 4000); $l2r_kb = WaitFor { (Fg) -eq $barWin } 5
    $l2r_o = $null; [void](WaitFor { $script:l2r_o = Bar '(() => ({ open: window.__typing?.open(), n: document.querySelectorAll("#type3d .tych").length, drawn: window.__l2 }))()' 'emoji'; $script:l2r_o -and $script:l2r_o.open -eq 'emoji' } 8)
    Check 'Win+. opens the emoji panel on the bar''s window' ($l2r_o -and $l2r_o.open -eq 'emoji' -and $l2r_o.n -gt 1800); Note "OURS  Win+.: the panel on the screen $l2r_px ms after the key went down; the page drew it $(@($l2r_o.drawn) -join ', ') ms after the key's message"
    $f = Shot 'win-dot-emoji'
    Set-Content $l2r_tf '' -NoNewline; [RS]::Type('thumbs'); Start-Sleep -Milliseconds 500; $f = Shot 'win-dot-search'; [RS]::Keys([byte[]](0x0D)) <# the first found is chosen #>
    Check 'typing "thumbs" and Enter types the emoji into the app you were in' (WaitFor { (L2rText) -match [regex]::Escape([char]::ConvertFromUtf32(0x1F44D)) } 6); Note "typed: $(L2rText)"
    $l2r_t = @{ v = @(); e = @() }; for ($l2r_i = 0; $l2r_i -lt 5; $l2r_i++) { foreach ($l2r_k in @(@('v', 0x56), @('e', 0xBE))) { L2rFront; Start-Sleep -Milliseconds 600; $l2r_t[$l2r_k[0]] += [L2R]::Press([byte[]](0x5B, [byte]$l2r_k[1]), 160, 400, 540, 240, 4000); Start-Sleep -Milliseconds 500; [RS]::Keys([byte[]](0x1B)); Start-Sleep -Milliseconds 500 } }
    Note "OURS  Win+V again: $($l2r_t.v -join ', ') ms; Win+. again: $($l2r_t.e -join ', ') ms (the panel on the screen after the key went down)"
    L2rFront; [RS]::Keys([byte[]](0x5B, 0x48)); Start-Sleep 2
    $l2r_o = Bar '(() => ({ on: window.__typing?.dictating(), say: document.querySelector("#dict3d .tysay")?.textContent }))()' 'voice-typing'
    Check 'Win+H shows voice typing on the bar''s window' ($l2r_o -and $l2r_o.on); Note "voice typing says: $($l2r_o.say) (this Sandbox has no speech models: Tiffany's ears are optional and not in the kit)"
    Check 'and the app keeps the keyboard, so what is said is typed there' ((Fg) -eq $l2r_tw); $f = Shot 'win-h-voice-typing'
    [RS]::Keys([byte[]](0x5B, 0x48)); Check 'Win+H again ends it' (WaitFor { $x = Bar '(() => ({ on: window.__typing?.dictating() }))()'; $x -and -not $x.on } 6)
    L2rFront; [RS]::Keys([byte[]](0x5B, 0x2C)) <# Win+Print Screen: every screen, saved #>
    $l2r_o = $null; [void](WaitFor { $script:l2r_o = Bar '(() => ({ note: !!document.querySelector(".snipcard"), what: document.querySelector(".snipcard b")?.textContent }))()' 'snip-note'; $script:l2r_o -and $script:l2r_o.note } 10)
    Check 'a snip''s note shows on the bar''s window, in front of the app' ($l2r_o -and $l2r_o.note); $f = Shot 'snip-note-on-bar'
    $l2r_d = Dev '(() => ({ note: !!document.querySelector(".snipcard") }))()'; Check 'and not on the desktop''s page under it' ($l2r_d -and -not $l2r_d.note)
    Stop-Process -Id $l2r_tp.Id -Force -ErrorAction SilentlyContinue
}
