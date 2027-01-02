# Runs inside Windows Sandbox at sign-in (glass.wsb): Files' true glass (src/AppWindow.cs Glass) on a real screen with no Explorer. Explorer
# is taken away first (DWM draws the Acrylic, so it must not need it), then tests\shell-appwin-host-test.mjs runs here with --glass: all of
# its checks of the app window, and Files as a real window in front of a bright wallpaper, a dark one and a busy window, in front and not,
# pictured from the screen, beside the same page without the glass, with what a frame costs in each. Results: C:\ws\results\results.txt
# (sandbox\results-glass on the PC), pictures in shots\ there. Kit: tests\sandbox\prepare-glass.cmd. Nothing here runs outside the Sandbox.
$ErrorActionPreference = 'Continue'
$kit = 'C:\ws\kit'; $out = 'C:\ws\results'; $log = "$out\results.txt"
Set-Content $log "started $(Get-Date -Format s)" -Encoding utf8
function Note([string]$s) { Add-Content $log ('note  ' + $s) -Encoding utf8 }
if ($env:USERNAME -ne 'WDAGUtilityAccount') { Note 'not in Windows Sandbox: stopping without doing anything'; exit 1 }
# dark apps and transparency on, as on the PC; then Explorer goes, and stays gone
$p = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'; New-Item $p -Force | Out-Null
Set-ItemProperty $p AppsUseLightTheme 0 -Type DWord; Set-ItemProperty $p SystemUsesLightTheme 0 -Type DWord; Set-ItemProperty $p EnableTransparency 1 -Type DWord
Add-Type -Name G -Namespace SB -MemberDefinition '[DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h, int m, IntPtr w, string l, int f, int t, out IntPtr r); [DllImport("user32")] public static extern int GetSystemMetrics(int i);'
$r = [IntPtr]::Zero; [void][SB.G]::SendMessageTimeout([IntPtr]0xffff, 0x1A, [IntPtr]::Zero, 'ImmersiveColorSet', 2, 3000, [ref]$r) <# transparency on, told to every window (DWM too) #>
Note ("remote session (Acrylic's blur is off in one; Windows shows its plain colour): " + ([SB.G]::GetSystemMetrics(0x1000) -ne 0) + "; transparency setting: " + (Get-ItemProperty $p).EnableTransparency)
Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' AutoRestartShell 0 -Type DWord
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue; Start-Sleep 3
Note ("Explorer running: " + [bool](Get-Process explorer -ErrorAction SilentlyContinue) + "; DWM running: " + [bool](Get-Process dwm -ErrorAction SilentlyContinue))
$run = 'C:\ws\run'; New-Item -ItemType Directory -Force $run | Out-Null; robocopy "$kit\repo" "$run\repo" /E /NFL /NDL /NJH /NJS /NP | Out-Null
$env:WS_GLASS_SHOTS = "$out\shots"; $env:WS_SHELL_TEST_ID = 'glasssb'
& "$kit\node\node.exe" "$run\repo\tests\shell-appwin-host-test.mjs" --glass 2>&1 | ForEach-Object { Add-Content $log ([string]$_) -Encoding utf8 }
Add-Content $log "finished $(Get-Date -Format s)" -Encoding utf8
