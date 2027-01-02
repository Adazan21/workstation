# Windows Sandbox only: registers a small Store-style app package of our own, WsTest.ActivateApp, whose program is WinPoke.exe (a plain
# window), with a link of its own (wsactpkg:) and a file type (.wsactpkg). The Sandbox has almost no Store apps, so this is how the
# checks start a packaged app by its app id, a link only a package owns, and a file a package opens: the AppX way of starting things.
#   . testpkg.ps1 <folder to build it in> <WinPoke.exe>     then $TestPkg holds {aumid, family} (or $null if Windows refused it)
param([string]$dir, [string]$poke)
$TestPkg = $null
if ($env:USERNAME -ne 'WDAGUtilityAccount') { return }
try {
    New-Item -ItemType Directory -Force $dir | Out-Null; Copy-Item $poke "$dir\WinPoke.exe" -Force
    Add-Type -AssemblyName System.Drawing; $b = New-Object System.Drawing.Bitmap 150, 150; $g = [System.Drawing.Graphics]::FromImage($b); $g.Clear([System.Drawing.Color]::SteelBlue); $g.Dispose(); $b.Save("$dir\logo.png", [System.Drawing.Imaging.ImageFormat]::Png); $b.Dispose()
    Set-Content "$dir\AppxManifest.xml" -Encoding utf8 @'
<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10" xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10" xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities" IgnorableNamespaces="uap rescap">
  <Identity Name="WsTest.ActivateApp" Publisher="CN=WsTest" Version="1.0.0.0" ProcessorArchitecture="x64"/>
  <Properties><DisplayName>WS Activate Test</DisplayName><PublisherDisplayName>WsTest</PublisherDisplayName><Logo>logo.png</Logo></Properties>
  <Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0"/></Dependencies>
  <Resources><Resource Language="en-us"/></Resources>
  <Capabilities><rescap:Capability Name="runFullTrust"/></Capabilities>
  <Applications>
    <Application Id="App" Executable="WinPoke.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="WS Activate Test" Description="A test app" BackgroundColor="transparent" Square150x150Logo="logo.png" Square44x44Logo="logo.png"/>
      <Extensions>
        <uap:Extension Category="windows.protocol"><uap:Protocol Name="wsactpkg"/></uap:Extension>
        <uap:Extension Category="windows.fileTypeAssociation"><uap:FileTypeAssociation Name="wsactpkg"><uap:SupportedFileTypes><uap:FileType>.wsactpkg</uap:FileType></uap:SupportedFileTypes></uap:FileTypeAssociation></uap:Extension>
      </Extensions>
    </Application>
  </Applications>
</Package>
'@
    $u = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock'; New-Item $u -Force | Out-Null; Set-ItemProperty $u AllowDevelopmentWithoutDevLicense 1 -Type DWord <# loose packages: developer mode, in the Sandbox only #>
    Add-AppxPackage -Register "$dir\AppxManifest.xml" -ErrorAction Stop
    $p = Get-AppxPackage WsTest.ActivateApp; if ($p) { $TestPkg = [pscustomobject]@{ aumid = "$($p.PackageFamilyName)!App"; family = $p.PackageFamilyName } }
} catch { $TestPkgError = $_.Exception.Message }
