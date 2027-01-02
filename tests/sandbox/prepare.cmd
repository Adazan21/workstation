@echo off
rem Builds the Sandbox test kit into sandbox\kit (the shell core and its stand-ins) and clears old results. Then: start shell.wsb
set ROOT=%~dp0..\..
set CSC=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\Roslyn\csc.exe
if not exist "%CSC%" set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if exist "%ROOT%\sandbox\results" rmdir /s /q "%ROOT%\sandbox\results"
mkdir "%ROOT%\sandbox\kit" 2>nul & mkdir "%ROOT%\sandbox\results"
call "%ROOT%\build-shell.cmd" || exit /b 1
copy /y "%ROOT%\app\WorkstationShell.exe" "%ROOT%\sandbox\kit\" >nul
copy /y "%~dp0run.ps1" "%ROOT%\sandbox\kit\" >nul
copy /y "%~dp0testpkg.ps1" "%ROOT%\sandbox\kit\" >nul
if exist "%ROOT%\sandbox\kit\checks" rmdir /s /q "%ROOT%\sandbox\kit\checks"
mkdir "%ROOT%\sandbox\kit\checks" & if exist "%~dp0checks\*.ps1" copy /y "%~dp0checks\*.ps1" "%ROOT%\sandbox\kit\checks\" >nul
if exist "%~dp0checks\*.exe" copy /y "%~dp0checks\*.exe" "%ROOT%\sandbox\kit\checks\" >nul
"%CSC%" -nologo -target:winexe -platform:x64 -out:"%ROOT%\sandbox\kit\DeskStandIn.exe" -r:System.Windows.Forms.dll -r:System.Drawing.dll "%~dp0DeskStandIn.cs" || exit /b 1
"%CSC%" -nologo -target:winexe -platform:x64 -out:"%ROOT%\sandbox\kit\TrayApp.exe" -r:System.Windows.Forms.dll -r:System.Drawing.dll "%~dp0TrayApp.cs" || exit /b 1
"%CSC%" -nologo -target:winexe -platform:x64 -out:"%ROOT%\sandbox\kit\WinPoke.exe" -r:System.Windows.Forms.dll "%~dp0..\shell\WinPoke.cs" || exit /b 1
"%CSC%" -nologo -target:winexe -platform:x64 -out:"%ROOT%\sandbox\kit\TypeTarget.exe" -r:System.Windows.Forms.dll -r:System.Drawing.dll "%~dp0TypeTarget.cs" || exit /b 1
rem Notifications (checks\notify.ps1): the helper, the sparse package (built here, unsigned: signed and registered only inside the Sandbox),
rem the script that does it, and signtool with what it needs (the Sandbox has no Windows SDK)
set SDK=C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64
if exist "%ROOT%\sandbox\kit\notes" rmdir /s /q "%ROOT%\sandbox\kit\notes"
mkdir "%ROOT%\sandbox\kit\notes\signtool"
copy /y "%ROOT%\app\WorkstationNotes.exe" "%ROOT%\sandbox\kit\notes\" >nul
copy /y "%ROOT%\installer\notes\notes-package.ps1" "%ROOT%\sandbox\kit\notes\" >nul & copy /y "%ROOT%\installer\notes\AppxManifest.xml" "%ROOT%\sandbox\kit\notes\" >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%\installer\notes\notes-package.ps1" -Build -Out "%ROOT%\sandbox\kit\notes" || exit /b 1
for %%f in (signtool.exe signtool.exe.manifest mssign32.dll wintrust.dll appxsip.dll appxpackaging.dll opcservices.dll Microsoft.Windows.Build.Signing.mssign32.dll.manifest Microsoft.Windows.Build.Signing.wintrust.dll.manifest Microsoft.Windows.Build.Appx.AppxSip.dll.manifest Microsoft.Windows.Build.Appx.AppxPackaging.dll.manifest Microsoft.Windows.Build.Appx.OpcServices.dll.manifest) do if exist "%SDK%\%%f" copy /y "%SDK%\%%f" "%ROOT%\sandbox\kit\notes\signtool\" >nul
echo kit ready
