# The sparse package that gives WorkstationNotes.exe a package identity (AppxManifest.xml beside this file says why).
#   -Build                 makes the package (Out\WorkstationNotes.msix) from AppxManifest.xml, with its small pictures. Changes
#                          nothing on the PC: only files in Out. Needs the Windows SDK's makeappx.exe.
#   -Sign -Pfx f -PfxPassword p   signs it with a certificate file (the real one for a release; its subject must be -Publisher)
#   -Sign -Thumbprint t    signs it with a certificate installed in Windows, timestamped (as sign.cmd signs the programs)
#   -Sign -DevCert         makes a test certificate (CN=Workstation Dev) and signs with it.  Windows Sandbox only: it goes into the
#                          certificate store. Out\dev-cert.cer is what Windows must trust (-TrustDevCert).
#   -Register              registers it for this account with the app folder as its external location (-AppDir, where
#                          WorkstationNotes.exe is). -TrustDevCert first trusts the test certificate (LocalMachine\TrustedPeople).
#                          Windows Sandbox only, or -Installer (the real installer, with a package signed by the real certificate).
#   -Unregister            removes it (same rule).      -Status   whether it is registered (read-only, anywhere)
# The publisher here, in the package and in WorkstationNotes.exe's own manifest (src\notes\notes.manifest, build-shell.cmd's
# WS_NOTES_PUBLISHER) must be exactly the same, or Windows won't give the program the identity.
#
# How the installer will do it (whole-desktop edition, once Setup.exe has put the app in place):
#   1. the release is built with WS_NOTES_PUBLISHER set to the real certificate's subject, and the package is built and signed here
#      with the real certificate (-Build -Sign -Thumbprint, or the Azure Trusted Signing route of sign.cmd) and shipped in app\notes\.
#   2. Setup.exe registers it for the person installing, with no administrator rights and no certificate to install (the real
#      certificate is already trusted by Windows): PackageManager.AddPackageByUriAsync(package, new AddPackageOptions {
#      ExternalLocationUri = <install folder>\app }), which is what -Register -Installer does here with Add-AppxPackage.
#   3. on first use the shell core asks Windows for access only if Windows says it would ask (notes.access, after you tap yes);
#      uninstalling removes the package (-Unregister -Installer).
param(
    [switch]$Build, [switch]$Sign, [switch]$Register, [switch]$Unregister, [switch]$Status,
    [string]$Out = (Join-Path $PSScriptRoot '..\..\dist\notes'),
    [string]$Publisher = 'CN=Workstation Dev', [string]$Version = '1.0.0.0',
    [string]$Pfx, [string]$PfxPassword, [string]$Thumbprint, [switch]$DevCert, [switch]$TrustDevCert,
    [string]$AppDir = (Join-Path $PSScriptRoot '..\..\app'),
    [string]$Sdk = 'C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64',
    [switch]$Installer
)
$ErrorActionPreference = 'Stop'
$inSandbox = $env:USERNAME -eq 'WDAGUtilityAccount'
New-Item -ItemType Directory -Force $Out | Out-Null; $Out = (Resolve-Path $Out).Path
$msix = Join-Path $Out 'WorkstationNotes.msix'
function Tool([string]$name) { foreach ($d in @((Join-Path $PSScriptRoot 'signtool'), $Sdk)) { $f = Join-Path $d $name; if (Test-Path $f) { return $f } }; throw "$name not found (the Windows SDK, or a signtool folder beside this script)" }
function OnlyHere([string]$what) { if (-not ($inSandbox -or $Installer)) { throw "$what is only done inside Windows Sandbox, or by the installer (-Installer)." } }

if ($Status) {
    $p = Get-AppxPackage -Name Workstation.Notes -ErrorAction SilentlyContinue
    [pscustomobject]@{ registered = [bool]$p; family = $p.PackageFamilyName; version = "$($p.Version)"; external = $p.InstallLocation } | ConvertTo-Json -Compress
}

