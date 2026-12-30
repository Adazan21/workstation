@echo off
rem Rebuilds Workstation.exe from src. Quit the running one first.
set CSC=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\Roslyn\csc.exe
if not exist "%CSC%" set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
"%CSC%" -nologo -target:winexe -platform:x86 -optimize+ -win32manifest:"%~dp0src\app.manifest" -out:"%~dp0app\Workstation.exe" -r:"%~dp0app\Microsoft.Web.WebView2.Core.dll" -r:System.Web.Extensions.dll -r:System.Windows.Forms.dll -r:System.Drawing.dll -r:Microsoft.CSharp.dll -r:"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\WPF\System.Speech.dll" "%~dp0src\Workstation.cs" "%~dp0src\Voice.cs" "%~dp0src\Reels.cs" "%~dp0src\Watch.cs" "%~dp0src\Discord.cs" "%~dp0src\Browser.cs" "%~dp0src\Dock.cs" "%~dp0src\Site.cs" "%~dp0src\Notify.cs"
"%CSC%" -nologo -target:exe -platform:anycpu -optimize+ -out:"%~dp0app\Beat.exe" "%~dp0src\Beat.cs"
"%CSC%" -nologo -target:exe -platform:anycpu -optimize+ -out:"%~dp0app\Media.exe" -r:"C:\Program Files (x86)\Windows Kits\10\UnionMetadata\10.0.26100.0\Windows.winmd" -r:"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.WindowsRuntime.dll" -r:"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.dll" "%~dp0src\Media.cs"
"%CSC%" -nologo -target:exe -platform:x64 -optimize+ -out:"%~dp0app\Procs.exe" -r:System.Drawing.dll "%~dp0src\Procs.cs"
"%CSC%" -nologo -target:winexe -platform:anycpu -optimize+ -out:"%~dp0app\GameAsk.exe" -r:System.Drawing.dll -r:System.Windows.Forms.dll -r:System.Web.Extensions.dll "%~dp0src\GameAsk.cs"
