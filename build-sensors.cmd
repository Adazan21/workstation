@echo off
rem Rebuilds Sensors.exe, the 64-bit helper that shares the processor between projects.
set CSC=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\Roslyn\csc.exe
if not exist "%CSC%" set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
"%CSC%" -nologo -target:exe -platform:x64 -optimize+ -out:"%~dp0app\Sensors.exe" -r:System.Web.Extensions.dll "%~dp0src\Sensors.cs"
