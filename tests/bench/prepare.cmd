@echo off
rem Builds the benchmark's Sandbox kit into sandbox\kit-bench-<side> and clears its old results. Then: start tests\bench\bench-<side>.wsb (minimised).
rem   prepare.cmd windows|ours [times] [part ...]
rem windows: Windows' own parts, with Explorer as usual. ours: the real Workstation screen as the whole desktop, installed as Setup does
rem (the app folder from this worktree, built first, and Node.js). times: how often each part is timed (10). parts: only these (a short run).
rem Each side has its own kit and results, so one can be made ready while the other runs. Nothing here runs anything: bench-run.ps1 does,
rem inside the Sandbox only.
setlocal
set ROOT=%~dp0..\..
set CSC=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\Roslyn\csc.exe
if not exist "%CSC%" set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
set NET=C:\Windows\Microsoft.NET\Framework64\v4.0.30319
set WINMD=C:\Program Files (x86)\Windows Kits\10\UnionMetadata\10.0.26100.0\Windows.winmd
set MODE=%1
if "%MODE%"=="" set MODE=windows
if /i not "%MODE%"=="windows" if /i not "%MODE%"=="ours" echo windows or ours, please.& exit /b 1
set KIT=%ROOT%\sandbox\kit-bench-%MODE%
set RES=%ROOT%\sandbox\results-bench-%MODE%
if exist "%RES%" rmdir /s /q "%RES%"
mkdir "%RES%" || exit /b 1
if not exist "%KIT%" mkdir "%KIT%"
if exist "%KIT%\mode.txt" del /q "%KIT%\mode.txt"
if exist "%KIT%\times.txt" del /q "%KIT%\times.txt"
if exist "%KIT%\only.txt" del /q "%KIT%\only.txt"
if /i "%MODE%"=="ours" (
  rem BENCH_SKIP_APP_BUILD=1: the app's helpers (Beat, Media, Procs...) as they are in app\, only the core built (a helper's own run)
  if not "%BENCH_SKIP_APP_BUILD%"=="1" call "%ROOT%\build.cmd" || exit /b 1
  call "%ROOT%\build-shell.cmd" || exit /b 1
  if exist "%KIT%\app" rmdir /s /q "%KIT%\app"
  robocopy "%ROOT%\app" "%KIT%\app" /E /NFL /NDL /NJH /NJS /NP /XF *.new.exe *.old.exe *.log /XD "%ROOT%\app\ear" "%ROOT%\app\tts" "%ROOT%\app\looks\setup\vo" >nul
  if errorlevel 8 exit /b 1
  if not exist "%KIT%\node" mkdir "%KIT%\node"
  for /f "delims=" %%n in ('where node.exe 2^>nul') do if not exist "%KIT%\node\node.exe" copy /y "%%n" "%KIT%\node\" >nul
)
copy /y "%~dp0bench-run.ps1" "%KIT%\" >nul
rem the eye and hands (Bench.cs), built here: it uses Windows Runtime calls (screen capture), as the shell core does
"%CSC%" -nologo -target:library -optimize+ -out:"%KIT%\BenchEye.dll" -r:"%NET%\WPF\UIAutomationClient.dll" -r:"%NET%\WPF\UIAutomationTypes.dll" -r:"%NET%\WPF\WindowsBase.dll" -r:"%WINMD%" -r:"%NET%\System.Runtime.WindowsRuntime.dll" -r:"%NET%\System.Runtime.dll" -r:"%NET%\System.Runtime.InteropServices.WindowsRuntime.dll" "%~dp0Bench.cs" || exit /b 1
"%CSC%" -nologo -target:winexe -platform:x64 -out:"%KIT%\BenchApp.exe" -r:System.Windows.Forms.dll -r:System.Drawing.dll "%~dp0BenchApp.cs" || exit /b 1
>"%KIT%\mode.txt" echo %MODE%
if not "%2"=="" >"%KIT%\times.txt" echo %2
shift & shift
:parts
if "%1"=="" goto done
>>"%KIT%\only.txt" echo %1
shift
goto parts
:done
echo bench kit ready: %MODE%
