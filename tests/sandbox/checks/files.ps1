# Files part, for real (dot-sourced by run.ps1 inside Windows Sandbox while our core is the shell and Explorer is gone): browsing,
# Windows' own copy engine without test mode, the real clipboard both ways, Windows' right-click menu running a real command, the
# Recycle Bin (restore, delete for good, empty: this Sandbox's own throwaway bin), Properties and Open with windows, opening a file
# with its app, zip and unzip, thumbnails and following a folder. Names start with fl_ so nothing of run.ps1 is overwritten. Leaves
# the desktop as found: its folder is removed, windows it opened are closed and the apps it started are stopped.
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class FL {
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    /// Visible top windows whose title has these words.
    public static IntPtr[] Titled(string part) {
        var all = new List<IntPtr>();
        EnumWindows((h, l) => { var s = new StringBuilder(256); GetWindowText(h, s, 256); if (IsWindowVisible(h) && s.ToString().IndexOf(part, StringComparison.OrdinalIgnoreCase) >= 0) all.Add(h); return true; }, IntPtr.Zero);
        return all.ToArray();
    }
    public static void Close(IntPtr h) { PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); }
}
"@
$fl_dir = Join-Path $env:TEMP ('wsfiles-sb-' + (Get-Random)); New-Item -ItemType Directory "$fl_dir\to", "$fl_dir\inner" -Force | Out-Null
Set-Content "$fl_dir\a.txt" 'alpha' -Encoding ascii; Set-Content "$fl_dir\b.txt" 'bravo' -Encoding ascii; Set-Content "$fl_dir\inner\c.txt" 'charlie' -Encoding ascii
function fl_Job($fl_q, [int]$fl_sec = 30) {
    $fl_q.do = 'files.op'; $fl_a = Ask $fl_q; if (-not $fl_a.ok) { Note ('job refused: ' + $fl_a.error); return $null }
    $fl_n = $fl_a.data.job; $fl_end = $null
    [void](WaitFor { [void](Ask @{ do = 'hello' }); $script:fl_end = @($script:events) | Where-Object { $_.ev -eq 'files.job' -and $_.data.job -eq $fl_n -and $_.data.state -eq 'done' } | Select-Object -First 1; [bool]$script:fl_end } $fl_sec)
    return $script:fl_end.data
}
function fl_Bin { @((Ask @{ do = 'files.list'; place = 'recycle-bin' }).data.items) | Where-Object { $_.from -and $_.from.StartsWith($fl_dir, [StringComparison]::OrdinalIgnoreCase) } }

