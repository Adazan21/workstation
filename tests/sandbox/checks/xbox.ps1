# Xbox games in game mode with no Explorer (SHELL-PLAN: "The Xbox app's library inside game mode"). Run inside Windows Sandbox by run.ps1 while the
# real shell core is the desktop and Explorer is gone. Uses run.ps1's Ask, Check, Note and WaitFor. The Sandbox has no Xbox app, no Gaming Services
# and no games, so it gets stand-ins: two packaged games of our own (plain windows, WinPoke.exe) and Gaming Services' registry list, written the way
# Gaming Services keeps it for installed games. Game mode's own code (games.mjs, with node) reads them; the shell core starts them by their app ids,
# as game mode asks it to; a link a game package owns opens the way game mode opens the Xbox app's pages (url.dll). Leaves nothing behind.
$xb_run = 'C:\ws\run\xbox'; New-Item -ItemType Directory -Force $xb_run | Out-Null
$xb_node = "$kit\xbox\node.exe"; $xb_gs = 'HKLM:\SOFTWARE\Microsoft\GamingServices'
if ($env:USERNAME -ne 'WDAGUtilityAccount') { Check 'the Xbox check runs only in Windows Sandbox' $false; return }
$u = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock'; New-Item $u -Force | Out-Null; Set-ItemProperty $u AllowDevelopmentWithoutDevLicense 1 -Type DWord <# loose packages: developer mode, in the Sandbox only #>
function XbPkg([string]$name, [string]$app, [string]$shown, [string]$proto) {
    $d = "$xb_run\$name"; New-Item -ItemType Directory -Force $d | Out-Null; Copy-Item "$run\WinPoke.exe" "$d\WinPoke.exe" -Force
    Add-Type -AssemblyName System.Drawing; $b = New-Object System.Drawing.Bitmap 150, 150; $g = [System.Drawing.Graphics]::FromImage($b); $g.Clear([System.Drawing.Color]::ForestGreen); $g.Dispose(); $b.Save("$d\logo.png", [System.Drawing.Imaging.ImageFormat]::Png); $b.Dispose()
    $ext = if ($proto) { "<Extensions><uap:Extension Category=`"windows.protocol`"><uap:Protocol Name=`"$proto`"/></uap:Extension></Extensions>" } else { '' }
    Set-Content "$d\AppxManifest.xml" -Encoding utf8 @"
<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10" xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10" xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities" IgnorableNamespaces="uap rescap">
  <Identity Name="$name" Publisher="CN=WsTest" Version="1.0.0.0" ProcessorArchitecture="x64"/>
  <Properties><DisplayName>$shown</DisplayName><PublisherDisplayName>WsTest</PublisherDisplayName><Logo>logo.png</Logo></Properties>
  <Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0"/></Dependencies>
  <Resources><Resource Language="en-us"/></Resources>
  <Capabilities><rescap:Capability Name="runFullTrust"/></Capabilities>
  <Applications><Application Id="$app" Executable="WinPoke.exe" EntryPoint="Windows.FullTrustApplication"><uap:VisualElements DisplayName="$shown" Description="A stand-in game" BackgroundColor="transparent" Square150x150Logo="logo.png" Square44x44Logo="logo.png"/>$ext</Application></Applications>
</Package>
"@
    Set-Content "$d\MicrosoftGame.config" -Encoding utf8 "<?xml version=`"1.0`" encoding=`"utf-8`"?><Game configVersion=`"1`"><Identity Name=`"$name`" Publisher=`"CN=WsTest`" Version=`"1.0.0.0`"/><ExecutableList><Executable Name=`"WinPoke.exe`" TargetDeviceFamily=`"PC`" Id=`"$app`"/></ExecutableList><ShellVisuals DefaultDisplayName=`"$shown`" PublisherDisplayName=`"WsTest`" Square150x150Logo=`"logo.png`" StoreLogo=`"logo.png`" Square44x44Logo=`"logo.png`" BackgroundColor=`"#107C10`" SplashScreenImage=`"logo.png`"/></Game>"
    try { Add-AppxPackage -Register "$d\AppxManifest.xml" -ErrorAction Stop } catch { Note "registering $name : $($_.Exception.Message)" }
    Get-AppxPackage $name
}
$xb_a = XbPkg 'WsTest.XboxLamp' 'Game' 'WS Lamp Quest' 'wsxboxpage'; $xb_b = XbPkg 'WsTest.XboxKart' 'AppKartShipping' 'WS Forest Kart' $null
Check 'two stand-in packaged games register with no Explorer' ([bool]$xb_a -and [bool]$xb_b)
if ($xb_a -and $xb_b) {
    # Gaming Services' list: one key per installed game package. The Lamp's says its app id (newer configs do); the Kart's doesn't (older configs), so
    # its app id comes from Windows' own list of apps. Where the Lamp lives and when it was last played are in the package repository. One more key
    # is left over from a game that isn't installed for this account: it must not show.
    $key = { param($p) New-Item $p -Force | Out-Null; $p }
    $a = & $key "$xb_gs\GameConfig\$($xb_a.PackageFullName)"; Set-ItemProperty $a Name $xb_a.Name; Set-ItemProperty $a StoreId '9NWSTEST0001'; Set-ItemProperty $a TitleId '1234'
    Set-ItemProperty (& $key "$a\ShellVisuals") DefaultDisplayName 'WS Lamp Quest'; $e = & $key "$a\Executable\00000000"; Set-ItemProperty $e Id 'Game'; Set-ItemProperty $e Name 'WinPoke.exe'
    $b = & $key "$xb_gs\GameConfig\$($xb_b.PackageFullName)"; Set-ItemProperty $b Name $xb_b.Name; Set-ItemProperty (& $key "$b\ShellVisuals") DefaultDisplayName 'WS Forest Kart'
    [void](& $key "$xb_gs\GameConfig\WsTest.Gone_1.0.0.0_x64__0000000000000"); Set-ItemProperty "$xb_gs\GameConfig\WsTest.Gone_1.0.0.0_x64__0000000000000" Name 'WsTest.Gone'
    $cid = '{00000000-0000-0000-0000-0000000000A1}#{00000000-0000-0000-0000-0000000000B2}'; $r = & $key "$xb_gs\PackageRepository\Root\$cid\WsLamp"; Set-ItemProperty -LiteralPath $r Package $xb_a.PackageFullName; Set-ItemProperty -LiteralPath $r Root "\\?\$xb_run\WsTest.XboxLamp\"
    $last = [DateTime]::new(2026, 12, 31, 20, 0, 0, [DateTimeKind]::Utc); $m = & $key "$xb_gs\PackageRepository\Metadata\$cid"; Set-ItemProperty -LiteralPath $m LastActivationTime ([long]$last.ToFileTimeUtc()) -Type QWord

    # Game mode's own code reads them, with no Explorer
    $j = $null; if (Test-Path $xb_node) { try { $j = (& $xb_node "$kit\xbox\xbox-probe.mjs" 2>$null | Select-Object -Last 1) | ConvertFrom-Json } catch { Note "the probe said: $($_.Exception.Message)" } } else { Note 'node is not in the kit' }
    $la = @($j.xgames) | Where-Object { $_.family -eq $xb_a.PackageFamilyName } | Select-Object -First 1; $ka = @($j.xgames) | Where-Object { $_.family -eq $xb_b.PackageFamilyName } | Select-Object -First 1
    Check "game mode reads Gaming Services' list with no Explorer, in $($j.ms) ms: both games, each with its app id" ($la -and @($la.apps) -contains 'Game' -and $ka -and @($ka.apps) -contains 'AppKartShipping' -and $la.status -eq 'Ok')
    Check '  the older config''s app id comes from Windows'' own list of apps' (@($ka.apps) -contains 'AppKartShipping')
    Check '  a key left over from a game not installed for you is not read as a game' (-not (@($j.xgames) | Where-Object { $_.full -like 'WsTest.Gone*' }))
    $cl = @($j.cards) | Where-Object { $_.name -eq 'WS Lamp Quest' }; $ck = @($j.cards) | Where-Object { $_.name -eq 'WS Forest Kart' }
    Check "  its library has each once, installed, started by its app id (shell:AppsFolder\<app id>)" (@($cl).Count -eq 1 -and @($ck).Count -eq 1 -and $cl.installed -and $cl.run -eq "shell:AppsFolder\$($xb_a.PackageFamilyName)!Game" -and $ck.run -eq "shell:AppsFolder\$($xb_b.PackageFamilyName)!AppKartShipping")
    Check '  with when it was last played, from the package repository' ($cl.last -eq [long]($last - [DateTime]::new(1970, 1, 1, 0, 0, 0, [DateTimeKind]::Utc)).TotalMilliseconds)
    $xb_read = @($j.xgames | Where-Object { $_.family -like 'WsTest.*' } | ForEach-Object { "$($_.family) status=$($_.status) apps=$(@($_.apps) -join ',')" }) -join '; '; Note "read: $xb_read"
    Note "probe: $($j.ms) ms; cards: $(@($j.cards | ForEach-Object { $_.name + ' -> ' + $_.run }) -join '; ')"

    # The shell core starts each by its app id, as game mode's screen asks it to (apps.launch): the game's window shows, and Explorer never starts
    foreach ($g in @(@('WS Lamp Quest', "$($xb_a.PackageFamilyName)!Game"), @('WS Forest Kart', "$($xb_b.PackageFamilyName)!AppKartShipping"))) {
        $before = @(Get-Process | ForEach-Object { $_.Id }); $t = [Diagnostics.Stopwatch]::StartNew(); $ans = Ask @{ do = 'apps.launch'; app = $g[1] }; $at = [int]$t.ElapsedMilliseconds
        $script:xb_w = $null; [void](WaitFor { $script:xb_w = @((Ask @{ do = 'windows' }).data) | Where-Object { $before -notcontains $_.pid -and $_.title -like '*-WIN' } | Select-Object -First 1; [bool]$script:xb_w } 15); $wt = [int]$t.ElapsedMilliseconds
        Check "$($g[0]) starts by its app id through the shell core: answered in $at ms, its window in $wt ms" ($ans.ok -and [bool]$script:xb_w -and ($ans.data.pid -gt 0 -or $ans.data.pending))
        Check '  and Explorer did not start' (-not (Get-Process explorer -ErrorAction SilentlyContinue))
        if ($script:xb_w) { [void](Ask @{ do = 'window.close'; hwnd = $script:xb_w.hwnd }) }; Start-Sleep 1; Get-Process WinPoke -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | Stop-Process -Force
    }
    # A game package's own link opens the way game mode opens the Xbox app's pages with no Explorer (url.dll, Windows' rules for the link)
    $before = @(Get-Process | ForEach-Object { $_.Id }); $t = [Diagnostics.Stopwatch]::StartNew(); Start-Process "$env:SystemRoot\System32\rundll32.exe" -ArgumentList 'url.dll,FileProtocolHandler', 'wsxboxpage://game/?productId=9NWSTEST0001'
    $script:xb_w = $null; [void](WaitFor { $script:xb_w = @((Ask @{ do = 'windows' }).data) | Where-Object { $before -notcontains $_.pid -and $_.title -like '*-WIN' } | Select-Object -First 1; [bool]$script:xb_w } 15)
    Check "a game package's own link opens its app with no Explorer, in $([int]$t.ElapsedMilliseconds) ms (how the Xbox app's pages open)" ([bool]$script:xb_w -and -not (Get-Process explorer -ErrorAction SilentlyContinue))
    if ($script:xb_w) { [void](Ask @{ do = 'window.close'; hwnd = $script:xb_w.hwnd }) }; Start-Sleep 1; Get-Process WinPoke -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | Stop-Process -Force
}
# leave nothing behind
Remove-Item "$xb_gs\GameConfig\WsTest.*" -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item -LiteralPath "$xb_gs\PackageRepository\Root\{00000000-0000-0000-0000-0000000000A1}#{00000000-0000-0000-0000-0000000000B2}", "$xb_gs\PackageRepository\Metadata\{00000000-0000-0000-0000-0000000000A1}#{00000000-0000-0000-0000-0000000000B2}" -Recurse -Force -ErrorAction SilentlyContinue
Get-AppxPackage WsTest.Xbox* | Remove-AppxPackage -ErrorAction SilentlyContinue