if ($Build) {
    $lay = Join-Path $Out 'layout'; if (Test-Path $lay) { Remove-Item $lay -Recurse -Force }; New-Item -ItemType Directory -Force "$lay\Assets" | Out-Null
    $m = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'AppxManifest.xml')).Replace('{PUBLISHER}', [Security.SecurityElement]::Escape($Publisher)).Replace('{VERSION}', $Version)
    [IO.File]::WriteAllText("$lay\AppxManifest.xml", $m, (New-Object Text.UTF8Encoding $false))
    # the pictures Windows wants a package to have: Tiffany's ring, light on clear glass (nothing shows them: no Start entry)
    Add-Type -AssemblyName System.Drawing
    foreach ($s in @(@('Square44x44Logo', 44), @('Square150x150Logo', 150), @('StoreLogo', 50))) {
        $n = $s[1]; $b = New-Object Drawing.Bitmap $n, $n; $g = [Drawing.Graphics]::FromImage($b); $g.SmoothingMode = 'AntiAlias'
        $w = [Math]::Max(2, $n / 9); $pen = New-Object Drawing.Pen ([Drawing.Color]::FromArgb(255, 96, 156, 255)), $w; $r = $n * .3
        $g.DrawEllipse($pen, [float]($n / 2 - $r), [float]($n / 2 - $r), [float](2 * $r), [float](2 * $r)); $g.Dispose()
        $b.Save("$lay\Assets\$($s[0]).png", [Drawing.Imaging.ImageFormat]::Png); $b.Dispose()
    }
    if (Test-Path $msix) { Remove-Item $msix -Force }
    & (Tool 'makeappx.exe') pack /d $lay /p $msix /nv /o | Out-Null; if ($LASTEXITCODE -ne 0) { throw "makeappx failed ($LASTEXITCODE)" }
    "built $msix"
}

if ($Sign) {
    $st = Tool 'signtool.exe'
    if ($DevCert) {
        OnlyHere 'Making the test certificate'
        $c = New-SelfSignedCertificate -Type Custom -Subject $Publisher -KeyUsage DigitalSignature -FriendlyName 'Workstation Dev (test only)' -KeyExportPolicy Exportable -CertStoreLocation Cert:\CurrentUser\My -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
        $PfxPassword = [Guid]::NewGuid().ToString('N'); $Pfx = Join-Path $Out 'dev-cert.pfx'
        [IO.File]::WriteAllBytes($Pfx, $c.Export('Pfx', $PfxPassword)); [IO.File]::WriteAllBytes((Join-Path $Out 'dev-cert.cer'), $c.Export('Cert'))
    }
    if ($Pfx) { & $st sign /fd SHA256 /f $Pfx /p $PfxPassword $msix | Out-Null }
    elseif ($Thumbprint) { & $st sign /fd SHA256 /sha1 $Thumbprint /tr http://timestamp.acs.microsoft.com /td SHA256 $msix | Out-Null }
    else { throw 'Sign needs -Pfx, -Thumbprint or -DevCert' }
    if ($LASTEXITCODE -ne 0) { throw "signtool failed ($LASTEXITCODE)" }
    "signed $msix"
}

if ($Register) {
    OnlyHere 'Registering the package'
    if ($TrustDevCert) { if (-not $inSandbox) { throw 'The test certificate is only trusted inside Windows Sandbox.' }; Import-Certificate -FilePath (Join-Path $Out 'dev-cert.cer') -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null }
    $app = (Resolve-Path $AppDir).Path; if (-not (Test-Path (Join-Path $app 'WorkstationNotes.exe'))) { throw "WorkstationNotes.exe is not in $app" }
    Add-AppxPackage -Path $msix -ExternalLocation $app -ForceUpdateFromAnyVersion
    $p = Get-AppxPackage -Name Workstation.Notes; "registered $($p.PackageFamilyName)"
}

if ($Unregister) { OnlyHere 'Removing the package'; Get-AppxPackage -Name Workstation.Notes | Remove-AppxPackage; 'removed' }