# 1. The part is there, and browsing works.
$fl_h = Ask @{ do = 'hello' }; Check 'the files part runs in the real shell' (@($fl_h.data.parts) -contains 'files')
$fl_l = Ask @{ do = 'files.list'; path = $fl_dir }; Check 'a folder is listed by the real core' ($fl_l.ok -and @($fl_l.data.items).Count -eq 4)
$fl_l = Ask @{ do = 'files.list'; place = 'this-pc' }; Check 'This PC lists drive C: with its space' ([bool](@($fl_l.data.items) | Where-Object { $_.path -eq 'C:\' -and $_.drive.total -gt 0 }))
$fl_l = Ask @{ do = 'files.list'; place = 'home' }; Check 'Home lists your folders without Explorer' (@($fl_l.data.items | Where-Object { $_.group -eq 'folders' }).Count -ge 4)
$fl_l = Ask @{ do = 'files.list'; path = 'shell:Downloads' }; Check 'shell:Downloads works without Explorer' ($fl_l.data.kind -eq 'folder')
# (cmd.exe: every Windows has it. Notepad is a Store app that this Sandbox doesn't have, so C:\Windows\notepad.exe isn't there.)
[void](Ask @{ do = 'files.thumbs'; paths = @("$fl_dir\a.txt", 'C:\Windows\System32\cmd.exe', 'C:\'); size = 48 })
$fl_ok = WaitFor { [void](Ask @{ do = 'hello' }); @(@($script:events) | Where-Object { $_.ev -eq 'files.thumb' -and $_.data.img -like 'data:image/png*' -and $_.data.path -in @("$fl_dir\a.txt", 'C:\Windows\System32\cmd.exe', 'C:\') }).Count -ge 3 } 10
Check 'thumbnails and icons are made without Explorer' $fl_ok
if (-not $fl_ok) { Note ('thumbs got: ' + ((@($script:events) | Where-Object { $_.ev -eq 'files.thumb' } | ForEach-Object { $_.data.path + '=' + $(if ($_.data.img) { 'png' } else { 'none' }) }) -join '; ')) }

# 2. Windows' copy engine, for real (no test mode: Windows' own windows may show; names never clash, so none waits for an answer).
$fl_j = fl_Job @{ op = 'copy'; items = @("$fl_dir\a.txt", "$fl_dir\inner"); to = "$fl_dir\to" }
Check 'copy works for real' ($fl_j.ok -and (Test-Path "$fl_dir\to\a.txt") -and (Test-Path "$fl_dir\to\inner\c.txt"))
$fl_j = fl_Job @{ op = 'move'; items = @("$fl_dir\b.txt"); to = "$fl_dir\to" }; Check 'move works for real' ($fl_j.ok -and (Test-Path "$fl_dir\to\b.txt") -and -not (Test-Path "$fl_dir\b.txt"))
$fl_u = Ask @{ do = 'files.undo' }; [void](WaitFor { [void](Ask @{ do = 'hello' }); [bool](@($script:events) | Where-Object { $_.ev -eq 'files.job' -and $_.data.job -eq $fl_u.data.job -and $_.data.state -eq 'done' }) } 20)
Check 'undo puts the move back' ((Test-Path "$fl_dir\b.txt") -and -not (Test-Path "$fl_dir\to\b.txt"))
$fl_j = fl_Job @{ op = 'rename'; path = "$fl_dir\to\a.txt"; name = 'renamed.txt' }; Check 'rename works for real' ($fl_j.ok -and (Test-Path "$fl_dir\to\renamed.txt"))
$fl_j = fl_Job @{ op = 'new'; to = $fl_dir }; Check 'new folder works for real' ($fl_j.ok -and (Test-Path "$fl_dir\New folder"))

# 3. The Recycle Bin (this Sandbox's own: it starts empty and is thrown away with the Sandbox).
$fl_j = fl_Job @{ op = 'delete'; items = @("$fl_dir\to\renamed.txt") }
Check 'delete sends it to the Recycle Bin' ($fl_j.ok -and $fl_j.binned -eq 1 -and -not (Test-Path "$fl_dir\to\renamed.txt"))
$fl_b = @(fl_Bin | Where-Object { $_.name -eq 'renamed.txt' }); Check 'the bin lists it with where it came from' ($fl_b.Count -eq 1 -and $fl_b[0].from -eq "$fl_dir\to")
$fl_j = fl_Job @{ op = 'restore'; items = @($fl_b[0].path) }; Check 'Restore brings it back where it was' ($fl_j.ok -and (Test-Path "$fl_dir\to\renamed.txt"))
$fl_j = fl_Job @{ op = 'delete'; items = @("$fl_dir\to\renamed.txt") }; $fl_b = @(fl_Bin | Where-Object { $_.name -eq 'renamed.txt' })
$fl_j = fl_Job @{ op = 'delete'; items = @($fl_b[0].path) }; Check 'delete in the bin is for good' ($fl_j.ok -and -not @(fl_Bin | Where-Object { $_.name -eq 'renamed.txt' }).Count)
$fl_j = fl_Job @{ op = 'delete'; items = @("$fl_dir\New folder") }
$fl_j = fl_Job @{ op = 'empty-bin' } 30; $fl_p = Ask @{ do = 'files.places' }
Check 'Empty Recycle Bin empties it (Files asks first; here it is only this Sandbox''s bin)' ($fl_j.ok -and $fl_p.data.bin.items -eq 0)

# 4. The real clipboard, both ways, in Explorer's formats.
$fl_c = Ask @{ do = 'files.clip'; how = 'copy'; items = @("$fl_dir\a.txt") }
Check 'copy puts the file on the real clipboard' ($fl_c.ok -and $fl_c.data.real -and @($fl_c.data.formats) -contains 'CF_HDROP' -and @($fl_c.data.formats) -contains 'Shell IDList Array')
$fl_drop = [System.Windows.Forms.Clipboard]::GetFileDropList(); Check 'another app reads it as a file to paste' (@($fl_drop) -contains "$fl_dir\a.txt")
$fl_sc = New-Object System.Collections.Specialized.StringCollection; [void]$fl_sc.Add("$fl_dir\inner\c.txt"); [System.Windows.Forms.Clipboard]::SetFileDropList($fl_sc)
$fl_pk = Ask @{ do = 'files.clip'; how = 'peek' }; Check 'a file copied in another app is seen by Files' ($fl_pk.data.count -eq 1 -and @($fl_pk.data.items) -contains "$fl_dir\inner\c.txt")
$fl_pa = Ask @{ do = 'files.clip'; how = 'paste'; to = "$fl_dir\to" }
Check 'and pastes into a folder with Windows'' engine' ((WaitFor { Test-Path "$fl_dir\to\c.txt" } 15))
[System.Windows.Forms.Clipboard]::Clear()

# 5. Windows' own right-click menu, running a real command ("Copy as path" fills the clipboard with the file's path). A .cmd file:
# every Windows has its app. (This Sandbox has no app for .txt at all, so there Windows' main entry for a.txt is "Open with".)
function fl_Menu($fl_l) { (@($fl_l) | ForEach-Object { $(if ($_.sep) { '|' } else { $_.text + ':' + $_.verb + $(if ($_.main) { '*' } else { '' }) + $(if ($_.sub) { '[' + @($_.sub).Count + ']' } else { '' }) }) }) -join ', ' }
Set-Content "$fl_dir\probe.cmd" '@echo off' -Encoding ascii
$fl_m = Ask @{ do = 'files.menu'; items = @("$fl_dir\probe.cmd") }
$fl_ok = $fl_m.ok -and [bool](@($fl_m.data.items) | Where-Object { $_.main -and $_.text -eq 'Open' }); Check 'the menu comes from Windows, with Open as the main entry' $fl_ok
if (-not $fl_ok) { Note ('menu got: ok=' + $fl_m.ok + ' error=' + $fl_m.error + ' items=' + (fl_Menu $fl_m.data.items)) }
$fl_send = @($fl_m.data.items | Where-Object { $_.text -eq 'Send to' }); $fl_ok = $fl_send.Count -eq 1 -and @($fl_send[0].sub).Count -ge 2
Check 'Send to is there (Files adds its own when Windows leaves it out, as it does with no Explorer)' $fl_ok
if (-not $fl_ok) { Note ('Send to got: ' + $fl_send.Count + ' entries; sub: ' + ((@($fl_send | ForEach-Object { $_.sub }) | ForEach-Object { $_.text }) -join ', ') + ' | SendTo folder: ' + ((Get-ChildItem ([Environment]::GetFolderPath('SendTo')) -Force -ErrorAction SilentlyContinue | ForEach-Object { $_.Name }) -join ', ')) }
$fl_all = @($fl_m.data.items) + @($fl_m.data.items | ForEach-Object { $_.sub } | Where-Object { $_ })
$fl_cp = @($fl_all | Where-Object { $_.verb -eq 'copyaspath' }) | Select-Object -First 1
if ($fl_cp) {
    $fl_d = Ask @{ do = 'files.menu.do'; menu = $fl_m.data.menu; cmd = $fl_cp.id; x = 300; y = 300 }; $fl_ok = WaitFor { [System.Windows.Forms.Clipboard]::GetText() -like "*$fl_dir\probe.cmd*" } 5
    Check 'picking a Windows entry runs it (Copy as path)' $fl_ok; if (-not $fl_ok) { Note ('Copy as path answered: ' + ($fl_d | ConvertTo-Json -Compress -Depth 4) + ' | clipboard: ' + [System.Windows.Forms.Clipboard]::GetText()) }
} else { Check 'Copy as path is in the menu' $false; Note ('menu got: ' + (fl_Menu $fl_m.data.items)) }
$fl_m = Ask @{ do = 'files.menu'; items = @("$fl_dir\b.txt") }; $fl_zt = @(@($fl_m.data.items | Where-Object { $_.text -eq 'Send to' } | ForEach-Object { $_.sub }) | Where-Object { $_.text -match 'zip' }) | Select-Object -First 1
if ($fl_zt) { $fl_d = Ask @{ do = 'files.menu.do'; menu = $fl_m.data.menu; cmd = $fl_zt.id; x = 300; y = 300 }; $fl_ok = WaitFor { Test-Path "$fl_dir\b.zip" } 10; Check 'Send to Compressed (zipped) folder makes the zip' $fl_ok; if (-not $fl_ok) { Note ('Send to zip answered: ' + ($fl_d | ConvertTo-Json -Compress -Depth 4)) } }
else { Check 'Send to offers Compressed (zipped) folder' $false; Note ('menu got: ' + (fl_Menu $fl_m.data.items)) }

# 6. Windows' own windows: Properties, Open with, a file opening in its app.
[void](Ask @{ do = 'files.props'; items = @("$fl_dir\a.txt") })
Check 'Properties opens Windows'' own Properties window' (WaitFor { @([FL]::Titled('a.txt Properties')).Count -ge 1 } 10); foreach ($fl_x in [FL]::Titled('a.txt Properties')) { [FL]::Close($fl_x) }
# Opening a file with its app: a .cmd (its app, cmd.exe, is in every Windows) that leaves a mark. Notepad isn't in this Sandbox.
Set-Content "$fl_dir\mark.cmd" ('@echo opened> "' + $fl_dir + '\opened.txt"') -Encoding ascii
$fl_rr = Ask @{ do = 'files.run'; path = "$fl_dir\mark.cmd" }; $fl_ok = WaitFor { Test-Path "$fl_dir\opened.txt" } 15
Check 'a double-click opens the file in its own app' $fl_ok
if (-not $fl_ok) { [void](Ask @{ do = 'hello' }); Note ('run answered: ' + ($fl_rr | ConvertTo-Json -Compress -Depth 5) + ' | launched: ' + (($script:events | Where-Object { $_.ev -eq 'apps.launched' } | ForEach-Object { $_.data | ConvertTo-Json -Compress }) -join '; ')) }
Set-Content "$fl_dir\odd.wsnoapp" 'x' -Encoding ascii; [void](Ask @{ do = 'files.run'; path = "$fl_dir\odd.wsnoapp" })
Check 'a file no app can open gets Windows'' own "Open with"' (WaitFor { [bool](Get-Process OpenWith -ErrorAction SilentlyContinue) } 10)
Get-Process OpenWith -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 1
$fl_ow = Ask @{ do = 'files.run'; path = "$fl_dir\a.txt"; verb = 'openas' }
Check 'Open with shows Windows'' own app chooser' (WaitFor { [bool](Get-Process OpenWith -ErrorAction SilentlyContinue) } 10)
Get-Process OpenWith -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
$fl_fd = Ask @{ do = 'files.run'; path = "$fl_dir\inner" }; Check 'a folder stays in Files (never Explorer)' ($fl_fd.data.folder -eq "$fl_dir\inner" -and -not (Get-Process explorer -ErrorAction SilentlyContinue))

# 7. Zip, unzip, following a folder.
$fl_j = fl_Job @{ op = 'zip'; items = @("$fl_dir\a.txt", "$fl_dir\inner") }; Check 'compress to zip' ($fl_j.ok -and (Test-Path "$fl_dir\*.zip"))
$fl_z = @($fl_j.made)[0]; $fl_zl = Ask @{ do = 'files.list'; path = $fl_z } # the zip this job made (Send to made b.zip before)
$fl_ok = $fl_zl.data.kind -eq 'zip' -and @($fl_zl.data.items).Count -eq 2; Check 'a zip opens as a folder without Explorer' $fl_ok
if (-not $fl_ok) { Note ('zip ' + $fl_z + ' listed: ' + $fl_zl.data.kind + ' ' + ((@($fl_zl.data.items) | ForEach-Object { $_.name }) -join ', ') + ' ' + $fl_zl.error) }
$fl_j = fl_Job @{ op = 'unzip'; path = $fl_z }; Check 'extract all, with Windows'' own zip reader' ($fl_j.ok -and (Test-Path ($fl_z -replace '\.zip$', '\inner\c.txt')))
[void](Ask @{ do = 'files.watch'; path = $fl_dir }); Set-Content "$fl_dir\later.txt" 'x'
Check 'another app adding a file is told at once' (WaitFor { [void](Ask @{ do = 'hello' }); [bool](@($script:events) | Where-Object { $_.ev -eq 'files.changed' -and $_.data.path -eq $fl_dir }) } 5)
[void](Ask @{ do = 'files.watch'; path = '' })

# 8. Search: the real core's own index of drive C: (built in the background at low priority, a little after the shell starts), found as
# you type, keeping up with new files; a look inside files; the preview pane's pictures, text and details.
$fl_t0 = Get-Date; $fl_ok = WaitFor { $script:fl_st = (Ask @{ do = 'files.index.status' }).data; $script:fl_st.ready -and -not $script:fl_st.building } 300
Check 'the real core builds its own index of the drive (no Explorer, no Windows Search)' $fl_ok
Note ('index: ' + $fl_st.files + ' files, ' + $fl_st.folders + ' folders, ' + [math]::Round($fl_st.bytes / 1MB, 1) + ' MB in memory, read in ' + (@($fl_st.drives | ForEach-Object { $_.ms }) -join '/') + ' ms; waited ' + [int]((Get-Date) - $fl_t0).TotalSeconds + ' s')
# (the temp folder is walked, not read from the index: the answer streams as files.found)
$fl_s = Ask @{ do = 'files.search'; q = 'a.txt'; in = $fl_dir; who = 'sandbox' }
$fl_ok = $fl_s.ok -and (WaitFor { [void](Ask @{ do = 'hello' }); [bool](@($script:events) | Where-Object { $_.ev -eq 'files.found' -and $_.data.id -eq $fl_s.data.id -and $_.data.done -and (@($_.data.items) | Where-Object { $_.path -eq "$fl_dir\a.txt" }) }) } 10)
Check 'a search finds a file by its name' $fl_ok
$fl_s = Ask @{ do = 'files.search'; q = 'cmd.exe'; max = 20 }; Check 'and across the whole drive in milliseconds' ($fl_s.ok -and $fl_s.data.ms -lt 200 -and [bool](@($fl_s.data.items) | Where-Object { $_.name -eq 'cmd.exe' })); Note ('cmd.exe: ' + $fl_s.data.total + ' found in ' + $fl_s.data.ms + ' ms')
Set-Content "$fl_dir\sandbox search probe.txt" 'delta words inside' -Encoding ascii
# (the temp folder is one the index leaves to a walk, like AppData and caches: the live check uses Documents, as a person would)
$fl_probe = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'sandbox search probe.txt'; Set-Content $fl_probe 'x' -Encoding ascii
$fl_ok = WaitFor { [bool](@((Ask @{ do = 'files.search'; q = 'search probe' }).data.items) | Where-Object { $_.path -eq $fl_probe }) } 5
Check 'a file made a moment ago is found at once (the index follows the drive)' $fl_ok
$fl_s = Ask @{ do = 'files.search'; q = 'delta words'; inside = $true; in = $fl_dir; who = 'sandbox' }
$fl_ok = WaitFor { [void](Ask @{ do = 'hello' }); $script:fl_f = @($script:events) | Where-Object { $_.ev -eq 'files.found' -and $_.data.id -eq $fl_s.data.id -and $_.data.done } | Select-Object -First 1; [bool]$script:fl_f } 15
Check 'a look inside files finds the words in a file' ($fl_ok -and [bool](@($fl_f.data.items) | Where-Object { $_.name -eq 'sandbox search probe.txt' -and $_.line -like '*delta words*' }))
$fl_pv = Ask @{ do = 'files.preview'; path = "$fl_dir\a.txt" }; Check 'the preview pane shows a text file''s start' ($fl_pv.ok -and $fl_pv.data.kind -eq 'text' -and $fl_pv.data.text -like 'alpha*')
$fl_pv = Ask @{ do = 'files.preview'; path = 'C:\Windows\System32\cmd.exe' }; Check 'and a program''s picture and details, without Explorer' ($fl_pv.ok -and $fl_pv.data.img -like 'data:image/png*' -and @($fl_pv.data.details).Count -ge 3)
$fl_pv = Ask @{ do = 'files.preview'; path = $fl_dir }; Check 'and how much a folder holds' ($fl_pv.ok -and $fl_pv.data.kind -eq 'folder' -and [bool](@($fl_pv.data.details) | Where-Object { $_.label -eq 'Items' }))

# Tidy up: no Explorer was started by any of this, and the folder goes.
Check 'none of this started Explorer' (-not (Get-Process explorer -ErrorAction SilentlyContinue))
Remove-Item $fl_dir -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item $fl_probe -Force -ErrorAction SilentlyContinue
