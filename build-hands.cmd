@echo off
rem Rebuilds Hands.exe, which opens windows, presses keys and reads the screen for voice control.
set CSC=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\Roslyn\csc.exe
if not exist "%CSC%" set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
set WPF=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\WPF
"%CSC%" -nologo -target:exe -platform:x64 -optimize+ -out:"%~dp0app\Hands.exe" -r:System.Web.Extensions.dll -r:"%WPF%\UIAutomationClient.dll" -r:"%WPF%\UIAutomationTypes.dll" -r:"%WPF%\WindowsBase.dll" "%~dp0src\Hands.cs"
