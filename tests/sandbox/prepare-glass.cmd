@echo off
rem Builds the Sandbox kit for Files' true glass (glass-run.ps1) into sandbox\kit-glass and clears old results. Then:
rem   powershell -File tests\sandbox\start-when-free.ps1 tests\sandbox\glass.wsb sandbox\results-glass\results.txt
rem The kit: Node.js, the page files, the browser's DLLs, the shell core, AppWindow.cs and Shell.cs with the host test and its stand-in
rem (compiled inside the Sandbox by the test, as it is here). Nothing here runs anything: glass-run.ps1 does, inside the Sandbox only.
setlocal
set ROOT=%~dp0..\..
set KIT=%ROOT%\sandbox\kit-glass
if exist "%ROOT%\sandbox\results-glass" rmdir /s /q "%ROOT%\sandbox\results-glass"
if exist "%KIT%" rmdir /s /q "%KIT%"
mkdir "%KIT%\node" & mkdir "%KIT%\repo\app" & mkdir "%KIT%\repo\src" & mkdir "%KIT%\repo\tests\shell" & mkdir "%ROOT%\sandbox\results-glass"
if not exist "%ROOT%\app\WorkstationShell.exe" echo app\WorkstationShell.exe is not built (build-shell.cmd).& exit /b 1
robocopy "%ROOT%\app\looks" "%KIT%\repo\app\looks" /E /NFL /NDL /NJH /NJS /NP /XD "%ROOT%\app\looks\setup\vo" >nul
if errorlevel 8 exit /b 1
for %%f in (Microsoft.Web.WebView2.Core.dll WebView2Loader.dll WorkstationShell.exe) do copy /y "%ROOT%\app\%%f" "%KIT%\repo\app\" >nul
for %%f in (AppWindow.cs Shell.cs) do copy /y "%ROOT%\src\%%f" "%KIT%\repo\src\" >nul
copy /y "%ROOT%\tests\shell-appwin-host-test.mjs" "%KIT%\repo\tests\" >nul
copy /y "%ROOT%\tests\shell\AppWinPoke.cs" "%KIT%\repo\tests\shell\" >nul
copy /y "%~dp0glass-run.ps1" "%KIT%\" >nul
set NODE=
for /f "delims=" %%n in ('where node.exe 2^>nul') do if not defined NODE set NODE=%%n
if not defined NODE echo node.exe was not found on PATH.& exit /b 1
copy /y "%NODE%" "%KIT%\node\" >nul || exit /b 1
echo glass kit ready
