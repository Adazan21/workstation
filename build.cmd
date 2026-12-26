@echo off
rem Rebuilds Workstation.exe from src. Quit the running one first.
set CSC=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\Roslyn\csc.exe
if not exist "%CSC%" set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
"%CSC%" -nologo -target:winexe -platform:x86 -optimize+ -win32manifest:"%~dp0src\app.manifest" -out:"%~dp0app\Workstation.exe" -r:"%~dp0app\Microsoft.Web.WebView2.Core.dll" -r:System.Web.Extensions.dll -r:System.Windows.Forms.dll -r:System.Drawing.dll -r:Microsoft.CSharp.dll -r:"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\WPF\System.Speech.dll" "%~dp0src\Workstation.cs" "%~dp0src\Voice.cs" "%~dp0src\Reels.cs" "%~dp0src\Watch.cs" "%~dp0src\Discord.cs"
