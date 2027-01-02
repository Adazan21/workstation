@echo off
rem Builds the shell core (app\WorkstationShell.exe) for the whole-desktop edition. Safe while Workstation runs: it is a separate program.
set CSC=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\Roslyn\csc.exe
if not exist "%CSC%" set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
rem Quick settings (radios, Bluetooth devices) use Windows Runtime calls: these two references let .NET Framework see them.
set NET=C:\Windows\Microsoft.NET\Framework64\v4.0.30319
set WINMD=C:\Program Files (x86)\Windows Kits\10\UnionMetadata\10.0.26100.0\Windows.winmd
"%CSC%" -nologo -target:winexe -platform:x64 -optimize+ -out:"%~dp0app\WorkstationShell.exe" -r:System.Web.Extensions.dll -r:System.Windows.Forms.dll -r:System.Drawing.dll -r:Microsoft.CSharp.dll -r:System.Core.dll -r:System.Management.dll -r:System.IO.Compression.dll -r:System.IO.Compression.FileSystem.dll -r:"%WINMD%" -r:"%NET%\System.Runtime.WindowsRuntime.dll" -r:"%NET%\System.Runtime.dll" -r:"%NET%\System.Runtime.InteropServices.WindowsRuntime.dll" "%~dp0src\shell\*.cs" || exit /b 1
rem Notifications: WorkstationNotes.exe, the small helper with a package identity (src\notes\Notes.cs, installer\notes). Its manifest names
rem the package; set WS_NOTES_PUBLISHER to the real certificate's subject (as in the package) for a release, or the test one is used.
set NOTESMAN=%~dp0src\notes\notes.manifest
if defined WS_NOTES_PUBLISHER powershell -NoProfile -Command "(Get-Content -Raw '%~dp0src\notes\notes.manifest').Replace('CN=Workstation Dev', $env:WS_NOTES_PUBLISHER) | Set-Content -Encoding UTF8 '%TEMP%\ws-notes.manifest'" && set NOTESMAN=%TEMP%\ws-notes.manifest
"%CSC%" -nologo -target:winexe -platform:x64 -optimize+ -nowarn:649 -out:"%~dp0app\WorkstationNotes.exe" -win32manifest:"%NOTESMAN%" -r:System.Web.Extensions.dll -r:System.Core.dll -r:"%WINMD%" -r:"%NET%\System.Runtime.WindowsRuntime.dll" -r:"%NET%\System.Runtime.dll" -r:"%NET%\System.Runtime.InteropServices.WindowsRuntime.dll" "%~dp0src\notes\*.cs" "%~dp0src\shell\NotifyListen.cs"
