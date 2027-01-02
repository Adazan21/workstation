# Runs inside Windows Sandbox at sign-in (activate.wsb, made by prepare-activate.cmd): how Windows opens apps, links, files and "Open
# with" with Explorer, then with Explorer gone, every way there is (ActivateProbe.exe). No shell core here: this is Windows on its own,
# the "Windows plus Explorer" side of the comparison and the evidence for what breaks without Explorer. Results: C:\ws\results.
$ErrorActionPreference = 'Continue'
$kit = 'C:\ws\kit'; $out = 'C:\ws\results'; $run = 'C:\ws\run\probe'
if ($env:USERNAME -ne 'WDAGUtilityAccount') { exit 1 }
New-Item -ItemType Directory -Force $run, "$out\pictures" | Out-Null
Copy-Item "$kit\ActivateProbe.exe", "$kit\WinPoke.exe" $run
Set-Content "$out\status.txt" "started $(Get-Date -Format s)"

# Things to open: a link and a file type of our own (a plain program), and files Windows' own apps open.
$cls = 'HKCU:\Software\Classes'
New-Item "$cls\wsprobe\shell\open\command" -Force | Out-Null; Set-ItemProperty "$cls\wsprobe" '(default)' 'URL:wsprobe'; Set-ItemProperty "$cls\wsprobe" 'URL Protocol' ''
Set-ItemProperty "$cls\wsprobe\shell\open\command" '(default)' "`"$run\WinPoke.exe`" WS-PROBE-LINK"
New-Item "$cls\.wsprobe" -Force | Out-Null; Set-ItemProperty "$cls\.wsprobe" '(default)' 'wsprobe.file'
New-Item "$cls\wsprobe.file\shell\open\command" -Force | Out-Null; Set-ItemProperty "$cls\wsprobe.file\shell\open\command" '(default)' "`"$run\WinPoke.exe`" WS-PROBE-FILE"
Set-Content "$run\a.txt" 'hello' -Encoding ascii; Set-Content "$run\a.wsprobe" 'x' -Encoding ascii; Set-Content "$run\a.html" '<title>WS probe</title>hello' -Encoding ascii
Add-Type -AssemblyName System.Drawing; $b = New-Object System.Drawing.Bitmap 32, 32; $b.Save("$run\a.png", [System.Drawing.Imaging.ImageFormat]::Png); $b.Save("$run\a.jpg", [System.Drawing.Imaging.ImageFormat]::Jpeg); $b.Dispose()

# What is here: every Store app with how its manifest says it runs (a plain window, or Windows' older Store kind that Explorer frames).
$apps = foreach ($p in Get-AppxPackage) {
    $m = Join-Path $p.InstallLocation 'AppxManifest.xml'; if (-not (Test-Path $m)) { continue }
    try { [xml]$x = Get-Content $m -Raw } catch { continue }
    foreach ($a in @($x.Package.Applications.Application)) { if (-not $a) { continue }
        $rb = $a.GetAttribute('RuntimeBehavior', 'http://schemas.microsoft.com/appx/manifest/uap/windows10/10'); $tl = $a.GetAttribute('TrustLevel', 'http://schemas.microsoft.com/appx/manifest/uap/windows10/10')
        [pscustomobject]@{ aumid = "$($p.PackageFamilyName)!$($a.Id)"; exe = $a.Executable; entry = $a.EntryPoint; behavior = $rb; trust = $tl; system = $p.SignatureKind; name = $p.Name } }
}
$apps | ConvertTo-Json -Depth 3 | Set-Content "$out\apps.json" -Encoding utf8
. "$kit\testpkg.ps1" "$run\pkg" "$run\WinPoke.exe" <# a packaged app of our own: its app id, its link, its file type #>
Set-Content "$out\testpkg.txt" "$($TestPkg.aumid) $TestPkgError"; Set-Content "$run\a.wsactpkg" 'x' -Encoding ascii
$start = Get-StartApps; $start | ConvertTo-Json | Set-Content "$out\startapps.json" -Encoding utf8
$listed = @($start | Where-Object { $_.AppID -like '*!*' } | ForEach-Object { $_.AppID })

# What to open, and which ways (kept short: the Sandbox is shared). Explorer side: Windows' usual way for each, to time. No Explorer: every way.
function Cases([bool]$full) {
    $c = New-Object System.Collections.ArrayList
    $S = 'windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel'
    [void]$c.Add("aumid|$S|" + $(if ($full) { 'aam,aam-quiet,se-appsfolder' } else { 'aam' }) + "|Settings|long")
    if ($TestPkg) { [void]$c.Add("aumid|$($TestPkg.aumid)|" + $(if ($full) { 'aam,se-appsfolder' } else { 'aam' }) + "|testpkg") }
    [void]$c.Add('protocol|ms-settings:display|' + $(if ($full) { 'se,se-ui,se-hwnd,aam-protocol,winrt' } else { 'se' }) + '|ms-settings:display|long')
    [void]$c.Add('protocol|wsactpkg:hello|' + $(if ($full) { 'se,se-hwnd,aam-protocol,winrt' } else { 'se' }) + '|wsactpkg:hello')
    foreach ($u in 'wsprobe:hello', 'ms-screenclip:', 'ms-windows-store:home', 'mailto:someone@example.com', 'microsoft-edge:about:blank') { [void]$c.Add("protocol|$u|se|$u") }
    [void]$c.Add("file|$run\a.wsactpkg|" + $(if ($full) { 'se,aam-file,winrt-file' } else { 'se' }) + '|a.wsactpkg')
    foreach ($f in 'a.wsprobe', 'a.txt', 'a.png') { [void]$c.Add("file|$run\$f|se|$f") }
    [void]$c.Add("openwith|$run\a.txt|" + $(if ($full) { 'se-openas,openwith' } else { 'se-openas' }) + '|a.txt')
    $c
}

# 1. Windows with Explorer: the side to beat.
Cases $false | Set-Content "$run\cases-explorer.txt" -Encoding utf8
Start-Sleep 8 <# let Explorer finish starting #>
& "$run\ActivateProbe.exe" "$run\cases-explorer.txt" "$out\probe.txt" "$out\pictures" explorer | Out-Null
Set-Content "$out\status.txt" "explorer side done $(Get-Date -Format s)"

# 2. The same with no Explorer at all (Windows is told not to bring it back).
Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' AutoRestartShell 0 -Type DWord
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue; Start-Sleep 5; Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Cases $true | Set-Content "$run\cases-none.txt" -Encoding utf8
& "$run\ActivateProbe.exe" "$run\cases-none.txt" "$out\probe.txt" "$out\pictures" none | Out-Null
Get-WinEvent -LogName 'Microsoft-Windows-TWinUI/Operational' -MaxEvents 300 -ErrorAction SilentlyContinue | ForEach-Object { "$($_.TimeCreated.ToString('s')) $($_.Id) $(($_.Message -replace '\s+', ' '))" } | Set-Content "$out\twinui.txt" -Encoding utf8
Get-WinEvent -LogName 'Microsoft-Windows-AppModel-Runtime/Admin' -MaxEvents 300 -ErrorAction SilentlyContinue | ForEach-Object { "$($_.TimeCreated.ToString('s')) $($_.Id) $(($_.Message -replace '\s+', ' '))" } | Set-Content "$out\appmodel.txt" -Encoding utf8
Set-Content "$out\status.txt" "finished $(Get-Date -Format s)"
Start-Sleep 3; Stop-Computer -Force <# the Sandbox closes itself: it is shared, and nobody else can start one while it stays open #>
