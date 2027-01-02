@echo off
rem Builds the "how Windows opens things" kit (ActivateProbe.exe, activate-run.ps1) into sandbox\kit-activate and writes
rem sandbox\activate.wsb for this copy of the code. Then: powershell -File tests\sandbox\start-when-free.ps1 sandbox\activate.wsb sandbox\results-activate\status.txt
setlocal
for %%i in ("%~dp0..\..") do set ROOT=%%~fi
set CSC=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\Roslyn\csc.exe
if not exist "%CSC%" set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
set NET=C:\Windows\Microsoft.NET\Framework64\v4.0.30319
set WINMD=C:\Program Files (x86)\Windows Kits\10\UnionMetadata\10.0.26100.0\Windows.winmd
set KIT=%ROOT%\sandbox\kit-activate
set RES=%ROOT%\sandbox\results-activate
if exist "%RES%" rmdir /s /q "%RES%"
mkdir "%KIT%" 2>nul & mkdir "%RES%"
"%CSC%" -nologo -target:winexe -platform:x64 -out:"%KIT%\ActivateProbe.exe" -r:System.Windows.Forms.dll -r:System.Drawing.dll -r:"%WINMD%" -r:"%NET%\System.Runtime.WindowsRuntime.dll" -r:"%NET%\System.Runtime.dll" -r:"%NET%\System.Runtime.InteropServices.WindowsRuntime.dll" "%~dp0ActivateProbe.cs" || exit /b 1
"%CSC%" -nologo -target:winexe -platform:x64 -out:"%KIT%\WinPoke.exe" -r:System.Windows.Forms.dll "%~dp0..\shell\WinPoke.cs" || exit /b 1
copy /y "%~dp0activate-run.ps1" "%KIT%\run.ps1" >nul
copy /y "%~dp0testpkg.ps1" "%KIT%\" >nul
> "%ROOT%\sandbox\activate.wsb" (
echo ^<Configuration^>
echo   ^<MappedFolders^>
echo     ^<MappedFolder^>^<HostFolder^>%KIT%^</HostFolder^>^<SandboxFolder^>C:\ws\kit^</SandboxFolder^>^<ReadOnly^>true^</ReadOnly^>^</MappedFolder^>
echo     ^<MappedFolder^>^<HostFolder^>%RES%^</HostFolder^>^<SandboxFolder^>C:\ws\results^</SandboxFolder^>^<ReadOnly^>false^</ReadOnly^>^</MappedFolder^>
echo   ^</MappedFolders^>
echo   ^<Networking^>Disable^</Networking^>
echo   ^<LogonCommand^>^<Command^>powershell -NoProfile -ExecutionPolicy Bypass -File C:\ws\kit\run.ps1^</Command^>^</LogonCommand^>
echo ^</Configuration^>
)
echo kit ready: %ROOT%\sandbox\activate.wsb
