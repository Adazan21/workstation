@echo off
rem Builds the real-screen Sandbox kit into sandbox\kit-real and clears old results. Then: start real.wsb
rem The kit holds what a real install holds (installer\Setup.cs: the app folder as in core.zip, and Node.js in node\), built from this
rem folder, plus the test helpers. Speech (app\ear, app\tts) is optional and left out. Nothing here runs anything: real-run.ps1 does,
rem inside the Sandbox only.
setlocal
set ROOT=%~dp0..\..
set KIT=%ROOT%\sandbox\kit-real
set CSC=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\Roslyn\csc.exe
if not exist "%CSC%" set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if exist "%ROOT%\sandbox\results-real" rmdir /s /q "%ROOT%\sandbox\results-real"
if exist "%KIT%" rmdir /s /q "%KIT%"
mkdir "%KIT%\node" & mkdir "%ROOT%\sandbox\results-real"
call "%ROOT%\build.cmd" || exit /b 1
call "%ROOT%\build-shell.cmd" || exit /b 1
rem the app folder, as core.zip has it (build-installer.cmd): no staged or old copies, no logs, no recorded voice lines
robocopy "%ROOT%\app" "%KIT%\app" /E /NFL /NDL /NJH /NJS /NP /XF *.new.exe *.old.exe *.log /XD "%ROOT%\app\ear" "%ROOT%\app\tts" "%ROOT%\app\looks\setup\vo" >nul
if errorlevel 8 exit /b 1
rem Node.js, where Setup puts its own copy (Workstation.cs looks for ..\node\node.exe first)
set NODE=
for /f "delims=" %%n in ('where node.exe 2^>nul') do if not defined NODE set NODE=%%n
if not defined NODE echo node.exe was not found on PATH.& exit /b 1
copy /y "%NODE%" "%KIT%\node\" >nul || exit /b 1
copy /y "%~dp0real-run.ps1" "%KIT%\" >nul
"%CSC%" -nologo -target:winexe -platform:x64 -out:"%KIT%\TrayApp.exe" -r:System.Windows.Forms.dll -r:System.Drawing.dll "%~dp0TrayApp.cs" || exit /b 1
"%CSC%" -nologo -target:winexe -platform:x64 -out:"%KIT%\WinPoke.exe" -r:System.Windows.Forms.dll "%~dp0..\shell\WinPoke.cs" || exit /b 1
"%CSC%" -nologo -target:winexe -platform:x64 -out:"%KIT%\TypeTarget.exe" -r:System.Windows.Forms.dll -r:System.Drawing.dll "%~dp0TypeTarget.cs" || exit /b 1
mkdir "%KIT%\real-checks" & if exist "%~dp0real-checks\*.ps1" copy /y "%~dp0real-checks\*.ps1" "%KIT%\real-checks\" >nul
echo real kit ready
