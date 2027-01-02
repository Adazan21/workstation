@echo off
rem Builds the two-editions Sandbox kit into sandbox\kit-editions and clears old results. Then: start editions.wsb
rem The kit holds the real installer (Setup.exe, built here with core.zip inside), Node.js, and two updates made from this folder's app:
rem update1 (0.3.3: a changed Workstation.exe and shell core) and update2 (0.3.4: a changed shell core). Nothing here runs anything:
rem editions-run.ps1 does, inside the Sandbox only.
setlocal
set ROOT=%~dp0..\..
set KIT=%ROOT%\sandbox\kit-editions
if exist "%ROOT%\sandbox\results-editions" rmdir /s /q "%ROOT%\sandbox\results-editions"
if exist "%KIT%" rmdir /s /q "%KIT%"
mkdir "%KIT%\node" & mkdir "%ROOT%\sandbox\results-editions"
call "%ROOT%\build.cmd" || exit /b 1
call "%ROOT%\build-shell.cmd" || exit /b 1
call "%ROOT%\build-installer.cmd" "%KIT%\setup-build" || exit /b 1
copy /y "%KIT%\setup-build\Setup.exe" "%KIT%\" >nul || exit /b 1
set NODE=
for /f "delims=" %%n in ('where node.exe 2^>nul') do if not defined NODE set NODE=%%n
if not defined NODE echo node.exe was not found on PATH.& exit /b 1
copy /y "%NODE%" "%KIT%\node\" >nul || exit /b 1
rem the two updates: the app folder as an update zip has it, with a newer version and changed programs (a few bytes added at the end:
rem Windows runs them the same, but they are different files)
for %%u in (update1 update2) do (
  robocopy "%ROOT%\app" "%KIT%\%%u\app" /E /NFL /NDL /NJH /NJS /NP /XF *.new.exe *.old.exe *.bad.exe *.log /XD "%ROOT%\app\ear" "%ROOT%\app\tts" "%ROOT%\app\looks\setup\vo" >nul
  if errorlevel 8 exit /b 1
)
echo update one> "%KIT%\mark1.txt"
echo update two> "%KIT%\mark2.txt"
copy /y /b "%ROOT%\app\WorkstationShell.exe" + "%KIT%\mark1.txt" "%KIT%\update1\app\WorkstationShell.exe" >nul || exit /b 1
copy /y /b "%ROOT%\app\Workstation.exe" + "%KIT%\mark1.txt" "%KIT%\update1\app\Workstation.exe" >nul || exit /b 1
copy /y /b "%ROOT%\app\WorkstationShell.exe" + "%KIT%\mark2.txt" "%KIT%\update2\app\WorkstationShell.exe" >nul || exit /b 1
copy /y /b "%ROOT%\app\Workstation.exe" + "%KIT%\mark1.txt" "%KIT%\update2\app\Workstation.exe" >nul || exit /b 1
> "%KIT%\update1\app\version.json" echo { "version": "0.3.3" }
> "%KIT%\update2\app\version.json" echo { "version": "0.3.4" }
copy /y "%~dp0editions-run.ps1" "%KIT%\" >nul
echo editions kit ready
